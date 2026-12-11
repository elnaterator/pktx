---
roadmap_id: "022"
issue: 79
---

# Plan: 022 Deploy prod and self-host daily (beta readiness)

## Overview

Home checklist. Target: signup → first value under 5 min. Value = connected assistant, a resume, an accomplishment, then the assistant using them together. 022 does not depend on 040. JSON Resume upload lives here, through the existing `POST /api/resumes`. 040 is only a later pktx export restore (`POST /api/import`).

Checklist on home:

Rule: home shows status and points at where each thing lives. How-to stays on its page (Connect, Resumes). Each visit teaches the nav.

1. Connect an assistant. Pointer at header Connect AI + a "Check it works" prompt. Per-client steps stay on `/connect` (`ConnectContent` / `connectAssistants.ts`), which shows live status and the connected assistant apps. Checks on the first successful authenticated MCP tool call.
2. Add your resume. Assistant prompt, or JSON import steps that point to the Resumes page (its permanent home), with a link to jsonresume.org and a sample file. Done → Next step; resume page link as a side note.
3. Log a win. Prompt, or add one yourself. First accomplishment checks it.
4. Track a job. Prompt, add one yourself, or skip ahead (stays unchecked). First application checks it.
5. Put it to work. Full prompt list always visible; job prompts tagged until step 4. Checks when the assistant links something to an application, or on "I tried it".

Checks come from server data, so they stay checked across reload and reopen. The circle overrides a check by hand (per browser). "Hide" minimizes to a corner icon; clicking it restores. All 5 done → "You're set up" + More to try + Done (minimizes). "Restart steps" unchecks all 5. User who already had all 5 before the checklist ever showed work left starts minimized. List pages keep their real empty states.

Prod standup, the 2-week soak, and clean-client timing stay manual. Beta invites still wait on the soak and on 023.

## Open questions

Proposals already in this build. Pending Nathan's OK. Cut them if he says no.

- [ ] Persistent checklist — _proposed: checks follow server data, so a step stays checked across reload and reopen. Dismiss hides the list. Home can reopen it. "Hide" minimizes to a corner icon and creates nothing._
- [ ] Resume payoff — _proposed: after the first resume lands, the step links to the rendered resume and the existing PDF download._

## Acceptance criteria

