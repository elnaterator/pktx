---
roadmap_id: 040
issue: n/a
---

# Plan: 040 Import career data: pktx export restore

## Overview

Optional later item. Not onboarding. Not a dependency of 022. Kept PLANNED, not DEFERRED. Plan exists and the work is still wanted. DEFERRED on this roadmap means hold until a dated trigger (012, 024, 042).

JSON Resume upload moved to 022. Checklist secondary path uses existing `POST /api/resumes`. Do not build that UI here.

This item restores a previous `GET /api/export` file. Export already downloads one JSON (`exported_at`, `schema_version`, `user_id`, resumes, applications, accomplishments, notes, contacts, communications, links). Nothing reads that file back.

`POST /api/import` writes those collections, new ids, current user, one transaction. Account menu only.

PDF, LinkedIn, free-text parsing out. No own GitHub issue.

## Acceptance criteria

- [ ] `POST /api/import` accepts a file from `GET /api/export` at current `SCHEMA_VERSION`. Returns counts + `default_resume_id`.
- [ ] Imported rows owned by caller. `user_id` inside file ignored. Old ids never written. Links remap only when both ends created by this request. Any other link dropped. Communication whose contact was not in file fails whole request.
- [ ] Second user's rows unchanged after call, including when file stuffed with that user's ids + `user_id`.
- [ ] `schema_version` ≠ running `SCHEMA_VERSION` → 422, names both versions. Nothing written.
- [ ] One bad record rolls whole import back.
- [ ] Import does not replace an existing default resume. A file resume marked default becomes default only when the user has none. 022 owns "first `create_resume` is default". If that is not on main when this is built, add the same rule here. Do not invent a second rule.
- [ ] Account menu "Import my data" sits with "Export my data". File must be a pktx export. A JSON Resume file does not create a resume here. Message points at the setup checklist. Account already has any resource → `ConfirmDialog` says this adds copies + running again duplicates. Confirm imports. Cancel writes nothing.
- [ ] Body over 8 MiB on `POST /api/import` → 413. Other routes stay 1 MiB.
- [ ] Route registered in `tests/integration/test_route_scoping.py`. `make check` green.
- [ ] Home checklist and the resume page do not gain an export-restore control from this item.

## Open questions

- [ ] Restore vs replace — _proposed: additive. New ids, nothing deleted, re-import duplicates. `ConfirmDialog` when account non-empty. Replace would make a bad file destructive. Dedupe = 044._

## Design

One format. One entry point. Account menu.

pktx export: `schema_version` present + `resumes` is array. Anything else, including a JSON Resume object, is rejected with a message. No resume created.

`POST /api/import` → `import_service.import_export(user_id, payload)`.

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

Allowlist per resource = fields that service's create already accepts. Drop `id`, `user_id`, `created_at`, `updated_at`, nested `links` from export objects before create. Every write through existing service → validation + ownership stay one place. `user_id` arg always caller.

Default flag: existing default stays. File `is_default` applies only when the user has no default. Partial unique index stays guard. Share `create_resume` with 022. Do not special-case import into a different default rule.

Body size: `LimitRequestBody` global at `MAX_REQUEST_BODY_BYTES` (1 MiB). Special-case `POST /api/import` to 8 MiB so a real export of long notes can round-trip. Do not raise the global cap.

UI: file input on `UserMenu` only. No paste box. No resume-page control. No home-checklist control.

**Touches**

- `backend/src/pktx/import_service.py` (new)
- `backend/src/pktx/resume_service.py` (mod) — only if 022 has not already made the first version the default
- `backend/src/pktx/api/routes.py` (mod) — `POST /api/import`
- `backend/src/pktx/server.py` (mod) — 8 MiB on that path only
- `backend/tests/unit/test_import_service.py` (new)
- `backend/tests/contract/test_import_api.py` (new)
- `backend/tests/integration/test_route_scoping.py` (mod) — `POST /api/import` in `_EXEMPT` (creates caller-owned rows; no id in path) + hostile-file contract test
- `frontend/src/services/api/export.ts` (mod) — `importExport`
- `frontend/src/services/api/index.ts` (mod)
- `frontend/src/components/UserMenu/index.tsx` (mod)
- `frontend/src/__tests__/UserMenu.test.tsx` (mod)

## Steps

- [ ] T01 Default rule. If `create_resume` does not yet promote when the user has no default, add it (same as 022 T01) and unit-test first vs second create. Import test: existing default stays; file `is_default` wins only when there is none.
- [ ] T02 `import_service.import_export`: version check, allowlists, remap, dropped dangling links, missing contact aborts, rollback, foreign ids never update existing rows. Service tests on a test database. A JSON Resume object is rejected before any write.
- [ ] T03 `POST /api/import`: 201 body, 422, 413 at 8 MiB, scoping registration, contract test that a file carrying another user's `user_id` + ids leaves that user unchanged and attributes new rows to the caller.
- [ ] T04 Account menu "Import my data" + `importExport` client. Vitest: export success, JSON Resume file shows the checklist message and does not call create, confirm-then-import, cancel. Not mounted on the home checklist or the resume page.
- [ ] T05 `make check` green.

## Testing

```bash
cd backend && make test
cd frontend && make test
make check
```

Manual: export an account, wipe the browser onto a second Clerk user, Import my data, counts match, links still resolve. Import the same file again → duplicates, original default resume stays default. Drop a JSON Resume file on Import my data → nothing created, message points at the setup checklist.

## Out of scope

- Home checklist, connect step, sample prompts, JSON Resume upload or paste, connected stamp, Playwright smoke (022).
- Resume-page JSON editor. Already exists on a version (`ResumeJsonView`).
- PDF, LinkedIn, unstructured resume text.
- Merge into existing rows, or delete the account before import.
- Migrate an export whose `schema_version` is older or newer than this build.
- MCP import tool.
- 044 capture / dedupe of accomplishments.
- Raise the 1 MiB cap on any route other than `POST /api/import`.
