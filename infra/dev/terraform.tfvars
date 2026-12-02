environment        = "dev"
aws_region         = "us-west-2"
memory_size        = 512
timeout            = 30
log_retention_days = 7
error_threshold    = 1

# Public app config (not secrets; secrets are SSM-only, read by the app).
public_url            = "https://dev-pktx.nathanhadzariga.com"
clerk_publishable_key = "pk_test_bGlnaHQtbWFsbGFyZC03LmNsZXJrLmFjY291bnRzLmRldiQ"
clerk_issuer          = "https://light-mallard-7.clerk.accounts.dev"
clerk_oauth_client_id = "7zHBLoTFIM2gkDqd"

# Sentry (public DSNs; environment tag tells dev from prod in the same projects).
sentry_dsn          = "https://871dad1f316ce5257e797f60ba5a2fea@o4512525150650368.ingest.us.sentry.io/4512525179944960"
sentry_frontend_dsn = "https://c7a297d0994cc25c0c258865289f762c@o4512525150650368.ingest.us.sentry.io/4512525180076032"

# CloudWatch alarm email (SNS). Set to receive alerts; confirm the subscription once.
# alert_email = "you@example.com"

# Hosted MCP client callbacks (loopback clients need no entry here).
extra_client_redirect_uris = [
  "https://chatgpt.com/connector/oauth/*",
  "https://chatgpt.com/connector_platform_oauth_redirect",
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
  "https://vscode.dev/redirect",
  "https://www.cursor.com/agents/mcp/oauth/callback",
]

# REST JWT `azp` origins on top of the public URL origin (local Vite dev server).
authorized_parties = [
  "http://localhost:5173",
]
