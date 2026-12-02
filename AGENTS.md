# pktx

pktx MCP Server — Python MCP server for resume/personal data, installable via `uvx`.

## Constitution

All project principles, technology constraints, packaging rules, dev workflow, governance defined in [`.specify/memory/constitution.md`](.specify/memory/constitution.md). Authoritative — read before changes.

## Quick Reference

```bash
# Root commands (orchestrates both frontend and backend)
make check      # lint + typecheck + audit + test + Trivy IaC + actionlint/shellcheck (frontend, backend, infra, CI)
make build      # build frontend then backend
make run        # docker compose up --build
make run-local  # build frontend, then run backend locally
make test       # test both frontend and backend
make lint       # lint both frontend and backend
make format     # auto-format both frontend and backend

# Backend-specific (from backend/ directory)
cd backend
make check      # lint + typecheck + pip-audit + test
make test       # uv run pytest
make lint       # ruff check + format check
make run        # uv run pktx (HTTP server)
make format     # auto-format with ruff

# Frontend-specific (from frontend/ directory)
cd frontend
make check      # lint + npm audit + test
make build      # npm run build (Vite production build)
make run        # npm run dev (Vite dev server with HMR)
make lint       # npm run lint (ESLint)
make test       # npm run test (Vitest)
```

## Project Layout

```
frontend/                 # React SPA
  src/
    pages/                # Route-level page modules
      home/               # HomeView
      resumes/            # ListView, DetailView, BasicsSection, SkillsSection, GenericListSection (schema-driven), AddSectionBar
      applications/       # ListView, DetailView
      accomplishments/    # ListView, DetailView
      notes/              # ListView, DetailView
      contacts/           # ListView, DetailView
    components/           # Shared components (used across ≥2 pages); SortableList = drag-and-drop reordering (@dnd-kit)
    hooks/                # Reusable hooks: queries/ (TanStack Query per resource), useDebouncedSearch, useResourceId, useStoredState, useCopyToClipboard
    services/
      api/                # Per-resource API modules + shared client
        client.ts         # fetch wrapper, auth, error handling
        index.ts          # barrel export
    types/                # Per-resource type definitions + barrel index.ts
    __tests__/            # Vitest component tests
    App.tsx               # Root component
    main.tsx              # Entry point
    router.tsx            # Route definitions
    index.css             # Global styles
  public/                 # Static assets
  dist/                   # Build output (served by backend)
  index.html              # HTML template
  package.json            # Node.js dependencies
  tsconfig.json           # TypeScript config
  vite.config.ts          # Vite build + proxy config
  eslint.config.js        # ESLint config
  Makefile                # Frontend build targets
backend/                  # Python FastAPI + MCP server
  src/pktx/               # Python package
    server.py             # FastAPI + MCP server entrypoint
    models.py             # Pydantic data models (non-resume resources)
    json_resume.py        # JSON Resume models (camelCase aliases, partial ISO dates, `dump` helper)
    config.py             # Configuration (env-var resolvers)
    database.py           # PostgreSQL operations (psycopg + pool)
    migrations.py         # Schema migration framework (schema_version table)
    db.py                 # DBConnection protocol + per-request RequestConnection
    validation.py         # Shared input validation (tags, http(s) URLs, lengths)
    auth.py               # Clerk JWT (REST) + MCP OAuth proxy (build_mcp_auth)
    oauth_store.py        # PostgreSQL-backed AsyncKeyValue for OAuth-proxy state
    resume_service.py     # Shared business logic (one *_service.py per resource)
    resume_sections.py    # Resume section registry (one SectionDef per list section; dict order = display order; serves JSON Schemas to the UI)
    export_service.py     # Per-user JSON export behind GET /api/export
    pdf_service.py        # Resume + note (letter) PDFs via Typst templates in templates/
    markdown_blocks.py    # Markdown -> JSON block tree (markdown-it-py), the letter template's input
    api/                  # REST API routes
      routes.py           # FastAPI route handlers
    tools/                # MCP tool handlers (one *_tools.py per resource)
  tests/
    unit/                 # Unit tests
    contract/             # MCP + REST API contract tests
    integration/          # Integration tests (incl. cross-interface, static serving)
  pyproject.toml          # Python package config
  uv.lock                 # Locked dependencies
  Makefile                # Backend build targets
Makefile                  # Root orchestrator
Dockerfile                # Multi-stage Docker build (Node.js + Python)
docker-compose.yml        # Docker Compose configuration
specs/                    # Feature specifications
.specify/                 # Spec-kit configuration
.github/                  # GitHub Actions CI
```

