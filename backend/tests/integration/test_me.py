"""GET /api/me and the MCP connect stamp."""

from typing import Any
from unittest.mock import MagicMock

import pytest

from pktx.database import mark_mcp_connected, upsert_user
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
    assert bob.json() == {"id": "user_bob", "mcp_connected_at": None}


def test_missing_user_row_is_not_connected(db_conn: Any) -> None:
    app = build_full_app(db_conn)
    resp = user_client(app, "user_nobody").get("/api/me")
    assert resp.status_code == 200
    assert resp.json() == {"id": "user_nobody", "mcp_connected_at": None}


@pytest.mark.asyncio
async def test_stdio_stamps_only_on_success(monkeypatch: pytest.MonkeyPatch) -> None:
    conn = MagicMock()
    mw: Any = DBSessionToolMiddleware(user_id="stdio_user", conn=conn)
    mark = MagicMock(return_value=1)
    monkeypatch.setattr("pktx.server.mark_mcp_connected", mark)

    async def ok(ctx: Any) -> str:
        return "ok"

    assert await mw.on_call_tool(MagicMock(), ok) == "ok"
    mark.assert_called_once_with(conn, "stdio_user")

    async def bad(ctx: Any) -> str:
        raise RuntimeError("nope")

    with pytest.raises(RuntimeError, match="nope"):
        await mw.on_call_tool(MagicMock(), bad)
    mark.assert_called_once()
