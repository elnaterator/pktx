# Deploying to AWS

pktx runs on **AWS Lambda** (arm64) as container image in **ECR**. All resources in Terraform under `infra/`:

| Stack | What | Applied by |
|---|---|---|
| `infra/shared` | GitHub OIDC provider, CI roles, Lambda permissions boundaries | owner, by hand (CI only plans) |
| `infra/dev`, `infra/prod` | ECR, Lambda + Function URL, exec role, KMS, logs, alarm + SNS, keep-warm | CI (`deploy-dev.yml`, `deploy-prod.yml`); `make deploy` = break-glass |

Each stack: own S3 state bucket, S3 lock file (`use_lockfile`, no DynamoDB). CI: Terraform 1.17, AWS provider 6.x, hashes pinned in committed `.terraform.lock.hcl`. Database = Neon PostgreSQL.

## How a change ships

Diagram: [github-actions.md](github-actions.md).

```
PR ──► ci.yml: Frontend | Backend | Infra + CI lint ──► check      plan.yml: terraform plan → sticky PR comment
merge to main ──► deploy-dev.yml:
   CI checks ──► Build image (ONCE → pktx-dev:sha-<sha>) ──► Deploy dev (apply @digest)
   ──► Smoke test dev ──► Mark verified (tag pktx-dev:verified-<sha>)
release v* ──► deploy-prod.yml:
   Resolve release ──► Deploy prod [production reviewer approves]
   (copy verified digest → pktx-prod, apply @digest) ──► Smoke test prod
```

One job per stage → Actions graph = pipeline. Credential-only jobs (build, mark verified) use `dev` env with `deployment: false`. Smoke jobs get no AWS creds. `check` = required status; passes only if all three CI jobs pass.

- **Build once, promote artifact.** Image has no per-env config; server injects Clerk publishable key into `index.html` at serve time. Prod runs byte-identical image dev smoke-tested. `deploy-prod` refuses commit with no `verified-<sha>` image, checks prod digest = dev digest.
- **Lambda pinned by digest via Terraform** (`image_uri = repo@sha256:…`). ECR tags immutable. State never drifts from what runs.
- **No AWS keys in GitHub.** OIDC only. Each role trusts one subject:

  | Role | Trusted subject | Can |
  |---|---|---|
  | `pktx-gha-plan` | `<prefix>:pull_request` | read only (no lock, no writes) |
  | `pktx-gha-deploy-dev` | `<prefix>:environment:dev` | `pktx-dev*` only; no SSM |
  | `pktx-gha-deploy-prod` | `<prefix>:environment:production` | `pktx-prod*` only + read `pktx-dev` images; no SSM |

  `<prefix>` = repo OIDC subject prefix. Repo uses immutable subject claims → `repo:elnaterator@1914672/pktx@1152434568` (owner + repo ids): renamed/re-created repo can't assume roles. Var `github_sub_prefix` in `infra/shared`.

  Deploy roles may only create/modify IAM roles `pktx-<env>-*` carrying boundary `pktx-<env>-lambda-boundary`. Can't remove boundary, delete ECR repos/images, or touch other env. Plan runs only on same-repo PRs (forks get no OIDC token).
- **Deploys never overlap.** One concurrency group per env, never cancels running. Newer queued run replaces older queued → tip of `main` lands.
- **Smoke test** (`scripts/deploy/smoke.sh`) after every deploy; failure fails run, failed dev image never verified:
  - `GET /health` 200 + reports version just deployed
  - unauthenticated `POST /mcp` → 401 + OAuth challenge
  - `GET /` serves SPA with injected key

---

## Prerequisites (owner laptop)

