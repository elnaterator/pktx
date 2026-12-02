"""Sentry wiring: off without a DSN, and nothing a user wrote leaves the server."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from typing import Any

import pytest
import sentry_sdk
from fastapi import FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
from fastmcp.exceptions import ToolError
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport

from pktx import monitoring
from pktx.tools.errors import raises_tool_error

DSN = "https://public@o1.ingest.us.sentry.io/1"
SECRET_TEXT = "my private resume summary"


class CaptureTransport(Transport):
    def __init__(self, options: Any = None) -> None:
        super().__init__(options)
        self.envelopes: list[Envelope] = []

    def capture_envelope(self, envelope: Envelope) -> None:
        self.envelopes.append(envelope)

    @property
    def events(self) -> list[dict[str, Any]]:
        return [
            item.payload.json
            for env in self.envelopes
            for item in env.items
            if item.type == "event" and item.payload.json
        ]


@pytest.fixture(autouse=True)
def _reset_sentry() -> Iterator[None]:
    yield
    sentry_sdk.get_client().close()
    for scope in (
        sentry_sdk.get_global_scope(),
        sentry_sdk.get_isolation_scope(),
        sentry_sdk.get_current_scope(),
    ):
        scope.set_client(None)  # back to the no-op client
    monitoring._enabled = False  # noqa: SLF001


@pytest.fixture
def transport(monkeypatch: pytest.MonkeyPatch) -> CaptureTransport:
    monkeypatch.setenv("SENTRY_DSN", DSN)
    monkeypatch.setenv("PKTX_VERSION", "v2026.11.30")
    monkeypatch.setenv("PKTX_ENVIRONMENT", "dev")
    t = CaptureTransport()
    assert monitoring.init_monitoring(transport=t)
    return t


def _flush() -> None:
    sentry_sdk.flush()


def test_off_without_dsn(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    assert monitoring.init_monitoring() is False
    assert not monitoring.is_enabled()
    assert not sentry_sdk.get_client().is_active()
    monitoring.set_user("user_1")  # no-ops, no error
    monitoring.capture_exception(RuntimeError("x"))


def test_traces_sampled_fully_only_locally() -> None:
    assert monitoring.traces_sample_rate("local") == 1.0
    assert monitoring.traces_sample_rate("prod") == 0.1


def test_event_carries_release_environment_and_only_user_id(
    transport: CaptureTransport,
) -> None:
    sentry_sdk.set_user({"id": "user_1", "email": "a@b.c", "ip_address": "1.2.3.4"})
    monitoring.capture_exception(RuntimeError("boom"))
    _flush()
    (event,) = transport.events
    assert event["release"] == "v2026.11.30"
    assert event["environment"] == "dev"
    assert event["user"] == {"id": "user_1"}


@pytest.mark.parametrize(
    "exc",
    [ValueError("not found"), ToolError("bad input"), HTTPException(status_code=404)],
)
def test_expected_errors_not_reported(
    transport: CaptureTransport, exc: Exception
) -> None:
    sentry_sdk.capture_exception(exc)
    _flush()
    assert transport.events == []


def test_server_http_exception_reported(transport: CaptureTransport) -> None:
    sentry_sdk.capture_exception(HTTPException(status_code=503))
    _flush()
    assert len(transport.events) == 1


def _app() -> FastAPI:
    app = FastAPI()

    @app.post("/boom")
    async def boom(request: Request) -> None:
        await request.json()  # read the body, so an integration could attach it
        resume_text = SECRET_TEXT  # noqa: F841 — a local that must not be sent
        raise RuntimeError("route failed")

    return app


def test_rest_error_reported_without_user_content(transport: CaptureTransport) -> None:
    client = TestClient(_app(), raise_server_exceptions=False)
    response = client.post(
        "/boom?q=private-query",
        json={"summary": SECRET_TEXT},
        headers={"Authorization": "Bearer tok", "X-Forwarded-For": "1.2.3.4"},
        cookies={"__session": "s"},
    )
    assert response.status_code == 500
    _flush()
    (event,) = [e for e in transport.events if e.get("exception")]
    request = event.get("request", {})
    for key in ("data", "cookies", "query_string", "env"):
        assert key not in request
    headers = {k.lower(): v for k, v in request.get("headers", {}).items()}
    assert headers.get("authorization") in (None, "[Filtered]")
    assert headers.get("x-forwarded-for") in (None, "[Filtered]")
    assert SECRET_TEXT not in repr(event)
    assert "private-query" not in repr(event)


def test_unexpected_tool_error_reported_and_reraised(
    transport: CaptureTransport,
) -> None:
    @raises_tool_error
    def broken() -> None:
        raise KeyError("missing")

    with pytest.raises(KeyError):
        broken()
    _flush()
    assert len(transport.events) == 1


def test_tool_value_error_becomes_tool_error_unreported(
    transport: CaptureTransport,
) -> None:
    @raises_tool_error
    def invalid() -> None:
        raise ValueError("Resume 9 not found")

    with pytest.raises(ToolError):
        invalid()
    _flush()
    assert transport.events == []


def test_pktx_error_logs_become_events(transport: CaptureTransport) -> None:
    logging.getLogger("pktx").error("DB commit failed")
    _flush()
    assert any(
        (e.get("logentry") or {}).get("message") == "DB commit failed"
        for e in transport.events
    )


def test_access_log_lines_never_become_breadcrumbs(transport: CaptureTransport) -> None:
    logging.getLogger("uvicorn.access").info(
        '%s - "%s %s HTTP/1.1" %d', "1.2.3.4:0", "GET", "/notes?q=private-query", 500
    )
    monitoring.capture_exception(RuntimeError("boom"))
    _flush()
    (event,) = transport.events
    assert "private-query" not in repr(event)
    assert "1.2.3.4" not in repr(event)


def _tool_server() -> Any:
    from fastmcp import FastMCP  # noqa: PLC0415

    server = FastMCP("monitoring-test")

    @server.tool()
    @raises_tool_error
    def not_found() -> str:
        raise ValueError("Resume 9 not found")

    @server.tool()
    @raises_tool_error
    def broken() -> str:
        raise KeyError("missing")

    return server


def test_mcp_expected_tool_error_sends_nothing(transport: CaptureTransport) -> None:
    from tests.mcp_client import Mcp  # noqa: PLC0415

    with pytest.raises(RuntimeError, match="not found"):
        Mcp(_tool_server(), "user_1").call("not_found")
    _flush()
    assert transport.events == []


def test_mcp_unexpected_tool_error_reported_once(transport: CaptureTransport) -> None:
    from tests.mcp_client import Mcp  # noqa: PLC0415

    with pytest.raises(RuntimeError):
        Mcp(_tool_server(), "user_1").call("broken")
    _flush()
    assert len([e for e in transport.events if e.get("exception")]) == 1
    assert [e for e in transport.events if not e.get("exception")] == []
