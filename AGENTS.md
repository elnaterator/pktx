# pktx

Self-host server for career data (resumes, apps, accomplishments, notes, contacts). React SPA + FastAPI REST `/api` + FastMCP `/mcp`. PG16. AWS Lambda via Terraform.

Docs idx: [docs/README.md](docs/README.md). Deep detail lives there; this file = rules + map.

## Cmds

```bash
make setup      # uv sync + npm ci
make check      # all: lint+typecheck+audit+test+Trivy IaC+actionlint/shellcheck. Must pass pre-PR
make test | lint | format | build
make run        # docker compose (app+pg)
make run-local  # build FE, run BE local
make inspector  # MCP Inspector → localhost:8000/mcp. MCP_URL=… INSPECTOR_VERSION=…
cd backend  && make check|test|lint|run|format   # uv run pytest / ruff / pyright / pip-audit
cd frontend && make check|test|lint|run|build    # vitest / eslint / vite. FE format = no-op (no prettier)
cd frontend && make e2e    # Playwright smoke. Not in `make check` or CI
make release    # CalVer GH Release → prod deploy. DRY_RUN=1
make deploy ENV=dev|prod   # break-glass only
make apply-shared          # owner-only, infra/shared
```

BE tests need Docker (testcontainers PG).

Playwright (`frontend/e2e/`, cfg `frontend/playwright.config.ts`):
- First time / after Playwright bump: `cd frontend && npx playwright install chromium`.
- `make e2e` starts + stops own Vite server on `127.0.0.1:4173`. Port must be free. No BE, DB or Clerk acct: Clerk = `e2e/clerkStub.tsx`, `/api/*` mocked per spec via `page.route`.
- One test / visible browser: `npx playwright test -g "<title>"` / `npx playwright test --headed`.

## Layout

```
frontend/src/
  pages/<name>/      # page-only comps (home resumes applications accomplishments notes contacts connect)
  components/        # shared (≥2 pages) + UI primitives
  hooks/             # queries/ (TanStack per resource), useDebouncedSearch useResourceId useStoredState useCopyToClipboard
  services/api/      # per-resource + client.ts (fetch/auth/err) + barrel
  types/  styles/tokens.css  theme/  __tests__/
backend/src/pktx/
  server.py          # FastAPI+MCP entry
  api/routes.py      # REST
  tools/*_tools.py   # MCP, errors.py
  *_service.py       # biz logic, 1/resource, shared REST+MCP
  database.py migrations.py db.py validation.py auth.py oauth_store.py config.py secrets.py monitoring.py
  json_resume.py resume_sections.py pdf_service.py markdown_blocks.py templates/*.typ export_service.py
backend/tests/{unit,contract,integration}/
infra/{shared,dev,prod}/   scripts/deploy/*.sh   .github/workflows/
specs/lite/  # roadmap.md + NNN-*-plan.md (speclite). specs/archive/ = old spec-kit
research/    # speclite-roadmap findings
```

## Workflow

Autonomous agents: always use speclite in `full-auto` mode (`/speclite-mode full-auto`, then `/speclite-run`). Instructions → [specs/lite/README.md](specs/lite/README.md); project rules → `specs/lite/rules.md`.

`rules.md` says "caveman ultra". No caveman skill installed → don't install it, mimic:
- Drop articles, filler, pleasantries, hedging. Fragments OK. Abbrev OK (BE/FE/DB/cfg/fn/req/res).
- Arrows for causality (`X → Y`). One word when one word enough.
- Keep exact: tech terms, identifiers, paths, cmds, error text, numbers.
- Applies to chat/status/plans/research prose only. Code, commits, PR titles+bodies, user-facing docs → normal English.
- Drop style for security warnings + irreversible-action confirms; clarity first.

## Hard rules