- [ ] Prod (`infra/prod`) live. Owner uses it daily 2 weeks. Friction fixed or filed before beta invites. Manual. Not a build step.
- [x] Signed-in home shows the checklist until the user dismisses it. Dismiss stays dismissed in this browser. A control on home reopens it. Reopen shows the same checks (they follow server data, not a one-shot flag).
- [x] Step 1 is connect: "Click [Connect AI] in the header to add pktx to your assistant.", with the same `ConnectButton` inline (links to `/connect`), then a "Check it works" prompt (`TEST_PROMPT`, "List my resumes in pktx", shared with the Connect page). Its answer is a successful tool call, which stamps `mcp_connected_at` and checks the step. Connected → "Connected since …" + "Connect another assistant". Per-client steps stay in `ConnectContent` / `connectAssistants.ts`. No second copy of those steps or the MCP URL on home.
- [x] `/connect` side column ("Your assistants") lists each assistant app that made a successful tool call: name, connected date, last used. Migration v19 `mcp_connections (user_id, client_name, connected_at, last_used_at)`, PK `(user_id, client_name)` because DCR clients re-register with new ids. Name: HTTP → proxy JWT `client_id` → OAuth client `client_name` (DCR registration or CIMD doc), else CIMD host; stdio → `clientInfo`; else "MCP client". Capped 100 chars. `last_used_at` bumps at most hourly. Recording never fails the tool. `GET /api/me` adds `connections`.
- [x] `/connect` shows live status from `GET /api/me` (polls while not connected). Not connected → the test prompt's first answer marks you connected. Connected → date, plus "Continue setup" to home while the checklist is not hidden.
- [x] Connect step shows waiting until `users.mcp_connected_at` is set, then reads connected. Copying the URL or finishing OAuth consent alone does not flip it. Only the first successful authenticated MCP tool call does. `tools/list` does not.
- [x] `mcp_connected_at` is a nullable timestamp. Stamped by its own `UPDATE ... WHERE mcp_connected_at IS NULL`. Never written by `upsert_user`. `GET /api/me` returns `{id, mcp_connected_at, setup_started_at, connections}` for the caller only. A query user id does not switch rows.
- [x] Step 2 offers two choices: one copyable prompt (paste or attach a resume in any format, assistant calls `create_resume`), and Import JSON Resume as three short steps (go to Resumes, click Import JSON Resume and upload or paste, come back to Home). The import itself lives only on the Resumes page (`ImportResumeDialog`, existing `POST /api/resumes` `{label, data}`). Links to jsonresume.org and a sample file `frontend/public/sample-resume.json` (also in the dialog); a BE unit test keeps the sample valid.
- [x] First `create_resume` for a user with no default becomes the default. A later create does not replace it. REST and MCP share the service method. `get_resume()` with no id returns that first resume.
- [x] When a resume exists, step 2 stays checked and shows "Resume added" with Next step as the primary action, and a side note pointing to the resume page (`/resumes/{id}`) for editing and PDF. No PDF control on home. A step that finishes while open stays open with its result until "Next step".
- [x] Five steps: connect an assistant; add your resume; log a win; track a job; put it to work. "n of 5 done". Tagline under the heading: "Your career data, in every assistant you use."
- [x] Log a win: "Log a win" prompt ("Save this win to pktx as an accomplishment…" plus a describe line), or "add one yourself" (`/accomplishments`). Checks on the first accomplishment; done state shows the count.
- [x] Track a job: "Track this job in pktx" prompt with a paste line, or "add one yourself" (`/applications`). "Not looking? Skip to step 5" opens step 5; step 4 stays unchecked (no skip flag). Checks on the first application.
- [x] Put it to work: always shows the full prompt list, so the value is visible before step 4. Works now: "Write my About section", "Match me to a job". Needs a tracked job (tagged "After step 4" and listed last until then): "Prep me for this job" (link the best wins), "Draft a cover letter" (pktx note linked to the application), "Pull in the people" (note: connect email to the assistant; contacts + communications linked to the application). Checks when an application has `link_count > 0`, or on "I tried it" (a manual check). MCP `instructions=` gains short clauses for `link_resources`, `create_note`, `create_contact` / `add_contact_communication`.
- [x] When all 5 are done: "More to try" (Log this week, Interview me) and "connect another one" (same data in every assistant). Restart steps also clears manual checks.
- [x] Each step's circle is a toggle (`IconButton`, `aria-pressed`, label "Mark “…” done/not done"): check a step by hand or uncheck one the data says is done. Overrides live in local `pktx.firstRun.manual` (`{stepId: bool}`); flipping back to what the data says drops the override. Restart steps clears them.
- [x] "Hide" is a secondary control. It minimizes the checklist and creates nothing. Resume and accomplishment lists keep their real empty states (the existing New actions). No blank resume auto-inserted. No "Start empty"; the no-assistant path is step 2's import.
- [x] All 5 done → "You're set up" + Done, which minimizes it.
- [x] Hide and restart are separate. "Hide" (or "Done" when all 5 are done) minimizes the checklist to a small round icon fixed in the bottom-right corner of home (above the tab bar on phones), with an n/5 badge and a hover/focus label "Setup guide · n of 5 done". Click restores it. Stays minimized across reloads in this browser. A user who had all 5 before the checklist ever showed work left starts minimized. "Restart steps" (in the checklist footer, after a confirm) calls `POST /api/me/setup/reset` (caller only): clears `mcp_connected_at` (next successful tool call restamps) and sets `users.setup_started_at` (migration v20, nullable). Steps 2–5 count only resumes, accomplishments and applications created since; restart also clears manual checks. Deletes no data; `mcp_connections` stay. Failure → toast, checks unchanged. Not in the profile menu.
- [x] `FastMCP` `instructions=` tells assistants to map a pasted or attached resume to JSON Resume and call `create_resume`, and to log each win with `create_accomplishment`. No tailor, no search, no bulk. 041 extends the string later.
- [ ] Signup to first value under 5 min when the assistant path works. Clock is manual.
- [x] Playwright smoke: sign in, reach connect, see the first accomplishment after a seeded or mocked tool path. No live Claude/Cursor/ChatGPT. Not part of `make check`. Not the required CI job `check`.
- [ ] Clean-client pass recorded for Claude Desktop, Claude web, ChatGPT, Cursor, VS Code: time to first successful tool call, or the failure. Manual.
- [x] `make check` green on the build that lands this.

## Design

```
home
  |
  +-- checklist (n of 5 done; hidden only when minimized)
        |
        1 connect     header Connect AI + "Check it works" prompt
        |             mcp_connected_at set --> checked
        2 resume      copy prompt | JSON import steps -> Resumes page
        |             first resume --> checked, next + link
        3 win         "Log a win" prompt | add one yourself
        |             first accomplishment --> checked
        4 job         "Track a job" prompt | add one yourself | skip to 5
        |             first application --> checked (may stay unchecked)
        5 put to work prompt list; job prompts tagged until step 4
        |             application link_count > 0 or "I tried it" --> checked
        |
        +-- circle    manual check / uncheck (local override)
        +-- Hide --> minimize to corner icon, create nothing
        +-- Restart steps --> confirm --> POST /api/me/setup/reset
        +-- all done --> "You're set up" + More to try + Done --> minimize
  |
  +-- minimized --> corner icon (n/5 badge, hover label) --> click restores
```

