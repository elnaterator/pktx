# Backend

Python 3.11+ package `backend/src/pktx/`: FastAPI REST (`/api`) + FastMCP server (`/mcp`, streamable-http; also stdio) + static SPA. PostgreSQL 16 via psycopg + pool.

## Layers

- `api/routes.py` (REST) and `tools/*_tools.py` (MCP) are thin. Business logic in `*_service.py`, one per resource, shared by both — never duplicate.
- `database.py` = SQL. `migrations.py` = schema versions (`schema_version` table).
- `models.py` = Pydantic models (non-resume). Resume: [resume.md](resume.md).
- `validation.py` = shared input checks.

## Data access rules (027)

- **Per-request connection.** Services built once with `db.RequestConnection`; it lazily checks out a pooled connection per HTTP request (`DBSessionMiddleware`) or per stdio tool call. One transaction per scope: commit on success, rollback on exception / 5xx / MCP tool error. Never hold raw connection globally.
- **Fail-closed user scoping.** Every `database.py` function + service method takes required `user_id: str`. Ownership in SQL (`WHERE id = %s AND user_id = %s`). Miss = 404, never 403 (no existence oracle). No-auth test mode runs as `"legacy"`.
- `tests/integration/test_route_scoping.py` calls every route as another user, fails on unknown routes — register new routes there.
- **Validate at service boundary** with `pktx.validation`: `normalize_tags`, `validate_http_url` (http(s) only, bare host → `https://`), `check_len`.
- Multi-step writes: `conn.transaction()`, never manual `SAVEPOINT`.

## Migrations: expand → contract

Previous release must keep working on new schema (dev runs ahead of prod; rollback runs old code on migrated schema). Add nullable columns/tables + backfill first; drop/rename only in a later release. Details: [deployment.md](deployment.md#database-migrations-expand--contract).

## MCP tools (035)

- Each tool: `@raises_tool_error` (`tools/errors.py`) under `@mcp.tool()`. Service `ValueError` → `ToolError` (`isError`, rollback).
- Never return `"Error: ..."` string — that commits.
- Create/update return object; delete returns `{id, <name>}`; link/unlink echo link. Link types = `Literal` enum.
- Test via `tests/mcp_client.Mcp` (in-memory). `tests/contract/test_mcp_tools.py` covers every non-resume tool.

Auth: [mcp-auth.md](mcp-auth.md).

## Tests

pytest, real PostgreSQL via testcontainers (Docker required), xdist in CI (one container per worker).

- `tests/unit/` — service + model logic
- `tests/contract/` — REST + MCP contracts
- `tests/integration/` — cross-interface, static serving, route scoping
