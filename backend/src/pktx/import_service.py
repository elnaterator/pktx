"""Restore a ``GET /api/export`` file into the caller's account.

Two modes: ``merge`` adds what is missing and never touches an existing row,
``overwrite`` deletes the caller's career data first. Rows are written through
the resource services, so an import obeys the same validation as any create.
"""

from typing import Any, Literal

from fastapi.encoders import jsonable_encoder

from pktx.accomplishment_service import AccomplishmentService
from pktx.application_service import ApplicationService
from pktx.communication_service import ContactCommunicationService
from pktx.contact_service import ContactService
from pktx.database import delete_user_resources, lock_user
from pktx.db import DBConnection
from pktx.export_service import ExportService
from pktx.import_matching import SPECS, Plan, Record, plan_import
from pktx.json_resume import Resume, validate
from pktx.link_service import LinkService
from pktx.migrations import MIN_IMPORT_SCHEMA_VERSION, SCHEMA_VERSION
from pktx.note_service import NoteService
from pktx.resume_service import ResumeService

ImportMode = Literal["merge", "overwrite"]
Records = dict[str, list[Record]]

_RESOURCES = (*SPECS, "links")
_SINGULAR = {
    "resumes": "Resume",
    "applications": "Application",
    "accomplishments": "Accomplishment",
    "notes": "Note",
    "contacts": "Contact",
    "communications": "Communication",
    "links": "Link",
}


def _where(resource: str, index: int) -> str:
    return f"{_SINGULAR[resource]} {index + 1} in the file"


