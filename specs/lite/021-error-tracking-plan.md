---
roadmap_id: 021
issue: 78
---

# Plan: 021 Error tracking and feedback loop

Branch: `feat/021-78-error-tracking`

## Overview

See errors before beta users report them; make feedback effortless. Lands before 022 soak so soak surfaces real errors, not only noticed ones.

- Sentry (free tier) on backend (FastAPI REST + MCP tools) and frontend (React SPA).
- Events tagged `release` = `PKTX_VERSION` (039), `environment` = `dev`/`prod`, user = Clerk `sub` only. Same release string in UI footer, `/health`, Sentry → one id end to end.
- Alert developer on new issue (Sentry default email rule) + wire existing CloudWatch `pktx-<env>-errors` alarm to email (today it has no `alarm_actions`, fires into void).
- One feedback channel: "Feedback" link in page footer + "Send feedback" in user menu → Sentry User Feedback widget (no account, lands next to errors, carries release + user id).
- No DSN → everything off (local, tests, self-host). No behaviour change there.

## Acceptance criteria

- [ ] `SENTRY_DSN` unset → backend never imports/initialises Sentry; frontend never calls `Sentry.init` (SDK is bundled, see Decisions); feedback link hidden. Existing tests pass unchanged.
- [ ] DSN set, unhandled exception in REST route → Sentry event with release, environment, user id; response still 500 as today.
- [ ] DSN set, unexpected exception in MCP tool → captured once. Expected errors NOT captured: `ToolError` from `@raises_tool_error` (raised at `log_level=INFO`, since FastMCP logs tool errors at their level and the Sentry logging integration turns ERROR records into events), `ValueError`→400/404, `HTTPException` < 500, auth 401s.
- [ ] No resume/note/contact content leaves server: `data_collection` locked down (no bodies, locals, cookies, query params, MCP inputs/outputs; headers allowlisted) + `before_send` backstop. Unit test proves scrub.
- [ ] Frontend: render crash → root error boundary shows friendly fallback (reload button, version) + event sent; React Query 5xx / network failures reported, 4xx not.
- [ ] Frontend DSN served via `index.html` meta `%PKTX_SENTRY_DSN%` (frontend project DSN from `SENTRY_FRONTEND_DSN`) filled by `SPAStaticFiles` (image stays build-once, per-env config at deploy).
- [ ] Feedback link opens Sentry feedback form; submission reaches Sentry with release + user id. Works on phone (≤640px, above tab bar).
- [ ] Terraform: `sentry_dsn` + `sentry_frontend_dsn` + `alert_email` tfvars in `infra/dev` + `infra/prod`; SNS topic + email subscription; errors alarm `alarm_actions` → topic. CI deploy + plan roles (`infra/shared`) allow the needed `sns:*` on `pktx-<env>-*` (the Lambda permissions boundary needs none: only CI touches SNS). `make check` (Trivy) clean.
- [ ] `/health` unchanged contract; smoke passes.
- [ ] `docs/deployment.md` + `AGENTS.md` updated (env vars, where alerts go, how to confirm SNS subscription).
- [ ] `make check` green.

## Decisions (resolved 2026-11-30)

- Vendor: Sentry SaaS. Org `nathan-hadzariga`, two projects: `pktx-server` (python-fastapi), `pktx-frontend` (javascript-react) → two DSNs.
- Features: errors + tracing + logs. Traces 100% `local`, 10% deployed. No Session Replay (would record resume/note content), no profiling.
- Privacy: SDK 3.x / JS 11 collect bodies, locals, headers, user info by default → `data_collection` / `dataCollection` locked down: no bodies, no stack-frame locals, no cookies, no query params, headers allowlisted, no auto user info, MCP inputs/outputs off. Only Clerk `sub` via explicit `set_user`.
- Feedback: Sentry feedback widget, `autoInject: false`, opened from our own footer link + user-menu item; name/email fields hidden.
- Source maps: still out of scope v1 (release name is deploy-time; upload needs build-time token). Follow-up.
- Frontend SDK imported statically, `init` gated on DSN (simpler than lazy import; cost ~bundle size only).

## Design

**DSN is public, not a secret.** Sentry DSNs are designed to sit in browser JS. So tfvars → Lambda env `SENTRY_DSN` (server project) + `SENTRY_FRONTEND_DSN` (served in `index.html` meta), NOT `SECRET_PARAMETERS`/SSM (038 test unaffected).

