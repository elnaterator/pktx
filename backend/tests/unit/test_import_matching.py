"""Unit tests for pairing export records with existing ones (no DB)."""

from typing import Any

import pytest

from pktx.import_matching import Match, match_records, plan_import


def _match(
    resource: str,
    incoming: list[dict[str, Any]],
    existing: list[dict[str, Any]],
    same_account: bool = False,
) -> list[Match]:
    return match_records(resource, incoming, existing, same_account=same_account)


def _outcomes(*args: Any, **kwargs: Any) -> list[str]:
    return [m.outcome for m in _match(*args, **kwargs)]


class TestIdentical:
    def test_ignores_empty_forms_spacing_and_tag_order(self) -> None:
        file = [{"id": 1, "title": " Note ", "content": None, "tags": ["B", "a"]}]
        here = [{"id": 9, "title": "Note", "content": "", "tags": ["a", "b"]}]
        assert _match("notes", file, here) == [Match("identical", 9)]

    def test_missing_status_equals_the_default(self) -> None:
        file = [{"id": 1, "company": "A", "position": "B"}]
        here = [{"id": 2, "company": "A", "position": "B", "status": "Interested"}]
        assert _outcomes("applications", file, here) == ["identical"]

    def test_url_without_scheme_equals_the_stored_form(self) -> None:
        file = [{"id": 1, "name": "J", "linkedin_url": "linkedin.com/in/j"}]
        here = [{"id": 2, "name": "J", "linkedin_url": "https://linkedin.com/in/j"}]
        assert _outcomes("contacts", file, here) == ["identical"]

    def test_resume_entry_ids_and_default_flag_do_not_count(self) -> None:
        def resume(rid: int, entry: str, default: bool) -> dict[str, Any]:
            data = {
                "basics": {"profiles": [{"id": entry, "network": "GitHub"}]},
                "work": [{"id": entry, "name": "Acme"}],
            }
            return {"id": rid, "label": "Main", "is_default": default, "data": data}

        assert _outcomes(
            "resumes", [resume(1, "a", True)], [resume(2, "b", False)]
        ) == ["identical"]


class TestDifferent:
    @pytest.mark.parametrize(
        ("resource", "file", "here"),
        [
            ("resumes", {"label": "MAIN", "data": {"basics": {"name": "x"}}}, {}),
            (
                "applications",
                {"company": "acme", "position": " Dev", "notes": "x"},
                {"company": "Acme", "position": "Dev"},
            ),
            (
                "applications",
                {"company": "A", "position": "B", "url": "https://x.co/1"},
                {"company": "C", "position": "D", "url": "https://x.co/1"},
            ),
            (
                "accomplishments",
                {"title": "Win", "accomplishment_date": "2026-01-01", "task": "x"},
                {"title": "win", "accomplishment_date": "2026-01-01"},
            ),
            ("notes", {"title": "N", "content": "x"}, {"title": "n", "content": "y"}),
            (
                "contacts",
                {"name": "Jo", "email": "J@x.co"},
                {"name": "Joan", "email": "j@x.co"},
            ),
            (
                "communications",
                {"date": "2026-01-01", "type": "email", "subject": "Hi", "body": "a"},
                {"date": "2026-01-01", "type": "email", "subject": "hi", "body": "b"},
            ),
        ],
    )
    def test_same_key(
        self, resource: str, file: dict[str, Any], here: dict[str, Any]
    ) -> None:
        if resource == "resumes":
            here = {"label": "main", "data": {}}
        assert _match(resource, [{"id": 1, **file}], [{"id": 5, **here}]) == [
            Match("different", 5)
        ]

    def test_same_id_and_creation_time_only_within_one_account(self) -> None:
        file = [{"id": 1, "title": "Old", "created_at": "t"}]
        here = [{"id": 1, "title": "Renamed", "created_at": "t"}]
        assert _outcomes("notes", file, here, same_account=True) == ["different"]
        assert _outcomes("notes", file, here) == ["new"]

    def test_same_id_with_another_creation_time_is_new(self) -> None:
        file = [{"id": 1, "title": "A", "created_at": "t1"}]
        here = [{"id": 1, "title": "B", "created_at": "t2"}]
        assert _outcomes("notes", file, here, same_account=True) == ["new"]

    def test_different_dates_are_different_wins(self) -> None:
        file = [{"id": 1, "title": "Win", "accomplishment_date": "2026-01-01"}]
        here = [{"id": 2, "title": "Win", "accomplishment_date": "2025-01-01"}]
        assert _outcomes("accomplishments", file, here) == ["new"]

    def test_empty_key_never_matches(self) -> None:
        assert _outcomes(
            "notes",
            [{"id": 1, "title": "", "content": "a"}],
            [{"id": 2, "title": "", "content": "b"}],
        ) == ["new"]


class TestPairing:
    def test_each_existing_record_is_used_once(self) -> None:
        file = [{"id": 1, "title": "N"}, {"id": 2, "title": "N"}]
        assert _outcomes("notes", file, [{"id": 5, "title": "N"}]) == [
            "identical",
            "new",
        ]

    def test_identical_wins_over_an_earlier_key_match(self) -> None:
        file = [{"id": 1, "title": "N", "content": "b"}, {"id": 2, "title": "N"}]
        here = [{"id": 5, "title": "N"}]
        assert _outcomes("notes", file, here) == ["new", "identical"]

    def test_twins_pair_in_id_order(self) -> None:
        file = [{"id": 2, "title": "N"}, {"id": 1, "title": "N"}]
        here = [{"id": 9, "title": "N"}, {"id": 8, "title": "N"}]
        assert [m.existing_id for m in _match("notes", file, here)] == [9, 8]


def _records(**kwargs: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    names = (
        "resumes applications accomplishments notes contacts communications links"
    ).split()
    return {name: kwargs.get(name, []) for name in names}


def _comm(contact_id: int) -> dict[str, Any]:
    return {"contact_id": contact_id, "id": 1, "body": "b", "date": "2026-01-01"}


class TestPlan:
    def test_communications_follow_their_contact(self) -> None:
        here = _records(
            contacts=[{"id": 9, "name": "J", "email": "j@x.co"}],
            communications=[_comm(9)],
        )
        same = _records(
            contacts=[{"id": 1, "name": "J", "email": "j@x.co"}],
            communications=[_comm(1)],
        )
        edited = _records(
            contacts=[{"id": 1, "name": "Jo", "email": "j@x.co"}],
            communications=[_comm(1)],
        )

        def comms(file: dict[str, Any]) -> list[str]:
            plan = plan_import(file, here, same_account=False)
            return [m.outcome for m in plan.matches["communications"]]

        assert comms(same) == ["identical"]
        # The contact is added as a second copy, so its history comes along.
        assert comms(edited) == ["new"]

    def test_links_are_compared_through_the_matched_ids(self) -> None:
        notes = [{"id": 1, "title": "A"}, {"id": 2, "title": "B"}]
        link = {"left_type": "note", "left_id": 1, "right_type": "note", "right_id": 2}
        here = _records(
            notes=[{"id": 11, "title": "A"}, {"id": 12, "title": "B"}],
            links=[{**link, "left_id": 11, "right_id": 12}],
        )
        plan = plan_import(
            _records(notes=notes, links=[link, {**link, "right_id": 99}]),
            here,
            same_account=False,
        )
        # The link to a note that is not in the file is dropped.
        assert plan.links == [(("note", 1, "note", 2), True)]
        assert plan.summary()["links"] == {"new": 0, "identical": 1, "different": 0}
