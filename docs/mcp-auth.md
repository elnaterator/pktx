# MCP authentication

`/mcp` = OAuth2-protected resource. No API keys: assistant signs in via browser (PKCE).

## How it works

FastMCP `OAuthProxy` (built in `auth.build_mcp_auth`) sits in front of Clerk. Clients identify to **pktx**, not Clerk; pktx proxies authorize/token upstream to one static Clerk OAuth app. Fixes native-client loopback mismatch (client registers `http://localhost:PORT`, sends `http://127.0.0.1:PORT` — both accepted).

Both MCP 2025-11-25 client-id mechanisms supported:

- **Client ID Metadata Documents (CIMD)** — spec-preferred. `client_id` = HTTPS URL serving client metadata. Advertised as `client_id_metadata_document_supported` (`enable_cimd=True`).
- **Dynamic Client Registration (DCR)** — `/register` (RFC 7591), for older clients.

Flow:

1. Unauthenticated request to `/mcp` → `401`, `WWW-Authenticate` points at `/.well-known/oauth-protected-resource/mcp` (RFC 9728; also aliased at root `/.well-known/oauth-protected-resource`, see `server._add_root_resource_metadata_alias`).
2. Client reads metadata → finds pktx as authorization server.
3. Client identifies (CIMD URL or DCR), PKCE browser sign-in. Consent page (`/consent`) → Clerk login.
4. Proxy swaps Clerk code server-side, stores Clerk token encrypted in PostgreSQL, issues client a reference JWT with `aud=<PKTX_PUBLIC_URL>/mcp`.
5. Each `/mcp` call: check audience → swap JWT for stored Clerk token → re-validate it. Token for another resource rejected; Clerk revocation takes effect. Upstream Clerk token's own audience (Clerk client id) not checked — there pktx is the OAuth client, not the resource.

## Proxy state

DCR registrations, encrypted upstream tokens, JTI mappings, transient authorize state → `oauth_store.PostgresKVStore` (table `oauth_kv`), **not** local DiskStore, so shared across Lambda instances. Values Fernet-encrypted at rest, key derived from `CLERK_OAUTH_CLIENT_SECRET`. Fernet salt keeps historical `persona-oauth-kv` prefix so old rows stay readable — do not "fix".

## Redirect URIs

Allowed: loopback always + patterns in `PKTX_EXTRA_CLIENT_REDIRECT_URIS` (hosted clients). Unlisted client fails at `/authorize` with *"Redirect URI ... does not match allowed patterns"*, error names exact URI to add. List for common hosted clients: [connecting-assistants.md](connecting-assistants.md#hosted-clients).

## Consent + error pages

FastMCP renders `/consent` + OAuth error pages. `oauth_theme.ThemedAuthPagesMiddleware` injects SPA theme into those HTML responses (presentation only). `create_app` sets `app.state.fastmcp_server` (lost when grafting `mcp_app.routes`) so pages show pktx name, icon (`ICON_DATA_URI`, also MCP server icon), `PKTX_PUBLIC_URL` link.

## REST + stdio

- REST `/api/*`: Clerk session JWT via `build_get_current_user` — signature + issuer + `azp` ∈ `CLERK_AUTHORIZED_PARTIES` (default: origin of `PKTX_PUBLIC_URL`). RS256 pinned (PyJWT).
- stdio (`pktx --stdio`): no token; runs as `PKTX_USER_ID` (required there, ignored over HTTP).

## Clerk setup (one time)

1. Clerk Dashboard → OAuth applications → create app, redirect URI `<PKTX_PUBLIC_URL>/auth/callback`. Client id/secret → `CLERK_OAUTH_CLIENT_ID` / `CLERK_OAUTH_CLIENT_SECRET`.
2. Confirm `<CLERK_ISSUER>/.well-known/oauth-authorization-server` advertises `authorization_endpoint` / `token_endpoint` = `<CLERK_ISSUER>/oauth/authorize` / `/oauth/token` (else adjust proxy config).
3. Clerk-side DCR not needed (clients register with proxy). Leave off.

Env vars: [configuration.md](configuration.md).