**Backend** — new `pktx/monitoring.py`:

```python
def init_monitoring() -> None   # no-op without SENTRY_DSN; lazy `import sentry_sdk`
def set_user(user_id: str) -> None  # no-op when off
def _before_send(event, hint) -> event | None  # drop expected errors; scrub request
```

- `sentry_sdk.init(dsn, release=get_version(), environment=get_environment(), data_collection=<locked down>, traces_sample_rate=1.0 if local else 0.1, before_send=_before_send, integrations=[LoggingIntegration(level=INFO)])`. FastAPI/Starlette auto-enable.
- `_before_send`: drop if exc is `ToolError`, `HTTPException` < 500, `ValueError` handled upstream (check `hint["exc_info"]`); strip `request.data`, `request.cookies`, `request.query_string`, `request.headers` except `user-agent`/`content-type`.
- Called in `create_app()` before app build and in stdio entry. Env from new `config.get_environment()` ← `PKTX_ENVIRONMENT` (tf sets `var.environment`; default `local`).
- User id: set in `build_get_current_user` (REST) and MCP auth path after token verified — `sentry_sdk.set_user({"id": sub})` scoped per request (SDK isolates scope per ASGI request).
- MCP tool errors: `raises_tool_error` already converts `ValueError` → `ToolError`; anything else propagates — confirm FastMCP surfaces/re-raises so SDK sees it; else explicit `capture_exception` in `raises_tool_error` for non-`ValueError` before re-raise.
- Dep: `sentry-sdk[fastapi]` (new direct, backend). pip-audit clean.

**Frontend** — new `src/services/monitoring.ts`:

- `resolveSentryDsn()` reads `<meta name="pktx-sentry-dsn">` (placeholder unfilled → null), mirrors `clerkPublishableKey.ts`; `VITE_SENTRY_DSN` fallback for `vite dev`.
- `initMonitoring()` (static `@sentry/react`, `init` only when DSN present): `release` = `resolveAppVersion().version`, `environment` from meta `pktx-environment`, locked-down `dataCollection`, `tracesSampleRate` 1.0 local / 0.1 deployed, `tracePropagationTargets: [/^\//]` (same-origin API), integrations: `reactRouterV7BrowserTracingIntegration` (+ `withSentryReactRouterV7Routing` on `<Routes>`), `consoleLoggingIntegration({ levels: ['warn','error'] })`, `feedbackIntegration({ autoInject: false, colorScheme: 'system', showName: false, showEmail: false })` themed via tokens.
- `reportError(err)` + `openFeedback()` exports; no-ops when off. `isFeedbackEnabled()`.
- `main.tsx`: call `initMonitoring()`; wrap `<App/>` in `AppErrorBoundary` (`Sentry.ErrorBoundary`; reports only when initialised) with fallback: message, Reload button, version.
- `queryClient`: `QueryCache`/`MutationCache` `onError` → `reportError` unless `ApiError` status < 500.
- Clerk user id → `Sentry.setUser({ id })` via small effect in `App` (`useAuth().userId`).
- Feedback UI: footer gets "Feedback" link-button next to version (rename `VersionBadge` → `AppFooter`, keep version rendering); `UserMenu` adds `UserButton.Action` "Send feedback" (`MessageSquare` icon). Both hidden when `!isFeedbackEnabled()`. `LandingPage` footer keeps version only (signed-out users → skip feedback, cut spam).
- `SPAStaticFiles` fills `%PKTX_SENTRY_DSN%` and `%PKTX_ENVIRONMENT%` (empty when unset).
- Deps: `@sentry/react` (feedback ships in it).

**Infra**

- `infra/{dev,prod}/variables.tf`: `sentry_dsn`, `sentry_frontend_dsn` (string, default `""`), `alert_email` (string, default `""`).
- env vars: `SENTRY_DSN`, `PKTX_ENVIRONMENT = var.environment`.
- `modules/observability`: `aws_sns_topic` `pktx-<env>-alerts` (KMS `alias/aws/sns`, Trivy), `aws_sns_topic_subscription` email when `alert_email != ""`; alarm `alarm_actions`/`ok_actions` → topic.
- `infra/shared` permissions boundary + deploy role: add `sns:CreateTopic/DeleteTopic/GetTopicAttributes/SetTopicAttributes/Subscribe/Unsubscribe/GetSubscriptionAttributes/ListTagsForResource/TagResource/UntagResource` on `arn:aws:sns:*:*:pktx-<env>*`, plan role read. Owner applies `infra/shared` before merge (call out in PR).
- Email subscription needs owner click-confirm once per env — doc it.

