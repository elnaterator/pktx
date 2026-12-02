"""Error tracking, tracing and logs via Sentry (project ``pktx-server``).

Off unless ``SENTRY_DSN`` is set: no DSN, no ``sentry_sdk`` import, no network.
Local runs, tests and self-hosting therefore behave exactly as before.

Privacy: pktx stores resumes, notes and contacts, so nothing a user wrote may
leave the server. SDK 3.x collects request bodies, stack-frame locals, headers,
cookies, query strings and MCP tool arguments by default; ``DATA_COLLECTION``
turns all of that off and ``_before_send`` drops whatever an integration still
attaches. The only identity sent is the Clerk ``sub`` (``set_user``).

Expected failures are not errors: service ``ValueError`` (400/404), MCP
``ToolError`` (``isError`` answers) and ``HTTPException`` below 500 are dropped.
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from pktx.config import resolve_app_version, resolve_environment, resolve_sentry_dsn

if TYPE_CHECKING:
    from sentry_sdk.types import DataCollectionUserOptions, Event, Hint, Log

logger = logging.getLogger("pktx")

# Request headers worth keeping on an event; every other value is filtered.
_HEADER_ALLOWLIST = ["content-type", "content-length", "user-agent", "accept", "mcp-"]

DATA_COLLECTION: DataCollectionUserOptions = {
    "user_info": False,
    "cookies": {"mode": "off"},
    "http_headers": {"request": {"mode": "allowlist", "terms": _HEADER_ALLOWLIST}},
    "http_bodies": [],
    "url_query_params": {"mode": "off"},
    "gen_ai": {"inputs": False, "outputs": False},
    "mcp": {"inputs": False, "outputs": False},
    "database_query_data": False,
    "stack_frame_variables": False,
}

# Request keys an integration may attach that can carry user content.
_REQUEST_DROP = ("data", "cookies", "query_string", "env")

_enabled = False


def is_enabled() -> bool:
    return _enabled


def traces_sample_rate(environment: str) -> float:
    """Every trace locally (so a test trace shows up), 10% when deployed."""
    return 1.0 if environment == "local" else 0.1


def init_monitoring(transport: Any = None) -> bool:
    """Start Sentry when ``SENTRY_DSN`` is set. Returns whether it is on.

    ``transport`` is for tests (capture envelopes instead of sending them).
    """
    global _enabled
    dsn = resolve_sentry_dsn()
    if not dsn:
        return False

    import sentry_sdk  # noqa: PLC0415 — only deployments with a DSN pay the import
    from sentry_sdk.integrations.logging import (  # noqa: PLC0415
        LoggingIntegration,
        ignore_logger,
    )

    # Access lines carry the full path + query string and the client IP.
    ignore_logger("uvicorn.access")
    environment = resolve_environment()
    sentry_sdk.init(
        dsn=dsn,
        release=resolve_app_version(),
        environment=environment,
        data_collection=DATA_COLLECTION,
        traces_sample_rate=traces_sample_rate(environment),
        before_send=_before_send,
        before_send_log=_before_send_log,
        integrations=[
            LoggingIntegration(level=logging.INFO, event_level=logging.ERROR)
        ],
        **({"transport": transport} if transport is not None else {}),
    )
    _enabled = True
    logger.info("Sentry error tracking enabled (environment=%s)", environment)
    return True


def set_user(user_id: str | None) -> None:
    """Tag events in the current request scope with the Clerk ``sub`` only."""
    if not _enabled:
        return
    import sentry_sdk  # noqa: PLC0415

    sentry_sdk.set_user({"id": user_id} if user_id else None)


def capture_exception(exc: BaseException) -> None:
    """Report an exception that a framework would otherwise swallow."""
    if not _enabled:
        return
    import sentry_sdk  # noqa: PLC0415

    sentry_sdk.capture_exception(exc)


def is_expected_error(exc: BaseException) -> bool:
    """Errors that are answers, not bugs: never reported."""
    from fastapi import HTTPException  # noqa: PLC0415
    from fastmcp.exceptions import ToolError  # noqa: PLC0415

    if isinstance(exc, ToolError | ValueError):
        return True
    return isinstance(exc, HTTPException) and exc.status_code < 500


def _before_send(event: Event, hint: Hint) -> Event | None:
    exc_info = hint.get("exc_info")
    if exc_info and is_expected_error(exc_info[1]):
        return None
    request = event.get("request")
    if isinstance(request, dict):
        for key in _REQUEST_DROP:
            request.pop(key, None)
    # Keep only the Clerk sub set by set_user; never IPs, emails or names.
    user = event.pop("user", None)
    if isinstance(user, dict) and user.get("id"):
        event["user"] = {"id": str(user["id"])}
    return event


def _before_send_log(log: Log, hint: Hint) -> Log | None:
    # Third-party DEBUG/INFO chatter (httpx, uvicorn access lines with paths)
    # is noise; keep pktx's own records and anything WARNING and up.
    attrs = log.get("attributes") or {}
    name = str(attrs.get("logger.name", ""))
    if (
        name == "pktx"
        or name.startswith("pktx.")
        or log.get("severity_number", 0) >= 13
    ):
        return log
    return None
