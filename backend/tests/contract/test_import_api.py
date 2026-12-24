"""Contract tests for POST /api/import and /api/import/preview."""

import copy
import json
from typing import Any

import pytest
from starlette.testclient import TestClient

from pktx.migrations import MIN_IMPORT_SCHEMA_VERSION, SCHEMA_VERSION
from tests.conftest import ALICE, BOB, snapshot_user_rows
from tests.helpers import build_full_app, user_client

RESOURCES = (
    "resumes",
    "applications",
    "accomplishments",
    "notes",
    "contacts",
    "communications",
    "links",
)
_VOLATILE = {"id", "user_id", "created_at", "updated_at", "links", "contact_id"}
_VOLATILE |= {"contact_ref_id", "exported_at"}


@pytest.fixture
def clients(two_users: dict[str, Any]) -> tuple[TestClient, TestClient]:
    app = build_full_app(two_users["conn"])
    return user_client(app, ALICE), user_client(app, BOB)


@pytest.fixture
def alice(clients: tuple[TestClient, TestClient]) -> TestClient:
    return clients[0]


@pytest.fixture
def bob(clients: tuple[TestClient, TestClient]) -> TestClient:
    return clients[1]


def _export(client: TestClient) -> dict[str, Any]:
    return client.get("/api/export").json()


def _import(client: TestClient, data: Any, mode: str = "merge") -> dict[str, Any]:
    resp = client.post(f"/api/import?mode={mode}", json=data)
    assert resp.status_code == 200, resp.text
    return resp.json()


def _contents(export: dict[str, Any]) -> dict[str, Any]:
    """An export without ids and dates: comparable between accounts."""
    out: dict[str, Any] = {}
    for resource in RESOURCES[:-1]:
        rows = [
            {k: v for k, v in row.items() if k not in _VOLATILE}
            for row in export[resource]
        ]
        out[resource] = sorted(json.dumps(r, sort_keys=True) for r in rows)
    out["links"] = sorted(
        f"{link['left_type']}-{link['right_type']}" for link in export["links"]
    )
    return out


def _dump(conn: Any, user_id: str) -> str:
    return json.dumps(snapshot_user_rows(conn, user_id), default=str)


class TestMerge:
    def test_restores_into_an_empty_account(
        self, alice: TestClient, bob: TestClient
    ) -> None:
        data = _export(alice)

        result = _import(bob, data)

        assert _contents(_export(bob)) == _contents(data)
        assert result["mode"] == "merge"
        assert result["added"] == {r: len(data[r]) for r in RESOURCES}
        assert set(result["skipped"].values()) == {0}
        default = bob.get(f"/api/resumes/{result['default_resume_id']}").json()
        assert default["label"] == next(
            r["label"] for r in data["resumes"] if r["is_default"]
        )

    @pytest.mark.parametrize("own", [True, False])
    def test_same_file_again_changes_nothing(
        self, alice: TestClient, bob: TestClient, two_users: dict[str, Any], own: bool
    ) -> None:
        data = _export(alice)
        target, user = (alice, ALICE) if own else (bob, BOB)
        if not own:
            _import(bob, data)
        before = _dump(two_users["conn"], user)

        result = _import(target, data)

        assert set(result["added"].values()) == {0}
        assert result["skipped"] == {r: len(data[r]) for r in RESOURCES}
        assert _dump(two_users["conn"], user) == before

    def test_edited_entry_is_kept_and_the_old_version_added_once(
        self, alice: TestClient, two_users: dict[str, Any]
    ) -> None:
        data = _export(alice)
        note, contact = two_users["note_id"], two_users["contact_id"]
        alice.patch(f"/api/notes/{note}", json={"content": "newer"})
        alice.patch(f"/api/contacts/{contact}", json={"phone": "555"})

        preview = alice.post("/api/import/preview", json=data).json()["merge"]
        assert preview["notes"] == {"new": 0, "identical": 0, "different": 1}
        assert preview["contacts"]["different"] == 1
        result = _import(alice, data)

        assert result["added"]["notes"] == result["added"]["contacts"] == 1
        assert result["added"]["communications"] == 1
        assert alice.get(f"/api/notes/{note}").json()["content"] == "newer"
        assert len(alice.get("/api/notes").json()) == 2
        # The second copies are complete, so the file is now fully here.
        assert set(_import(alice, data)["added"].values()) == {0}

    def test_deleted_entry_comes_back_linked_to_the_existing_one(
        self, alice: TestClient, two_users: dict[str, Any]
    ) -> None:
        data = _export(alice)
        alice.delete(f"/api/notes/{two_users['note_id']}")

        result = _import(alice, data)

        assert result["added"] == {
            **dict.fromkeys(RESOURCES, 0),
            "notes": 1,
            "links": 1,
        }
        contact = alice.get(f"/api/contacts/{two_users['contact_id']}").json()
        assert len(contact["links"]["note"]) == 1

    def test_existing_default_stays(self, alice: TestClient, bob: TestClient) -> None:
        mine = bob.post("/api/resumes", json={"label": "Mine", "data": {}}).json()

        assert _import(bob, _export(alice))["default_resume_id"] == mine["id"]

    def test_no_default_in_the_file_makes_the_first_the_default(
        self, alice: TestClient, bob: TestClient
    ) -> None:
        data = _export(alice)
        for resume in data["resumes"]:
            resume["is_default"] = False

        assert _import(bob, data)["default_resume_id"] is not None


