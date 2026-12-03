# Resumes, PDFs, letters

## Data model (034)

Resume version = envelope (`id`, `label`, `tags`, `is_default`, timestamps — snake_case like every resource) around **JSON Resume** document (`data`, [jsonresume.org](https://jsonresume.org) v1.0.0, camelCase), stored JSONB in `resume_version.resume_data`.

- Models: `backend/src/pktx/json_resume.py`. Full spec incl. `interests` / `references` / `meta`. Unknown keys ignored. Only extension: stable `id` on every entry + profile. Always serialize with `dump()` (compact camelCase).
- Dates partial ISO (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`). Missing `endDate` = present.
- URLs http(s) only.
- Section shows when it has entries (no stored visibility). Array order = display order.

## API

REST:

- `/api/resumes[/{id}]` — `PATCH` takes `label` / `tags` / `is_default` / `data`
- `PUT /api/resumes/{id}/data` — whole-document import
- `PATCH .../data/basics`
- `POST|PATCH|DELETE .../data/{section}[/{entry_id}]` (optional `position` on add)
- `PUT .../data/{section}/order`
- `GET /api/resumes/schema` — per-section JSON Schema + `widget` / `title` UI hints; drives `GenericListSection`
- `GET /api/resumes/{id}/pdf?theme=`

MCP: `list_resumes`, `get_resume(id?, section?)`, `create_resume(data?)`, `update_resume(label?, tags?, is_default?, data?)`, `delete_resume`, `update_resume_basics`, `add/update/remove/reorder_resume_entry`. Writes return changed object; errors raise.

## Add a section

1. `Entry` model + `Resume` field in `json_resume.py`
2. one `SectionDef` in `resume_sections.py` (dict order = display order)
3. `_LAYOUTS` entry in `pdf_service.py`
4. `ListSection` literal in `tools/resume_tools.py`

Import-time checks fail if these drift.

## Resume PDF (036)

`pdf_service.render_resume_pdf`: Python flattens document into layout payload (formatted dates, headings, empty sections dropped, registry order, Letter for US/CA else A4). `typst` package compiles `src/pktx/templates/resume.typ` with payload as `sys.inputs` JSON — never spliced into Typst source.

Themes (`PdfTheme`, picker order, first = default): `modern`, `compact`, `classic`, `jakes`, `executive`, `minimal`. One shared layout; each theme = `base + (overrides)` in template's `themes` dict (heading style, header band, `employer-first` row swap for entries flagged `employer`, fonts, spacing). Keep `PdfTheme` ↔ frontend `PDF_THEMES` (`components/PdfDownload.tsx`) in sync.

Fonts: system fonts ignored. Typst embedded Libertinus Serif + bundled Lato (`src/pktx/fonts/`, OFL).

## Note → letter PDF (037)

Notes double as cover letters. `GET /api/notes/{id}/pdf?theme=&date=` → `pdf_service.render_note_pdf`: default resume's header (omitted if user has no resume), date (`date=YYYY-MM-DD`, browser sends local day; default today UTC), note body. Note title = filename only.

Markdown = data: `markdown_blocks.parse_markdown` (markdown-it-py, CommonMark, HTML off) → JSON block tree → `templates/letter.typ` walks it. Raw HTML + images degrade to text; links http(s) / mailto only.

`templates/theme.typ` = shared themes, page setup, header; imported by `resume.typ` + `letter.typ` (compiled by path, `root` = templates dir). New theme / header change lands in both.

Frontend: `components/PdfDownload` takes `fetchPdf(theme)` (one remembered style for resumes + notes). `pages/notes/NoteActions` adds it + "Copy text" (`utils/markdownToText` — remark, markdown stripped, links as `text (url)`; `hooks/useCopyToClipboard`).
