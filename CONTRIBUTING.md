# Contributing

## Setup

Tools (install once):

| Tool | Version | Needed for |
|---|---|---|
| [uv](https://docs.astral.sh/uv/getting-started/installation/) | latest | backend |
| [Node.js](https://nodejs.org/en/download) | 22+ | frontend |
| [Docker](https://docs.docker.com/get-docker/) | any | `make run`, backend tests |
| [Trivy](https://trivy.dev/latest/getting-started/installation/) | 0.75+ | `make check` IaC scan |
| actionlint, shellcheck | latest | `make check` CI lint (`brew install actionlint shellcheck`) |
| [Terraform](https://developer.hashicorp.com/terraform/install) | 1.11+ (CI 1.17) | infra only |
| [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) | 2.x | infra only |

```bash
make setup   # uv sync + npm ci
make run     # app + Postgres via Docker Compose
```

Copy `.env.example` → `.env`, fill Clerk values ([configuration](docs/configuration.md)).

Fast inner loop:

```bash
cd backend && make run    # :8000, needs PKTX_DB_URL → Postgres
```

```bash
cd frontend && make run   # Vite :5173, HMR, proxies /api → :8000
```

Using `vite dev`: add `http://localhost:5173` to `CLERK_AUTHORIZED_PARTIES`, set `VITE_MCP_SERVER_URL=http://localhost:8000/mcp`.

## Checks

```bash
make check    # lint + typecheck + audit + test + IaC scan + CI lint. Must pass before merge; CI runs same
make format   # ruff format (backend). Frontend has no formatter yet
```

Tests: backend uses testcontainers (real Postgres, Docker must run).

- `backend/tests/unit/` — service + model logic
- `backend/tests/contract/` — REST + MCP contracts
- `backend/tests/integration/` — cross-interface flows, route scoping
- `frontend/src/__tests__/` — Vitest + React Testing Library

New behavior → tests at right layer. Bug fix → regression test.

## Security checks

`make check` fails on:

- **ruff `S`** (bandit). False positive: `# noqa: S<code> — <why safe>`. Bare `noqa` rejected.
- **pip-audit** (`make -C backend audit`) — CVEs in locked runtime deps.
- **npm audit** `--audit-level=high --omit=dev` (`make -C frontend audit`).
- **Trivy IaC** (`make tf-check`) — HIGH/CRITICAL Terraform misconfig.

CI `Security` workflow also Trivy-scans built image + repo secrets (every PR, weekly). CodeQL via GitHub default setup.

Waivers (only when no fix exists or finding doesn't apply):

| Scanner | Where | Format |
|---|---|---|
| pip-audit | `PIP_AUDIT_IGNORE` in `backend/Makefile` | ID + reason + expiry comment |
| Trivy image / secret | `.trivyignore` | ID + `exp:YYYY-MM-DD` + reason |
| Trivy IaC | inline `#trivy:ignore:<ID> <reason>` above attribute | |

Renovate (`renovate.json`): weekly grouped PRs, security fixes immediately. Patch + dev-dep updates auto-merge on green CI; minor/major wait for human.

## Conventions

Rules live in [AGENTS.md](AGENTS.md) (read it — agents and humans follow same rules). Deeper: [backend](docs/backend.md), [frontend](docs/frontend.md), [resume](docs/resume.md).

Highlights:

- Business logic in `*_service.py`, shared by REST + MCP. Never duplicate.
- Every DB/service call takes `user_id`; ownership checked in SQL; miss = 404.
- Migrations in `backend/src/pktx/migrations.py`, **expand → contract**: previous release must still work on new schema ([why](docs/deployment.md#database-migrations-expand--contract)).
- Python 3.11+, full type hints, Pydantic, ruff, pyright clean.
- TypeScript strict, CSS Modules, use UI primitives in `components/`.

## Workflow

Planned work tracked in [specs/lite/roadmap.md](specs/lite/roadmap.md), one plan per item (`specs/lite/NNN-*-plan.md`).

- Branch from `main`: `<type>/<short-slug>`, type ∈ `feat fix chore docs refactor perf test build ci`.
- [Conventional Commits](https://www.conventionalcommits.org/): `feat(scope): subject`, ≤72 chars, imperative. Atomic commits.
- PRs focused; unrelated refactors separate. Say what + why, link roadmap item.
- `infra/` PRs: CI posts `terraform plan` comment — call out any replaced resources.
- Merge to `main` → auto-deploy dev. Prod via `make release` ([deployment](docs/deployment.md#releasing-to-prod)).

## Issues

GitHub issue: repro steps, expected vs actual, logs. Security: [SECURITY.md](SECURITY.md), never public issue.
