"""Decide what each record of an export file is to the data already in an account.

Pure functions, no DB. The import preview and the import itself share them, so
the numbers a user sees are computed the same way as the result they get.
"""

from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal

from pktx.json_resume import Resume, dump, validate
from pktx.link_service import RESOURCE_TYPES, canonicalize
from pktx.validation import validate_http_url

Record = dict[str, Any]
Outcome = Literal["new", "identical", "different"]
LinkKey = tuple[str, int, str, int]


@dataclass(frozen=True)
class Spec:
    """How one resource type is read from an export file and compared."""

    link_type: str | None
    """Type name used in links; ``None`` for records that cannot be linked."""
    fields: tuple[str, ...]
    """Text fields its service's create accepts (besides ``tags``)."""
    keys: tuple[tuple[str, ...], ...]
    """Field sets that identify the same entry; the first with values is used."""
    defaults: dict[str, str] = field(default_factory=dict)
    urls: tuple[str, ...] = ()


SPECS: dict[str, Spec] = {
    "resumes": Spec("resume", ("label",), (("label",),)),
    "applications": Spec(
        "application",
        ("company", "position", "description", "status", "url", "notes"),
        (("url",), ("company", "position")),
        defaults={"status": "Interested"},
        urls=("url",),
    ),
    "accomplishments": Spec(
        "accomplishment",
        ("title", "situation", "task", "action", "result", "accomplishment_date"),
        (("title", "accomplishment_date"), ("title",)),
    ),
    "notes": Spec("note", ("title", "content"), (("title",),)),
    "contacts": Spec(
        "contact",
        (
            "name",
            "email",
            "phone",
            "company",
            "title",
            "relationship",
            "linkedin_url",
            "location",
            "last_contacted_date",
            "followup_date",
            "notes",
        ),
        (("email",), ("name", "company"), ("name",)),
        urls=("linkedin_url",),
    ),
    "communications": Spec(
        None,
        ("type", "direction", "subject", "body", "date", "status"),
        (("date", "type", "subject"), ("date", "type")),
        defaults={"status": "sent"},
    ),
}


@dataclass(frozen=True)
class Match:
    outcome: Outcome
    existing_id: int | None = None
    """The entry this record equals or is another version of."""


@dataclass
class Plan:
    """One ``Match`` per file record, in file order, plus the links to make."""

    matches: dict[str, list[Match]]
    links: list[tuple[LinkKey, bool]]
    """Link in file ids, and whether the account already has it."""

    def summary(self) -> dict[str, dict[str, int]]:
        out: dict[str, dict[str, int]] = {}
        for resource, matches in self.matches.items():
            count = Counter(m.outcome for m in matches)
            out[resource] = {k: count[k] for k in ("new", "identical", "different")}
        here = sum(exists for _, exists in self.links)
        out["links"] = {
            "new": len(self.links) - here,
            "identical": here,
            "different": 0,
        }
        return out