| Tool | Install | For |
|---|---|---|
| [Terraform](https://developer.hashicorp.com/terraform/install) 1.11+ (CI 1.17) | `brew install terraform` | everything |
| [AWS CLI](https://aws.amazon.com/cli/) 2.x | `brew install awscli` | bootstrap, secrets |
| Docker + `buildx` | Docker Desktop | break-glass `make deploy ENV=dev` |
| [crane](https://github.com/google/go-containerregistry) | `brew install crane` | break-glass `make deploy ENV=prod` |
| actionlint, shellcheck | `brew install actionlint shellcheck` | `make check` |

Owner AWS creds (`aws configure` / `AWS_PROFILE`) needed only for bootstrap, secrets, break-glass.

### Values to collect

**Secrets** — only in SSM Parameter Store, SecureStrings under `/pktx/{env}/`. Terraform + CI never see them; app reads at cold start with exec role (`backend/src/pktx/secrets.py`, enabled by `PKTX_SSM_PREFIX`). List = `secret_names` in `infra/{env}/main.tf`.

| SSM `/pktx/{env}/…` | From |
|---|---|
| `database_url` | Neon console → connection string (`?sslmode=require`) |
| `clerk_secret_key` | Clerk → API Keys (`sk_test_…` / `sk_live_…`) |
| `clerk_webhook_secret` | Clerk → Webhooks → endpoint `<public_url>/api/webhooks/clerk` → signing secret |
| `clerk_oauth_client_secret` | Clerk → OAuth applications → app below |

**Public config** — `infra/{env}/terraform.tfvars` (served to browsers or in redirects, not secret):

| tfvar | From |
|---|---|
| `public_url` | public origin: Function URL (known after first deploy) or custom domain |
| `clerk_publishable_key` | Clerk → API Keys (`pk_…`); injected into `index.html` |
| `clerk_issuer` | Clerk → API Keys → Frontend API URL; JWKS URL derived |
| `clerk_oauth_client_id` | Clerk → OAuth app, redirect `<public_url>/auth/callback` |
| `sentry_dsn` | Sentry `pktx-server` DSN. Empty = off |
| `sentry_frontend_dsn` | Sentry `pktx-frontend` DSN. Empty = frontend tracking + Feedback link off |
| `alert_email` | CloudWatch alarm emails. Optional ([monitoring](#monitoring-and-alerts)) |

Also tfvars: `extra_client_redirect_uris`, `authorized_parties`, sizing. Image digest never in tfvars; deploy scripts pass it. All app env vars: [configuration.md](configuration.md).

---

## One-time bootstrap

### 1. Remote state (per stack)

```bash
./infra/bootstrap.sh shared
```

```bash
./infra/bootstrap.sh dev
```

```bash
./infra/bootstrap.sh prod
```

Each creates versioned, encrypted, private bucket `pktx-terraform-state-<stack>` (state + lock). Not Terraform-managed (circular).

### 2. CI identity (`infra/shared`)

```bash
make apply-shared
```

`init` + `apply`; shows plan, waits for `yes`. Refuses in CI.

```bash
terraform -chdir=infra/shared output
```

Account already has GitHub OIDC provider? Import first: address `aws_iam_openid_connect_provider.github`, ID `arn:aws:iam::<account>:oidc-provider/token.actions.githubusercontent.com`.

Re-run `make apply-shared` whenever a PR changes it. CI never applies it — role must not widen own permissions.

### 3. GitHub settings

All free on public repo.

1. **Environments → `dev`**: branches = `main` only. Var `AWS_ROLE_ARN` = `deploy_role_arns["dev"]`.
2. **Environments → `production`**: required reviewer = you; branches/tags = Selected, tag rule `v*`; var `AWS_ROLE_ARN` = `deploy_role_arns["prod"]`.
3. **Actions → Variables (repo)**: `AWS_PLAN_ROLE_ARN` = `plan_role_arn` (unset → `plan.yml` skips). Optional `AWS_REGION` (default `us-west-2`), `TF_PLAN_STACKS` (default `shared dev prod`; drop `prod` until its state exists).
4. **Rulesets → `main`**: required checks `check`, `plan`, `image`, `iac-secrets`.

No AWS secrets in GitHub. Found `AWS_ACCESS_KEY_ID` in repo secrets? Delete it.

### 4. First deploy of an environment

App won't start until secrets exist. With owner creds:

1. Fill public config in `infra/{env}/terraform.tfvars`.
2. Create each secret in `secret_names`.
3. Check (prints names only).
4. Deploy: dev = merge to `main` or `make deploy ENV=dev`; prod = release (below).

```bash
aws ssm put-parameter --region us-west-2 --name /pktx/dev/database_url \
  --value "postgresql://..." --type SecureString --overwrite
```

```bash
scripts/deploy/check-secrets.sh dev
```

Without custom domain, `public_url` (and Clerk webhook + OAuth redirect depending on it) known only after Function URL exists. Deploy, set it, deploy again.

---

## Releasing to prod

CalVer `vYYYY.MM.DD` (UTC), `.1`, `.2`… for more same day. Number = when prod got build; compatibility kept by how changes are made (expand → contract, additive MCP changes), not signalled. `pyproject.toml` / `package.json` stay `0.0.0`.

1. Commit's **Deploy dev** run must be green (tags `verified-<sha>`).
2. `make release` — checks Deploy dev run, picks next free tag, confirms, publishes Release with generated notes. Release creates tag; don't push one.
3. Approve **production** deployment in Actions.
4. Workflow copies verified image → `pktx-prod`, applies Terraform at release commit, smoke tests.

```bash
make release                      # origin/main
make release SHA=<sha>            # specific dev-verified commit
make release DRY_RUN=1            # print tag + commit, publish nothing
```

**Running version.** Image carries commit (`PKTX_GIT_SHA`, build arg). Version = deploy-time config so one image serves both envs: tf var `app_version` → Lambda `PKTX_VERSION` (`apply.sh`: release tag in prod, `dev-<sha7>` in dev, `local` unset). Shown in UI footer (links to release), `GET /health` (`version`, `sha`), MCP `serverInfo.version`. `terraform plan` reads running value back (`scripts/deploy/current-version.sh`) → no version drift in plans.

### Rollback

One step. Infra + image both go back (Terraform runs from tag's commit). Still needs approval.

```bash
gh workflow run deploy-prod.yml -f tag=v2026.11.20
```

Prod ECR keeps 30 newest release images (`images_to_keep`). Older → re-promote from dev, only while dev still has them.

Safe only if old code reads current schema (next section). Never roll back past 038 ([why](#one-time-cutover-from-terraform-held-secrets-038)).

---

## Database migrations: expand → contract

Dev runs ahead of prod; rollback runs old code on migrated schema. Every migration in `backend/src/pktx/migrations.py` must be **forward-compatible**: previous release keeps working on new schema.

- **Expand first:** add nullable columns/tables, backfill. Never rename/drop column released code reads or writes.
- **Contract later:** drop/rename in later release, once no deployed release (incl. rollback target) uses old shape.
- Can't split? Roadmap item needs explicit plan: downtime, feature flag, or no rollback for that release.

---

## Updating secrets

Secrets only in SSM; nothing secret in state or Lambda config. Read once per cold start → rotate = write new value, recycle instances. No apply, no deploy.

```bash
aws ssm put-parameter --region us-west-2 --name /pktx/prod/database_url \
  --value "postgresql://..." --type SecureString --overwrite
```

```bash
aws lambda update-function-configuration --region us-west-2 --function-name pktx-prod \
  --description "secrets rotated $(date -u +%FT%TZ)"
```

Config change retires warm instances; next request cold-starts, reads new value. Next apply resets description (harmless).

Public config (tfvars) change = normal infra change: merge, release for prod.

### One-time cutover from Terraform-held secrets (038)

Pre-038, Terraform read every SSM value into state + Lambda env. After 038 reaches prod:

1. Apply `infra/shared` by hand → CI roles lose SSM read/decrypt. Only now: cutover deploy itself runs under old roles.
2. Delete unused non-secret params (`pktx_public_url`, `clerk_publishable_key`, `clerk_issuer`, `clerk_jwks_url`, `clerk_oauth_client_id`) in both envs.
3. Rotate all four secrets, recycle.
4. Delete state-bucket object versions from before cutover — they hold old values (`aws s3api list-object-versions --bucket pktx-terraform-state-<env>`, then `delete-object --version-id` each).

**No rollback across 038**: pre-038 Terraform would re-create SSM params it no longer manages; pre-038 image expects secrets in env vars. Fix forward.

---

## Break-glass: `make deploy`

When GitHub Actions is down. Owner creds + clean tree. Same `scripts/deploy/*` as CI:

```bash
make deploy ENV=dev    # ensure-base (ECR) → build-push sha-<HEAD> → apply (prompts) → smoke → mark verified
```

```bash
make deploy ENV=prod   # ensure-base → promote verified-<HEAD> → apply (prompts) → smoke
```

`ENV=prod` skips reviewer gate (owner creds) but still refuses image dev didn't verify.

### Infra-only change

Merge → CI applies dev with current image. Prod: release. Plan locally first:

```bash
terraform -chdir=infra/dev plan -var "image_digest=$(scripts/deploy/current-digest.sh dev)"
```

---

## Security scanning + updates (one-time GitHub settings)

`ci.yml` runs `make check` on PRs; `security.yml` Trivy-scans image + repo every PR + Mondays; `renovate.json` drives updates (incl. SHA-pinned actions).

1. **Install Renovate**: https://github.com/apps/renovate, this repo only. Opens onboarding PR, then "Dependency Dashboard" issue.
2. **General → Pull Requests → Allow auto-merge**: on (Renovate merges patches).
3. **Rulesets → `main` → Require status checks**: `check`, `plan`, `image`, `iac-secrets`. Without them auto-merge merges untested. Check appears in picker only after it ran once.
4. **Advanced Security**: Dependabot alerts on, Dependabot security updates **off** (Renovate opens PRs); Secret Protection + Push protection on; CodeQL → Default (Python, JS/TS, Actions); **Private vulnerability reporting** on (used by [SECURITY.md](../SECURITY.md)).

Findings → **Security → Code scanning**. Weekly run only scans; to ship patched base image merge Renovate PR → dev deploys → release.

**Deferred: ECR enhanced scanning (Inspector).** Rescans deployed image as new CVEs land (CI can't). Small per-image cost. Add when prod live: `aws_ecr_registry_scanning_configuration` (`scan_type = "ENHANCED"`, `CONTINUOUS_SCAN` on `pktx-*`).

---

## Backups

Neon's, not this repo's. Nothing in Terraform.

- Neon console → project → **Settings → Storage → History retention** = PITR window (free plan max 24 h).
- Restore in Neon console: branch → *Restore*, pick timestamp.

Users back up and restore own data anytime, from account menu:

- **Export my data** → dialog shows counts, then downloads full JSON (`GET /api/export`).
- **Import my data** → pick that file, see comparison (`POST /api/import/preview`, no writes), then `POST /api/import?mode=`:
  - `merge`: adds new, skips identical, adds second copy when same entry differs. Never changes existing rows.
  - `overwrite`: deletes all career data of user, then loads file. Account + MCP connections stay.
- One transaction: rejected file changes nothing. Max 4 MiB (Lambda caps request at 6 MB).
- Accepts export `schema_version` from `MIN_IMPORT_SCHEMA_VERSION` to current (`migrations.py`). Migration changes export shape → raise minimum, or convert old files.

---

## Monitoring and alerts

Both optional:

- **Sentry** (org `nathan-hadzariga`, projects `pktx-server` + `pktx-frontend`): unhandled backend exceptions (REST + MCP tools), `pktx` logger `ERROR`, frontend crashes + 5xx/network failures, traces (10% deployed), logs. Tags: `release` = `PKTX_VERSION`, `environment` = `dev`/`prod`, Clerk user id only. Never sent: request bodies, query strings, cookies, most headers, frame locals, MCP tool args (`backend/src/pktx/monitoring.py`, `frontend/src/services/monitoring.ts`). Don't loosen without privacy reason. **Feedback** link (footer, user menu) → Sentry User Feedback. New issues email owner. Expected errors (4xx, `ToolError`) not reported.
- **CloudWatch**: alarm `pktx-<env>-errors` → SNS `pktx-<env>-alerts`. Set `alert_email` in tfvars (or `TF_VAR_alert_email` for break-glass), apply, click AWS confirmation link once.

DSNs public by design → tfvars, never SSM. Rotate: new key in Sentry project, update tfvars, deploy. Test alarm: `aws cloudwatch set-alarm-state --alarm-name pktx-dev-errors --state-value ALARM --state-reason test`.

Frontend stack traces not source-mapped yet (release name is deploy-time; upload would need build-time Sentry token).

---

## Destroying an environment

> **Warning**: Irreversible. Deletes all AWS resources (Lambda, ECR images, IAM roles, CloudWatch data). SSM secrets not Terraform-managed — delete by hand (`aws ssm delete-parameters`).

Owner creds (deploy roles can't delete ECR repos):

```bash
terraform -chdir=infra/{env} destroy -var "image_digest=$(scripts/deploy/current-digest.sh {env})"
```

State bucket survives `destroy` (not Terraform-managed). Remove manually if needed:

```bash
aws s3 rb s3://pktx-terraform-state-{env} --force
```

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `configure-aws-credentials`: "Not authorized to perform sts:AssumeRoleWithWebIdentity" | token `sub` ≠ trusted subject: wrong Environment name or repo OIDC prefix changed | Environment must be exactly `dev` / `production`; compare `gh api repos/elnaterator/pktx/actions/oidc/customization/sub` with `github_sub_prefix`, then `make apply-shared` |
| Deploy `AccessDenied` on new resource type | Terraform added resource deploy role can't manage | extend env statement in `infra/shared/main.tf` (resource-scoped), apply by hand |
| `deploy-prod`: "no pktx-dev:verified-<sha>" | commit never passed dev deploy | re-run **Deploy dev** for it, or release a commit that did |
| `x-amzn-Remapped-www-authenticate` instead of `WWW-Authenticate` | Function URLs reserve that header | expected; clients fall back to `/.well-known/oauth-protected-resource/mcp` (smoke checks). Restore via Cloudflare response header transform |
| Smoke: `GET / lacks the injected Clerk publishable key` | `clerk_publishable_key` tfvar wrong/empty | fix tfvars, merge |
| Lambda 502 | app failed to start; Web Adapter got no readiness | `aws logs tail /aws/lambda/pktx-{env} --follow` |
| Lambda 500 | app errored on request | logs → Python traceback |
| `SecretsError: SSM secrets not ready: /pktx/<env>/<name> (missing)` | secret missing or still `TO_BE_SET` | `scripts/deploy/check-secrets.sh <env>`, set, recycle |
| `SecretsError: could not read secrets under …: AccessDeniedException` | exec role can't read param (not in `secret_names`, or boundary changed) | add to `secret_names` in `infra/<env>/main.tf`, merge |
| `exec format error` | wrong arch | CI builds arm64; locally use `make deploy` (`--platform linux/arm64`) |
| Build 429 pulling `public.ecr.aws/...` | ECR Public anonymous rate limit | `build-push.sh` retries 3×; re-run job |
| `terraform init` "bucket not found" | state bucket not bootstrapped | `./infra/bootstrap.sh <stack>` |
| PR plan fails for `prod` | prod not bootstrapped | repo var `TF_PLAN_STACKS=shared dev` until it is |
| MCP sign-in fails at `/authorize`, redirect URI error | hosted client callback not allowlisted | add to `extra_client_redirect_uris` in tfvars, merge ([list](connecting-assistants.md#hosted-clients)) |
