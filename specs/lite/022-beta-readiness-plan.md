---
roadmap_id: "022"
issue: 79
---

# Plan: 022 Deploy prod and self-host daily (beta readiness)

## Overview

Home checklist. Target: signup → first value under 5 min. Value = connected assistant, a resume, an accomplishment. 022 does not depend on 040. JSON Resume upload lives here, through the existing `POST /api/resumes`. 040 is only a later pktx export restore (`POST /api/import`).

Checklist on home:

1. Connect an assistant. The step points at the header Connect AI button. Per-client steps stay on `/connect` (`ConnectContent` / `connectAssistants.ts`). Live check flips to connected on the first successful authenticated MCP tool call.
2. Add a resume. Primary: copyable prompt (paste or attach any format, assistant maps it). Secondary: upload or paste a JSON Resume. First resume checks the step and links to the rendered resume and its PDF.
3. More prompts. Interview the current role and log 3 accomplishments. Log what shipped this week. Track a job posting as an application (`create_application`). First accomplishment checks the step.

Checks come from server data, so they stay checked across reload and reopen. Dismiss hides the list. Reopen shows it again. "No assistant? Start empty" dismisses and creates nothing. List pages keep their real empty states.

Prod standup, the 2-week soak, and clean-client timing stay manual. Beta invites still wait on the soak and on 023.

## Open questions

Proposals already in this build. Pending Nathan's OK. Cut them if he says no.

- [ ] Persistent checklist — _proposed: checks follow server data, so a step stays checked across reload and reopen. Dismiss hides the list. Home can reopen it. "No assistant? Start empty" is that same dismiss and creates nothing._
- [ ] Resume payoff — _proposed: after the first resume lands, the step links to the rendered resume and the existing PDF download._

## Acceptance criteria

- [ ] Prod (`infra/prod`) live. Owner uses it daily 2 weeks. Friction fixed or filed before beta invites. Manual. Not a build step.
- [x] Signed-in home shows the checklist until the user dismisses it. Dismiss stays dismissed in this browser. A control on home reopens it. Reopen shows the same checks (they follow server data, not a one-shot flag).
- [x] Step 1 is connect. It points at the header Connect AI button and links to `/connect`. Per-client steps stay in `ConnectContent` / `connectAssistants.ts` (Claude, ChatGPT / Codex, Cursor, VS Code, and the rest that file already lists). No second copy of those steps on home.
- [x] Connect step shows waiting until `users.mcp_connected_at` is set, then reads connected. Copying the URL or finishing OAuth consent alone does not flip it. Only the first successful authenticated MCP tool call does. `tools/list` does not.
- [x] `mcp_connected_at` is a nullable timestamp. Stamped by its own `UPDATE ... WHERE mcp_connected_at IS NULL`. Never written by `upsert_user`. `GET /api/me` returns `{id, mcp_connected_at}` for the caller only. A query user id does not switch rows.
- [x] Step 2 primary path is one copyable prompt: paste or attach a resume in any format and have the assistant call `create_resume`. Secondary path uploads a file or pastes JSON and creates the resume through the existing `POST /api/resumes` (`{label, data}`). No new import endpoint. No pktx export restore.
- [x] First `create_resume` for a user with no default becomes the default. A later create does not replace it. REST and MCP share the service method. `get_resume()` with no id returns that first resume.
- [x] When a resume exists, step 2 stays checked and links to the rendered resume (`/resumes/{id}`) and its PDF export (existing PDF download).
- [x] Step 3 shows three copyable prompts, wording can tighten but must stay this job: interview about the current role and log 3 accomplishments; log what shipped this week; "Here's a job posting, track it as an application" via the existing application MCP tool.
- [x] When an accomplishment exists, step 3 stays checked and links to it.
- [x] "No assistant? Start empty" is a secondary control. It dismisses the checklist and creates nothing. Resume and accomplishment lists keep their real empty states (the existing New actions). No blank resume auto-inserted.
- [x] `FastMCP` `instructions=` tells assistants to map a pasted or attached resume to JSON Resume and call `create_resume`, and to log each win with `create_accomplishment`. No tailor, no search, no bulk. 041 extends the string later.
- [ ] Signup to first value under 5 min when the assistant path works. Clock is manual.
- [x] Playwright smoke: sign in, reach connect, see the first accomplishment after a seeded or mocked tool path. No live Claude/Cursor/ChatGPT. Not part of `make check`. Not the required CI job `check`.
- [ ] Clean-client pass recorded for Claude Desktop, Claude web, ChatGPT, Cursor, VS Code: time to first successful tool call, or the failure. Manual.
- [x] `make check` green on the build that lands this.