class TestOverwrite:
    def test_replaces_only_the_callers_data(
        self, alice: TestClient, bob: TestClient, two_users: dict[str, Any]
    ) -> None:
        conn = two_users["conn"]
        data = _export(alice)
        bob.post("/api/resumes", json={"label": "Bob's", "data": {}})
        bob.post("/api/notes", json={"title": "Bob's"})
        conn.execute(
            "INSERT INTO mcp_connections (user_id, client_name) VALUES (%s, 'Cursor')",
            (BOB,),
        )
        before = _dump(conn, ALICE)

        result = _import(bob, data, "overwrite")

        assert _contents(_export(bob)) == _contents(data)
        assert result["deleted"]["notes"] == result["deleted"]["resumes"] == 1
        assert result["added"] == {r: len(data[r]) for r in RESOURCES}
        assert _dump(conn, ALICE) == before
        assert [c["name"] for c in bob.get("/api/me").json()["connections"]] == [
            "Cursor"
        ]

    def test_own_backup_over_newer_data(self, alice: TestClient) -> None:
        data = _export(alice)
        alice.post("/api/notes", json={"title": "Later"})

        result = _import(alice, data, "overwrite")

        assert _contents(_export(alice)) == _contents(data)
        assert result["deleted"]["communications"] == 1
        assert result["deleted"]["links"] == 2


class TestPreview:
    def test_counts_and_writes_nothing(
        self, alice: TestClient, bob: TestClient, two_users: dict[str, Any]
    ) -> None:
        data = _export(alice)
        before = _dump(two_users["conn"], BOB)

        body = bob.post("/api/import/preview", json=data).json()

        assert body["current"] == dict.fromkeys(RESOURCES, 0)
        assert body["merge"]["resumes"] == {"new": 2, "identical": 0, "different": 0}
        assert _dump(two_users["conn"], BOB) == before


def _set(path: str, value: Any) -> Any:
    """A change to an export: ``notes.0.title`` = value."""

    def apply(data: dict[str, Any]) -> None:
        *parents, last = path.split(".")
        node: Any = data
        for part in parents:
            node = node[int(part)] if isinstance(node, list) else node[part]
        node[int(last) if isinstance(node, list) else last] = value

    return apply


