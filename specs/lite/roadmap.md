# Roadmap

Ordered list of work items. Each item has a stable id `<NNN>` (zero-padded, 3 digits,
sequential, never reused).

Status is encoded in the title suffix:

| Suffix | Meaning |
|--------|---------|
| _(none)_ | backlog — not started |
| ` - PLANNED` | a plan exists in `specs/lite/` |
| ` - WIP` | implementation started (branch checked out) |
| ` - BUILT` | code complete, ready to commit |
| ` - SHIPPED` | committed, pushed, PR open |

Product direction: a public product for job seekers. The differentiator is that pktx manages the context (accomplishments, communications) around jobs so assistants can tailor resumes, cover letters, communications, and interview prep. The core loop is capture fills the vault, which makes tailoring better, which gives people a reason to keep capturing.


## 000 Update home page with latest info - SHIPPED
Home page "Your career data, organized." shows on 2 lines, make it 1.  Show resumes, applications, accomplishments, missing notes and contacts.


## 001 Common pool of tags across all resource types - SHIPPED
Rather then separate tags for accomplishments and notes, make it common across all types. Tags added on a note should be recommended when adding a tag to accomplishment and vice versa.  Also add tags to resumes and applications. 


## 002 Add contacts feature - SHIPPED
I want a new section for "Contacts". Should have another page for contacts, allow CRUD operations on contacts, include updates to REST API, MCP tools, and UI.  Should include typical contact information as well as fields to help with work relationships and networking during job search.  Possible examples: communication preferences, interests, role, team/domain, what they care about, current priorities, collaboration opportunities, etc.  Suggest any fields that make sense for work or career related contacts without making it overly complicated, help me with this design. Think carefully about best data model.  Contacts should be taggable as well. 


## 003 Keep communication history for each contact - SHIPPED
CRUD operations for comms on contacts, and in the UI see and manage (add/edit/delete) communications. Should appear in communication section below contact details.  Support tags on communications.  Need feature to search all communication across contacts (by tag or text search), dedicated page not needed, can be feature integrated into the contacts page.


## 004 Link notes to any other resource - SHIPPED
Should use many to many relationship. Notes may be associated to applications, accomplishments, resumes, and contacts.  On the notes page should have boxes with count for each type (3 linked accomplishments, 2 linked contacts).  Click to show list of linked items, click to go to linked item. On other pages should have similar, with linked notes count, if any, click to show list, click on list item to go to note. On notes list page, should show num linked items.


## 005 Link contacts to any other resource - SHIPPED
Should use many to many relationship. Contacts may be associated to applications, accomplishments, resumes, and notes.  On the contacts page should have boxes with count for each type (3 linked accomplishments, 2 linked resumes).  Click to show list of linked items, click to go to linked item. On other pages should have similar, with linked contacts count, if any, click to show list, click on list item to go to contact.  On contacts list page, should show num linked items.  Note that this should align with the same linking approach as used for notes.


## 006 Refactor user interface to organize and reuse components - SHIPPED
Should have a `pages/` dir, separate subdir for each page with page and components specific to page.  Top level `components/` dir for shared/reusable components across pages. Improve reuse of components. Rename frontend/src/types/resume.ts, it has all types. Update AGENTS.md to explain frontend org. Suggest other high value front end refactors.


## 007 Remove application contacts and communications, use links instead - SHIPPED
Remove duplicate functionality from applications, use linked contacts and contact communications. Just have list of linked resources like all other pages. No need to preserve existing application contacts or communications, just delete (early in project, no users yet).


## 008 Adopt TanStack Query for server state - SHIPPED
Replace per-view `useEffect(fetch, [])` + manual `refresh()` pattern with `useQuery` / `useMutation`. Cache list + detail responses, dedup in-flight requests, refetch on focus, invalidate on mutate. Enables instant back-nav, optimistic updates for tag/link toggles. Replaces or thins out `useResourceList` / `useResourceDetail` hooks.


