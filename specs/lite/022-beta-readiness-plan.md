---
roadmap_id: "022"
issue: 79
---

# Plan: 022 Deploy prod and self-host daily (beta readiness)

## Overview

Prod soak stays. First-run changes. Most users have no JSON Resume. Value comes from connected assistant, not upload/paste form. Walk order: connect → sample prompts → app sees what assistant wrote. 040 not a dependency. JSON upload + export restore stay optional later (040).

## Acceptance criteria

- [ ] Prod (`infra/prod`) live. Owner uses it daily 2 weeks. Friction fixed or filed before beta invites.
- [ ] Signed-in user with no resume and no accomplishment sees walk on home. User who already has both does not. Dismiss hides it and stays hidden.
- [ ] Step 1 is connect. Per-client steps come from existing `connectAssistants.ts` (Claude, ChatGPT / Codex, Cursor, VS Code, and the rest that file already lists). No second copy of those steps.
- [ ] Connect step shows waiting until first authenticated MCP tool call for that user, then flips to connected. Copying the URL or finishing OAuth consent alone does not flip it.
- [ ] After connected, walk shows copyable prompts. At least these three intents, wording can tighten but must stay this job: paste or attach a resume and have the assistant set up a base resume; interview about the current role and log 3 accomplishments; log what shipped this week.
- [ ] When a resume exists, walk checks it off and links to it. When an accomplishment exists, walk checks it off and links to it. Both created by the assistant, no upload form and no paste form on the walk.
- [ ] "No assistant? Start empty" is a secondary control. It leaves the walk and shows real empty states (create a resume, create an accomplishment). No dead end that only says click New Version.
- [ ] Signup to first accomplishment under 5 min when the assistant path works. Clock is manual.
- [ ] Playwright smoke: sign in, reach connect, see first accomplishment after a seeded or mocked MCP call. No live Claude/Cursor/ChatGPT in CI. Not part of `make check`. Not the required CI job `check`.
- [ ] Clean-client pass recorded for Claude Desktop, Claude web, ChatGPT, Cursor, VS Code: time to first successful tool call, or the failure. Manual.
- [ ] `make check` green on the build that lands this. Beta invites still wait on the soak and on 023.

## Open questions

- [ ] What counts as connected — _proposed: first successful authenticated MCP tool call. `tools/list` and OAuth consent do not count. Stamp stays null until a tool runs._
- [ ] What "No assistant? Start empty" creates — _proposed: nothing. It dismisses the walk. Empty resume list and empty accomplishment list offer the existing create actions. No blank resume auto-inserted._

## Design

```
home, empty account
        |
        v
   connect step  (ConnectContent + live mcp_connected_at)
        |
        v
   sample prompts (copy). assistant calls MCP
        |
        +-- first tool call --> connected
        +-- create_resume / update_resume* --> resume checked, link
        +-- create_accomplishment --> accomplishment checked, link
        |
        +-- "No assistant? Start empty" --> dismiss, empty states
```

**Profile.** No profile resource. "Set up my PKTX profile" means the default resume `basics` (name, label, email, summary). 043 voice profile stays out.

**Resume from free text.** No parser tool. Assistant turns pasted or attached text into a JSON Resume document and calls `create_resume(label, data=...)`. Then `update_resume_basics` / `add_resume_entry` for edits. `create_resume` `data` is a `Resume` model, not a prose string. Attach happens in the chat client. PKTX never receives the file.

**Accomplishments.** `create_accomplishment(title, situation?, task?, action?, result?, accomplishment_date?, tags?)` exists. Title required. STAR optional. No bulk tool. Prompt says call it once per win. `bulk_create_accomplishments` stays 044.

**First resume is default.** `create_resume_version` inserts `is_default = 0`. `get_resume()` with no id fails when no default. First create for a user with zero resumes must become default, or the assistant's "base resume" is invisible to `get_resume()`. That promotion moves here (was sitting in the 040 plan). Later 040 import must not steal an existing default.

**Connected signal.** None today. `users` is `id, email, display_name, created_at`. `oauth_kv` is proxy state, not a user-facing flag. `UserContextToolMiddleware.on_call_tool` knows the token `sub` and upserts `users`, then forgets. Add nullable `users.mcp_connected_at`. On a successful tool call, set it once (`WHERE mcp_connected_at IS NULL`). `GET /api/me` returns `{id, mcp_connected_at}` for the caller only. Walk polls that plus resume list plus accomplishment list while it is open.

**Instructions.** `FastMCP("pktx", ...)` has no `instructions=`. 041 owns tailor / search / cover-letter instructions. This item adds a short `instructions=` so the sample prompts map to existing tools: pasted resume text → JSON Resume → `create_resume` (set default if none) → `update_resume_basics` as needed; each win → `create_accomplishment`. Do not add a prose parser. Do not add a profile table. Do not build 041 here.

