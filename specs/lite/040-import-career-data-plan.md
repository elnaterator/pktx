---
roadmap_id: 040
issue: n/a
---

# Plan: 040 Import career data: JSON Resume and pktx export

Branch: `feat/040-import-career-data` (from `main`)
Walk that calls this import: [022-beta-readiness-plan.md](022-beta-readiness-plan.md) on `feat/022-79-beta-readiness`

No own GitHub issue. Combined first-run tracked on [issue #79](https://github.com/elnaterator/pktx/issues/79) (roadmap 022). Own plan file: speclite = 1 item → 1 plan. 022 depends on this import. 022 branch also from `main`. Its PR also targets `main` → each diff = one item. Build this before walk.

## Overview

`POST /api/resumes` already accepts `{label, tags?, data?}` + validates JSON Resume. `PUT /api/resumes/{id}/data` replaces doc that already exists. UI never offers either on empty account: New Version asks label, copies default (or stores `{}`). JSON edit = `ResumeJsonView` on existing version only.

`GET /api/export` already downloads one JSON (`exported_at`, `schema_version`, `user_id`, resumes, applications, accomplishments, notes, contacts, communications, links). Nothing reads file back.

Add both imports. 022 walk + empty resume/home call them:

- Upload or paste JSON Resume → one new resume version.
- Upload pktx export → all those collections, new ids, current user, one txn.

PDF + LinkedIn parsing out. Pasted prose → resume out.

## Acceptance criteria

- [ ] Empty resume list + 022 walk can upload `.json` file or paste text. Valid JSON Resume creates one version. Resume list then opens that version. Walk advances to connect. Label defaults to `basics.name`, else "Imported resume", editable before submit.
- [ ] Invalid JSON, non-object, or doc server rejects → server message, nothing saved.
- [ ] Paste or upload pktx export on JSON Resume control does not import it. Message points at Restore / Import my data.
- [ ] First resume user creates (JSON import, Start empty, or New Version) becomes default. Later create stays non-default.
- [ ] `POST /api/import` accepts file from `GET /api/export` at current `SCHEMA_VERSION`. Returns counts + `default_resume_id`.
- [ ] Imported rows owned by caller. `user_id` inside file ignored. Old ids never written. Links remap only when both ends created by this request. Any other link dropped. Communication whose contact was not in file fails whole request.
- [ ] Second user's rows unchanged after call, including when file stuffed with that user's ids + `user_id`.
- [ ] `schema_version` ≠ running `SCHEMA_VERSION` → 422, names both versions. Nothing written.
- [ ] One bad record rolls whole import back.
- [ ] Account menu "Import my data" sits with "Export my data". Account already has any resource → `ConfirmDialog` says this adds copies + running again duplicates. Confirm imports. Cancel writes nothing.
- [ ] Body over 8 MiB on `POST /api/import` → 413. Other routes stay 1 MiB.
- [ ] Route registered in `tests/integration/test_route_scoping.py`. `make check` green.

## Open questions

- [ ] Paste format — _proposed: JSON Resume only. Same question as 022. Unstructured resume text = parser. 040 already excludes PDF + LinkedIn._
- [ ] Restore vs replace — _proposed: additive. New ids, nothing deleted, re-import duplicates. `ConfirmDialog` when account non-empty. Replace would make bad file destructive. Dedupe = 044._

## Design

Two formats, two entry points, one shared control.

Detection on parsed object:

- pktx export: `schema_version` present + `resumes` is array.
- JSON Resume: object, no `schema_version`. `{}` valid (empty doc). Unknown keys follow today's `Resume` validation (dropped, as `create_resume` already does).

JSON Resume path uses `ResumeService.create_resume`. No new route.

pktx path = `POST /api/import` → `import_service.import_export(user_id, payload)`.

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

Default flag: change `ResumeService.create_resume` so when `load_default_resume_version` raises, inserted row goes to `set_default_resume_version`. Partial unique index stays guard. Import file that marks one resume default uses same rule: marked one wins when user has none. Else imported `is_default` ignored. Existing default stays.

Body size: `LimitRequestBody` global at `MAX_REQUEST_BODY_BYTES` (1 MiB). Special-case `POST /api/import` to 8 MiB so real export of long notes can round-trip. Do not raise global cap.

UI control `ImportCareerData` (file input + paste textarea + label):

- JSON Resume → `createResume` → `onImported({kind: "resume", id})`.
- pktx export → account has any of seven collections → `ConfirmDialog`, then `importExport` → `onImported({kind: "export", counts})`.
- Other format → inline message, no request.

Callers: 022 walk step 1, resume list empty state, and (export file only) `UserMenu` "Import my data". Menu path = file only, always pktx detector. JSON Resume file there → "add it as a resume" message, not vault import.

**Touches**

- `backend/src/pktx/import_service.py` (new)
- `backend/src/pktx/resume_service.py` (mod) — first version becomes default
- `backend/src/pktx/api/routes.py` (mod) — `POST /api/import`
- `backend/src/pktx/server.py` (mod) — 8 MiB on that path only
- `backend/tests/unit/test_resume_service.py` (mod)
- `backend/tests/unit/test_import_service.py` (new)
- `backend/tests/contract/test_import_api.py` (new)
- `backend/tests/integration/test_route_scoping.py` (mod) — `POST /api/import` in `_EXEMPT` (creates caller-owned rows; no id in path) + hostile-file contract test
- `frontend/src/components/ImportCareerData.tsx` (new) + module css (new)
- `frontend/src/services/api/export.ts` (mod) — `importExport`
- `frontend/src/services/api/index.ts` (mod)
- `frontend/src/pages/resumes/ResumeListView.tsx` (mod) — empty state
- `frontend/src/components/UserMenu/index.tsx` (mod)
- `frontend/src/__tests__/UserMenu.test.tsx` (mod) + component test for `ImportCareerData` (new)

## Steps

- [ ] T01 `create_resume` promotes new row when user has no default. Unit test: first create is default; second is not; later explicit `is_default` still moves flag.
- [ ] T02 `import_service.import_export`: version check, allowlists, remap, dropped dangling links, missing contact aborts, rollback, foreign ids never update existing rows. Service tests on test database.
- [ ] T03 `POST /api/import`: 201 body, 422, 413 at 8 MiB, scoping registration, contract test that file carrying another user's `user_id` + ids leaves that user unchanged + attributes new rows to caller.
- [ ] T04 `ImportCareerData` + `importExport` client. Vitest: JSON success, invalid JSON, export-on-resume-control message, confirm-then-import, cancel.
- [ ] T05 Resume list empty state uses control + keeps New Version. User menu "Import my data" with confirm rule. Extend `UserMenu.test.tsx`.
- [ ] T06 `make check` green.

022 walk (its T02) = home caller. Can land same implementation pass, after T04.

## Testing

```bash
cd backend && make test
cd frontend && make test
make check
```

Manual: export account, wipe browser onto second Clerk user, Import my data, counts match, links still resolve. Import same file again → duplicates, original default resume stays default. Upload JSON Resume from empty resume list → one version, default, `basics.name` as label. Paste `{` → nothing created.

## Out of scope

- Home walk, connect step, accomplishment step, Playwright smoke (022).
- PDF, LinkedIn, unstructured resume text.
- Merge into existing rows, or delete account before import.
- Migrate export whose `schema_version` older or newer than this build.
- MCP import tool.
- 044 capture / dedupe of accomplishments.
- Raise 1 MiB cap on any route other than `POST /api/import`.
