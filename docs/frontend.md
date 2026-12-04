# Frontend

React 18 + TypeScript SPA (`frontend/`), Vite 6, CSS Modules, TanStack Query, React Router v7, Clerk.

## Organization

- Component used by one page → `pages/<name>/`. Used by ≥2 pages, or UI primitive → `components/`.
- Types → `types/` (barrel `index.ts`). API → `services/api/` per resource (barrel `index.ts`, `client.ts` = fetch + auth + errors).
- Hooks → `hooks/` (`queries/` per resource, `useDebouncedSearch`, `useResourceId`, `useStoredState`, `useCopyToClipboard`).
- User URLs rendered only through `components/ExternalLink`.

## Theme tokens

Only in `src/styles/tokens.css`: colour, surface ladder `--bg-input` < `--bg-primary` < `--bg-raised` < `--bg-raised-hover`, `--font-size-1…12`, semantic `--heading-display/page/panel` + `--label-size` (shrink on phones in one place), weights, tracking, leading, `--z-*`, focus ring, breakpoints. JS mirrors (palette, `ICON_SIZE`, Clerk appearance) in `src/theme/`. Test fails if palette drifts or a `var()` is undefined.

## Primitives — use these, don't style raw elements

| Primitive | Use |
|---|---|
| `Button` | primary / secondary / danger / link × sm / md / lg |
| `IconButton` | icon + label + hover tone |
| `EditActions` | edit/delete ↔ save/cancel |
| `EditForm` + `FormField` | every edit/create form: recessed panel, heading, sticky Save/Cancel, ⌘/Ctrl+Enter, Esc. `fields` grid, `half` cells, one column on phones. Control classes `input` / `inputTitle` / `select` / `textarea` / `textareaLong` in `EditForm.module.css` |
| `PanelHeader` | view-mode title row + edit/delete; edit mode swaps whole panel for `EditForm` |
| `TagList`, `Chip` | tags |
| `text.module.css` | `fieldLabel`, `sectionLabel`, `panelTitle`, `eyebrow` — compose for any uppercase label |
| `menu.module.css` | dropdowns |
| `Modal` | portal, Escape, focus trap/restore |
| `ConfirmDialog` | `confirmLabel` = action verb |
| `SortableList` | drag-and-drop reorder (@dnd-kit) |

Focus: global `:focus-visible` ring. Never `outline: none` on buttons/links.

## Pages

- List pages: `ListPage` (header, create form, filters, loading/error/empty/filtered states) + `NewButton` header toggle ("+ New" on phones) + `ListRow` + `useDebouncedSearch`.
- Detail pages: `useResourceId(listPath)`, return `<DetailFallback>` until record loads.
- Application status colours: `--app-status-*` tokens via `pages/applications/StatusBadge`.

## Navigation

Sections defined once in `components/navItems.ts` (`inTabBar` picks phone tabs). `Navigation` = top nav (icons only 641–1180px). `MobileTabBar` = phone bottom bar (≤640px) + "More" bottom sheet (`Modal placement="bottom"`). On phones, `.app-shell` pads for `--tabbar-h` (plus the safe-area inset) so the in-flow footer — version and Feedback — scrolls clear of that bar. Desktop layout is unchanged.

## Connect page (030)

Header "Connect AI" (`ConnectButton`) → `/connect` (`pages/connect` → `ConnectContent`): choose assistant → add pktx → try it. Choice remembered, linkable as `?assistant=<id>`. No sidebar.

Data only in `components/connect/connectAssistants.ts` — steps, snippets, install links, `featured` (tile up front), `lastVerified`. Edit data, not JSX. Step mentioning "MCP URL" gets copyable URL inline. `snippet.inSetup` puts snippet in step 2 (use when steps say "below"), else under Details.

## Monitoring

`services/monitoring.ts` (Sentry, off without DSN). `AppErrorBoundary` at root, React Query 5xx/network errors reported, `withMonitoredRoutes(Routes)`. No Session Replay. Details: [deployment.md](deployment.md#monitoring-and-alerts).