**Touches:**
- `backend/src/pktx/monitoring.py` (new)
- `backend/src/pktx/config.py` (mod — `get_environment`, `get_sentry_dsn`)
- `backend/src/pktx/server.py` (mod — init, `SPAStaticFiles` placeholders)
- `backend/src/pktx/auth.py` (mod — set user)
- `backend/src/pktx/tools/errors.py` (mod — capture unexpected, if needed)
- `backend/pyproject.toml`, `backend/uv.lock` (mod)
- `backend/tests/unit/test_monitoring.py` (new), `backend/tests/integration/test_static_serving.py` (mod — placeholders)
- `frontend/index.html` (mod — 2 meta)
- `frontend/src/services/monitoring.ts` (new), `frontend/src/utils/sentryDsn.ts` (new, or inside monitoring)
- `frontend/src/components/AppErrorBoundary.tsx` + `.module.css` (new)
- `frontend/src/components/VersionBadge.*` → `AppFooter.*` (mod/rename), `LandingPage` (mod import)
- `frontend/src/components/UserMenu/index.tsx` (mod)
- `frontend/src/services/queryClient.ts` (mod), `frontend/src/main.tsx` (mod), `frontend/src/App.tsx` (mod — setUser)
- `frontend/src/__tests__/…` (new tests), `frontend/package.json` + lock (mod)
- `infra/{dev,prod}/{main,variables}.tf` + `*.tfvars` (mod), `infra/modules/observability/*` (mod), `infra/shared/*` (mod)
- `docs/deployment.md`, `AGENTS.md` (mod)

## Steps

- [x] Sentry account: create org + projects `pktx-server`, `pktx-frontend` (owner, out of band); note DSN. Not blocking code — everything no-ops without it.
- [x] Backend `config` getters + `monitoring.py` + unit tests (off = no import; scrub; expected-error drop; release/env wiring via fake transport).
- [x] Wire `init_monitoring` in `main()` (HTTP + stdio); set user in REST + MCP auth; verify unexpected MCP tool exception captured (contract test w/ in-memory `Mcp` + capturing transport).
- [x] `SPAStaticFiles` + `index.html` placeholders; extend static-serving test.
- [x] Frontend `monitoring.ts`, DSN/env resolvers + tests.
- [x] `AppErrorBoundary` + fallback; mount in `main.tsx`; test fallback renders + reports.
- [x] QueryCache/MutationCache reporting, 4xx filtered; test.
- [x] `AppFooter` (version + Feedback) + UserMenu action; hidden when off; tests. Phone layout in the signed-in shell still to check by hand (needs a Clerk login).
- [x] Infra: vars, env, SNS topic/subscription, alarm actions, boundary + role perms in `shared`; `make check` (Trivy, tf validate).
- [x] Docs: `deployment.md` (Sentry setup, DSN tfvar, alert email confirm, rotate DSN), `AGENTS.md` monitoring line.
- [x] `make check`.

## Testing

```bash
make check
cd backend && uv run pytest tests/unit/test_monitoring.py -q
cd frontend && npm run test -- monitoring AppErrorBoundary AppFooter
```

Manual (local with real DSN, `SENTRY_DSN=… VITE_SENTRY_DSN=… make run-local`):
- Hit temporary debug route / throw in component → event in Sentry with release `local`, env `local`, user id, no body/cookies.
- Bad MCP input (e.g. unknown resume id) → `isError`, NO Sentry event.
- Footer "Feedback" + user menu → widget opens, submission visible in Sentry User Feedback.
- Phone viewport: footer link visible above tab bar.
- Post-deploy dev: `terraform plan` shows SNS + alarm action only; confirm subscription email; force alarm (`aws cloudwatch set-alarm-state`) → email arrives.

## Out of scope

- Source map upload (follow-up if traces unreadable).
- Performance tracing, session replay, profiling.
- Sentry tunnel route vs ad blockers.
- Separate frontend/backend Sentry projects.
- Uptime monitoring beyond existing keep-warm + smoke.
- Feedback for signed-out visitors (landing page).
- Paging/Slack integrations — email only.
