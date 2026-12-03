# GitHub Actions workflows

Every job in `.github/workflows/`, grouped by trigger. Solid arrows are `needs:`
dependencies; dotted arrows hand off between workflows.

```mermaid
flowchart LR
    %% ---------- Triggers ----------
    PR([pull_request])
    PUSH([push to main])
    SCHED([schedule: Mon 13:00 UTC])
    REL([release published v*])
    DISPATCH([workflow_dispatch])

    %% ---------- ci.yml ----------
    subgraph CI["ci.yml — CI (also workflow_call)"]
        direction TB
        ci_fe[Frontend<br/>lint · audit · test]
        ci_be[Backend<br/>lint · typecheck · audit · pytest xdist]
        ci_infra[Infra + CI lint<br/>Trivy IaC · actionlint · shellcheck]
        ci_check{{check<br/>fan-in · required status}}
        ci_fe --> ci_check
        ci_be --> ci_check
        ci_infra --> ci_check
    end

    %% ---------- plan.yml ----------
    subgraph PLAN["plan.yml — Terraform plan"]
        plan_job[plan<br/>shared / dev / prod<br/>sticky PR comment]
    end

    %% ---------- security.yml ----------
    subgraph SEC["security.yml — Security"]
        direction TB
        sec_deps[deps<br/>pip-audit + npm audit<br/>not on PRs]
        sec_image[image<br/>docker build + Trivy image<br/>SARIF + HIGH/CRITICAL gate]
        sec_iac[iac-secrets<br/>Trivy misconfig + secrets<br/>SARIF]
    end

    %% ---------- deploy-dev.yml ----------
    subgraph DEV["deploy-dev.yml — Deploy dev"]
        direction TB
        dev_checks[CI checks<br/>calls ci.yml]
        dev_build[Build image<br/>arm64 · push pktx-dev:sha-&lt;sha&gt;]
        dev_deploy[Deploy dev<br/>terraform apply pinned to digest]
        dev_smoke[Smoke test dev<br/>smoke.sh]
        dev_verify[Mark verified for prod<br/>tag verified-&lt;sha&gt;]
        dev_checks --> dev_build --> dev_deploy --> dev_smoke --> dev_verify
        dev_build --> dev_verify
        dev_deploy --> dev_verify
    end

    %% ---------- deploy-prod.yml ----------
    subgraph PROD["deploy-prod.yml — Deploy prod"]
        direction TB
        prod_resolve[Resolve release<br/>find verified digest]
        prod_deploy[Deploy prod<br/>production reviewer gate<br/>crane copy → pktx-prod · apply]
        prod_smoke[Smoke test prod]
        prod_resolve --> prod_deploy --> prod_smoke
        prod_resolve --> prod_smoke
    end

    %% ---------- Trigger wiring ----------
    PR --> CI
    PR -->|same-repo PRs only| PLAN
    PR --> sec_image
    PR --> sec_iac
    SCHED --> SEC
    DISPATCH -->|manual scan| SEC
    PUSH --> dev_checks
    dev_checks -. workflow_call .-> CI
    REL --> prod_resolve
    DISPATCH -->|tag input = rollback| prod_resolve
    dev_verify -. verified digest promoted .-> prod_resolve
```

Notes:

- `deploy-dev` and `deploy-prod` each use a concurrency group with
  `cancel-in-progress: false`: deploys never overlap or abort mid-apply.
- `plan` is skipped (counts as passing) on fork PRs or before `infra/shared` is
  bootstrapped (`vars.AWS_PLAN_ROLE_ARN` unset).
- `make release` (`scripts/deploy/release.sh`) publishes the GitHub Release that
  starts `deploy-prod`.