## 009 Theme tokens (CSS variables) - SHIPPED
Define `:root` CSS vars in `index.css` for spacing, colors, radii, shadows (`--space-1..8`, `--color-fg/bg/accent`, `--radius-sm/md`, `--shadow-card`). Sweep all `*.module.css` to reference vars instead of hardcoded hex/px. Enables dark mode + design-system consistency. Low risk, high visual payoff.


## 010 Toast / notification provider - SHIPPED
Replace per-view `StatusMessage` state + auto-dismiss timers with single `<ToastProvider>` at root + `useToast()` hook. Single render slot, queue, animation, no prop drilling. Cuts ~10 LOC per list/detail view.


## 011 Form abstraction (react-hook-form + zod) - SHIPPED
Replace hand-rolled field state + validation in `EntryForm`, `ContactDetailView`, `ApplicationDetailView` with `react-hook-form` (uncontrolled, fast) + `zod` schemas (single source of truth, infer TS types). Kills validation drift between client + server.


## 013 Remove application to resume duplicate linking mechanism, use generic links - SHIPPED
`application.resume_version_id` FK duplicates the generic `link` table edge `application↔resume`. Drop the column and the matching `Application.resume_version_id` / `ApplicationSummary.resume_version_id` model fields, the `resume_version_id` param on `application_tools.py` create/update, and the resume-picker UI in `ApplicationDetailView` (replace with the standard `LinksPanel` resume entries). Replace `ResumeVersion.app_count` (currently a JOIN aggregate over the FK) with the existing generic `link_count` filtered to `type=application`, and update the resume list-card "X applications" badge accordingly. Migration must backfill existing `resume_version_id` values into `link` rows before dropping the column. No "primary resume per application" semantics preserved — generic links allow many resumes per app with no primary; revisit with a `primary_resume_link_id` flag only if the UX requires it.


## 014 Render lists in more compact form - SHIPPED
Resume list items look good, make other list items similar, more compact, fit all on one line where possible, 2 if not, float right for things like dates, link counts, etc. The goal is clean, good looking, and compact to show more items at once.


## 015 Consistent search experience - SHIPPED
Create a single search bar as a reusable component that is consistent across the application. Both tags and text in a single search bar. As you type it should recommend tags, use tab to complete the tag, or click on item from recommendations list.  When tag added, add as a chip in search bar, float left.  Any typed text that is not part a tag is used as search text. For all object types we can search by tags or text, consistent experience. There should also be a generic search API across all resources, and a search bar on the home page tha returns results for any resource.


## 016 OAuth2 MCP server auth (drop API keys) - SHIPPED
Replace MCP API-key/dual-auth with standard OAuth2. MCP client points at URL only; unauthenticated request returns 401 + `WWW-Authenticate` pointing to RFC 9728 protected-resource metadata. Clerk is the authorization server (Dynamic Client Registration). Server is a resource server only: validates bearer tokens via FastMCP `RemoteAuthProvider` + `JWTVerifier`, no key config. Home page connect UI simplified to bare URL snippets with OAuth browser sign-in copy.


## 017 DCR loopback proxy for MCP auth (FastMCP OAuthProxy) - SHIPPED
Native MCP clients (Claude Desktop, Cursor, VS Code) register one loopback redirect (`http://localhost:PORT/callback`) but send the other (`http://127.0.0.1:PORT/callback`) — per OAuth these are distinct strings, so Clerk's exact-match `redirect_uri` validation rejects the authorize call even though it's the same address. Fix: replace the 016 `RemoteAuthProvider` with FastMCP's `OAuthProxy`. The server now handles Dynamic Client Registration locally (both `localhost`/`127.0.0.1` loopback patterns accepted), proxies authorize/token upstream to one static Clerk OAuth app via a fixed `/auth/callback` redirect, and issues clients its own reference JWTs — each `/mcp` call re-validates the stored Clerk token so revocation still works. Clients register with us, not Clerk, which also insulates us from the Nov 2025 DCR→CIMD spec shift. Note: `clerk/mcp-tools` (the originally-named library) ships only TS client helpers + metadata generators, no server-side proxy — FastMCP's `OAuthProxy` (already installed) does the job with zero new deps. Needs a HUMAN-created Clerk OAuth app (`CLERK_OAUTH_CLIENT_ID`/`_SECRET`) before end-to-end auth works. Refs: https://github.com/clerk/mcp-tools, https://blog.modelcontextprotocol.io/posts/client_registration/


