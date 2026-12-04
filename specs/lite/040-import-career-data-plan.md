---
roadmap_id: 040
issue: n/a
---

# Plan: 040 Import career data: JSON Resume and pktx export

Branch: `feat/040-import-career-data` (cut from `main`)
Guided walk that calls this import: [022-beta-readiness-plan.md](022-beta-readiness-plan.md) on `feat/022-79-beta-readiness`

No standalone GitHub issue. The combined first-run is tracked on [issue #79](https://github.com/elnaterator/pktx/issues/79) (roadmap 022). This file stays its own plan because speclite is one plan per roadmap id. 022 depends on this import. Its branch is also cut from `main`, and its PR targets `main`, so each diff stays one item. Build this item before the walk.

## Overview

`POST /api/resumes` already accepts `{label, tags?, data?}` and validates a JSON Resume. `PUT /api/resumes/{id}/data` replaces a document that already exists. The UI never offers either on an empty account: New Version asks for a label and copies the default (or stores `{}`), and JSON editing is `ResumeJsonView` on an existing version.

`GET /api/export` already downloads one JSON file (`exported_at`, `schema_version`, `user_id`, resumes, applications, accomplishments, notes, contacts, communications, links). Nothing reads that file back.

Add both imports, and let the 022 walk and the empty resume/home states call them:

- Upload or paste a JSON Resume → one new resume version.
- Upload a pktx export → all of those collections, new ids, current user, one transaction.

PDF and LinkedIn parsing stay out. So does turning pasted prose into a resume.

## Acceptance criteria

- [ ] Empty resume list and the 022 walk can upload a `.json` file or paste text. A valid JSON Resume creates one version. The resume list then opens that version; the walk advances to connect. Label defaults to `basics.name`, otherwise "Imported resume", and can be edited before submit.
- [ ] Invalid JSON, a non-object, or a document the server rejects shows the server message and saves nothing.
- [ ] Pasting or uploading a pktx export on the JSON Resume control does not import it. The message points at Restore / Import my data.
- [ ] The first resume a user creates (JSON import, Start empty, or New Version) becomes their default. A later create stays non-default.
- [ ] `POST /api/import` accepts a file from `GET /api/export` at the current `SCHEMA_VERSION` and returns counts plus `default_resume_id`.
- [ ] Imported rows are owned by the caller. `user_id` inside the file is ignored. Old ids are never written. Links remap only when both ends were created by this request; any other link is dropped. A communication whose contact was not in the file fails the whole request.
- [ ] A second user's rows are unchanged after the call, including when the file is stuffed with that user's ids and `user_id`.
- [ ] `schema_version` other than the running `SCHEMA_VERSION` is 422 and names both versions. Nothing is written.
- [ ] One bad record rolls the whole import back.
- [ ] Account menu "Import my data" sits with "Export my data". When the account already has any resource, `ConfirmDialog` states that this adds copies and that running it again duplicates them. Confirming imports; cancelling writes nothing.
- [ ] Body over 8 MiB on `POST /api/import` is 413. Other routes stay at 1 MiB.
- [ ] Route is registered in `tests/integration/test_route_scoping.py`. `make check` green.

## Open questions

- [ ] Paste format — _proposed: JSON Resume only. Same question as 022. Unstructured resume text is a parser, and 040 already excludes PDF and LinkedIn._
- [ ] Restore vs replace — _proposed: additive. New ids, nothing deleted, re-import duplicates. ConfirmDialog warns when the account is non-empty. Replacing the account would make a bad file destructive; dedupe belongs to 044._

## Design

Two formats, two entry points, one shared control.

Detection on the parsed object:

- pktx export: `schema_version` present and `resumes` is an array.
- JSON Resume: object with no `schema_version`. `{}` is valid (empty document). Unknown keys follow today's `Resume` validation (dropped, as `create_resume` already does).

JSON Resume path uses `ResumeService.create_resume`. No new route.

pktx path is `POST /api/import` → `import_service.import_export(user_id, payload)`.

```
import_export
  reject wrong schema_version or shape (ValueError → 422)
  conn.transaction():
    resumes        create_resume(label, data, tags) → remap id
                   honor is_default only when the user has no default yet
    applications   create_application(allowlisted fields)
    accomplishments
    notes
    contacts
    communications add_for_contact(new contact id); missing contact → ValueError
    links          link(new id, new id); either end missing from the remap → drop
  return counts + default_resume_id
```

Allowlist per resource is the fields that service's create already accepts. Drop `id`, `user_id`, `created_at`, `updated_at`, and nested `links` from the export objects before calling create. Every write goes through the existing service so validation and ownership stay in one place. `user_id` argument is always the caller.

Default flag: change `ResumeService.create_resume` so that when `load_default_resume_version` raises, the inserted row is passed to `set_default_resume_version`. The partial unique index stays the guard. Import of a file that marks one resume default uses that same rule: the marked one wins when the user has none; otherwise imported `is_default` is ignored and the existing default stays.

Body size: `LimitRequestBody` is global at `MAX_REQUEST_BODY_BYTES` (1 MiB). Special-case `POST /api/import` to 8 MiB so a real export of long notes can round-trip. Do not raise the global cap.

UI control `ImportCareerData` (file input + paste textarea + label):

- JSON Resume → `createResume` → `onImported({kind: "resume", id})`.
- pktx export → if the account has any of the seven collections, `ConfirmDialog`, then `importExport` → `onImported({kind: "export", counts})`.
- The other format → inline message, no request.

Callers: 022 walk step 1, resume list empty state, and (export file only) `UserMenu` "Import my data". Menu path is file-only and always the pktx detector; a JSON Resume file there gets the "add it as a resume" message rather than a vault import.

**Touches**

- `backend/src/pktx/import_service.py` (new)
- `backend/src/pktx/resume_service.py` (mod) — first version becomes default
- `backend/src/pktx/api/routes.py` (mod) — `POST /api/import`
- `backend/src/pktx/server.py` (mod) — 8 MiB on that path only
- `backend/tests/unit/test_resume_service.py` (mod)
- `backend/tests/unit/test_import_service.py` (new)
- `backend/tests/contract/test_import_api.py` (new)
- `backend/tests/integration/test_route_scoping.py` (mod) — `POST /api/import` in `_EXEMPT` (creates caller-owned rows; no id in the path) plus the hostile-file contract test
- `frontend/src/components/ImportCareerData.tsx` (new) + module css (new)
- `frontend/src/services/api/export.ts` (mod) — `importExport`
- `frontend/src/services/api/index.ts` (mod)
- `frontend/src/pages/resumes/ResumeListView.tsx` (mod) — empty state
- `frontend/src/components/UserMenu/index.tsx` (mod)
- `frontend/src/__tests__/UserMenu.test.tsx` (mod) and a component test for `ImportCareerData` (new)

## Steps

- [ ] T01 `create_resume` promotes the new row when the user has no default. Unit test: first create is default; second is not; explicit later `is_default` still moves the flag.
- [ ] T02 `import_service.import_export`: version check, allowlists, remap, dropped dangling links, missing contact aborts, rollback, foreign ids never update existing rows. Service tests on the test database.
- [ ] T03 `POST /api/import`: 201 body, 422, 413 at 8 MiB, scoping registration, contract test that a file carrying another user's `user_id` and ids leaves that user unchanged and attributes new rows to the caller.
- [ ] T04 `ImportCareerData` + `importExport` client. Vitest: JSON success, invalid JSON, export-on-the-resume-control message, confirm-then-import, cancel.
- [ ] T05 Resume list empty state uses the control and keeps New Version. User menu "Import my data" with the confirm rule. Extend `UserMenu.test.tsx`.
- [ ] T06 `make check` green.

022's walk (its T02) is the home caller. It can land in the same implementation pass, after T04.

## Testing

```bash
cd backend && make test
cd frontend && make test
make check
```

Manual: export an account, wipe the browser onto a second Clerk user, Import my data, confirm counts match and links still resolve. Import the same file again, confirm duplicates and that the original default resume stays default. Upload a JSON Resume from the empty resume list, confirm one version, default, `basics.name` as the label. Paste `{` and confirm nothing is created.

## Out of scope

- The home walk, connect step, accomplishment step, and Playwright smoke (022).
- PDF, LinkedIn, and unstructured resume text.
- Merging into existing rows, or deleting the account before import.
- Migrating an export whose `schema_version` is older or newer than this build.
- An MCP import tool.
- 044's capture / dedupe of accomplishments.
- Raising the 1 MiB cap on any route other than `POST /api/import`.
