"""GET /api/me and the MCP connect stamp."""

from typing import Any
from unittest.mock import MagicMock

import pytest

from pktx.database import (
    list_mcp_clients,
    mark_mcp_connected,
    record_mcp_client,
    upsert_user,
)
from pktx.server import DBSessionToolMiddleware
from tests.helpers import build_full_app, user_client


def test_stamp_once_and_upsert_leaves_it(db_conn: Any) -> None:
    upsert_user(db_conn, "user_ada", "ada@test.com", "Ada")
    assert mark_mcp_connected(db_conn, "user_ada") == 1
    assert mark_mcp_connected(db_conn, "user_ada") == 0

    row = db_conn.execute(
        "SELECT email, display_name, mcp_connected_at FROM users WHERE id = %s",
        ("user_ada",),
    ).fetchone()
    stamped = row["mcp_connected_at"]
    assert stamped is not None
    assert row["email"] == "ada@test.com"
    assert row["display_name"] == "Ada"

    upsert_user(db_conn, "user_ada", "ada2@test.com", "Ada Lovelace")
    again = db_conn.execute(
        "SELECT email, display_name, mcp_connected_at FROM users WHERE id = %s",
        ("user_ada",),
    ).fetchone()
    assert again["mcp_connected_at"] == stamped
    assert again["email"] == "ada2@test.com"
    assert again["display_name"] == "Ada Lovelace"

    other = db_conn.execute(
        "SELECT mcp_connected_at FROM users WHERE id = 'legacy'"
    ).fetchone()
    assert other["mcp_connected_at"] is None


def test_me_is_the_caller_only(db_conn: Any) -> None:
    upsert_user(db_conn, "user_ada", "ada@test.com", "Ada")
    upsert_user(db_conn, "user_bob", "bob@test.com", "Bob")
    mark_mcp_connected(db_conn, "user_ada")
    app = build_full_app(db_conn)

    ada = user_client(app, "user_ada").get("/api/me", params={"user_id": "user_bob"})
    assert ada.status_code == 200
    body = ada.json()
    assert body["id"] == "user_ada"
    assert body["mcp_connected_at"] is not None
    assert "bob@test.com" not in ada.text

    bob = user_client(app, "user_bob").get("/api/me")
    assert bob.status_code == 200
    assert bob.json() == {
        "id": "user_bob",
        "mcp_connected_at": None,
        "setup_started_at": None,
        "connections": [],
    }


def test_missing_user_row_is_not_connected(db_conn: Any) -> None:
    app = build_full_app(db_conn)
    resp = user_client(app, "user_nobody").get("/api/me")
    assert resp.status_code == 200
    assert resp.json() == {
        "id": "user_nobody",
        "mcp_connected_at": None,
        "setup_started_at": None,
        "connections": [],
    }


@pytest.mark.asyncio
async def test_stdio_stamps_only_on_success(monkeypatch: pytest.MonkeyPatch) -> None:
    conn = MagicMock()
    mw: Any = DBSessionToolMiddleware(user_id="stdio_user", conn=conn)
    mark = MagicMock(return_value=1)
    monkeypatch.setattr("pktx.user_service.mark_mcp_connected", mark)

    async def ok(ctx: Any) -> str:
        return "ok"

    record = MagicMock()
    monkeypatch.setattr("pktx.user_service.record_mcp_client", record)
    assert await mw.on_call_tool(MagicMock(), ok) == "ok"
    mark.assert_called_once_with(conn, "stdio_user")
    record.assert_called_once_with(conn, "stdio_user", "MCP client")

    async def bad(ctx: Any) -> str:
        raise RuntimeError("nope")

    with pytest.raises(RuntimeError, match="nope"):
        await mw.on_call_tool(MagicMock(), bad)
    mark.assert_called_once()
    record.assert_called_once()


def test_connections_list_each_app_once_for_the_caller(db_conn: Any) -> None:
    upsert_user(db_conn, "user_ada", "ada@test.com", "Ada")
    upsert_user(db_conn, "user_bob", "bob@test.com", "Bob")
    record_mcp_client(db_conn, "user_ada", "Claude")
    record_mcp_client(db_conn, "user_ada", "Cursor")
    record_mcp_client(db_conn, "user_ada", "Claude")
    record_mcp_client(db_conn, "user_bob", "ChatGPT")

    ada = list_mcp_clients(db_conn, "user_ada")
    assert [c["name"] for c in ada] == ["Claude", "Cursor"]
    assert all(c["connected_at"] is not None for c in ada)

    app = build_full_app(db_conn)
    body = user_client(app, "user_ada").get("/api/me").json()
    assert [c["name"] for c in body["connections"]] == ["Claude", "Cursor"]
    assert set(body["connections"][0]) == {"name", "connected_at", "last_used_at"}
    assert "ChatGPT" not in user_client(app, "user_ada").get("/api/me").text


def test_last_used_moves_at_most_hourly(db_conn: Any) -> None:
    upsert_user(db_conn, "user_ada", "ada@test.com", "Ada")
    record_mcp_client(db_conn, "user_ada", "Claude")
    db_conn.execute(
        "UPDATE mcp_connections SET connected_at = connected_at - INTERVAL '2 days', "
        "last_used_at = last_used_at - INTERVAL '2 days'"
    )
    before = list_mcp_clients(db_conn, "user_ada")[0]
    record_mcp_client(db_conn, "user_ada", "Claude")
    after = list_mcp_clients(db_conn, "user_ada")[0]
    assert after["connected_at"] == before["connected_at"]
    assert after["last_used_at"] > before["last_used_at"]

    record_mcp_client(db_conn, "user_ada", "Claude")
    assert (
        list_mcp_clients(db_conn, "user_ada")[0]["last_used_at"]
        == after["last_used_at"]
    )


def test_reset_setup_clears_stamp_for_the_caller_only(db_conn: Any) -> None:
    upsert_user(db_conn, "user_ada", "ada@test.com", "Ada")
    upsert_user(db_conn, "user_bob", "bob@test.com", "Bob")
    mark_mcp_connected(db_conn, "user_ada")
    mark_mcp_connected(db_conn, "user_bob")
    record_mcp_client(db_conn, "user_ada", "Claude")
    app = build_full_app(db_conn)

    resp = user_client(app, "user_ada").post("/api/me/setup/reset")
    assert resp.status_code == 200
    body = resp.json()
    assert body["mcp_connected_at"] is None
    assert body["setup_started_at"] is not None
    # Connections and profile stay; only the checklist restarts.
    assert [c["name"] for c in body["connections"]] == ["Claude"]
    row = db_conn.execute(
        "SELECT email, display_name FROM users WHERE id = 'user_ada'"
    ).fetchone()
    assert row["email"] == "ada@test.com"
    assert row["display_name"] == "Ada"

    bob = user_client(app, "user_bob").get("/api/me").json()
    assert bob["mcp_connected_at"] is not None
    assert bob["setup_started_at"] is None

    # The next successful tool call stamps again.
    assert mark_mcp_connected(db_conn, "user_ada") == 1


def test_reset_setup_creates_a_missing_row(db_conn: Any) -> None:
    app = build_full_app(db_conn)
    body = user_client(app, "user_new").post("/api/me/setup/reset").json()
    assert body["id"] == "user_new"
    assert body["setup_started_at"] is not None
