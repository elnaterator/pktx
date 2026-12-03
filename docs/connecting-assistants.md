# Connecting AI assistants

Easiest path: open `<your-server>/connect` in pktx. Pick assistant → copy-ready steps, configs, install links (Claude, ChatGPT / Codex, ChatGPT web, Claude Code, Cursor, VS Code, Grok Build, Kiro, Devin Desktop, Zed, Cline). That page is source of truth — data in `frontend/src/components/connect/connectAssistants.ts`.

Short version: add bare MCP URL, no key. Client opens browser to sign in ([how](mcp-auth.md)).

```bash
claude mcp add --transport http pktx https://your-pktx-server.com/mcp
```

```json
{ "mcpServers": { "pktx": { "url": "https://your-pktx-server.com/mcp" } } }
```

(Cursor: `.cursor/mcp.json`. Kiro: `.kiro/settings/mcp.json`.)

## Desktop / CLI clients

Sign in over loopback callback (`http://127.0.0.1:<port>/...`). Allowed by default — no server config.

## Hosted clients

ChatGPT web, Claude web, VS Code web, Cursor agents call back to their own HTTPS URL (or custom scheme), so server must allowlist it. Terraform: `extra_client_redirect_uris` in `infra/<env>/terraform.tfvars`. Elsewhere set env var:

```bash
PKTX_EXTRA_CLIENT_REDIRECT_URIS=https://chatgpt.com/connector/oauth/*,https://chatgpt.com/connector_platform_oauth_redirect,https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback,https://vscode.dev/redirect,cursor://anysphere.cursor-mcp/oauth/callback,https://www.cursor.com/agents/mcp/oauth/callback
```

Unlisted client fails at `/authorize` with *"Redirect URI ... does not match allowed patterns"* — error prints exact URI to add.

## Self-hosting tip

`PKTX_PUBLIC_URL` must be URL clients actually reach — it is OAuth audience + metadata base. Mismatch = sign-in fails.
