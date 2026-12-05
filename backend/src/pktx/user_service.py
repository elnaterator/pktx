"""UserService: the signed-in caller's own profile fields."""

from typing import Any

from pktx.database import load_user
from pktx.db import DBConnection


class UserService:
    """Read the caller. Writes to the connect stamp live next to the MCP tool."""

    def __init__(self, conn: DBConnection) -> None:
        self._conn = conn

    def get_me(self, user_id: str) -> dict[str, Any]:
        """``{id, mcp_connected_at}`` for this user only.

        A missing row (authenticated, not upserted yet) still returns the
        caller's id and a null stamp. It does not insert.
        """
        row = load_user(self._conn, user_id)
        if row is None:
            return {"id": user_id, "mcp_connected_at": None}
        return row
