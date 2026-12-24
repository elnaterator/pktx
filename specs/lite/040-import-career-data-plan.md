---
roadmap_id: 040
issue: n/a
---

# Plan: 040 Export and import my data: guided dialogs

## Overview

Account menu gets two entries: "Export my data", "Import my data". Each opens dialog that explains what happens before anything happens.

Today: "Export my data" downloads one JSON at once, no explanation. Nothing reads file back.

- Export dialog: what file holds, what it is for, then download.
- Import dialog: pick export file, see what is inside, choose **Merge with my data** or **Overwrite my data**, import.
- `POST /api/import?mode=merge|overwrite` restores a `GET /api/export` file. Current user, one transaction.
- Merge: add new, skip identical, keep both when same entry differs. Choosing which version to keep, entry by entry = 046, builds on same matching.

JSON Resume import already shipped (022, `ImportResumeDialog` on Resumes page). Separate feature, stays there. First-resume-becomes-default rule also shipped (`ResumeService.create_resume`).

## Acceptance criteria

Export dialog

- [x] Menu "Export my data" opens dialog. No file saved until user clicks "Download export".
- [x] Summary: count per resource that will be in file. Counts come from the export itself, so they always match the download. Loading + error states; empty account says there is nothing to export yet, download disabled.
- [x] Dialog says: one JSON file; holds resumes, applications, accomplishments, notes, contacts, communications, links; use as backup or to move to another pktx account; file is private + unencrypted, store it safely; for a formatted resume use PDF download on resume page.
- [x] Success → toast, dialog closes. Failure → error inside dialog, stays open, can retry.

Import dialog

- [x] Menu "Import my data" opens dialog. File input only. Says which file is expected ("pktx export, from Export my data").
- [x] After pick: summary shows export date + count per resource in file.
- [x] File then sent to `POST /api/import/preview`. Writes nothing. Summary gains merge outcome per resource: new / already here / different. Import disabled until preview loads. Preview fails → inline error + retry.
- [x] Not a pktx export, bad JSON, over size limit, or zero records → inline message, import button disabled. JSON Resume file → message points at Resumes page import.
- [x] Radio choice, each with one-line explanation:
  - **Merge with my data** (preselected): keeps everything you have. Adds new items, skips identical ones. Same entry but different content → file version added as second copy, yours untouched. Default resume unchanged.
  - **Overwrite my data**: deletes all current resumes, applications, accomplishments, notes, contacts, communications, links, then loads file. Cannot be undone.
- [x] Merge selected + any "different" → dialog says how many second copies will be added. Everything identical, links included → says everything is already here, merge disabled. Overwrite still available.
- [x] Overwrite selected → summary also shows count per resource that will be deleted, + warning + "Download a backup first" button (same export call). Import button turns danger, "Overwrite my data". Click → `ConfirmDialog` with both totals before request. Cancel → back to import dialog, file + choice kept, nothing written.
- [x] Dialog says added items get import date as created/edited date.
- [x] Success → toast with added + skipped counts from server response, dialog closes, all lists refresh. Server rejects file → message inline, says nothing was changed. Connection lost → says import may have finished, check first.

API

- [x] `mode` required, `merge` or `overwrite`, else 422. Returns `{mode, added, skipped, deleted, default_resume_id}`, first three = `{<resource>: n}`.
- [x] `POST /api/import/preview` returns `{current: {<resource>: n}, merge: {<resource>: {new, identical, different}}}`. Same validation of shape, version, non-empty. No writes.
- [x] Merge never updates or deletes an existing row.
- [x] Merge same file twice → second run adds nothing, including after a run that added second copies.
- [x] Merge links: end that was skipped → points at existing item. Link already there → skipped.
- [x] New rows owned by caller. File `user_id` never decides owner. File ids never written, only used to match + remap. Link with an end missing from file → dropped. Communication whose contact is missing → whole request fails.
- [x] Any bad record → 422 naming resource + position. Full rollback, both modes. Overwrite with bad file leaves old data intact.
- [x] Overwrite deletes caller's rows only. Keeps account, MCP connections, setup progress.
- [x] Other user's rows unchanged in both modes, including file stuffed with their ids + `user_id`.
- [x] Default resume: merge → existing default stays; none → file's default wins. Overwrite → file's default wins. File marks none → first resume.
- [x] `schema_version` outside `MIN_IMPORT_SCHEMA_VERSION..SCHEMA_VERSION` → 422, message names versions. Nothing written.
- [x] Zero records → 422, both modes. Empty file never wipes account.
- [x] Body over 4 MiB on either import route → 413. Other routes stay 1 MiB.
- [x] Both routes in `tests/integration/test_route_scoping.py`. `make check` green.

