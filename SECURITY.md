# Security policy

## Report a vulnerability

Report privately via GitHub: **Security tab → Report a vulnerability**. No public issues for security bugs.

Include: affected endpoint/component, repro steps, impact. Expect acknowledgement within a few days.

## Supported versions

Only latest release (`vYYYY.MM.DD[.N]`) and `main` get fixes.

## What's in place

- Fail-closed per-user data scoping, enforced in SQL ([backend.md](docs/backend.md#data-access-rules-027))
- OAuth2 for MCP, audience-bound tokens, no API keys ([mcp-auth.md](docs/mcp-auth.md))
- Secrets only in SSM, never Terraform/CI ([deployment.md](docs/deployment.md#updating-secrets))
- Scanning: ruff `S`, pip-audit, npm audit, Trivy (IaC, image, secrets), CodeQL, Renovate ([CONTRIBUTING.md](CONTRIBUTING.md#security-checks))
