---
roadmap_id: 022
issue: 79
---

# Plan: 022 Deploy prod and self-host daily (beta readiness)

Branch: `feat/022-79-beta-readiness` (from `main`; issue 79 in branch name)
Import: [040-import-career-data-plan.md](040-import-career-data-plan.md) on `feat/040-import-career-data`

[Issue #79](https://github.com/elnaterator/pktx/issues/79) still pre-#88 wording. Plan follows roadmap on `main` after #88 (`11d9707`): one guided first-run with 040, thin Playwright smoke, clean-client connect checks. Prod standup, 2-week soak, beta gate stay part of 022. Manual.

040 = dependency (import control + `POST /api/import`). That branch also from `main`. Both PRs target `main` → this diff stays one item. Build + merge 040 before this walk.

## Overview

New account → home says "Welcome back", counts zeros. Resume empty state → click "New Version", label only. JSON paste only on version that already exists (`ResumeJsonView`). No walk resume → Connect.

Build walk on home. Import = 040.

- Bring resume: upload or paste JSON Resume, or start empty version.
- Connect assistant. Reuse shipped Connect screen (`ConnectContent`).
- Log one accomplishment (title enough) → signup-to-first-accomplishment finishes in app, under 5 minutes, no assistant required.

Empty states on that path offer same actions. Account that already has resume never sees walk.

Rest of 022 stays open after code merges: prod up, owner uses daily 2 weeks, connect verified on clean clients, beta invites wait on soak + 023.

## Acceptance criteria

Code:

- [ ] Signed-in home, zero resumes, no dismiss flag → three-step walk replaces welcome carousel. Stat cards stay.
- [ ] Step 1 creates resume from JSON Resume file, pasted JSON Resume text, or "Start empty", then advances. Validation errors stay on step.
- [ ] "I'll do this later" hides walk on this browser. Compact import / start-empty prompt stays on home while resume count = 0.
- [ ] Any resume (created here, New Version, or pktx export restore) hides walk, including fresh browser.
- [ ] Step 2 shows same MCP URL, assistant picker, steps, and "List my resumes" prompt as `/connect`. Continue does not wait for tool call.
- [ ] Step 3 saves accomplishment with title only, then links to that resume + Accomplishments. Skip available.
- [ ] Resume list, zero versions → same import control + New Version. Accomplishment list, zero items → copy says title enough + offers New.
- [ ] 375px width: no horizontal overflow. Controls = shared `Button` / `IconButton`. Theme tokens only.
- [ ] Vitest covers show / dismiss / advance. `make check` green.
- [ ] Playwright smoke: signed-out landing, then (Clerk e2e env set) sign-in, connect step shows `/mcp` URL, save first accomplishment. Not part of `make check` or required `check` job.

Manual. Still required before 022 done. Merging walk does not check these:

- [ ] Prod standing (`infra/prod` applied, smoke against prod green).
- [ ] Owner uses prod daily 2 weeks. Friction from soak fixed or filed before any beta invite.
- [ ] Connect verified on machine other than dev box: Claude Desktop, Claude web, ChatGPT, Cursor, VS Code. Time from open client → successful "List my resumes" tool call written in Testing table.
- [ ] Beta invites stay closed until soak clean + 023 (privacy, terms, account deletion) shipped.

## Open questions

- [ ] Paste box contents? — _proposed: JSON Resume document only, same as file upload. Plain resume text, PDF, LinkedIn out (with rest of 040). Box says so when text is not JSON object._
- [ ] Walk include accomplishment, or stop after connect? — _proposed: step 3, title only, skippable. Roadmap clock = signup-to-first-accomplishment. Smoke must create one inside app. Shorter summary (import, then connect) = steps 1–2. Step 3 makes clock + smoke true without hunting nav._

## Design

```
zero resumes, walk not dismissed
        │
        ▼
 home: stat cards + walk (carousel hidden)
        │
        ├─ 1 Bring a resume
        │    upload .json | paste JSON Resume | Start empty | Later
        │    secondary: Restore pktx export (040) → done, leave walk
        │
        ├─ 2 Connect an assistant
        │    ConnectContent as-is (URL, picker, steps, test prompt)
        │
        └─ 3 Log one win
             title (+ optional STAR, collapsed)
             → links to new resume + /accomplishments
```

Show walk only when resume list loaded, length 0, and `localStorage["pktx.firstRun.dismissed"]` ≠ `"1"`. Storage throw must not break home. Dismiss writes flag. Any resume created → query result hides walk. Flag no longer needed.

"Start empty" posts `{label}` to existing create-resume API. Label defaults "My resume", editable. 040 makes first version default. Today insert stays `is_default = 0` (`create_resume_version` inserts 0; nothing promotes first row).

Step 2 renders `ConnectContent` inside walk. Assistant data stays in `connectAssistants.ts`. No second copy of steps. Embed too tall → prop may hide extras. URL, picker, steps, test prompt stay.

Step 3 uses existing accomplishment create mutation. Required field = title, match `accomplishment_service`. Situation / task / action / result behind disclosure → fast path = one field.

After dismiss, home = current welcome + one line: import JSON Resume, start empty, or restore export. Resume list empty state uses same import control (040) beside New Version → actions remain after walk gone.

Signed-out visitors still see `LandingPage` + Clerk sign-in button. Walk only inside `AuthenticatedApp`.

**Touches**

- `frontend/src/pages/home/index.tsx` (mod) — carousel → walk; compact prompt after dismiss
- `frontend/src/pages/home/FirstRun.tsx` (new) + `FirstRun.module.css` (new)
- `frontend/src/pages/home/HomeView` test (new or extended)
- `frontend/src/pages/accomplishments/AccomplishmentListView.tsx` (mod) — empty copy
- `frontend/src/components/connect/ConnectContent.tsx` (mod) — only if embed needs prop
- `frontend/e2e/first-run.spec.ts` (new), `frontend/playwright.config.ts` (new), `frontend/e2e/global.setup.ts` (new)
- `frontend/package.json` (mod), `frontend/Makefile` (mod), `.gitignore` (mod) — Playwright dep, `make e2e`, ignore `playwright-report/` + `test-results/`
- Resume empty state + import control = 040

## Steps

040 T01–T05 first. Walk calls that control.

- [ ] T01 Walk shell on home: three steps, progress "Step N of 3", show/hide rules, dismiss flag, storage failure tolerated. Vitest.
- [ ] T02 Step 1: 040 import control, Start empty, Later. JSON Resume or empty version success → step 2. Pktx export restore toasts counts + leaves walk.
- [ ] T03 Step 2: embed `ConnectContent`. Continue advances. Copy URL still works.
- [ ] T04 Step 3: title field, optional STAR disclosure, save via accomplishment mutation, skip, done links.
- [ ] T05 Dismissed home prompt. Accomplishment empty copy.
- [ ] T06 Playwright: landing sign-in button while signed out; signed-in path through connect URL + first accomplishment when Clerk e2e env present; skip with named reason when absent. `make e2e` in `frontend/`. Not in workflow `check` job. Not in `make check`.
- [ ] T07 `make check` green.

## Testing

```bash
cd frontend && make check
cd backend && make check   # 040 tests; no new backend in 022
cd frontend && make e2e    # stack already up via `make run`; Clerk env for signed-in path
```

Signed-in smoke needs `VITE_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, dedicated Clerk test user (`E2E_CLERK_USER_EMAIL`, `E2E_CLERK_USER_PASSWORD`). `@clerk/testing` signs that user in once, reuses `storageState`. Secrets stay out of repo. Missing env → skip signed-in test. Signed-out landing assertion still runs.

Manual UI: new Clerk user, empty account, finish all three steps, reload → walk gone, resume default. Second browser profile, same empty account → walk again until resume exists. Dismiss → compact prompt. Create resume from resume list → both surfaces quiet.

Clean-client log (fill during soak, machine ≠ dev box):

| Client | Machine | Tool call ok | Time to first success | Notes |
| --- | --- | --- | --- | --- |
| Claude Desktop | | | | |
| Claude web | | | | |
| ChatGPT | | | | |
| Cursor | | | | |
| VS Code | | | | |

Prompt: `List my resumes`. Time starts when client opens. Ends when resume list comes back from pktx.

## Out of scope

- pktx export restore mechanics, JSON validation, first-version default fix (040).
- PDF, LinkedIn, unstructured resume prose.
- Prod apply, 2-week soak, sending beta invites (manual criteria above).
- 012 Storybook, broad Playwright suite in `012-storybook-playwright-plan.md`. This item = one smoke.
- 023 trust basics, 041 workflows, 043 voice profile, 044 capture, 045 in-chat UI.
- MCP import tool.
- Empty-copy rewrite on applications, notes, contacts.
