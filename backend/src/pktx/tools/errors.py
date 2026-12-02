"""Shared MCP tool error handling."""

import functools
import logging
from collections.abc import Callable
from typing import Any, TypeVar

from fastmcp.exceptions import ToolError

from pktx import monitoring

F = TypeVar("F", bound=Callable[..., Any])


def raises_tool_error(fn: F) -> F:
    """Turn a service ``ValueError`` into a ``ToolError``.

    The client sees ``isError`` with the message, and ``DBSessionToolMiddleware``
    rolls the write back; returning an ``"Error: ..."`` string would commit it.
    Anything else is a bug: reported to Sentry (FastMCP turns it into an error
    result, so no integration sees it), then re-raised unchanged.
    """

    @functools.wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        try:
            return fn(*args, **kwargs)
        except ValueError as e:
            # INFO, not FastMCP's default ERROR: an expected answer must not
            # become a Sentry event via the logging integration.
            raise ToolError(str(e), log_level=logging.INFO) from e
        except ToolError:
            raise
        except Exception as e:
            monitoring.capture_exception(e)
            raise

    return wrapper  # type: ignore[return-value]
