---
roadmap_id: 022
issue: 79
---

# Plan: 022 Deploy prod and self-host daily (beta readiness)

Branch: `feat/022-79-beta-readiness` (cut from `main`; issue 79 is in the branch name)
Import mechanics: [040-import-career-data-plan.md](040-import-career-data-plan.md) on `feat/040-import-career-data`

[Issue #79](https://github.com/elnaterator/pktx/issues/79) still has the pre-#88 wording. This plan follows the roadmap text on `main` after #88 (`11d9707`): one guided first-run built together with 040, a thin Playwright smoke, and clean-client connect checks. Prod standup, the two-week soak, and the beta gate stay part of 022 and are manual.

040 is the dependency (import control and `POST /api/import`). That branch is also cut from `main`, and both PRs target `main`, so this diff stays one item. Build and merge 040 before implementing this walk.

## Overview

A new account lands on a home page that says "Welcome back" and counts zeros. Resume empty state says to click "New Version" and only asks for a label. JSON paste exists only on a version that already exists (`ResumeJsonView`). Nothing walks the person to a resume, then to Connect.

Build that walk on the home page, using 040 for the import itself:

- Bring a resume: upload or paste a JSON Resume, or start from an empty version.
- Connect an assistant, reusing the shipped Connect screen (`ConnectContent`).
- Log one accomplishment (a title is enough) so signup-to-first-accomplishment can finish in the app, in under 5 minutes, without an assistant having to do it.

Empty states on that path offer the same actions. People who already have a resume never see the walk.

The rest of 022 is operational and stays open after the code merges: prod is up, the owner uses it daily for two weeks, connect is verified on clean clients, and beta invites wait on that soak and on 023.

## Acceptance criteria

Code:

- [ ] Signed-in home with zero resumes and no dismiss flag shows the three-step walk in place of the welcome carousel. Stat cards stay.
- [ ] Step 1 creates a resume from a JSON Resume file, from pasted JSON Resume text, or from "Start empty", then advances. Validation errors stay on the step.
- [ ] "I'll do this later" hides the walk on this browser and leaves a compact import / start-empty prompt on home while the resume count is still zero.
- [ ] A resume existing (created here, from New Version, or from a pktx export restore) hides the walk, including on a fresh browser.
- [ ] Step 2 shows the same MCP URL, assistant picker, steps, and "List my resumes" prompt as `/connect`. Continue does not wait for a tool call.
- [ ] Step 3 saves an accomplishment with only a title filled in, then shows links to that resume and to Accomplishments. Skip is available.
- [ ] Resume list with zero versions offers the same import control and New Version. Accomplishment list with zero items says a title is enough and offers New.
- [ ] 375px width: no horizontal overflow; controls are the shared `Button` / `IconButton`; theme tokens only.
- [ ] Vitest covers show / dismiss / advance. `make check` stays green.
- [ ] Playwright smoke covers signed-out landing, then (when Clerk e2e env is set) sign-in, the connect step showing an `/mcp` URL, and saving a first accomplishment. It is not part of `make check` or the required `check` job.

Manual, still required before 022 is done. Merging the walk does not check these:

- [ ] Prod environment is standing (`infra/prod` applied, smoke against prod green).
- [ ] Owner uses prod daily for two weeks. Friction found in that soak is fixed or filed before any beta invite.
- [ ] Connect verified on a machine other than the dev box, for Claude Desktop, Claude web, ChatGPT, Cursor, and VS Code. Time from opening the client to a successful "List my resumes" tool call is written in the table under Testing.
- [ ] Beta invites stay closed until that soak is clean and 023 (privacy, terms, account deletion) has shipped.

## Open questions

- [ ] What may the paste box contain? — _proposed: a JSON Resume document only, same as the file upload. Plain resume text, PDF, and LinkedIn are out of scope with the rest of 040. The box explains that when the text is not a JSON object._
- [ ] Does the walk include the accomplishment, or stop after connect? — _proposed: include it as step 3 (title only, skippable). The roadmap clock is signup-to-first-accomplishment, and the smoke has to create one inside the app. The owner's shorter summary (import, then connect) is steps 1 and 2; step 3 is what makes the clock and the smoke true without hunting through the nav._

## Design

```
zero resumes, walk not dismissed
        │
        ▼
 home: stat cards + walk (carousel hidden)
        │
        ├─ 1 Bring a resume
        │    upload .json | paste JSON Resume | Start empty | Later
        │    secondary: Restore a pktx export (040) → done, leave the walk
        │
        ├─ 2 Connect an assistant
        │    ConnectContent as-is (URL, picker, steps, test prompt)
        │
        └─ 3 Log one win
             title (+ optional STAR, collapsed)
             → links to the new resume and /accomplishments
```

Show the walk only when the resume list has loaded, length is 0, and `localStorage["pktx.firstRun.dismissed"]` is not `"1"`. Storage throwing must not break home. Dismiss writes the flag. Creating any resume clears the need for the flag: the query result hides the walk.

"Start empty" posts `{label}` to the existing create-resume API. Label field defaults to "My resume" and is editable. 040 makes that first version the default, which today stays `is_default = 0` (`create_resume_version` inserts 0, and nothing promotes the first row).

Step 2 renders `ConnectContent` inside the walk. Assistant data stays in `connectAssistants.ts`. No second copy of steps. If the embedded page is too tall, add a prop that hides nothing essential (URL, picker, steps, test prompt stay).

Step 3 uses the existing accomplishment create mutation. Required field is title, matching `accomplishment_service`. Situation / task / action / result stay behind a disclosure so the fast path is one field.

After dismiss, home is the current welcome plus one line: import a JSON Resume, start empty, or restore an export. Resume list empty state uses that same import control (040) beside New Version, so the actions exist after the walk is gone.

Signed-out visitors still see `LandingPage` and the Clerk sign-in button. The walk is only inside `AuthenticatedApp`.

**Touches**

- `frontend/src/pages/home/index.tsx` (mod) — swap carousel for the walk; compact prompt after dismiss
- `frontend/src/pages/home/FirstRun.tsx` (new) + `FirstRun.module.css` (new)
- `frontend/src/pages/home/HomeView` test (new or extended)
- `frontend/src/pages/accomplishments/AccomplishmentListView.tsx` (mod) — empty copy
- `frontend/src/components/connect/ConnectContent.tsx` (mod) — only if the embed needs a prop
- `frontend/e2e/first-run.spec.ts` (new), `frontend/playwright.config.ts` (new), `frontend/e2e/global.setup.ts` (new)
- `frontend/package.json` (mod), `frontend/Makefile` (mod), `.gitignore` (mod) — Playwright dep, `make e2e`, ignore `playwright-report/` and `test-results/`
- Resume empty state and the import control are 040

## Steps

040 T01–T05 land first. The walk calls that control.

- [ ] T01 Walk shell on home: three steps, progress "Step N of 3", show/hide rules, dismiss flag, storage failure tolerated. Vitest.
- [ ] T02 Step 1: 040 import control, Start empty, Later. Success on a JSON Resume or an empty version advances to step 2. A pktx export restore toasts counts and leaves the walk.
- [ ] T03 Step 2: embed `ConnectContent`. Continue advances. Copy URL still works.
- [ ] T04 Step 3: title field, optional STAR disclosure, save via the accomplishment mutation, skip, done links.
- [ ] T05 Dismissed home prompt. Accomplishment empty copy.
- [ ] T06 Playwright: landing sign-in button while signed out; signed-in path through connect URL and first accomplishment when Clerk e2e env is present, skipped with a named reason when it is absent. `make e2e` in `frontend/`. Wire it to no workflow `check` job and not to `make check`.
- [ ] T07 `make check` green.

## Testing

```bash
cd frontend && make check
cd backend && make check   # 040's tests; no new backend in 022
cd frontend && make e2e    # stack already up via `make run`; Clerk env for the signed-in path
```

Signed-in smoke needs `VITE_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and a dedicated Clerk test user (`E2E_CLERK_USER_EMAIL`, `E2E_CLERK_USER_PASSWORD`). `@clerk/testing` signs that user in once and reuses `storageState`. Secrets stay out of the repo. Missing env skips the signed-in test; the signed-out landing assertion still runs.

Manual UI: new Clerk user, empty account, finish all three steps, reload, confirm the walk is gone and the resume is default. Second browser profile with the same empty account shows the walk again until a resume exists. Dismiss, confirm the compact prompt, create a resume from the resume list, confirm both surfaces go quiet.

Clean-client log (fill in during the soak, on a machine that is not the dev box):

| Client | Machine | Tool call ok | Time to first success | Notes |
| --- | --- | --- | --- | --- |
| Claude Desktop | | | | |
| Claude web | | | | |
| ChatGPT | | | | |
| Cursor | | | | |
| VS Code | | | | |

Prompt used: `List my resumes`. Time starts when the client is opened and ends when a resume list comes back from pktx.

## Out of scope

- pktx export restore mechanics, JSON validation, and the first-version default fix (040).
- Parsing PDF, LinkedIn, or unstructured resume prose.
- Prod apply, the two-week soak, and sending beta invites (manual criteria above).
- 012 Storybook, and the broad Playwright suite in `012-storybook-playwright-plan.md`. This item adds one smoke.
- 023 trust basics, 041 workflows, 043 voice profile, 044 capture, 045 in-chat UI.
- An MCP tool for import.
- Rewriting empty copy on applications, notes, or contacts.