**Connected signal.** `users` today is `id, email, display_name, created_at`. Add nullable `mcp_connected_at`. `upsert_user` INSERT/UPDATE column list stays `email` + `display_name`, so a stamp survives a later upsert and an upsert cannot set the stamp.

Stamp runs only after a tool call returns without raising. Failed tool → no stamp, and the open tool transaction rolls back. The stamp is its own `UPDATE` in that same transaction (not a second commit). The request/stdio session commits it with the successful tool. `UserContextToolMiddleware` stamps the token `sub` (HTTP). `DBSessionToolMiddleware` stamps `PKTX_USER_ID` (stdio only). HTTP does not stamp twice.

`GET /api/me` reads the caller row. Missing row → `{id, mcp_connected_at: null}`, no insert. No email in the payload.

**First resume default.** `create_resume_version` still inserts `is_default = 0`. `ResumeService.create_resume` reads whether a default exists, then inserts and, when there is none, promotes that row inside one `transaction()`. The read runs first so an idle connection does not treat `transaction()` as a new transaction and COMMIT it (the test rollback would miss the row). Inside an open request or test transaction it is a savepoint. Partial unique index stays one default per user. Legacy seed already has a default, so existing creates stay non-default. A new user has zero resumes; the first create is the one `get_resume()` with no id returns.

**Resume JSON secondary path.** Client parses text (file or paste). Body must be a JSON object. Label = `basics.name` or `Imported resume`. `POST /api/resumes` validates through the existing service. 040's export restore is not this.

**Instructions.** Short `instructions=` on `FastMCP(...)`. Pasted resume → JSON Resume → `create_resume` (first becomes default). Each win → `create_accomplishment` (title required, one call each). One clause each for `create_application`, `link_resources`, `create_note` and `create_contact` / `add_contact_communication` so the step 4–5 prompts map. Successful tool calls stamp and record the client through `UserService.record_tool_call`. No prose parser. No profile table. No 041 workflows.

**Checklist state.** Local: `pktx.firstRun.dismissed` (minimized), `pktx.firstRun.started`, `pktx.firstRun.manual` (per-step overrides). Checks are derived from server data (`mcp_connected_at`, resume, accomplishment and application lists since `setup_started_at`, application `link_count`); a manual override wins. While a step is open and its data is not there yet, poll just that query (~3s, skipped in hidden tabs) so an assistant write shows up without a reload. Prefer the default resume for the link, else the first row.

**Empty states.** Do not rewrite list empty copy. Those pages already offer New Version / New Accomplishment. Resumes empty copy also names Import JSON Resume. Hide only minimizes.

**Playwright.** Own vite config aliases `@clerk/clerk-react` to a local stub (signed-out landing, click Sign in, then the app). `page.route` mocks `/api/*`. The test flips the mock from "not connected, no accomplishment" to a stamp plus one accomplishment — the seeded tool result. Not wired into `make check` or the `check` job.

**Touches:** `backend/src/pktx/migrations.py` (mod), `backend/src/pktx/database.py` (mod), `backend/src/pktx/user_service.py` (new), `backend/src/pktx/auth.py` (mod), `backend/src/pktx/server.py` (mod), `backend/src/pktx/api/routes.py` (mod), `backend/src/pktx/resume_service.py` (mod), `backend/tests/integration/test_route_scoping.py` (mod), `backend/tests/helpers.py` (mod), resume + MCP + me tests (mod/new), `frontend/src/pages/home/FirstRun.tsx` (new), `frontend/src/pages/home/FirstRun.module.css` (new), `frontend/src/pages/home/firstRunPrompts.ts` (new), `frontend/src/pages/home/index.tsx` (mod), `frontend/src/services/api/me.ts` (new), `frontend/src/hooks/queries/me.ts` (new), home tests (mod), `frontend/e2e/` (new), `frontend/playwright.config.ts` (new), `frontend/vite.e2e.config.ts` (new), `frontend/src/hooks/setupGuide.ts` (new), `frontend/src/components/ImportResumeDialog.tsx` (new), `frontend/src/pages/connect/ConnectStatus.tsx` (new), `frontend/public/sample-resume.json` (new).

## Steps