def _text(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def _content(resource: str, record: Record) -> Any:
    """The record's meaning, comparable with ``==``.

    Missing, null and empty are the same; tags are a set; resume entry ids and
    the default flag are left out.
    """
    spec = SPECS[resource]
    values = [_field(spec, record, name) for name in spec.fields]
    tags = frozenset(_text(t).lower() for t in record.get("tags") or [])
    doc = _document(record) if resource == "resumes" else None
    return values, tags, doc


def _field(spec: Spec, record: Record, name: str) -> str:
    value = _text(record.get(name)) or spec.defaults.get(name, "")
    if name in spec.urls:
        try:
            return validate_http_url(value) or ""
        except ValueError:
            return value  # the create call reports it
    return value


def _document(record: Record) -> dict[str, Any]:
    doc = dump(validate(Resume, record.get("data") or {}))
    lists = [v for v in doc.values() if isinstance(v, list)]
    lists.append((doc.get("basics") or {}).get("profiles") or [])
    for items in lists:
        for item in items:
            item.pop("id", None)
    return doc


def _key(resource: str, record: Record) -> tuple[Any, ...] | None:
    """What identifies the entry, ignoring case and spacing. ``None``: nothing does."""
    spec = SPECS[resource]
    for names in spec.keys:
        values = [
            " ".join(_field(spec, record, name).casefold().split()) for name in names
        ]
        if all(values):
            return (names, *values)
    return None


def match_records(
    resource: str,
    incoming: list[Record],
    existing: list[Record],
    *,
    same_account: bool,
) -> list[Match]:
    """Pair file records with existing ones, each existing one at most once."""
    # Both sides in id order: records are created in that order too, so equal
    # twins (which may carry different links) pair up the same way every time.
    order = sorted(range(len(incoming)), key=lambda i: incoming[i].get("id") or 0)
    free = sorted(existing, key=lambda r: r["id"])
    result: dict[int, Match] = {}

    def stamp(record: Record) -> tuple[Any, Any] | None:
        """Identity within one account; an id alone could be another database's."""
        if not same_account or not record.get("created_at"):
            return None
        return record.get("id"), record["created_at"]

    def pair(identify: Callable[[Record], Any], outcome: Outcome) -> None:
        # Keys can be unhashable (documents), so compare rather than index.
        candidates = [(identify(r), r) for r in free]
        for i in order:
            if i in result:
                continue
            wanted = identify(incoming[i])
            if wanted is None:
                continue
            for n, (value, record) in enumerate(candidates):
                if value == wanted:
                    result[i] = Match(outcome, record["id"])
                    free.remove(record)
                    del candidates[n]
                    break

    def content(record: Record) -> Any:
        return _content(resource, record)

    def exact(record: Record) -> Any:
        mark = stamp(record)
        return None if mark is None else (mark, content(record))

    pair(exact, "identical")
    pair(content, "identical")
    pair(stamp, "different")
    pair(lambda r: _key(resource, r), "different")
    return [result.get(i, Match("new")) for i in range(len(incoming))]


def _link_key(link: Record) -> LinkKey:
    left, right = link.get("left_type"), link.get("right_type")
    left_id, right_id = link.get("left_id"), link.get("right_id")
    if left not in RESOURCE_TYPES or right not in RESOURCE_TYPES:
        raise ValueError("Unknown resource type in a link")
    if not isinstance(left_id, int) or not isinstance(right_id, int):
        raise ValueError("A link needs two ids")
    return canonicalize(left, left_id, right, right_id)


def plan_import(
    incoming: dict[str, list[Record]],
    existing: dict[str, list[Record]],
    *,
    same_account: bool,
) -> Plan:
    """Compare a whole export file with a whole account (empty to load it all)."""
    matches: dict[str, list[Match]] = {
        resource: match_records(
            resource,
            incoming[resource],
            existing[resource],
            same_account=same_account,
        )
        for resource in SPECS
        if resource != "communications"
    }

    # A communication belongs to its contact: only those of a contact that is
    # already here can be here too.
    comms = [Match("new")] * len(incoming["communications"])
    for contact, match in zip(incoming["contacts"], matches["contacts"], strict=True):
        if match.outcome != "identical":
            continue
        rows = [
            i
            for i, c in enumerate(incoming["communications"])
            if c.get("contact_id") == contact["id"]
        ]
        found = match_records(
            "communications",
            [incoming["communications"][i] for i in rows],
            [
                c
                for c in existing["communications"]
                if c["contact_id"] == match.existing_id
            ],
            same_account=same_account,
        )
        for i, m in zip(rows, found, strict=True):
            comms[i] = m
    matches["communications"] = comms

    # File id → existing id, for every linkable record in the file.
    ids: dict[tuple[str, int], int | None] = {}
    for resource, found in matches.items():
        link_type = SPECS[resource].link_type
        if link_type is None:
            continue
        for record, m in zip(incoming[resource], found, strict=True):
            here = m.existing_id if m.outcome == "identical" else None
            ids[link_type, record["id"]] = here

    have = {_link_key(link) for link in existing["links"]}
    links: list[tuple[LinkKey, bool]] = []
    for key in sorted({_link_key(link) for link in incoming["links"]}):
        left, right = key[:2], key[2:]
        if left == right or left not in ids or right not in ids:
            continue
        left_id, right_id = ids[left], ids[right]
        exists = (
            left_id is not None
            and right_id is not None
            and canonicalize(left[0], left_id, right[0], right_id) in have
        )
        links.append((key, exists))
    return Plan(matches, links)
