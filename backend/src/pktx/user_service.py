"""UserService: the signed-in caller's own profile fields."""

from typing import Any

from pktx.database import (
    list_mcp_clients,
    load_user,
    mark_mcp_connected,
    record_mcp_client,
    reset_setup,
)
from pktx.db import DBConnection


class UserService:
    """The caller's setup state: connect stamp, assistant apps, checklist clock."""

    def __init__(self, conn: DBConnection) -> None:
        self._conn = conn

    def get_me(self, user_id: str) -> dict[str, Any]:
        """``{id, mcp_connected_at, setup_started_at, connections}`` for this user only.

        ``connections`` lists the assistant apps that have made a successful
        tool call (name, first and last use). A missing row (authenticated,
        not upserted yet) still returns the caller's id, a null stamp and no
        connections. It does not insert.
        """
        row = load_user(self._conn, user_id)
        if row is None:
            return {
                "id": user_id,
                "mcp_connected_at": None,
                "setup_started_at": None,
                "connections": [],
            }
        return {**row, "connections": list_mcp_clients(self._conn, user_id)}

    def record_tool_call(self, user_id: str, client_name: str) -> None:
        """A tool call succeeded: stamp the first connection, note the client app.

        Runs in the tool's own transaction, after the tool returned. Two
        separate writes: the stamp never touches email/display_name.
        """
        mark_mcp_connected(self._conn, user_id)
        record_mcp_client(self._conn, user_id, client_name)

    def reset_setup(self, user_id: str) -> dict[str, Any]:
        """Restart the home setup checklist; returns the refreshed caller."""
        reset_setup(self._conn, user_id)
        return self.get_me(user_id)