**Connect UX (030):** per-assistant connect steps, snippets, install links, `featured` (shown as a tile up front) and `lastVerified` dates live only in `frontend/src/components/connect/connectAssistants.ts` — edit data there, not JSX. A step that mentions "MCP URL" gets the copyable URL inline; `snippet.inSetup` puts the snippet in step 2 (use it when the steps say "below"), otherwise it sits under Details. The header "Connect AI" button (`ConnectButton`) opens `/connect` (`pages/connect` → `ConnectContent`): choose assistant → add pktx → try it; the choice is remembered and linkable as `?assistant=<id>`. There is no sidebar.

**Resume (034):** a resume version is an envelope (`id`, `label`, `tags`, `is_default`, timestamps, snake_case like every resource) around a **JSON Resume** document (`data`, jsonresume.org v1.0.0, camelCase) stored as JSONB in `resume_version.resume_data`. `backend/src/pktx/json_resume.py` holds the models (full spec incl. `interests`/`references`/`meta`; unknown keys ignored; the only extension is a stable `id` on every entry and profile; always serialize with `dump()` so output is compact camelCase). Dates are partial ISO (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`), a missing `endDate` means present; every URL is http(s)-only. A section shows when it has entries (no stored visibility); array order is display order (`PUT /api/resumes/{id}/data/{section}/order`, `reorder_resume_entries`, optional `position` on add). REST: `/api/resumes[/{id}]` (`PATCH` takes `label`/`tags`/`is_default`/`data`), `PUT /api/resumes/{id}/data` (whole-document import), `PATCH .../data/basics`, `POST|PATCH|DELETE .../data/{section}[/{entry_id}]`, `GET /api/resumes/schema` (per-section JSON Schema + `widget`/`title` UI hints, drives `GenericListSection`). MCP: `list_resumes`, `get_resume(id?, section?)`, `create_resume(data?)`, `update_resume(label?, tags?, is_default?, data?)`, `delete_resume`, `update_resume_basics`, `add/update/remove/reorder_resume_entry`; write tools return the changed object, errors raise (`tools/errors.raises_tool_error`). To add a section: an `Entry` model + `Resume` field in `json_resume.py`, one `SectionDef`, a `_LAYOUTS` entry in `pdf_service.py`, and the `ListSection` literal in `tools/resume_tools.py` (import-time checks fail if they drift). **PDF (036):** `GET /api/resumes/{id}/pdf` renders via `pdf_service.render_resume_pdf` — Python flattens the document into a layout payload (formatted dates, headings, empty sections dropped, registry order, Letter for US/CA else A4) and the `typst` package compiles `src/pktx/templates/resume.typ` with it as `sys.inputs` JSON (never spliced into Typst source). `?theme=` picks a style (`PdfTheme`, picker order, first = default: `modern`, `compact`, `classic`, `jakes`, `executive`, `minimal`) — one shared layout; each theme is `base + (overrides)` in the template's `themes` dict (heading style, header band, `employer-first` row swap for entries flagged `employer`, fonts, spacing); keep `PdfTheme` and the frontend `PDF_THEMES` (`components/PdfDownload.tsx`) in sync. System fonts ignored: Typst's embedded Libertinus Serif + bundled Lato (`src/pktx/fonts/`, OFL).

**Note export (037):** notes double as cover letters. `GET /api/notes/{id}/pdf?theme=&date=` renders a letter via `pdf_service.render_note_pdf`: the default resume's header (omitted when the user has no resume), the date (`date=YYYY-MM-DD`, the browser sends its local day; default today UTC), then the note body. The note title is the filename only. Markdown is data: `markdown_blocks.parse_markdown` (markdown-it-py, CommonMark, HTML off) folds it into a JSON block tree that `templates/letter.typ` walks with Typst functions — never spliced into source; raw HTML and images degrade to text, links are http(s)/mailto only. `templates/theme.typ` holds what every document shares (themes, page setup, header) and is imported by `resume.typ` and `letter.typ` (compiled by path with `root` = the templates dir); a new theme or header change lands in both. Frontend: `components/PdfDownload` takes `fetchPdf(theme)` (one remembered style for resumes and notes); `pages/notes/NoteActions` adds it plus "Copy text" (`utils/markdownToText` — remark, markdown stripped, links as `text (url)`; `hooks/useCopyToClipboard`).

**Theme + UI primitives:** design tokens (colour, surface ladder `--bg-input` < `--bg-primary` < `--bg-raised` < `--bg-raised-hover`, `--font-size-1…12`, semantic `--heading-display/page/panel` + `--label-size` (shrink on phones in one place), weights, tracking, leading, `--z-*`, focus ring, breakpoint list) live only in `frontend/src/styles/tokens.css`; JS-side mirrors (palette, `ICON_SIZE`, Clerk appearance) in `frontend/src/theme/` (a test fails if the palette drifts or a `var()` is undefined). Use the primitives instead of styling raw elements: `Button` (primary/secondary/danger/link × sm/md/lg), `IconButton` (icon + label + hover tone), `EditActions` (edit/delete ↔ save/cancel), `EditForm` + `FormField` (every edit/create form: recessed panel, heading, sticky Save/Cancel footer, ⌘/Ctrl+Enter / Esc; `fields` grid with `half` cells, one column on phones; control classes `input`/`inputTitle`/`select`/`textarea`/`textareaLong` in `EditForm.module.css`), `PanelHeader` (view-mode title row + edit/delete; edit mode swaps the whole panel for an `EditForm`), `TagList`, `Chip`, `text.module.css` (`fieldLabel`, `sectionLabel`, `panelTitle`, `eyebrow` — compose for any uppercase label), `menu.module.css` for dropdowns, `Modal` (portal, Escape, focus trap/restore) and `ConfirmDialog` (`confirmLabel` = the action verb). Pages: list pages render through `ListPage` (header, create form, filters, loading/error/empty/filtered states) with `NewButton` as the header toggle ("+ New" on phones) and `ListRow` rows and `useDebouncedSearch`; detail pages use `useResourceId(listPath)` and return `<DetailFallback>` until their record loads. Application status colours are `--app-status-*` tokens rendered by `pages/applications/StatusBadge`. Keyboard focus is a global `:focus-visible` ring — never set `outline: none` on buttons/links. Navigation: sections are defined once in `components/navItems.ts` (`inTabBar` picks the phone tabs); `Navigation` is the top nav (icons only 641–1180px), `MobileTabBar` the phone bottom bar (≤640px) with a "More" bottom sheet (`Modal placement="bottom"`); `main` pads for `--tabbar-h` on phones.

**Frontend Organization:** A component used in exactly one page lives in `pages/<name>/`. A component reused across ≥2 pages, or a UI primitive (dialog, form input, badge), lives in `components/`. Types live in `types/` with a barrel `index.ts`. Services are split per resource in `services/api/` with a barrel `index.ts`. Hooks in `hooks/` extract shared state patterns (list loading, detail loading, status messages).

<!-- MANUAL ADDITIONS START -->

## MCP Authentication (OAuth proxy: CIMD + DCR)

`/mcp` is an OAuth2-protected endpoint fronted by FastMCP's `OAuthProxy` (built in
`auth.build_mcp_auth`). Clients identify themselves to us, not to Clerk, and we proxy
authorize/token upstream to one static Clerk OAuth app — which fixes the `localhost`
vs `127.0.0.1` loopback redirect mismatch for native clients (Claude Desktop, Cursor,
VS Code). Both MCP 2025-11-25 mechanisms work: Client ID Metadata Documents
(`enable_cimd=True`, advertised as `client_id_metadata_document_supported`) and
Dynamic Client Registration at `/register`.

Clients receive proxy-issued reference JWTs bound to `aud=<PKTX_PUBLIC_URL>/mcp`;
each `/mcp` call validates that audience, then swaps the JWT for the stored Clerk
token and re-validates it (revocation-aware). The upstream Clerk token's own audience
is Clerk's client id and is not checked — there we are the OAuth client, not the
resource. RFC 9728 metadata is served at `/.well-known/oauth-protected-resource/mcp`
and aliased at the root path (`server._add_root_resource_metadata_alias`). Redirect
URIs are restricted to loopback plus whatever `PKTX_EXTRA_CLIENT_REDIRECT_URIS` adds
(for hosted clients). REST `/api/*` auth is a Clerk session JWT via
`build_get_current_user`: signature + issuer + `azp` must be in
`CLERK_AUTHORIZED_PARTIES` (default: origin of `PKTX_PUBLIC_URL`). stdio mode uses
`PKTX_USER_ID` (required there, ignored over HTTP), no token.

FastMCP renders the consent (`/consent`) and OAuth error pages itself; `oauth_theme.ThemedAuthPagesMiddleware`
injects the SPA theme into those HTML responses (presentation only), and `create_app` sets
`app.state.fastmcp_server` (dropped when grafting `mcp_app.routes`) so they show the pktx name, icon
(`ICON_DATA_URI`, also the MCP server icon) and `PKTX_PUBLIC_URL` link.

Proxy state (DCR registrations, encrypted upstream tokens, JTI mappings, transient
authorize state) is stored in PostgreSQL via `oauth_store.PostgresKVStore` (table
`oauth_kv`) — **not** a local DiskStore — so it is shared across serverless
instances. Values are Fernet-encrypted at rest, keyed off the Clerk OAuth client
secret. Required env in production: `PKTX_PUBLIC_URL`, `CLERK_ISSUER`,
`CLERK_JWKS_URL`, `CLERK_OAUTH_CLIENT_ID`, `CLERK_OAUTH_CLIENT_SECRET`. Optional:
`PKTX_EXTRA_CLIENT_REDIRECT_URIS`, `CLERK_AUTHORIZED_PARTIES`.

## Data Access Rules (027)

- **Per-request connection.** Services are built once with a `db.RequestConnection`;
  it lazily checks a pooled connection out per HTTP request (`DBSessionMiddleware`)
  or per stdio tool call. One transaction per scope: commit on success, rollback on
  exception / 5xx / MCP tool error. Never hold a raw connection globally.
- **Fail-closed user scoping.** Every `database.py` function and service method takes
  a required `user_id: str`; ownership is enforced in SQL (`WHERE id = %s AND
  user_id = %s`) and a miss is 404 (no 403 existence oracle). No-auth test mode runs
  as `"legacy"`. `tests/integration/test_route_scoping.py` calls every route as
  another user and fails on any route it does not know — register new routes there.
- **Validate at the service boundary** with `pktx.validation` (`normalize_tags`,
  `validate_http_url` — http(s) only, bare hosts get `https://`, `check_len`).
  Frontend renders user URLs only through `components/ExternalLink`.
- Multi-step writes use `conn.transaction()`, never manual `SAVEPOINT`.
- **MCP tools (035)** wear `@raises_tool_error` (`tools/errors.py`) under `@mcp.tool()`:
  a service `ValueError` becomes a `ToolError` (`isError`, rollback). Never return an
  `"Error: ..."` string — that commits. Create/update return the object, delete returns
  `{id, <name>}`, link/unlink echo the link. Test through `tests/mcp_client.Mcp`
  (in-memory client); `tests/contract/test_mcp_tools.py` covers every non-resume tool.

<!-- MANUAL ADDITIONS END -->

## Active Technologies
- Python 3.11+ (backend); TypeScript 5.x / React 18 (frontend) + FastAPI ≥0.100.0, FastMCP ≥2.3.0, `@clerk/clerk-react` v5+, `python-jose[cryptography]`, `svix` (008-authentication)
- SQLite (schema v3 → v4); `users` table added as FK anchor for `resume_version`, `application`, `accomplishment` (008-authentication)
- Python 3.11+ (backend); TypeScript 5.x / React 18 (frontend) + FastAPI ≥0.100.0, FastMCP ≥2.3.0, psycopg[binary] ≥3.1, psycopg-pool ≥3.1, testcontainers[postgres] ≥4.0 (dev) (009-postgres)
- PostgreSQL 16+ (009-postgres)
- HCL (Terraform 1.7+) + `hashicorp/aws` provider ~5.x, `hashicorp/terraform` 1.7+ (010-aws-infra)
- Remote state in S3 + DynamoDB (bootstrapped manually); app uses Neon PostgreSQL (connection config via SSM) (010-aws-infra)
- Python 3.11+ (backend); TypeScript 5.x / React 18 (frontend) + FastAPI ≥0.100.0, FastMCP ≥2.3.0, `clerk-backend-api ≥1.0.0` (new — Python SDK for dual auth), `@clerk/clerk-react` v5+ (existing), `python-jose[cryptography]` (existing — retained for REST API JWT path) (011-mcp-instructions)
- PostgreSQL 16+ (no schema changes) (011-mcp-instructions)
- TypeScript 5.6 / React 18 + React Router v7 (new), `@clerk/clerk-react` v5 (existing) (012-client-side-routing)
- N/A (no storage changes) (012-client-side-routing)
- Python 3.11+ (backend), TypeScript 5.x (frontend) + FastMCP >=2.3.0, FastAPI >=0.100.0, React 18, Vite 6 (all existing — no new deps) (013-personal-context-section)
- PostgreSQL 16+, schema v5 → v6 migration (013-personal-context-section)
- TypeScript 5.x / React 18 + React Router v7, Vite 6, CSS Modules, `@clerk/clerk-react` v5, `lucide-react` (new — icon library) (014-ux-overhaul)
- N/A — no storage changes (014-ux-overhaul)
- Python 3.11+ (backend); TypeScript 5.x / React 18 (frontend) + FastAPI ≥0.100.0, FastMCP ≥2.3.0 (backend); React 18, Vite 6, Vitest 2 (frontend) — all existing, no new deps (feat-015-tags-handling)
- PostgreSQL 16+ — no schema changes (feat-015-tags-handling)
- Python 3.11+ (backend) + FastMCP ≥2.14.5 `OAuthProxy` (existing dep), `py-key-value-aio` + `cryptography` (transitive via FastMCP) — no new direct deps (017-oauth-dcr-proxy)
- PostgreSQL 16+, schema v12 → v13 (`oauth_kv` table for OAuth-proxy state) (017-oauth-dcr-proxy)
- Python 3.11+ (backend) + FastMCP ≥3.4.7 (major upgrade from 2.x; brings CIMD + audience-bound proxy tokens) — no new direct deps (025-mcp-auth-spec-gaps)
- PostgreSQL 16+ — no schema changes (025-mcp-auth-spec-gaps)

### Backend
- Python 3.11+ with type hints + Pydantic validation
- FastMCP >=3.4.7 for MCP server (streamable-http + stdio)
- FastAPI >=0.100.0 for REST API + static file serving
- uvicorn >=0.20.0 for ASGI HTTP server
- PostgreSQL 16+ via `psycopg` + `psycopg-pool`, `DBConnection` protocol, migrations in `migrations.py` (schema v17)
- `uv` for dependency management + packaging
- pytest for testing (unit, contract, integration)
- ruff for linting + formatting
- pyright for type checking
- PyJWT[crypto], svix (auth logic)

### Frontend
- React 18 + TypeScript 5.x
- Vite 6 for build + dev server
- Clerk (Auth SDK)
- Vitest 2 + React Testing Library for component tests
- ESLint 9 + typescript-eslint for linting
- CSS Modules for component styling

### Infrastructure
- Docker + Docker Compose for containerized deployment (multi-stage build)
- GNU Make for build orchestration (root + per-directory Makefiles)
- Security: ruff `S` (bandit), `pip-audit`, `npm audit`, Trivy (IaC in `make check`; image + secrets in `security.yml`), CodeQL default setup, Renovate (`renovate.json`). Waivers: `PIP_AUDIT_IGNORE` (backend/Makefile), `.trivyignore`, inline `#trivy:ignore:<ID>`
- AWS Lambda (container image + Function URL) via Terraform in `infra/`; EventBridge keep-warm rule pings `GET /health` every 5 min (toggle: `keep_warm_enabled` module var)
- **CD (031):** `ci.yml` runs `make check`'s targets as parallel jobs (frontend / backend / infra) behind a fan-in `check` job (the ruleset's required status; keep that name); backend pytest runs under xdist (one testcontainers postgres per worker). `deploy-dev.yml` — one job per stage: CI checks → Build image → Deploy dev → Smoke test dev → Mark verified (credential-only jobs use `environment: {name: dev, deployment: false}`); merge to main → build once on an arm64 runner → `pktx-dev:sha-<sha>` → `terraform apply` pinned to the digest → `scripts/deploy/smoke.sh` → tag `verified-<sha>`); `deploy-prod.yml` (Resolve release → Deploy prod → Smoke test prod; GitHub Release `v*` (CalVer `vYYYY.MM.DD[.N]` UTC, published by `make release` → `scripts/deploy/release.sh`; package versions stay `0.0.0`) or `workflow_dispatch(tag)` for rollback → `production` Environment reviewer → `crane copy` the verified digest to `pktx-prod` → apply → smoke); `plan.yml` posts `terraform plan` of `shared`/`dev`/`prod` on same-repo PRs. Steps live in `scripts/deploy/*.sh` (shared with break-glass `make deploy`). AWS via GitHub OIDC only: `infra/shared` (owner-applied, never by CI) holds the OIDC provider, read-only `pktx-gha-plan`, and `pktx-gha-deploy-<env>` roles scoped to `pktx-<env>*` (no SSM access) that may only create roles under the `pktx-<env>-lambda-boundary` permissions boundary — a new Terraform resource type needs its actions added there. Terraform 1.17 (CI pin, Renovate-bumped) + AWS provider `~> 6.73`, lock files committed with darwin_arm64/linux_amd64/linux_arm64 hashes, S3 native state locking (`use_lockfile`, no DynamoDB). ECR tags are immutable; Lambda `image_uri` is `repo@digest` (`image_digest` var, no default). The image carries no per-env config: `SPAStaticFiles` fills `%PKTX_CLERK_PUBLISHABLE_KEY%` in `index.html` from `CLERK_PUBLISHABLE_KEY` (served `no-cache`; `vite dev` falls back to `VITE_CLERK_PUBLISHABLE_KEY`). **Secrets (038)** are never in Terraform or CI: four SecureStrings under `/pktx/<env>/` (`secret_names` in `infra/<env>/main.tf` ↔ `SECRET_PARAMETERS` in `pktx/secrets.py`, a test checks they match) are read at cold start by `load_ssm_secrets()` when `PKTX_SSM_PREFIX` is set (fills unset env vars, fails start naming the missing parameter); public config (`public_url`, Clerk publishable key / issuer / OAuth client id) is tfvars. Rotation = `put-parameter` + recycle; owner check `scripts/deploy/check-secrets.sh`. **Version (039):** image carries `PKTX_GIT_SHA` (Docker build arg); `PKTX_VERSION` is deploy-time (tf var `app_version`, `apply.sh <env> <digest> <version>`: tag in prod, `dev-<sha7>` in dev, `local` unset) → `/health` `version`/`sha`, MCP `serverInfo.version`, `index.html` meta `pktx-version`/`pktx-git-sha` (filled by `SPAStaticFiles`) → `components/AppFooter` (faint in-flow page footer, seen at the bottom of the page: after `main` in the shell — `.app-footer` clears the phone tab bar — and in `LandingPage`); `smoke.sh <url> <version>` asserts it. **Monitoring (021):** Sentry, off unless a DSN is set — `SENTRY_DSN` (backend, `pktx/monitoring.py`, init in `main()`) and `SENTRY_FRONTEND_DSN` (served as `index.html` meta `pktx-sentry-dsn`; `vite dev` reads `VITE_SENTRY_DSN`; `services/monitoring.ts`). DSNs are public tfvars, not SSM. `release` = `PKTX_VERSION`, `environment` = `PKTX_ENVIRONMENT` (tf sets it; else `local`), user = Clerk `sub` only; `data_collection`/`dataCollection` keep bodies, query strings, cookies, headers, frame locals and MCP args out — never loosen without a privacy reason. Expected errors (`ValueError`, `ToolError`, 4xx) are filtered; `raises_tool_error` reports unexpected tool exceptions (FastMCP swallows them). Frontend: `AppErrorBoundary` at the root, React Query 5xx/network errors reported, `withMonitoredRoutes(Routes)`, Feedback in `AppFooter` (`showFeedback`, signed-in shell) + `UserMenu`. No Session Replay. CloudWatch errors alarm → SNS `pktx-<env>-alerts` → `alert_email`. **Migrations must be expand → contract** (previous release keeps working on the new schema). Runbook: `docs/deployment.md`.

## Recent Changes
- 021-error-tracking: Sentry for backend + frontend (errors, 10% traces, logs, user feedback widget), privacy-locked data collection, root error boundary, React Query error reporting, `VersionBadge` → `AppFooter` with a Feedback link; CloudWatch errors alarm now emails via SNS (`alert_email`); new deps `sentry-sdk`, `@sentry/react`; new env `SENTRY_DSN`, `SENTRY_FRONTEND_DSN`, `PKTX_ENVIRONMENT`
- 039-release-versioning: CalVer release tags `vYYYY.MM.DD[.N]` via `make release` (checks Deploy dev, publishes the GitHub Release); package versions pinned `0.0.0`; running version shown in a faint UI page footer, `/health`, MCP `serverInfo.version` — sha baked into the image, version set at deploy (tf var `app_version`), so the build-once digest is unchanged
- 038-runtime-secrets: app reads its 4 secrets from SSM at cold start (`pktx/secrets.py`, `PKTX_SSM_PREFIX`, new dep `boto3`); Terraform drops SSM data sources and forgets the parameters (`removed` blocks); public config moves to tfvars; CI plan + deploy roles lose all SSM read/decrypt; exec role reads exactly `secret_names`; rotation without apply; no rollback across 038
- 031-continuous-deployment: CI deploys — merge to main auto-deploys dev (build once, digest-pinned, smoke-tested, tagged verified), GitHub Release promotes the same digest to prod behind a `production` reviewer gate, `workflow_dispatch` rollback, PR `terraform plan` comment; GitHub OIDC with per-env least-privilege roles + permissions boundary (`infra/shared`); immutable ECR tags + lifecycle policy; Clerk publishable key injected into `index.html` at serve time (new env `CLERK_PUBLISHABLE_KEY`); `make deploy` reduced to break-glass over `scripts/deploy/*`; `make check` adds actionlint + shellcheck; expand → contract migration rule
- 037-note-export: notes download as a letter PDF (`GET /api/notes/{id}/pdf`, default resume's header, markdown rendered as a data tree, same six themes) and copy as plain text; Typst templates split into shared `theme.typ` + `resume.typ` + `letter.typ`; `PdfDownload` moved to `components/`; new direct deps `markdown-it-py` (backend), `unified` + `remark-parse` (frontend, already installed transitively)
- 035-mcp-tool-errors: every MCP tool raises `ToolError` (rollback + `isError`) instead of returning `"Error: ..."`; writes return structured objects; link tool types are a `Literal` enum; shared `tests/mcp_client.Mcp`
- 034-json-resume-schema: JSON Resume (jsonresume.org) is the canonical resume shape, stored as JSONB; `basics` replaces contact + summary; skills are keyword groups; ids-only entry addressing; reorder + whole-document import; resume REST/MCP reshaped (10 MCP tools); `enabled_sections`, contact keys/presets and every legacy path removed; schema v16 → v17 (reshape, date normalisation, newest-first period sections)
- 033-resume-sections: section registry + stable entry ids; fixed section order with optional sections added from a fixed list; new sections (projects, certifications, awards, publications, volunteer, languages, contact as key/value details); schema v14 → v16 (backfill entry ids; contact links → `contact.fields`)
- 029-pyjwt: python-jose → PyJWT for REST Clerk JWT verification (drops `ecdsa`/`rsa`/`pyasn1` and the PYSEC-2026-1325 pip-audit waiver); RS256 pinned, unusable JWKS entries → 401
- 028-security-scanning: Renovate + Trivy (replaces Checkov) + pip-audit + npm audit + ruff `S`; new `security.yml` (PR + weekly); Dockerfile on node 22, all images digest-pinned, runtime drops system pip/setuptools and applies Debian security updates; Actions SHA-pinned with read-only `permissions`; vulnerable deps bumped; unused `clerk-backend-api` dropped
- 027-security-fixes: fail-closed user scoping (required `user_id`, owner checks in SQL, 404 not 403), legacy `/api/resume*` routes removed, per-request pooled connection + transaction, http(s)-only URLs (server + `ExternalLink`), tag/length validation, REST JWT `azp` check (new optional env `CLERK_AUTHORIZED_PARTIES`), `PKTX_USER_ID` stdio-only, JWKS refetch throttle, 1 MB body cap; schema v13 → v14 (data repair)
- 025-mcp-auth-spec-gaps: FastMCP 2.14.5 → 3.4.7; MCP 2025-11-25 gaps closed — CIMD client ids (`enable_cimd`), proxy tokens audience-bound to `<public>/mcp`, root `/.well-known/oauth-protected-resource` alias; new optional env `PKTX_EXTRA_CLIENT_REDIRECT_URIS`
- 017-oauth-dcr-proxy: MCP auth moved to FastMCP `OAuthProxy` (local DCR, loopback-tolerant), proxy state persisted in PostgreSQL (`oauth_kv`, schema v13); new env `CLERK_OAUTH_CLIENT_ID` / `CLERK_OAUTH_CLIENT_SECRET`
- feat-015-tags-handling: Added Python 3.11+ (backend); TypeScript 5.x / React 18 (frontend) + FastAPI ≥0.100.0, FastMCP ≥2.3.0, React 18, Vite 6, Vitest 2 — all existing, no new deps
- feature/002-ci-pipeline: Added Python 3.11 (minimum supported per pyproject.toml) + GitHub Actions, `astral-sh/setup-uv` action