**Touches:** `frontend/src/pages/home/FirstRun.tsx` (new), `frontend/src/pages/home/firstRunPrompts.ts` (new), `frontend/src/pages/home/index.tsx` (mod), `frontend/src/components/connect/ConnectContent.tsx` (mod, live status only), `frontend/src/services/api/` me client (new), `backend/src/pktx/migrations.py` (mod), `backend/src/pktx/auth.py` (mod), `backend/src/pktx/server.py` (mod, `instructions=`), `backend/src/pktx/api/routes.py` (mod), `backend/src/pktx/resume_service.py` (mod, first resume default), `backend/tests/integration/test_route_scoping.py` (mod), resume + MCP contract tests (mod), `frontend/e2e/` (new), empty-state copy on resume and accomplishment lists (mod).

## Steps

1. **T01 — First resume becomes default.** In `create_resume`, when the user has no default, the new row is the default. Same for the MCP tool, because it calls the service. Test: first create, `get_resume()` with no id returns it. Second create does not replace the default. Owner scoped. No 040.

2. **T02 — Connected stamp.** Expand migration: `users.mcp_connected_at TIMESTAMP NULL`. In `UserContextToolMiddleware`, after the tool returns success, set the column once for that `sub` with its own `UPDATE ... WHERE mcp_connected_at IS NULL`. Do not reuse `upsert_user` for the stamp. That function writes `email` and `display_name` to whatever it is passed, and the MCP path passes `None`. Failed tool calls do not stamp. `GET /api/me` returns the caller's id and timestamp. Register the route in `test_route_scoping.py` (own row only). Test: tool call sets it; second call leaves the timestamp; email and display_name stay as the REST sign-in left them; another user never sees this user's timestamp. stdio `PKTX_USER_ID` counts as a call for that user. Do not read `oauth_kv` for this.

3. **T03 — Short server instructions.** Set `instructions=` on the `FastMCP` in `_build_mcp`. Text covers only: structure a pasted resume into JSON Resume and `create_resume`; edit with `update_resume_basics` / entry tools; log wins with `create_accomplishment` (title required, one call each). No tailor, no search, no bulk. 041 extends this string later. Test: initialize (or the tool listing the server exposes) includes the text.

4. **T04 — Walk shell.** Home, after lists load: show when resume count is 0 and accomplishment count is 0 and not dismissed. Once either exists, keep the walk up until both exist or the user dismisses. Both exist → hide. Dismiss stored per browser (`useStoredState`). Already-populated account → no walk.

5. **T05 — Connect step.** Reuse `ConnectContent` / `connectAssistants.ts`. Poll `GET /api/me` while the step is showing. `mcp_connected_at` non-null → connected. Prompts stay behind that flip, plus a text control to show prompts anyway if the stamp is slow. No new assistant strings in JSX.

6. **T06 — Sample prompts.** Data in `firstRunPrompts.ts`. Copy button per prompt. Three intents from acceptance criteria. Prompt text tells the assistant which tools to call (so it works even before the user reads server instructions).

7. **T07 — Detect results.** Poll resume list and accomplishment list while the walk is open. First resume: check + link to that resume. First accomplishment: check + link to that accomplishment. Created via REST "start empty" still counts if the row exists. The happy path is the assistant.

8. **T08 — Start empty + empty states.** Secondary link dismisses the walk. Resume list empty state offers New Version. Accomplishment list empty state offers New Accomplishment. No JSON upload, no paste box, no accomplishment form inside the walk.

9. **T09 — Playwright.** `@clerk/testing`. Missing Clerk env skips the signed-in path; signed-out landing still runs. Signed-in: land on walk, see connect steps. Seed: test process runs the same tool path the server uses for that user (`create_accomplishment` plus the stamp). No vendor client. No prod-only debug route. UI polls, shows connected and the accomplishment check. Not wired into `make check` or the `check` job.

10. **T10 — `make check`.** Lint, types, tests, audit, Trivy, actionlint. Smoke stays out of that gate.

Manual, not a build step: prod apply, 2-week daily use, clean-client timing table, beta gate (also blocked on 023).

## Testing

- Service: first `create_resume` is default; second is not.
- MCP contract: `create_resume` with a `Resume` payload returns the document; `create_accomplishment` with only a title returns the row; tool success sets `mcp_connected_at`; tool error does not.
- Route: `GET /api/me` is the caller only. Hostile user id in the query does not switch rows.
- FE: walk hidden when both lists non-empty; dismiss persists; connected copy does not show before the timestamp; links point at the created ids.
- Playwright: smoke above. Skip without secrets.
- Manual table (not CI):

| Client | Time to first tool call | Pass/fail | Note |
| --- | --- | --- | --- |
| Claude Desktop | | | |
| Claude web | | | |
| ChatGPT | | | |
| Cursor | | | |
| VS Code | | | |

## Out of scope

- 040 JSON Resume upload, paste box, `POST /api/import`, export restore. Not a step here.
- PDF, LinkedIn, server-side free-text parse.
- New profile table. 043 voice profile.
- `bulk_create_accomplishments`, weekly capture (044).
- Tailor / search / cover-letter instructions (041), beyond the short first-run `instructions=` in T03.
- Full 012 Playwright suite. Storybook.
- Beta invites. 023.
- MCP app inside the chat client (045).