## Design

```
home
  |
  +-- checklist (hidden only when dismissed)
        |
        1 connect     header Connect AI + /connect + GET /api/me
        |             mcp_connected_at set --> checked
        2 add resume  copy prompt (primary)
        |             upload/paste JSON --> POST /api/resumes (secondary)
        |             first resume --> checked, link + PDF
        3 prompts     interview / this week / job posting
        |             first accomplishment --> checked, link
        |
        +-- "No assistant? Start empty" --> dismiss, create nothing
        +-- Hide checklist --> same dismiss flag
  |
  +-- dismissed --> "Show setup checklist"
```

**Connected signal.** `users` today is `id, email, display_name, created_at`. Add nullable `mcp_connected_at`. `upsert_user` INSERT/UPDATE column list stays `email` + `display_name`, so a stamp survives a later upsert and an upsert cannot set the stamp.

Stamp runs only after a tool call returns without raising. Failed tool → no stamp, and the open tool transaction rolls back. The stamp is its own `UPDATE` in that same transaction (not a second commit). The request/stdio session commits it with the successful tool. `UserContextToolMiddleware` stamps the token `sub` (HTTP). `DBSessionToolMiddleware` stamps `PKTX_USER_ID` (stdio only). HTTP does not stamp twice.

`GET /api/me` reads the caller row. Missing row → `{id, mcp_connected_at: null}`, no insert. No email in the payload.

**First resume default.** `create_resume_version` still inserts `is_default = 0`. `ResumeService.create_resume` reads whether a default exists, then inserts and, when there is none, promotes that row inside one `transaction()`. The read runs first so an idle connection does not treat `transaction()` as a new transaction and COMMIT it (the test rollback would miss the row). Inside an open request or test transaction it is a savepoint. Partial unique index stays one default per user. Legacy seed already has a default, so existing creates stay non-default. A new user has zero resumes; the first create is the one `get_resume()` with no id returns.

**Resume JSON secondary path.** Client parses text (file or paste). Body must be a JSON object. Label = `basics.name` or `Imported resume`. `POST /api/resumes` validates through the existing service. 040's export restore is not this.

**Instructions.** Short `instructions=` on `FastMCP(...)`. Pasted resume → JSON Resume → `create_resume` (first becomes default). Each win → `create_accomplishment` (title required, one call each). One clause for `create_application` so the job-posting prompt maps. No prose parser. No profile table. No 041 workflows.

**Checklist state.** `useStoredState('pktx.firstRun.dismissed')`. Checks are derived: `mcp_connected_at`, resume list, accomplishment list. While the checklist is open and a step is still open, poll those three (~3s) so an assistant write shows up without a reload. Prefer the default resume for the link, else the first row.

**Empty states.** Do not rewrite list empty copy. Those pages already offer New Version / New Accomplishment. Start empty only dismisses.

**Playwright.** Own vite config aliases `@clerk/clerk-react` to a local stub (signed-out landing, click Sign in, then the app). `page.route` mocks `/api/*`. The test flips the mock from "not connected, no accomplishment" to a stamp plus one accomplishment — the seeded tool result. Not wired into `make check` or the `check` job.

**Touches:** `backend/src/pktx/migrations.py` (mod), `backend/src/pktx/database.py` (mod), `backend/src/pktx/user_service.py` (new), `backend/src/pktx/auth.py` (mod), `backend/src/pktx/server.py` (mod), `backend/src/pktx/api/routes.py` (mod), `backend/src/pktx/resume_service.py` (mod), `backend/tests/integration/test_route_scoping.py` (mod), `backend/tests/helpers.py` (mod), resume + MCP + me tests (mod/new), `frontend/src/pages/home/FirstRun.tsx` (new), `frontend/src/pages/home/FirstRun.module.css` (new), `frontend/src/pages/home/firstRunPrompts.ts` (new), `frontend/src/pages/home/index.tsx` (mod), `frontend/src/services/api/me.ts` (new), `frontend/src/hooks/queries/me.ts` (new), home tests (mod), `frontend/e2e/` (new), `frontend/playwright.config.ts` (new), `frontend/vite.e2e.config.ts` (new).

## Steps