- [x] T01 — First resume becomes default. In `create_resume`, when the user has no default, the new row is the default. Same for MCP, because it calls the service. Test: first create, `get_resume()` with no id returns it. Second create does not replace the default. Owner scoped.

- [x] T02 — Connected stamp. Expand migration v18: `users.mcp_connected_at TIMESTAMP NULL`. `_detect_actual_version` returns 18 when the column exists. `mark_mcp_connected(conn, user_id)` is its own `UPDATE ... WHERE mcp_connected_at IS NULL`. Do not add the column to `upsert_user`. Call it after a successful tool only (`UserContextToolMiddleware` for HTTP `sub`, `DBSessionToolMiddleware` for stdio `PKTX_USER_ID`). No extra commit. Failed tool does not stamp. `UserService.get_me` + `GET /api/me`. Register the route in `test_route_scoping.py` (caller only, leak check). Test: tool success sets it; second call leaves the timestamp; upsert does not set or clear it; email/display_name unchanged by the stamp; another user never sees this timestamp.

- [x] T03 — Short server instructions. Set `instructions=` on the `FastMCP` in `_build_mcp`. Text covers only: structure a pasted resume into JSON Resume and `create_resume`; log wins with `create_accomplishment` (title required, one call each); a job posting is `create_application`. No tailor, no search, no bulk. Test: initialize result includes the text.

- [x] T04 — Checklist shell. Home shows `FirstRun`; `pktx.firstRun.dismissed` now means minimized to the corner icon. Hide and the icon share that flag. Steps stay checked from live data when reopened.

- [x] T05 — Connect step. Point at the header Connect AI button and link to `/connect`. No assistant strings added in JSX, and no second `ConnectContent` on home. One step open at a time. Chip collapses the panel. Poll only the open unfinished step. Non-null `mcp_connected_at` → connected.

- [x] T06 — Resume step. Primary prompt in `firstRunPrompts.ts` with `CopyButton`. Secondary control: file or paste → existing `createResume(label, data)`. On a resume: check, link `/resumes/{id}`, existing `PdfDownload`.

- [x] T07 — More prompts. Three prompts in `firstRunPrompts.ts`. Copy button each. Prompts name pktx, not tools; a [paste …] line marks where the user's text goes. First accomplishment: check + link `/accomplishments/{id}`.

- [x] T08 — Hide. Secondary control minimizes and calls no create or reset API. List empty states unchanged. All done → "You're set up" + Done.

- [x] T11 — Status, not instructions. Step 1 status + pointer only. `/connect` gets `ConnectStatus` (live `/api/me`, "Continue setup"). `ImportResumeDialog` on the Resumes header; step 2 points there. Finished step stays open with result until "Next step". Step 3 counts an application too. Polling skips hidden tabs.

- [x] T09 — Playwright. `frontend` `test:e2e` / `make e2e` only. Not a dependency of `make check` or the CI `check` job. Sign in through the stub, see connect steps from the real assistant list, then the mock tool result flips connected and shows the accomplishment.

- [x] T12 — Five steps. Log a win, track a job (skip ahead, may stay unchecked), put it to work (prompt list always shown, job prompts tagged, `link_count` or "I tried it"). Step 1 check prompt. Step 2 import moves to the Resumes page with a sample file. Circle toggles manual checks. More to try after setup.

- [x] T10 — `make check`. Lint, types, tests, audit, Trivy, actionlint. Smoke stays out of that gate.

Manual, not a build step: prod apply, 2-week daily use, clean-client timing table, beta gate (also blocked on 023), the 5-minute clock.

## Testing

- Service: first `create_resume` for a user with no default is default; second is not; `get_resume()` with no id returns the first.
- DB: `mark_mcp_connected` sets once; second call keeps the timestamp; `upsert_user` does not set or clear it and the stamp does not change email or display_name.
- Middleware: successful tool calls `mark_mcp_connected`; a raised tool does not. stdio user id stamps; HTTP `sub` stamps.
- Route: `GET /api/me` is the caller only. `?user_id=` does not switch rows. Scoping test knows the route.
- MCP: initialize `instructions` includes `create_resume` and `create_accomplishment`.
- FE: checklist minimized after Hide and restored from the corner icon; manual check/uncheck survives reload; restart clears checks; connected copy waits for the timestamp; resume page link (no PDF control) when a resume exists; accomplishment link when one exists; JSON paste calls `createResume`.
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
- Tailor / search workflows (041). Step 5's cover-letter and email prompts are showcase prompts over existing tools (`create_note`, contacts), not a tailoring workflow.
- Full 012 Playwright suite. Storybook.
- Beta invites. 023.
- MCP app inside the chat client (045).
- Prod apply, soak, clean-client timing. Manual.
