# Configuration

All config via env vars. Local: copy `.env.example` → `.env`; `docker-compose.yml` passes them in. AWS: secrets in SSM, rest in tfvars ([deployment.md](deployment.md#values-to-collect)).

## Required

| Variable | What |
|---|---|
| `PKTX_PUBLIC_URL` | Externally reachable base URL (e.g. `https://pktx.example.com`, local `http://localhost:8000`). OAuth audience + metadata base. |
| `PKTX_DB_URL` | PostgreSQL connection string. Compose sets it. |
| `CLERK_PUBLISHABLE_KEY` | Clerk publishable key (`pk_…`), injected into `index.html` at serve time. Compose maps it from `VITE_CLERK_PUBLISHABLE_KEY`, which `vite dev` reads. |
| `CLERK_ISSUER` | Clerk issuer (Frontend API URL). |
| `CLERK_JWKS_URL` | Clerk JWKS endpoint (`<issuer>/.well-known/jwks.json`). |
| `CLERK_OAUTH_CLIENT_ID` | Static Clerk OAuth app the MCP proxy uses upstream ([setup](mcp-auth.md#clerk-setup-one-time)). |
| `CLERK_OAUTH_CLIENT_SECRET` | Its secret. Also derives at-rest encryption key for `oauth_kv`. |
| `CLERK_WEBHOOK_SECRET` | Clerk webhook signing secret (`whsec_…`), endpoint `<public_url>/api/webhooks/clerk`. |

## Optional

| Variable | Default | What |
|---|---|---|
| `CLERK_AUTHORIZED_PARTIES` | origin of `PKTX_PUBLIC_URL` | Comma-separated browser origins whose session JWTs REST accepts (`azp`). Add `http://localhost:5173` for `vite dev`, else every API call 401s. |
| `PKTX_EXTRA_CLIENT_REDIRECT_URIS` | — | Redirect-URI patterns for hosted MCP clients ([list](connecting-assistants.md#hosted-clients)). Loopback always allowed. |
| `PKTX_USER_ID` | — | stdio mode only (`pktx --stdio`, required there): user id tools run as. Ignored over HTTP. |
| `PKTX_PORT` | `8000` | HTTP port. |
| `PKTX_FRONTEND_DIR` | `frontend/dist` | Built SPA to serve. Missing = API only. |
| `PKTX_CORS_ORIGINS` | none | Comma-separated CORS origins. |
| `PKTX_DB_POOL_MIN` / `PKTX_DB_POOL_MAX` | `1` / `10` | Connection pool size. |
| `LOG_LEVEL` | `INFO` | Python log level. |
| `SENTRY_DSN` | off | Backend Sentry ([monitoring](deployment.md#monitoring-and-alerts)). |
| `SENTRY_FRONTEND_DSN` | off | Frontend Sentry, injected into `index.html`. `vite dev` reads `VITE_SENTRY_DSN`. |
| `PKTX_ENVIRONMENT` | `local` | Sentry environment. Terraform sets `dev` / `prod`. |
| `VITE_MCP_SERVER_URL` | `<page origin>/mcp` | Connect-page MCP URL. Set only for `vite dev` (SPA :5173 ≠ backend :8000). |

## Set by deploy (don't set by hand)

| Variable | What |
|---|---|
| `PKTX_SSM_PREFIX` | Set → load secrets from SSM SecureStrings under prefix at cold start (`pktx/secrets.py`). Fills only unset vars; missing param = start fails, names it. |
| `PKTX_VERSION` | Release tag (prod), `dev-<sha7>` (dev), `local` unset. Shown in `/health`, MCP `serverInfo.version`, UI footer. |
| `PKTX_GIT_SHA` | Docker build arg baked into image. |

`CLERK_SECRET_KEY` is one of four SSM secrets but current app code never reads it (`config.resolve_clerk_secret_key` has no callers).