## Open questions

- [x] Older export files — _proposed: accept range, not exact match. `SCHEMA_VERSION` = migration count, so exact match kills every backup on next migration, even unrelated ones. `MIN_IMPORT_SCHEMA_VERSION` = version at build time; raise only when export shape breaks._
- [x] Overwrite guard — _proposed: warning + backup button + `ConfirmDialog`. No type-to-confirm._

## Design

### UI

`UserMenu` holds `dialog: 'export' | 'import' | null`. Renders dialog beside `<UserButton>`, not inside, so Clerk popover close does not unmount it.

```
┌ Import my data ─────────────────────────────┐
│ Restore a file made with Export my data.    │
│ [Choose file]  pktx-export-2026-12-22.json  │
│ Exported Dec 22, 2026                       │
│              In file  New  Here  Different  │
│ Resumes            3    1     1          1  │
│ Applications      12    4     8          0  │
│ …                                           │
│                                             │
│ (•) Merge with my data                      │
│     Adds what is new, skips what you have.  │
│     1 item differs: you will get both.      │
│ ( ) Overwrite my data                       │
│     Deletes everything you have now, then   │
│     loads this file. Cannot be undone.      │
│                      [Cancel]  [Import]     │
└─────────────────────────────────────────────┘
```

- Primitives: `Modal`, `Button`, `FormField`, `ConfirmDialog`. Radios = native inputs in `fieldset` + `legend`.
- `ConfirmDialog` replaces import dialog on screen while open, no stacked modals. State lives in parent component so Cancel restores it.
- Busy → buttons disabled, Escape/overlay close blocked (same as `ImportResumeDialog`).
- Client parse = file check + counts only. Matching lives on server only. Import recomputes it, so toast shows actual result even if data changed since preview.
- `DataSummary` comp: count per resource, shared by both dialogs. Fed by one `summarizeExport(json)` fn. Input = picked file, or `GET /api/export` response.
- Export dialog fetches export on open, counts it, "Download export" saves that same blob. Overwrite's "will be deleted" counts = `current` from preview. Backup button = same export call.
- After import `queryClient.invalidateQueries()`, all keys. On overwrite, old ids are gone → navigate to `/` first, so page showing deleted row does not refetch it.

### API

`POST /api/import?mode=…` → `ImportService.import_user_data(payload, mode=…, user_id=…)`. Mirrors `ExportService`, composed from same services.

```
import_user_data
  validate shape, version, non-empty            (ValueError → 422, before any write)
  lock user row                                 (imports run one by one; opens request txn)
  conn.transaction():
    overwrite → delete_user_resources(conn, user_id)
    current = export of account now             (empty after overwrite)
    plan    = plan_import(file, current)
    resumes, applications, accomplishments, notes, contacts
                    identical → ids[type, file id] = existing id
                    else      → service create(allowlisted), ids = new id
    communications  same, under mapped contact
    links           link(mapped, mapped); missing end → drop
    current has no default and file has one → update_resume(is_default=True)
```

- Matching = pure `import_matching.py`, used by preview + import. One-to-one: an existing item pairs with at most one file item. Two passes per resource:
  1. **Identical:** all allowlisted fields equal after normalizing (null = empty = missing, trimmed text, tags as set). Resume `data` compared without entry `id`s. Default flag not compared.
  2. **Different:** leftover items that are same entry. File `user_id` = caller and same `id` + `created_at`; else key below, case + whitespace ignored. Empty key never matches.

  | Resource | Key |
  |---|---|
  | resume | label |
  | application | url, else company + position |
  | accomplishment | title + date, else title (no date) |
  | note | title |
  | contact | email, else name + company, else name (no company) |
  | communication | contact + date + type + subject, else without subject |

  Rest = new. Pass 2 affects counts only in 040: different and new both get created. 046 needs pairs.