BAD_SHAPES = [
    (_set("schema_version", SCHEMA_VERSION + 1), "newer pktx"),
    (_set("schema_version", MIN_IMPORT_SCHEMA_VERSION - 1), "too old"),
    (_set("schema_version", None), "not a pktx export"),
    (_set("notes", None), "no notes list"),
    (_set("notes.0", "x"), "Note 1 in the file: must be an object"),
    (_set("notes.0.id", "1"), "Note 1 in the file: id must be a number"),
    (_set("notes.0.content", {"a": 1}), "Note 1 in the file: content must be text"),
    (_set("notes.0.content", "a\x00"), "Note 1 in the file: contains a character"),
    (_set("notes.0.tags", "abc"), "Note 1 in the file: tags must be"),
    (_set("resumes.1.data", {"work": "x"}), "Resume 2 in the file"),
    (_set("communications.0.contact_id", 0), "its contact is not in the file"),
    (_set("links.0.left_type", "user"), "Unknown resource type"),
]
# Only found while writing, after the old data is deleted in overwrite mode.
BAD_VALUES = [
    (_set("contacts.0.linkedin_url", "javascript:alert(1)"), "Contact 1 in the file"),
    (_set("communications.0.type", "pigeon"), "Communication 1 in the file"),
    (_set("applications.0.status", "Nope"), "Application 1 in the file"),
]


class TestRejected:
    @pytest.mark.parametrize("mode", ["merge", "overwrite"])
    @pytest.mark.parametrize(("change", "message"), BAD_SHAPES + BAD_VALUES)
    def test_bad_file_changes_nothing(
        self,
        alice: TestClient,
        two_users: dict[str, Any],
        change: Any,
        message: str,
        mode: str,
    ) -> None:
        data = _export(alice)
        change(data)
        before = _dump(two_users["conn"], ALICE)

        resp = alice.post(f"/api/import?mode={mode}", json=data)

        assert resp.status_code == 422, resp.text
        assert message in resp.json()["detail"]
        assert _dump(two_users["conn"], ALICE) == before

    @pytest.mark.parametrize(("change", "message"), BAD_SHAPES)
    def test_preview_rejects_the_same_shapes(
        self, alice: TestClient, change: Any, message: str
    ) -> None:
        data = _export(alice)
        change(data)

        resp = alice.post("/api/import/preview", json=data)

        assert resp.status_code == 422
        assert message in resp.json()["detail"]

    @pytest.mark.parametrize("mode", ["merge", "overwrite"])
    def test_empty_export_never_wipes(
        self, alice: TestClient, bob: TestClient, two_users: dict[str, Any], mode: str
    ) -> None:
        before = _dump(two_users["conn"], ALICE)

        resp = alice.post(f"/api/import?mode={mode}", json=_export(bob))

        assert resp.status_code == 422
        assert "empty" in resp.json()["detail"]
        assert _dump(two_users["conn"], ALICE) == before

    @pytest.mark.parametrize("query", ["", "?mode=add"])
    def test_mode_is_required(self, alice: TestClient, query: str) -> None:
        resp = alice.post(f"/api/import{query}", json=_export(alice))
        assert resp.status_code == 422

    def test_duplicate_id(self, alice: TestClient, bob: TestClient) -> None:
        data = _export(alice)
        data["notes"].append(copy.deepcopy(data["notes"][0]))

        resp = bob.post("/api/import?mode=merge", json=data)

        assert resp.status_code == 422
        assert "used twice" in resp.json()["detail"]


class TestIsolation:
    @pytest.mark.parametrize("mode", ["merge", "overwrite"])
    @pytest.mark.parametrize("claimed", [ALICE, BOB])
    def test_file_with_another_users_ids(
        self,
        alice: TestClient,
        bob: TestClient,
        two_users: dict[str, Any],
        mode: str,
        claimed: str,
    ) -> None:
        """Ids and user ids in the file never reach a row of their real owner."""
        conn = two_users["conn"]
        data = _export(alice)
        data["user_id"] = claimed
        for note in data["notes"]:
            note["content"] = "changed by bob"
        before = _dump(conn, ALICE)

        preview = bob.post("/api/import/preview", json=data).json()
        _import(bob, data, mode)

        assert set(preview["current"].values()) == {0}
        assert all(c["identical"] == 0 for c in preview["merge"].values())
        assert _dump(conn, ALICE) == before
        assert len(bob.get("/api/notes").json()) == 1
