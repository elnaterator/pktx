---
roadmap_id: 040
issue: n/a
---

# Plan: 040 Import career data: JSON Resume and pktx export

## Overview

Optional later item. Not onboarding. Not a dependency of 022. Most users have no JSON Resume. Assistant creates first resume + accomplishments (022). This item = people who already hold a JSON Resume file or a pktx export.

Kept PLANNED, not DEFERRED. Plan exists and the work is still wanted. DEFERRED on this roadmap means hold until a dated trigger (012, 024, 042). No such hold here. Just not the first-run path.

`POST /api/resumes` already accepts `{label, tags?, data?}` + validates JSON Resume. `PUT /api/resumes/{id}/data` replaces doc that already exists. UI never offers either up front: New Version asks label, copies default (or stores `{}`). JSON edit = `ResumeJsonView` on existing version only.

`GET /api/export` already downloads one JSON (`exported_at`, `schema_version`, `user_id`, resumes, applications, accomplishments, notes, contacts, communications, links). Nothing reads file back.

Add both imports, on demand:

- Upload or paste JSON Resume → one new resume version. Resume page, not the home walk.
- Upload pktx export → all those collections, new ids, current user, one txn. Account menu.

PDF, LinkedIn, free-text parsing out. No own GitHub issue.

## Acceptance criteria

- [ ] Resume page can upload a `.json` file or paste text. Valid JSON Resume creates one version. Resume list then opens that version. Label defaults to `basics.name`, else "Imported resume", editable before submit. Home walk does not show this control.
- [ ] Invalid JSON, non-object, or doc server rejects → server message, nothing saved.
- [ ] Paste or upload pktx export on the JSON Resume control does not import it. Message points at Import my data.
- [ ] Import does not replace an existing default resume. A file resume marked default becomes default only when the user has none. 022 owns "first `create_resume` is default" for the assistant path. If that is not on main when this is built, add the same rule here. Do not invent a second rule.
- [ ] `POST /api/import` accepts a file from `GET /api/export` at current `SCHEMA_VERSION`. Returns counts + `default_resume_id`.
- [ ] Imported rows owned by caller. `user_id` inside file ignored. Old ids never written. Links remap only when both ends created by this request. Any other link dropped. Communication whose contact was not in file fails whole request.
- [ ] Second user's rows unchanged after call, including when file stuffed with that user's ids + `user_id`.
- [ ] `schema_version` ≠ running `SCHEMA_VERSION` → 422, names both versions. Nothing written.
- [ ] One bad record rolls whole import back.
- [ ] Account menu "Import my data" sits with "Export my data". Account already has any resource → `ConfirmDialog` says this adds copies + running again duplicates. Confirm imports. Cancel writes nothing.
- [ ] Body over 8 MiB on `POST /api/import` → 413. Other routes stay 1 MiB.
- [ ] Route registered in `tests/integration/test_route_scoping.py`. `make check` green.

## Open questions

- [ ] Paste format — _proposed: JSON Resume only. Unstructured resume text = parser. PDF + LinkedIn stay out. Assistant path (022) is how prose gets in._
- [ ] Restore vs replace — _proposed: additive. New ids, nothing deleted, re-import duplicates. `ConfirmDialog` when account non-empty. Replace would make a bad file destructive. Dedupe = 044._

## Design

Two formats, two entry points. Not the home walk.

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

Default flag: existing default stays. File `is_default` applies only when `load_default_resume_version` raises. Partial unique index stays guard. 022 T01 is the same promotion for a brand-new account. Share that `create_resume` behavior. Do not special-case import into a different default rule.

Body size: `LimitRequestBody` global at `MAX_REQUEST_BODY_BYTES` (1 MiB). Special-case `POST /api/import` to 8 MiB so a real export of long notes can round-trip. Do not raise the global cap.

UI control `ImportCareerData` (file input + paste textarea + label):

- JSON Resume → `createResume` → `onImported({kind: "resume", id})`.
- pktx export → account has any of the exported collections → `ConfirmDialog`, then `importExport` → `onImported({kind: "export", counts})`.
- Other format → inline message, no request.

Callers: resume page (empty and non-empty), and (export file only) `UserMenu` "Import my data". Menu path = file only, always pktx detector. JSON Resume file there → "add it as a resume" message, not a vault import. No home-walk caller.

**Touches**

- `backend/src/pktx/import_service.py` (new)
- `backend/src/pktx/resume_service.py` (mod) — only if 022 has not already made the first version the default
- `backend/src/pktx/api/routes.py` (mod) — `POST /api/import`
- `backend/src/pktx/server.py` (mod) — 8 MiB on that path only
- `backend/tests/unit/test_resume_service.py` (mod)
- `backend/tests/unit/test_import_service.py` (new)
- `backend/tests/contract/test_import_api.py` (new)
- `backend/tests/integration/test_route_scoping.py` (mod) — `POST /api/import` in `_EXEMPT` (creates caller-owned rows; no id in path) + hostile-file contract test
- `frontend/src/components/ImportCareerData.tsx` (new) + module css (new)
- `frontend/src/services/api/export.ts` (mod) — `importExport`
- `frontend/src/services/api/index.ts` (mod)
- `frontend/src/pages/resumes/ResumeListView.tsx` (mod)
- `frontend/src/components/UserMenu/index.tsx` (mod)
- `frontend/src/__tests__/UserMenu.test.tsx` (mod) + component test for `ImportCareerData` (new)

## Steps

- [ ] T01 Default rule. If `create_resume` does not yet promote when the user has no default, add it (same as 022 T01) and unit-test first vs second create. Import test: existing default stays; file `is_default` wins only when there is none.
- [ ] T02 `import_service.import_export`: version check, allowlists, remap, dropped dangling links, missing contact aborts, rollback, foreign ids never update existing rows. Service tests on a test database.
- [ ] T03 `POST /api/import`: 201 body, 422, 413 at 8 MiB, scoping registration, contract test that a file carrying another user's `user_id` + ids leaves that user unchanged and attributes new rows to the caller.
- [ ] T04 `ImportCareerData` + `importExport` client. Vitest: JSON success, invalid JSON, export-on-resume-control message, confirm-then-import, cancel.
- [ ] T05 Resume page uses the control and keeps New Version. User menu "Import my data" with the confirm rule. Extend `UserMenu.test.tsx`. Not mounted on the home walk.
- [ ] T06 `make check` green.

## Testing

```bash
cd backend && make test
cd frontend && make test
make check
```

Manual: export an account, wipe the browser onto a second Clerk user, Import my data, counts match, links still resolve. Import the same file again → duplicates, original default resume stays default. Upload a JSON Resume from the resume page → one version, `basics.name` as label. Paste `{` → nothing created. Home walk (022) does not show this control.

## Out of scope

- Home walk, connect step, sample prompts, connected stamp, Playwright smoke (022).
- PDF, LinkedIn, unstructured resume text. Assistant turns prose into a resume (022).
- Merge into existing rows, or delete the account before import.
- Migrate an export whose `schema_version` is older or newer than this build.
- MCP import tool.
- 044 capture / dedupe of accomplishments.
- Raise the 1 MiB cap on any route other than `POST /api/import`.