## 018 Lambda keep-warm EventBridge rule - SHIPPED
Cold starts hurt the MCP connect flow (Claude Desktop hits `/mcp` at session start) and first browser load. Add an EventBridge Scheduler rule to `infra/modules/lambda` (or a small sibling module) that pings the Lambda every 5 minutes to keep one instance warm. Ping a cheap unauthenticated endpoint (e.g. `/health` — add one if missing) so the warmer doesn't need Clerk credentials; handler should short-circuit before touching Postgres. Wire into both `infra/dev` and `infra/prod`. Costs stay in free tier (EventBridge + ~8.6k invocations/month). Known limits, acceptable for single-user app: concurrent second request and first post-deploy request still cold.


## 019 Rename the app to pktx and clean up docs - SHIPPED
I want to rename this app from persona to pktx which is short for personal context. Look through docs, readme, code, etc.  I also want to clean up docs and readmes, organize the repo, prep for open source. Create contributing.md. Give manual steps needed to rename all places (github, neon, clerk, etc.)


## 020 User data export - SHIPPED
Add a user-facing "export my data" feature: full dump of the user's accomplishments, applications, resumes, notes, contacts, and communications as JSON (optionally Markdown). Export is the data-portability trust story. Blocker for first beta invite. Backups are deliberately out of scope — Neon's own PITR is the backup story, configured in the Neon console, with no Terraform-managed backup infrastructure of our own.