- [x] T01 — First resume becomes default. In `create_resume`, when the user has no default, the new row is the default. Same for MCP, because it calls the service. Test: first create, `get_resume()` with no id returns it. Second create does not replace the default. Owner scoped.

- [x] T02 — Connected stamp. Expand migration v18: `users.mcp_connected_at TIMESTAMP NULL`. `_detect_actual_version` returns 18 when the column exists. `mark_mcp_connected(conn, user_id)` is its own `UPDATE ... WHERE mcp_connected_at IS NULL`. Do not add the column to `upsert_user`. Call it after a successful tool only (`UserContextToolMiddleware` for HTTP `sub`, `DBSessionToolMiddleware` for stdio `PKTX_USER_ID`). No extra commit. Failed tool does not stamp. `UserService.get_me` + `GET /api/me`. Register the route in `test_route_scoping.py` (caller only, leak check). Test: tool success sets it; second call leaves the timestamp; upsert does not set or clear it; email/display_name unchanged by the stamp; another user never sees this timestamp.

- [x] T03 — Short server instructions. Set `instructions=` on the `FastMCP` in `_build_mcp`. Text covers only: structure a pasted resume into JSON Resume and `create_resume`; log wins with `create_accomplishment` (title required, one call each); a job posting is `create_application`. No tailor, no search, no bulk. Test: initialize result includes the text.

- [x] T04 — Checklist shell. Home shows `FirstRun` until `pktx.firstRun.dismissed`. Hide and Show setup checklist share that flag. Steps stay checked from live data when reopened.

- [x] T05 — Connect step. Point at the header Connect AI button and link to `/connect`. No assistant strings added in JSX, and no second `ConnectContent` on home. One step open at a time. Chip collapses the panel. Poll only the open unfinished step. Non-null `mcp_connected_at` → connected.

- [x] T06 — Resume step. Primary prompt in `firstRunPrompts.ts` with `CopyButton`. Secondary control: file or paste → existing `createResume(label, data)`. On a resume: check, link `/resumes/{id}`, existing `PdfDownload`.

- [x] T07 — More prompts. Three prompts in `firstRunPrompts.ts`. Copy button each. Prompt text names the tool (`create_accomplishment` or `create_application`). First accomplishment: check + link `/accomplishments/{id}`.

- [x] T08 — Start empty. Secondary control sets the dismiss flag and calls no create API. List empty states unchanged.

- [x] T09 — Playwright. `frontend` `test:e2e` / `make e2e` only. Not a dependency of `make check` or the CI `check` job. Sign in through the stub, see connect steps from the real assistant list, then the mock tool result flips connected and shows the accomplishment.

- [x] T10 — `make check`. Lint, types, tests, audit, Trivy, actionlint. Smoke stays out of that gate.

Manual, not a build step: prod apply, 2-week daily use, clean-client timing table, beta gate (also blocked on 023), the 5-minute clock.

## Testing

- Service: first `create_resume` for a user with no default is default; second is not; `get_resume()` with no id returns the first.
- DB: `mark_mcp_connected` sets once; second call keeps the timestamp; `upsert_user` does not set or clear it and the stamp does not change email or display_name.
- Middleware: successful tool calls `mark_mcp_connected`; a raised tool does not. stdio user id stamps; HTTP `sub` stamps.
- Route: `GET /api/me` is the caller only. `?user_id=` does not switch rows. Scoping test knows the route.
- MCP: initialize `instructions` includes `create_resume` and `create_accomplishment`.
- FE: checklist hidden after dismiss and after start empty; reopen shows it; start empty does not call create; connected copy waits for the timestamp; resume link + PDF control when a resume exists; accomplishment link when one exists; JSON paste calls `createResume`.
- Playwright: smoke above.
- `make check`.
- Manual table (not CI):

| Client | Time to first tool call | Pass/fail | Note |
| --- | --- | --- | --- |
| Claude Desktop | | | |
| Claude web | | | |
| ChatGPT | | | |
| Cursor | | | |
| VS Code | | | |

## Out of scope

- 040 pktx export restore, and any importer beyond `POST /api/resumes` for one JSON Resume document.
- PDF parsing, LinkedIn, server-side free-text parse.
- New profile table. 043 voice profile.
- `bulk_create_accomplishments`, weekly capture (044).
- Tailor / search / cover-letter instructions (041), beyond the short `instructions=` in T03.
- Full 012 Playwright suite. Storybook.
- Beta invites. 023.
- MCP app inside the chat client (045).
- Prod apply, soak, clean-client timing. Manual.