def _is_id(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _check_version(version: Any) -> None:
    if not _is_id(version):
        raise ValueError("This file is not a pktx export")
    if version > SCHEMA_VERSION:
        raise ValueError(
            f"This export is from a newer pktx (version {version}); "
            f"this server reads up to version {SCHEMA_VERSION}"
        )
    if version < MIN_IMPORT_SCHEMA_VERSION:
        raise ValueError(
            f"This export is too old (version {version}); "
            f"this server reads version {MIN_IMPORT_SCHEMA_VERSION} or later"
        )


def _check_record(resource: str, record: Any) -> None:
    """Reject what the services and the driver would choke on, not just refuse."""
    if not isinstance(record, dict):
        raise ValueError("must be an object")
    if resource == "links":
        return
    if resource != "communications" and not _is_id(record.get("id")):
        raise ValueError("id must be a number")
    for name in SPECS[resource].fields:
        value = record.get(name)
        if value is not None and not isinstance(value, str):
            raise ValueError(f"{name} must be text")
    tags = record.get("tags")
    if tags is not None and not (
        isinstance(tags, list) and all(isinstance(t, str) for t in tags)
    ):
        raise ValueError("tags must be a list of strings")
    if _has_nul(record):
        raise ValueError("contains a character that cannot be stored (NUL)")
    if resource == "resumes":
        if not isinstance(record.get("data"), dict):
            raise ValueError("data must be an object")
        validate(Resume, record["data"])


def _has_nul(value: Any) -> bool:
    if isinstance(value, str):
        return "\x00" in value
    if isinstance(value, dict):
        return any(_has_nul(v) for v in (*value.keys(), *value.values()))
    return isinstance(value, list) and any(_has_nul(v) for v in value)


def _parse(payload: dict[str, Any]) -> Records:
    """Check the file's version and shape; returns its records per resource."""
    _check_version(payload.get("schema_version"))
    records: Records = {}
    for resource in _RESOURCES:
        items = payload.get(resource)
        if not isinstance(items, list):
            raise ValueError(f"This file is not a pktx export: no {resource} list")
        seen: set[int] = set()
        for i, item in enumerate(items):
            try:
                _check_record(resource, item)
                if SPECS.get(resource) and SPECS[resource].link_type:
                    if item["id"] in seen:
                        raise ValueError(f"id {item['id']} is used twice")
                    seen.add(item["id"])
            except ValueError as e:
                raise ValueError(f"{_where(resource, i)}: {e}") from e
        records[resource] = items
    if not any(records[r] for r in SPECS):
        raise ValueError("This export is empty, so there is nothing to import")
    contact_ids = {c["id"] for c in records["contacts"]}
    for i, comm in enumerate(records["communications"]):
        if not _is_id(comm.get("contact_id")) or comm["contact_id"] not in contact_ids:
            raise ValueError(
                f"{_where('communications', i)}: its contact is not in the file"
            )
    return records


class ImportService:
    """Preview and apply an export file, scoped to one user."""

    def __init__(self, conn: DBConnection) -> None:
        self._conn = conn
        self._resumes = ResumeService(conn)
        self._apps = ApplicationService(conn)
        self._accs = AccomplishmentService(conn)
        self._notes = NoteService(conn)
        self._contacts = ContactService(conn)
        self._comms = ContactCommunicationService(conn)
        self._links = LinkService(conn)
        self._export = ExportService(
            self._resumes,
            self._apps,
            self._accs,
            self._notes,
            self._contacts,
            self._comms,
            self._links,
        )

    def _current(self, user_id: str) -> Records:
        """The account in export form, encoded like the file it is compared with."""
        data = jsonable_encoder(self._export.export_user_data(user_id))
        return {resource: data[resource] for resource in _RESOURCES}

    def preview(self, payload: dict[str, Any], *, user_id: str) -> dict[str, Any]:
        """Count what the account holds and what a merge would do. No writes."""
        records = _parse(payload)
        current = self._current(user_id)
        plan = plan_import(
            records, current, same_account=payload.get("user_id") == user_id
        )
        return {
            "current": {resource: len(rows) for resource, rows in current.items()},
            "merge": plan.summary(),
        }

    def import_user_data(
        self, payload: dict[str, Any], *, mode: ImportMode, user_id: str
    ) -> dict[str, Any]:
        """Apply the file in one transaction: any bad record undoes everything."""
        records = _parse(payload)
        # Locking first also opens the request's transaction: ``transaction()``
        # on an idle connection would COMMIT on its own.
        lock_user(self._conn, user_id)
        with self._conn.transaction():
            deleted = dict.fromkeys(_RESOURCES, 0)
            if mode == "overwrite":
                deleted |= delete_user_resources(self._conn, user_id)
            current = self._current(user_id)
            plan = plan_import(
                records, current, same_account=payload.get("user_id") == user_id
            )
            ids = self._write(records, plan, user_id)
            if not any(r["is_default"] for r in current["resumes"]):
                self._restore_default(records, ids, user_id)

        summary = plan.summary()
        return {
            "mode": mode,
            "added": {r: c["new"] + c["different"] for r, c in summary.items()},
            "skipped": {r: c["identical"] for r, c in summary.items()},
            "deleted": deleted,
            "default_resume_id": self._default_resume_id(user_id),
        }

    def _write(
        self, records: Records, plan: Plan, user_id: str
    ) -> dict[tuple[str, int], int]:
        """Create what is not here yet; returns (link type, file id) → row id."""
        ids: dict[tuple[str, int], int] = {}
        for resource, matches in plan.matches.items():
            rows = records[resource]
            # Id order, as ``match_records`` relies on.
            for i in sorted(range(len(rows)), key=lambda i: rows[i].get("id") or 0):
                match, row = matches[i], rows[i]
                if match.outcome == "identical" and match.existing_id is not None:
                    new_id = match.existing_id
                else:
                    try:
                        new_id = self._create(resource, row, ids, user_id)
                    except ValueError as e:
                        raise ValueError(f"{_where(resource, i)}: {e}") from e
                link_type = SPECS[resource].link_type
                if link_type is not None:
                    ids[link_type, row["id"]] = new_id

        for (left, left_id, right, right_id), exists in plan.links:
            if not exists:
                self._links.link(
                    left, ids[left, left_id], right, ids[right, right_id], user_id
                )
        return ids

    def _create(
        self,
        resource: str,
        row: Record,
        ids: dict[tuple[str, int], int],
        user_id: str,
    ) -> int:
        """Create one record from its allowlisted fields only."""
        names = (*SPECS[resource].fields, "tags")
        data = {k: row[k] for k in names if row.get(k) is not None}
        if resource == "resumes":
            created = self._resumes.create_resume(
                data.get("label", ""),
                user_id=user_id,
                tags=data.get("tags"),
                data=row["data"],
            )
        elif resource == "applications":
            created = self._apps.create_application(data, user_id=user_id)
        elif resource == "accomplishments":
            created = self._accs.create_accomplishment(data, user_id=user_id)
        elif resource == "notes":
            created = self._notes.create_note(data, user_id=user_id)
        elif resource == "contacts":
            created = self._contacts.create_contact(data, user_id=user_id)
        else:
            contact_id = ids["contact", row["contact_id"]]
            created = self._comms.add_for_contact(contact_id, data, user_id=user_id)
        return created["id"]

    def _restore_default(
        self, records: Records, ids: dict[tuple[str, int], int], user_id: str
    ) -> None:
        """Make the file's default resume the default of an account without one."""
        for row in records["resumes"]:
            if row.get("is_default") is True:
                self._resumes.update_resume(
                    ids["resume", row["id"]], user_id=user_id, is_default=True
                )
                return

    def _default_resume_id(self, user_id: str) -> int | None:
        resumes = self._resumes.list_resumes(user_id=user_id)
        return next((r["id"] for r in resumes if r["is_default"]), None)