## 025 Close MCP 2025-11-25 authorization spec gaps - SHIPPED
The Nov 2025 MCP authorization spec makes Client ID Metadata Documents (CIMD) the preferred client-identification mechanism (`client_id` is an HTTPS URL serving the client's own metadata) and demotes Dynamic Client Registration to backwards compatibility. Our proxy on FastMCP 2.14.5 had no CIMD support, advertised no `client_id_metadata_document_supported`, never validated token audience (spec MUST), and 404'd the root `/.well-known/oauth-protected-resource` fallback. Upgrade to FastMCP 3.4.7 (CIMD + audience-bound proxy tokens built in), add the root protected-resource alias, and add `PKTX_EXTRA_CLIENT_REDIRECT_URIS` so hosted CIMD clients can be allowlisted without loosening loopback handling. Scopes deliberately out of scope: the server has no scope model, and empty `scopes_supported` correctly means "no scopes required". Refs: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization


## 026 ChatGPT connector support - SHIPPED
Connecting from ChatGPT failed at `/authorize` with "Redirect URI 'https://chatgpt.com/connector/oauth/<id>' does not match allowed patterns" — 025 added `PKTX_EXTRA_CLIENT_REDIRECT_URIS` but nothing set it, and the default is loopback-only. Wire the value through Terraform (`extra_client_redirect_uris` in `infra/<env>/terraform.tfvars`, not SSM — configuration, not a secret), allowlist both ChatGPT callback shapes (per-connector `https://chatgpt.com/connector/oauth/*` and the fixed `https://chatgpt.com/connector_platform_oauth_redirect`), and refresh the ChatGPT setup steps for the post-July-2026 UI rename (Settings → Apps → Advanced settings → Developer mode, then Plugins → Create) in the connect panel and README.


## 027 Security and data-integrity fixes from code review - SHIPPED

Fix all findings from the 2026-10-02 review. Critical: legacy `/api/resume*` routes are unscoped (any user reads/writes another user's resume), `user_id=None` fails open across `database.py`, accomplishment tags leak across users, `javascript:` URLs give stored XSS (reachable via prompt-injected MCP writes). High: resume delete broken in prod (SAVEPOINT under autocommit), single shared DB connection for all requests, `tags` null/string poisoning, unvalidated `update_entry`. Medium: JWKS refetch amplification + blocking fetch in async middleware, `PKTX_USER_ID` fallback in HTTP mode, no `azp` check, blocking upsert in MCP middleware, minor hardening. Close test gaps: autocommit fixture, route-wide user-scoping test, bad-input tests. Must land before beta (021+).
Notes: research/security-review.md


## 028 Security scanning and automated patching - SHIPPED

No dependency, image, IaC or secret scanning today, nothing opens update PRs, and the Dockerfile ships an EOL `node:18-slim` plus an unpinned `uv:latest`. Add free, low-tool-count coverage: Renovate for patching (Dependabot alerts as backstop), pip-audit + npm audit + ruff bandit rules in `make check`, Trivy for image/IaC/secrets (replaces Checkov), CodeQL default setup, GitHub push protection, a weekly scheduled scan, and pinned base images and Action SHAs. AWS Inspector deferred. Must land before beta (021+).
Notes: research/security-scanning.md


## 029 Replace python-jose with PyJWT - SHIPPED

python-jose is barely maintained and drags in `ecdsa` (unfixed timing side channel, waived in 028 until 2027-01-01), `rsa` and `pyasn1`. PyJWT is already installed through `mcp[crypto]`. Port `auth.py` (header/claims/decode, JWKS key lookup via `PyJWK`, error mapping) and the test token helpers; drop python-jose and the `PIP_AUDIT_IGNORE` waiver. Auth-sensitive, so keep it a standalone PR.
Notes: research/security-scanning.md


## 030 MCP connect experience that pops - SHIPPED

Connect panel is the front door to the product's core value and it undersells it. Put the plain MCP URL first with one-click copy, add a few catchy lines on what the connector does (example prompts), and make it pop visually. Assistant picker with icons, collapsible, remembers choice. Per assistant: say what it calls it (connector vs app vs MCP server), give current, verified steps with a last-verified date, and one-click install links where supported. Steps live in one data file so updates are trivial.
Notes: research/mcp-connect-ux.md


## 033 Complete the resume: projects, certifications, more sections, and a section registry - SHIPPED

The resume only has contact, summary, experience, education, and skills. Add the commonly expected parts: projects, certifications and licenses, awards, publications/talks, volunteer work, languages, a generic profiles list for contact links, and a custom section. Evaluate and refactor the structure first: section definitions are repeated across the service, MCP tools, and one hand-written frontend component each, entries are addressed by index, and there is no per-version section order or visibility. Introduce a section registry (one definition drives service, tools, UI, export), stable entry ids, and a per-version layout (order, hide/show, title), then add the new sections on top. Existing resumes must keep working unchanged. Split into refactor + sections at plan time if it grows.
Notes: research/resume-sections.md


## 034 Simplify the resume schema: adopt JSON Resume - SHIPPED

033 left the resume with 9 bespoke entry schemas (inconsistent names: title/role/name, company/organization/institution/issuer/venue, start_date/issued/date), a contact model with preset keys, value kinds and legacy shortcuts, stored `enabled_sections` that duplicates "has entries", and dual id/index entry addressing. Make JSON Resume (jsonresume.org) the canonical shape, snake_case internally, camelCase on import/export via a Pydantic alias generator, plus a stable `id` on every entry. Contact + summary become `basics` {name, label, email, phone, url, location, summary, profiles[]}. Drop `enabled_sections` (a section shows when it has entries), the section toggle endpoint + MCP tool, contact keys/kinds + presets endpoint, legacy contact shortcuts and index addressing. Skills become groups {name, level, keywords[]}. Dates are validated partial ISO (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`), missing end = present. Add entry reorder (REST + MCP) and `import_resume` (whole JSON Resume, validated). MCP `data` args typed from the Pydantic models; `/api/resume-sections` derived from model JSON Schema. Keep full copies per version. One data migration, then delete every legacy path (no back-compat shims).
Notes: research/resume-schema.md


## 035 MCP tools: raise errors and return structured results - SHIPPED

Non-resume MCP tools (`note_tools`, `contact_tools`, `accomplishment_tools`, `link_tools`, 23 sites) catch `ValueError` and return `"Error: ..."` strings. The call looks successful (no `isError`), so `DBSessionToolMiddleware` commits instead of rolling back, and clients can't tell failure from success. Writes also return prose (`"Updated note 3"`), so the assistant has to re-fetch to see ids or the new state. Make every tool raise `ToolError` on invalid input / not found (rollback + `isError: true`) and return the created/updated/deleted object as structured JSON, matching the resume tools from 034. Add a contract test per tool module: failed write leaves data unchanged and reports `isError`. Also align application tools if they differ.


## 036 Export resume as PDF - SHIPPED

Download any resume version as a clean, ATS-friendly PDF from the resume page. Render server-side with the `typst` Python package (in-process, no Chromium, Lambda-friendly) and our own single-column Typst template, data passed via `sys.inputs` (no markup injection), fonts bundled (Lato, OFL). Six styles from one shared layout, picked next to the download button and remembered: Modern (default), Compact (one-pager), Classic, Jake's, Executive, Minimal. All stored sections render, empty ones hidden, array order kept; headings never stranded at a page bottom; short contact lines and URLs. `GET /api/resumes/{id}/pdf?theme=`, owner-scoped. MCP access is a follow-up; note/cover-letter PDFs are 037.
Notes: research/resume-pdf-export.md


## 037 Export notes: PDF download and copy to clipboard - SHIPPED

Notes are where cover letters get written; employers take them as a PDF upload or pasted plain text. Add both to every note: "Download PDF" reusing the 036 Typst pipeline and themes (name + contact header from the default resume, date, then the note body with markdown rendered safely as data), and "Copy" for plain text with markdown stripped. No new resource type; cover letters stay ordinary notes.
Notes: research/note-export.md


## 031 Continuous deployment: auto dev, gated prod - SHIPPED

Deploys are manual `make deploy` from a laptop. Merge to main runs full checks, builds the image once, auto-deploys to dev, and smoke tests it. Prod deploys the same verified image digest, triggered by a GitHub Release and gated by a `production` Environment with required reviewer. AWS access via GitHub OIDC with per-env roles, Terraform plan on PRs, one-click rollback to a previous release, forward-compatible migrations. Lays the pipeline 022 uses to stand up prod. Must ensure secure practices for credential management and AWS roles.
Notes: research/continuous-deployment.md


## 038 Runtime secrets out of Terraform state and Lambda env - SHIPPED

Secrets flow SSM → Terraform data sources → Lambda env vars, so they sit in Terraform state and CI plan + deploy roles must be able to decrypt them. Have the app read its SSM SecureStrings at cold start (env carries parameter names only), drop the secret data sources, and remove `/pktx/<env>/*` decrypt from the CI roles. Rotation becomes put-parameter + recycle, no apply. Follow-up from 031.
Notes: research/continuous-deployment.md


## 039 Release versioning: CalVer tags and visible app version - SHIPPED

Releases are tagged `v<semver>` by hand with no scheme, and nothing shows which build is running. Adopt CalVer (`vYYYY.MM.DD`, `.N` for repeat releases the same day; package versions pinned to `0.0.0`), add `make release` to publish the GitHub Release that triggers the prod deploy, and expose the running version: a small low-contrast version footer at the bottom of the UI, `version` + `sha` on `/health`, and MCP `serverInfo.version`. The version comes from deploy-time config, so the image stays build-once and dev and prod keep the same digest. Follow-up from 031.


## 021 Error tracking and feedback loop - SHIPPED
Add error tracking (Sentry free tier or similar) for backend and frontend, wired to alert the developer on new errors. Add one low-friction in-app feedback channel (footer link to a form or shared chat). Goal: see errors before beta users report them, and make giving feedback effortless.


## 022 Deploy prod and self-host daily (beta readiness) - PLANNED
Stand up the prod environment (`infra/prod`) and use the app daily for 2 weeks before inviting beta users. Fix all friction found. This item does not depend on 040. Home shows a checklist that keeps each step checked and can be dismissed or reopened: (1) per-client setup (the assistants 030 already documents) plus a live check that flips to connected on the first successful authenticated MCP tool call, stored in `users.mcp_connected_at` by its own UPDATE (never `upsert_user`) and returned by `GET /api/me`, (2) add a resume — the primary path is a copyable prompt that turns a pasted or attached resume of any format into a base resume via `create_resume` (the first one becomes the default); the secondary path uploads or pastes a JSON Resume through the existing `POST /api/resumes`; after the first resume lands the step checks off and links to the rendered resume and its PDF export, (3) copyable prompts to interview about the current role and log 3 accomplishments, log what shipped this week, and track a job posting as an application with the existing application tool; the first accomplishment checks that step off, (4) "No assistant? Start empty" dismisses the walk, creates nothing, and leaves the real empty states. A short FastMCP `instructions=` tells assistants to map a pasted resume to JSON Resume and call `create_resume`, and to log each win with `create_accomplishment`. Signup to first value under 5 minutes. Thin Playwright smoke: sign-in, connect, and first accomplishment, using a seeded or mocked tool path (not part of `make check`; Storybook stays deferred). Prod standup, the two-week soak, and clean-client timing (Claude Desktop, Claude web, ChatGPT, Cursor, VS Code) stay manual. Beta invite gated on this soak and on 023.
Notes: specs/lite/022-beta-readiness-plan.md


## 040 Import career data: JSON Resume and pktx export
Let a new or returning user load existing career data instead of typing it all in. On empty resume/home states, upload or paste a JSON Resume to create the first version (create and `PUT /api/resumes/{id}/data` already accept a document; the UI today is only "New Version" with a label, and JSON paste lives only on an existing version). Also import a previous `GET /api/export` file so a pktx export can be restored (resumes, applications, accomplishments, notes, contacts, links). Validate ownership and schema. PDF and LinkedIn parsing are out of scope. Build this together with 022 as one guided first-run: import or paste a resume, then connect an assistant, with the goal of signup-to-first-accomplishment under 5 minutes.


## 041 MCP workflows: instructions, search, and tailor-for-application
The connect flow (030) is shipped, but MCP tools are almost all CRUD and the server has no `instructions`, so assistants have to invent the "tailor a resume / draft a cover letter / prep for an interview" loop. Implement in this order: (1) FastMCP `instructions=` describing those workflows, (2) expose `GET /api/search` as an MCP tool (today only per-resource `q` and `search_communications` exist; `list_resumes` has no `q`), (3) a first-class "tailor for this job": copy a source resume (not only the default), link it to the application, and optionally pull in linked or tagged STAR highlights — plus a matching button on the application page. Guided, in-the-loop tailoring in the user's voice is 043. No in-app LLM; assistants are the AI. MCP PDF export stays a follow-up from 036/037.


## 023 Trust basics for public launch: privacy policy, ToS, account deletion
Add privacy policy and terms of service pages. Implement full account deletion (user-initiated, via Clerk webhook cascade to all owned resources). Set an AWS budget alarm to cap surprise costs from a free public service. Required before any beta invites.


## 043 Guided tailoring with voice profile
Store a user voice and preferences profile in pktx: tone, phrases to avoid, length preferences, and 1–2 writing samples the user is proud of. Add an MCP prompt for tailoring a resume, cover letter, or other communication that: reads the job post and the vault; asks the user 3–5 steering questions (why this company, which wins to lead with, what to avoid); presents an outline for approval before drafting; and writes in the user's voice from the profile and samples. Motivation: a real tailoring test produced generic text that did not sound like the user and did not ask enough or keep the user in the loop. Complements 041 (instructions, search, and the tailor-for-application mechanics); 043 is the guided, in-the-loop experience on top.


## 044 Accomplishment capture from rough notes
Add an MCP `capture` prompt plus a `bulk_create_accomplishments` tool. The user pastes rough notes, a brag doc, or a week of Slack highlights; the assistant extracts STAR-shaped drafts, asks one or two follow-up questions where something is vague (especially "what was the measurable result?"), and the user approves the batch before it saves. Dedupe or update against existing accomplishments so it can be run weekly without creating duplicates. Optional later: a "last captured N weeks ago" nudge on the home page (a weekly habit is enough for now). Related to 040 (import of existing career data); this is the ongoing capture loop that keeps the vault current.


## 045 Explore an MCP app that renders vault UI in the chat client
Explore building an MCP app that renders pktx vault UI elements (resume preview, accomplishment list, and the guided first-run flow) directly inside the user's chat client (Claude, ChatGPT, etc.), so they can view and update career data without leaving the conversation. This is a next-chapter exploration, not a replacement for current priorities (022 guided first-run through a connected assistant, 040 optional JSON/export import, 041 MCP workflows / tailoring loop, 023 trust basics, 043 guided tailoring, 044 accomplishment capture). Open question: rendering fidelity and interaction depth vary across MCP clients, so start with a prototype of the single most important flow (the guided first-run) before committing further.
See issue #91.


## 032 Spike: replace OAuth proxy with Clerk native CIMD - DROPPED

Clerk shipped CIMD GA (2026-09-17). Spike whether we can delete the FastMCP `OAuthProxy` (`auth.build_mcp_auth`, `oauth_store.py`, `oauth_kv`, client secret env) and point RFC 9728 protected-resource metadata at Clerk as the authorization server, with a plain JWT verifier on `/mcp`. Throwaway spike branch; test Claude Desktop, Cursor, VS Code (and ChatGPT). Pass only if all hold: (1) `localhost` vs `127.0.0.1` redirect mismatch does not 400, (2) token `aud` bound to `<PKTX_PUBLIC_URL>/mcp` (RFC 8707), (3) revocation-aware validation, (4) consent page and hosted-client redirect allowlist acceptable, (5) Clerk AS metadata advertises `client_id_metadata_document_supported`. Output: written findings plus go/no-go in the research note. If go, add a follow-up item to remove the proxy; if no-go, record why and a re-check trigger.
Notes: research/clerk-native-cimd.md

**Dropped (2026-11-02):** Desk check against current Clerk docs fails criteria (1) and (2) on paper: redirect URIs must exactly match (no loopback relaxation documented) and no RFC 8707 `resource` / audience binding is documented. Payoff is deleting a few hundred working, tested lines; cost is losing loopback tolerance, audience binding and the themed consent page. Switching IdP (Auth0, Okta, WorkOS, Stytch, Descope, Keycloak) also rejected: migration cost (frontend SDK, REST auth, `user_id` = Clerk `sub`) outweighs it, and the proxy already keeps MCP auth IdP-agnostic. Re-check if Clerk documents RFC 8707 resource indicators and loopback redirect tolerance.


## 042 Due-today view - DEFERRED
A view of applications or follow-ups that are due today (or otherwise need attention now), so a job seeker can see what to act on without scanning the full list.

**Deferred (2026-12-03):** Hold until beta shows demand for this view. Not part of the first-run, tailoring, or trust-basics work.


## 024 Donations via simple payment link - DEFERRED
Add a GitHub Sponsors or Buy Me a Coffee link in the app footer. Explicitly no billing system, subscriptions, or tiers — a payment link only. Revisit with real billing (Stripe) only if donations become meaningful revenue.

**Deferred (2026-12-03):** No real users yet. Revisit once there is a public or beta user base; a donations link is not useful before then.


## 012 Storybook and playwright for shared components and e2e UI tests - DEFERRED
Set up Storybook targeting `frontend/src/components/`. Stories per primitive (`Breadcrumb`, `ConfirmDialog`, `EditableSection`, `LinkPickerModal`, `TagInput`, `LinksPanel`, etc.) with props matrix + a11y addon. Enables isolated visual review and future visual-regression testing (Chromatic). Defer until shared component set stabilizes. I want to set up a playwright test suite to validate the behavior of the running UI as well as validation of look and feel. It should not be part of the CI pipeline yet.

**Deferred (2026-05-23):** Too early. The shared component set is still churning — 014 (compact lists) and 015 (reusable search component) will reshape the exact primitives Storybook would document, so stories + visual baselines would rot immediately. Playwright e2e has standalone value, but keeping it out of CI on a solo project means it won't run and will rot. Revisit after 013/014/015 settle the UI; then add a thin CI-gated Playwright smoke suite first, and Storybook only if a real shared-primitive library or collaborators emerge. Plan drafted at `specs/lite/012-storybook-playwright-plan.md` (on hold).