- "Different" contact becomes second contact, with its file communications. Existing contact untouched.
- Allowlist per resource = fields its create already accepts. `id`, `user_id`, timestamps, nested `links` dropped. Validation stays in existing services.
- `delete_user_resources` = new `database.py` fn. Links first, then five tables, each `WHERE user_id = %s`. Communications cascade from contact. Returns counts.
- Lock before `transaction()`: on idle conn it would commit on exit instead of joining request txn (see comment in `create_resume`).
- Both sides matched in id order, records created in id order → equal twins with different links pair the same way each time.
- Size: Lambda caps request at 6 MB, and body is JSON-escaped inside event → 4 MiB leaves room. Path override in `BodySizeLimitMiddleware`; global cap unchanged. FE checks same limit before upload.

**Touches**

- `backend/src/pktx/import_service.py`, `import_matching.py` (new)
- `backend/src/pktx/database.py` (mod) — `delete_user_resources`
- `backend/src/pktx/migrations.py` (mod) — `MIN_IMPORT_SCHEMA_VERSION`
- `backend/src/pktx/config.py`, `server.py` (mod) — import body limit
- `backend/src/pktx/api/routes.py` (mod)
- `backend/tests/unit/test_import_matching.py`, `backend/tests/contract/test_import_api.py` (new)
- `backend/tests/integration/test_route_scoping.py`, `test_request_connection.py` (mod)
- `frontend/src/components/UserMenu/index.tsx` (mod)
- `frontend/src/components/UserMenu/ExportDataDialog.tsx`, `ImportDataDialog.tsx`, `DataSummary.tsx`, `dataDialogs.module.css` (new)
- `frontend/src/services/api/import.ts`, `hooks/queries/{export,import}.ts`, `utils/dataExport.ts`, `types/dataExport.ts` (new)
- `frontend/src/__tests__/UserMenu.test.tsx` (mod), `components/ImportDataDialog.test.tsx` (new)
- `docs/deployment.md` (mod) — Backups section: export dialog + import

## Steps

- [x] T01 `import_matching`: normalize, identical pass, same-entry pass, one-to-one pairing. Unit tests per resource, incl. duplicates on either side + empty keys.
- [x] T02 `ImportService` merge mode: validation, allowlists, remap, default rule, rollback. Test: export → merge into second user → export matches, ignoring ids + timestamps. Merge again → nothing added.
- [x] T03 Overwrite mode: `delete_user_resources`, bad file leaves old data intact, other user untouched, account + MCP connections kept.
- [x] T04 `POST /api/import/preview` + `POST /api/import`: `mode`, 422s, 4 MiB limit, scoping test + hostile file test for both routes, both modes.
- [x] T05 `summarizeExport` + `DataSummary`, `ExportDataDialog` + menu wiring. Update existing `UserMenu` export tests (now two clicks).
- [x] T06 `ImportDataDialog`: file errors, preview, choice, backup button, confirm, refresh.
- [x] T07 Docs. `make check` green.

## Testing

```bash
cd backend && make test
cd frontend && make test
make check
```

Manual (`make run-local`):

1. Export → dialog → download.
2. Import same file, Merge → all "already here", import disabled. Edit one note, delete another, pick file again → 1 different, 1 new. Merge → both added, edited note kept.
3. Import same file, Overwrite → confirm → counts match file, links resolve.
4. Overwrite, cancel at confirm → nothing changed.
5. JSON Resume file → rejected, points at Resumes page.
6. Phone width + keyboard only: both dialogs usable.

## Out of scope

- Review screen: keep mine / use file / keep both per entry → 046.
- Dedupe of items already in account (accomplishments: #90). Fuzzy text matching.
- Partial export/import (pick resource types). Undo after overwrite.
- Keep original created/edited dates.
- JSON Resume, PDF, LinkedIn, free-text import on this dialog.
- MCP import/overwrite tool.
- Files over 4 MiB.