**BE**
- Biz logic → `*_service.py` only. Never dup REST vs MCP.
- Every `database.py` fn + svc method: required `user_id: str`. Owner check in SQL. Miss → 404, never 403. Test mode user `"legacy"`.
- New route → register in `tests/integration/test_route_scoping.py` (fails on unknown).
- Conn = `db.RequestConnection`, per-req/per-tool txn. No global raw conn. Multi-step → `conn.transaction()`, no manual SAVEPOINT.
- Validate at svc boundary: `pktx.validation` (`normalize_tags`, `validate_http_url` http(s) only, `check_len`).
- MCP tool: `@raises_tool_error` under `@mcp.tool()`. `ValueError` → `ToolError` + rollback. Never return `"Error: ..."` str (commits). Create/update → obj; delete → `{id,<name>}`. Test via `tests/mcp_client.Mcp`; non-resume tools covered in `tests/contract/test_mcp_tools.py`.
- Migrations in `migrations.py`, **expand → contract**: prev release must run on new schema. Never drop/rename col released code uses.
- Resume = envelope (snake_case) + JSON Resume `data` (camelCase, JSONB). Serialize w/ `json_resume.dump()`. New section = Entry model + `Resume` field + `SectionDef` + `pdf_service._LAYOUTS` + `ListSection` literal (import checks fail on drift). → [docs/resume.md](docs/resume.md)
- PDF: payload → Typst `sys.inputs` JSON. Never splice data into Typst src. `PdfTheme` ↔ FE `PDF_THEMES` sync. Shared look in `templates/theme.typ`.
- Python 3.11+, full hints, Pydantic, ruff, pyright clean. Security noqa needs reason: `# noqa: S<code> — <why>`.

**FE**
- Page-only comp → `pages/<name>/`; shared/primitive → `components/`.
- Use primitives (`Button` `IconButton` `EditForm`+`FormField` `PanelHeader` `ListPage` `ListRow` `Modal` `ConfirmDialog` `TagList` `Chip` …), not raw styled els. → [docs/frontend.md](docs/frontend.md)
- Tokens only in `styles/tokens.css`; JS mirror `theme/` (test checks drift + undefined `var()`).
- Never `outline: none` on buttons/links.
- User URLs only via `components/ExternalLink`.
- Connect page data only in `components/connect/connectAssistants.ts`, not JSX.
- Nav items once in `components/navItems.ts`.
- TS strict, CSS Modules.

**Auth** → [docs/mcp-auth.md](docs/mcp-auth.md)
- `/mcp`: FastMCP `OAuthProxy` (`auth.build_mcp_auth`), CIMD + DCR, proxy JWT `aud=<PKTX_PUBLIC_URL>/mcp`. State in PG `oauth_kv` (Fernet), never DiskStore. Don't change `persona-oauth-kv` salt.
- REST: Clerk session JWT, `azp` ∈ `CLERK_AUTHORIZED_PARTIES`.
- stdio: `PKTX_USER_ID`, no token.

**Infra/CD** → [docs/deployment.md](docs/deployment.md), [docs/github-actions.md](docs/github-actions.md)
- Build once, promote digest. Image has no per-env config. Lambda `image_uri` = `repo@digest`. ECR tags immutable.
- Secrets only SSM `/pktx/<env>/`, read at cold start. Never in tf/CI. `secret_names` (tf) ↔ `SECRET_PARAMETERS` (`secrets.py`) — test checks.
- New tf resource type → add actions to deploy role in `infra/shared` (owner applies).
- CI fan-in job named `check` = required status. Keep name.
- Sentry privacy locked (no bodies/query/cookies/headers/locals/MCP args). Don't loosen w/o reason.
- Actions SHA-pinned, read-only `permissions`.

**Git**
- Branch `<type>/<slug>` from `main`. Conventional Commits. Atomic commits.
- Waivers: `PIP_AUDIT_IGNORE` (backend/Makefile), `.trivyignore`, inline `#trivy:ignore:<ID>`.

## Stack

Py 3.11+ · FastAPI · FastMCP ≥3.4.7 · psycopg3+pool · PyJWT · typst · markdown-it-py · sentry-sdk · uv · pytest+xdist · ruff · pyright
TS 5 · React 18 · Vite 6 · React Router 7 · TanStack Query · Clerk · lucide-react · @dnd-kit · Vitest 2 · ESLint 9
PG 16 (Neon in AWS) · Terraform 1.17 / AWS provider ~>6.73 · Lambda arm64 + Function URL · Docker · GH Actions OIDC · Trivy · Renovate
