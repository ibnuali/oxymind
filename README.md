# Oxymind

An Xmind-style mind mapping app that runs entirely on Cloudflare Workers.

- **Frontend** — Vite + React + TypeScript, Tailwind CSS v4
- **Backend** — Hono on Cloudflare Workers
- **Storage** — D1 for users, sessions, and map documents; R2 for images, thumbnails, and exports
- **Deployment** — [Alchemy](https://alchemy.run) v2 (TypeScript infrastructure)

One Worker serves both the API (`/api/*`) and the single-page app, so the
browser talks to the same origin: no CORS, first-party session cookies, and a
single URL to share.

## Status

Phases 7–10 implemented locally: import/validation, draft recovery/history, workspace organization, and opt-in AI proposals (off by default). Browser mobile/keyboard checks and production migration/audit remain release prerequisites.

- [x] Canvas layout/renderer, selection, inline editing, undo/redo, drag-and-drop
- [x] Accounts, sessions, map CRUD, templates, workspace, autosave, version conflicts
- [x] Markers, stickers, notes, links, styles, images, sheets, outliner
- [x] Relationships, summaries, and boundaries with editable labels
- [x] Export to PNG, SVG, Markdown, and JSON, plus print
- [x] Read-only share links with public images and revocation
- [x] Client-generated thumbnails stored in R2 and shown in the workspace
- [x] Error boundary, toasts, shortcut dialog, focus-trapped modals, responsive layout
- [x] Security headers, image signature checks, document size caps, maintenance cron

Registering creates the account and a Welcome map in one step. Open any map from
the workspace to edit it; changes autosave after 800 ms. Server saves survive reloads; locally acknowledged drafts can also be offered for recovery in the same browser.

## Phases 7–10

Phases 7–10 are implemented on this branch and verified with local harnesses. AI is off by default; live AI release is pending. Browser and live/production checks are separate pending gates.

- **Phase 7:** JSON/Markdown import and shared document validation (implemented).
- **Phase 8:** Local draft recovery and server version checkpoints (implemented).
- **Phase 9:** Workspace folders, tags, pagination, and bulk actions (implemented).
- **Phase 10:** AI map generation and branch expansion with preview and undo.

See the [phase 7–10 design and linked implementation plans](docs/superpowers/specs/2026-11-15-phases-7-10-design.md)
for dependencies, API/data changes, test cases, and release criteria.

## Phase 11 planning

Phase 11 focuses on responsive layouts and comfortable core editing on phones:
touch controls, safe canvas gestures, keyboard-aware text editing, and accessible
workspace/editor dialogs. See the [mobile usability design](docs/superpowers/specs/2026-11-16-phase-11-mobile-usability-design.md)
and [six-task implementation plan](docs/superpowers/plans/2026-11-16-phase-11-mobile-usability.md).
This phase is planned, not implemented; browser and real-device validation are
required before completion.

## AI proposals (off by default)

Open **Oxymind AI** in the workspace to enter a prompt, Generate, review the plain-text preview, then choose **Create map → Confirm create**. Creation uses the import pipeline with new identities. In the editor choose **AI**, select one topic, review the text context, Generate, then **Apply** to append children. Existing children and unrelated branches remain. One Undo restores the document before Apply; normal autosave, local draft recovery and server checkpoints still apply. Preview and inference never write a map. Switching map/sheet or changing the selected subtree discards the proposal; generate again for the new target.

Only the prompt is sent for generation. Expansion sends only the prompt and selected subtree text/children, not IDs, notes, links, images or other workspace data. Context is untrusted input, never system instructions. There are no model tools or automatic application of output. Do not include information you do not want to send to Workers AI.

- Prompt: 1–4,000 characters; expand context: 20,000 compact UTF-8 bytes. AI output: at most 100 new topics, 8 levels, text 1–500 characters, title 1–200. Final documents retain all phase7 limits and schemaVersion 1.
- 20 attempts per user and 200 globally per UTC day; one active request per user, 60-second lease. Reservation is atomic in D1. Failure, timeout and cancellation can consume an attempt; quota limits requests, not monetary cost.
- 30-second deadline, no automatic inference retries or fallback providers. Cancel stops waiting and ignores late output; it cannot guarantee upstream cancellation or prevent provider billing. Disabled/missing provider, errors and quota exhaustion leave the editor usable. No prompt/context/raw-output logging is added.
- Forward migration `0004_ai_usage.sql` adds daily counters and leases; cron clears counters older than 30 UTC days and expired leases. Back up and verify production data migrations before deployment; application rollback keeps additive tables.

`AI_ENABLED=false` is the default. Infrastructure only attaches `Cloudflare.Workers.AI()` when **all** of `ALCHEMY_STAGE=ai_evaluation`, `AI_ENABLED=true`, and `AI_MODEL=@cf/meta/llama-3.3-70b-instruct-fp8-fast` are explicitly set. Ordinary local and production stages remain off. Setting `AI_ENABLED=false` and applying configuration disables inference; no deployment was performed here. This allowlisted model is a capability candidate checked against the installed SDK and official docs, **not a production model approval**. The current infrastructure deliberately requires a later reviewed change to enable production.

Run `bun run smoke:ai` without account credentials: it uses a fake provider, real disposable Miniflare D1/R2, mounted React handlers, and the actual import/editor persistence paths. Browser/mobile/keyboard visual testing is separate. **PENDING LIVE RELEASE:** approved model/account/cost configuration, ten Indonesian and ten English quality prompts with date/model/latency/valid-output rate/relevance review, real timeout/quota/privacy and recovery checks. No live inference, paid service activation, browser smoke or production readiness is claimed. See the [Phase10 report](docs/superpowers/reports/2026-11-15-phase-10-implementation.md).

## Importing maps

Choose **Create New → Import JSON or Markdown…**, select one file, review its title, sheet/topic counts and warnings, then choose **Import**. Import always creates a new map; cancel and failed validation leave existing maps unchanged. A pending import accepts only one submission. A timed-out request may have succeeded: check the workspace before retrying manually; creation is never automatically retried.

- **Oxymind JSON v1** (`.json`): preserves all non-image content, styles, sheets and annotations with fresh IDs. Exported JSON contains image keys, not binaries; imports remove every image reference and show a warning. Internal **Duplicate** copies binary images into the new map instead.
- **Markdown outline** (`.md` / `.markdown`): headings `#`–`######`, bullets `-`, `*`, `+`, two spaces per indent. The first heading is the title/root; without one, the filename is used. Heading jumps attach to the nearest ancestor. Inline markup stays plain text. Tabs and odd indents are errors with line numbers. Other syntax (including code fences and their contents, paragraphs, quotes and HTML) is skipped with warnings. Markdown does not restore annotation graphs or styles.
- Local files may be at most **5,000,000 bytes**, including pretty JSON. Converted compact documents must fit **900,000 UTF-8 bytes**, **5,000 topics**, **64 levels** (root at 1) and **50 sheets**. No Xmind, ZIP, OPML, PDF, remote URL or multi-file import.
- Legacy documents outside the validator's limits are downloadable as original JSON for manual repair. A save error also offers **Download JSON** so changes can be preserved. Documents are never automatically truncated.

### Legacy audit before production enforcement

Back up data, stop local writers and use an offline copy of persisted Miniflare D1/R2 state. `--state DIR` expects `DIR/d1` and `DIR/r2`; `--database` and `--bucket` are the actual persisted binding identifiers, not assumed names. Access to these local files is the administrative authority; there is no public audit endpoint. This CLI does not connect to a live Cloudflare account or automatically copy production data.

```bash
bun run audit:documents --state /path/to/state-copy --database DATABASE_ID --bucket BUCKET_NAME --owner OWNER_ID
bun run audit:documents --state /path/to/state-copy --database DATABASE_ID --bucket BUCKET_NAME --owner OWNER_ID --repair --map MAP_ID --version VERSION_FROM_AUDIT
```

Default audit changes no document data and prints only map IDs, versions and structured issues. Explicit repair copies legacy foreign-map image references only when the source belongs to the same owner. It uses document/version CAS and compensates staged files on failure. Missing binaries, other-owner assets and structural violations require manual repair or original JSON download. Re-run audit afterward; successful repair increments the version, repeated repair is a no-op. D1/R2 cannot share a transaction: maintenance cleans residual staged objects after the 24-hour grace if immediate compensation fails. Run the live dataset audit/repair on a verified backup before deploying ownership enforcement.

`bun run test:phase7` and `bun run smoke:import` need no Cloudflare credentials and use disposable real local D1/R2. The installed Miniflare runtime supports a compatibility date through August 2026; tests/CLI use `2026-08-01`, without changing the production date. See the [implementation report](docs/superpowers/reports/2026-11-15-phase-7-implementation.md) for exact results and pending browser/production evidence.

## Rich content

- **Markers** — tag, priority, task progress, flag, star, people, and symbols.
  One marker per group per topic; clicking the same marker removes it.
- **Stickers and illustrations** — decorative emoji stored on the topic.
- **Notes and links** — edited from the right panel; links must be HTTP(S).
- **Images** — PNG/JPEG/WebP/GIF up to 5 MB, stored in R2 and served through the
  authenticated `/api/files/*` route. Size presets are available in Style.
- **Style** — fill, border color and style, text color, bold, font size, shape,
  image width, theme, and layout.
- **Sheets** — multiple sheets per map, each with its own tree and layout.
- **Outliner** — filterable tree that selects and centers topics on the canvas.
- **Relationships** — dashed connectors with editable labels; delete from the
  same dialog.
- **Summaries** — brace groups over sibling topics with a renameable pill.
- **Boundaries** — dashed outlines around a topic subtree with a label.

## Export and sharing

- Export the active sheet as **PNG** (2×), **SVG**, **Markdown**, or the full
  **JSON** document; **Print** opens a clean print view.
- Share links (`/s/:token`) are read-only, work without an account, and serve
  topic images through a public token-scoped route.
- Revoking a share link makes the old URL return “link no longer available”.
- Thumbnails are generated in the browser after autosave, uploaded to R2, and
  shown on workspace cards (throttled to at most once every 30 seconds).

## Polish, accessibility, and performance

- Error boundary around the app, global toast notifications, loading and empty
  states, and a `?` shortcut dialog.
- Modals trap focus, restore the previous focus on close, and support Escape.
  Canvas topics use a roving tab index with tree semantics and aria labels.
- The workspace sidebar becomes a drawer on small screens; the editor right
  panel overlays the canvas and a Tools menu exposes all actions on mobile.
- Canvas nodes and edge layers are memoized; above 800 nodes, off-screen nodes
  are culled from rendering. History is capped at 100 snapshots.
- Documents are capped at 900,000 UTF-8 bytes of compact JSON on both client and server, with 5,000 topics, 64 levels (root at 1), and 50 sheets. Exact limits are accepted.

## Security and maintenance

- Passwords: PBKDF2-SHA256, per-user salt, rate-limited sign-in attempts.
- Registration and sign-in: Cloudflare Turnstile captcha, enabled when
  `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set. Every token is
  verified against `/turnstile/v0/siteverify` with the client IP.
- Sessions: HttpOnly/SameSite=Lax cookies, SHA-256 token hashes in D1.
- Uploads: PNG/JPEG/WebP/GIF only, 5 MB limit, and magic-byte validation so a
  renamed file cannot masquerade as an image.
- Static assets ship `public/_headers` with CSP, nosniff, frame-deny, and
  permissions policy.
- API enforces same-origin writes, secure headers, streamed JSON request bodies up to 1,000,000 UTF-8 bytes, and compact map documents up to 900,000 UTF-8 bytes.
- A daily cron (`0 3 * * *`, configured in `alchemy.run.ts`) deletes expired
  sessions and login attempts, purges trash older than 30 days, and removes
  orphaned R2 images/thumbnails after at least 24 hours of grace.
- Deleting a map permanently also removes its R2 images and thumbnail.

## Accounts and persistence

- Passwords are hashed with PBKDF2-SHA256 (100,000 iterations, random salt).
- Sessions are random tokens stored as SHA-256 hashes in D1; the browser gets an
  HttpOnly, SameSite=Lax cookie for 30 days.
- Every map stores its document JSON in D1 with a monotonic `version`.
  Autosave sends the version it started from; a newer server version returns
  `409` and the editor asks whether to load the latest copy or overwrite it.
- Five failed sign-ins per email/IP within 15 minutes trigger a temporary lock.
- Template ids: `blank`, `welcome`, `meeting`, `project`.


## Editor shortcuts

| Keys | Action |
| --- | --- |
| `Tab` | Add a subtopic |
| `Enter` | Add a sibling topic |
| `Shift+Tab` | Outdent |
| `F2` / double-click | Edit topic text |
| `Enter` / `Escape` while editing | Commit / cancel |
| `Delete` / `Backspace` | Delete selected topics |
| `Arrow keys` | Move between parent, children, and siblings |
| `Cmd/Ctrl+Z`, `Shift+Cmd/Ctrl+Z` | Undo / redo |
| `Cmd/Ctrl+C`, `X`, `V` | Copy, cut, paste subtopics |
| `Cmd/Ctrl+A` | Select all siblings |
| Mouse drag | Reparent or reorder a topic |
| Click canvas | Clear selection |

## Prerequisites

- [Bun](https://bun.sh) 1.2+
- A Cloudflare account for deploys. Local development does not need one: the
  `dev_local` stage uses Alchemy's file state store and local D1/R2 emulation.

For deploys, authenticate Alchemy once:

```bash
bunx alchemy profile edit --add Cloudflare
```

This stores credentials in `~/.alchemy/profiles.json`. No environment
variables are required for the core app: the session secret is generated by
Alchemy on first deploy and kept in stack state.

To protect registration and sign-in with Cloudflare Turnstile, create a widget
in the Cloudflare dashboard (Turnstile → Add widget) and export both keys
before deploying. The captcha stays disabled when they are absent, so local
development keeps working without a Cloudflare account:

Both keys must be set together; dev/deploy rejects an incomplete key pair.

```bash
TURNSTILE_SITE_KEY=0x4AAA... \
TURNSTILE_SECRET_KEY=0x4AAA... \
bun run deploy
```

## Install

```bash
bun install
```

## Scripts

| Script | What it does |
| --- | --- |
| `bun run dev` | Builds the SPA once, then runs the Worker and Vite dev server together |
| `bun run dev:api` | Alchemy local Worker runtime with local state (`--stage dev_local`) |
| `bun run dev:web` | Vite dev server with HMR (`http://localhost:5173`), proxying `/api` |
| `bun run build` | Builds the SPA into `dist/client` |
| `bun run deploy` | Builds the SPA and deploys the stack to Cloudflare |
| `bun run typecheck` | Type-checks web, Worker, and infrastructure code separately |
| `bun run test` | Runs unit and local Miniflare D1/R2 integration tests |
| `bun run test:phase7` | Runs Phase 7 validator, parser, flow, CLI and D1/R2 regression gates |
| `bun run smoke:workspace` | Runs 205-map pagination, combined filters, bulk50, owner/migration/race and URL/controller/cache scenarios on local D1/R2 |
| `bun run smoke:recovery` | Runs local draft, reconnect, checkpoint/CAS and recovery regressions |
| `bun run smoke:import` | Runs local JSON/Markdown import→edit→save→export smoke scenarios |
| `bun run audit:documents --help` | Describes local owner-scoped legacy audit and explicit CAS repair |

### Local development

`alchemy dev --stage dev_local` runs the Worker locally and emulates D1 and R2
on disk under `.alchemy/local`. Because the stage starts with `dev`, Alchemy
uses the file state store in `.alchemy/state` instead of the Cloudflare-hosted
one, so no login is needed. The Vite dev server proxies `/api` to it, so the
browser sees a single origin and cookies work normally.

```bash
bun run dev
```

If port 1337 is taken, stop the other process or point the proxy elsewhere:

```bash
API_DEV_URL=http://localhost:1338 bun run dev:web
```

## Deploy

```bash
bun run deploy
```

Alchemy creates the D1 database and R2 bucket, applies pending migrations from
`migrations/`, builds and uploads the Worker with the SPA assets, and prints the
deployment URL:

```
{ url: "https://oxy.ibnua.li" }
```

`alchemy.run.ts` includes a `domain` block for `oxy.ibnua.li`; remove or change
it if you deploy without that zone. Without a custom domain, the output is the
`workers.dev` URL.

### Deploy checklist

1. `bun install`
2. `bun run typecheck && bun run test`
3. `bunx alchemy profile edit --add Cloudflare`
4. `bun run deploy`
5. Open the printed URL, register, and create/edit a map.
6. Verify `/api/health`, the CSP header on `/`, sharing, and the thumbnail card.
7. Confirm the Worker has the daily cron trigger (`0 3 * * *`).

Useful commands:

```bash
bunx alchemy plan      # preview deploy changes
bun run dev:api        # local runtime without Cloudflare credentials
bunx alchemy destroy   # tear down the live stack (destroys data too)
```

## Brand assets

The `src/components/BrandMark.tsx` symbol combines an open O-shaped orbit with
three branches from a central idea. It is the source for the purple
(`#7c5cff`), white, and ink (`#17171a`) brand assets. Generated files are committed
under `public/` and copied into the production build by Vite.

| Asset | Location |
| --- | --- |
| Transparent symbol, SVG in three colors and purple PNG at 1024px | `public/brand/mark-*` |
| Horizontal wordmarks for light and dark backgrounds | `public/brand/logo-*.svg` |
| App icon, SVG and PNG at 1024px | `public/brand/app-icon*` |
| Browser favicon, SVG, ICO, and PNG at 16/32/48px | `public/favicon*` |
| App icons at 192/512px and maskable icon at 512px | `public/icon-*.png` |
| Apple touch icon at 180px | `public/apple-touch-icon.png` |
| Social preview, editable SVG and PNG at 1200 × 630px | `public/brand/social-card.*` |
| Repeating decorative connection pattern | `public/brand/connection-pattern.svg` |

Regenerate after changing the symbol or the asset generator:

```bash
bun run assets:brand
```

The generator uses Sharp, with no API keys or image generation service. SVG
wordmarks keep editable text using Inter with Arial/sans-serif fallbacks; PNG
text rendering uses the fonts installed on the generating machine.
`index.html` references the favicons, `site.webmanifest`, and social preview.
Social image metadata uses the deployment origin `https://oxy.ibnua.li`; update
both image URLs if deploying on another domain. The manifest supplies app icons
and standalone display metadata; it does not add offline caching.

## Project layout

```
alchemy.run.ts           Alchemy stack: D1, R2, Worker, assets
migrations/              D1 migrations (applied on deploy)
server/                  Hono Worker (API under /api/*)
shared/                  Environment-agnostic domain, templates, and layout code
src/                     React SPA
tests/                   Vitest unit and local D1/R2 integration tests
dist/client              Vite build output, uploaded as Worker assets
```

## Known limitations

- There is no realtime collaboration yet; sharing is read-only and versioned
  autosave coordinates edits across tabs/devices.
- SVG/PNG exports use estimated node sizes rather than a live DOM measurement,
  so spacing can differ slightly from the editor.
- Thumbnails refresh at most once every 30 seconds.
- The password KDF is CPU-bound; see the Workers CPU note below.

## Notes

- `alchemy`, `@alchemy.run/cloudflare`, and `effect` are pinned to exact
  versions; Alchemy v2 is still beta, so upgrade deliberately.
- The session secret comes from `Alchemy.makeRandom("SessionSecret")` and is
  persisted in stack state. Keep your Alchemy state safe; rotating it means
  changing the resource.
- D1 migrations are forward-only. Add a new `NNNN_*.sql` file rather than
  editing one that has already been applied.
- Password hashing is CPU-bound. 100,000 PBKDF2 iterations fit comfortably on
  the Workers Paid plan; on the Free plan, measure sign-in CPU time or lower the
  iteration count in `server/lib/password.ts` and keep the rate limit tight.
- Local dev data lives under `.alchemy/local` and `.alchemy/state`. Delete those
  directories to start with a fresh database and state.
- Image objects are keyed under `maps/{mapId}/` and recorded in the
  `attachments` table. Purging a map removes its objects immediately; the daily
  maintenance job removes orphaned ones.

### Local recovery and version history

Edits are written to IndexedDB after a 250 ms local debounce, separately from the
800 ms server autosave (5 second maximum wait). The editor reports local and server
status separately. Only a successful local transaction means the draft is committed;
closing the browser before that acknowledgement can lose recent edits. Storage can
be blocked, full, or cleared by the browser. Download JSON when storage or saving
fails. This is not offline cold start support, a PWA, or an offline image cache.

On reopening a map online, drafts from this browser and account are offered for
recovery, JSON download, deletion, or creation as a new map. Each editor session has
its own key, so tabs cannot overwrite one another's local draft. Old-base drafts use
CAS and can conflict; they never silently overwrite a newer server revision. The
conflict dialog offers download/copy before loading latest or explicitly overwriting.
Creating a new map uses the import pipeline and removes image references with an
explicit warning. A failed or timed-out copy can already exist: check the workspace
before trying again.

Network/5xx failures retry after 1/2/4/8/16/30 seconds (then at 30 seconds). An online
event accelerates a retry; it does not prove connectivity. Validation errors and
400/401/403/404/409/413 responses stop retries. Session expiry retains local drafts
for the same account; another account cannot see them in the UI. Explicit logout
confirms discarding drafts across tabs (including pending writes), stops writers, and clears that account's
local drafts. Other open tabs are notified; an IndexedDB account fence also rejects
late writes until an explicit login by that account.

History contains server checkpoints, not every edit: the state before the first
write, then at most once every five minutes. Restore always checkpoints the previous
active state, increments the active version, and preserves star/share/folder/tag metadata.
History retains at most 20 checkpoints for 30 days. The read-only preview does not
change the editor; restoring asks how to preserve dirty edits and clears undo/redo.
Images referenced only by checkpoints remain attached until the map is purged.
History is not a full backup. Apply `0002_map_versions.sql` after `0001_init.sql`
before running this version (including the asset repair CLI); migrations are forward-only.

Run `bun run smoke:recovery` for the runnable local recovery/controller/D1/R2 smoke
harness, including two-tab conflict, online reload, reconnect, expired session,
image restore, local quota, late acknowledgement and logout isolation scenarios.
This harness does not drive a browser or test live/production services.

### Workspace organization

Use **Manage folders and tags** in the sidebar or workspace to create, rename, or
explicitly confirm deletion. Names use Unicode NFKC then trimming, 1–60 Unicode
code points; uniqueness uses JavaScript lowercase per account. Folder deletion
leaves maps unfiled; tag deletion removes labels. Maps, documents and version
numbers are preserved. Duplicate inherits the source folder/tags; import and
recovery copies start unfiled with no tags. These labels are separate from topic
markers and from the schemaVersion 1 document.

Filter by one folder (or Unfiled) and any combination of up to ten tags (all must
match), alongside Recents/All/Starred/Shared/Trash and title search. Search treats
`%`, `_`, and backslash literally and keeps SQLite's ASCII case-insensitive
matching. Folder/tag, search and sort choices are stored in the workspace URL.
Search and sort, organization filters/actions, selection and Load more are
available in the mobile layout; real browser/mobile/keyboard verification remains
pending.

Lists load 50 maps per page by default, at most 100 through the API. **Load more**
appends pages and deduplicates IDs; the count reports maps loaded, not a database
total. Sorting uses a stable ID tie-breaker. Concurrent edits follow current data,
so pagination is not a snapshot: a changed map can move between pages. Mutations
invalidate lists/details. Cursors are versioned, bound to account/query/limit and
rejected with 400 when malformed or used with different filters. List responses
contain metadata and tags, never document JSON.

Select individual maps or **Select loaded (up to 50)**, then move, add/remove tags,
star/unstar, trash or restore. A map has at most ten distinct tags and one optional
folder. Bulk requests accept 1–50 unique map IDs, check every owner/reference and
lifecycle in one guarded D1 transaction, and reject the whole batch on any invalid
target or tag-limit conflict. Failed requests preserve the displayed maps and
selection. Changing search/filter/sort clears selection and starts the matching
pagination query. Restore applies only to trash; other bulk actions apply only to
active maps. Bulk purge is unavailable. Late autosave cannot write to a trashed
map, and metadata actions do not advance the document version.

Apply `0003_workspace_organization.sql` after migrations 0001 and 0002. Empty DB
and populated phase8 upgrades are exercised locally, preserving documents,
attachments and checkpoints. Back up and verify a production copy before any live
migration; application rollback must retain the additive schema. No live migration
or browser audit is implied by the local smoke results.

### Fase 11 — penggunaan mobile

Implementasi lokal menyediakan navigasi/filter workspace adaptif, menu editor,
Undo/Redo dan toolbar topic, panel modal/docked, pan/pinch tanpa drag topic sentuh,
Move dan multi-selection eksplisit, serta editor teks Save/Cancel di luar transform.
Editor teks modal dipilih saat sesi mulai pada lebar <1024 px atau coarse pointer;
rotasi/resize tidak mengganti surface. Teks baru masuk autosave setelah Save.
Schema-v1, API, debounce autosave/recovery dan AI off tetap dipertahankan.

- [Desain fase 11](docs/superpowers/specs/2026-11-16-phase-11-mobile-usability-design.md)
- [Rencana enam task](docs/superpowers/plans/2026-11-16-phase-11-mobile-usability.md)
- [Laporan validasi dan gate PENDING](docs/superpowers/reports/2026-11-16-phase-11-mobile-validation.md)

Jalankan `bun run test:phase11` untuk sembilan file regresi mobile, lalu seluruh
suite/typecheck/build dan smoke import/recovery/workspace/AI. Bukti Chromium lokal
memakai fixture dan emulasi viewport; gate Safari iOS/Chrome Android nyata,
keyboard/IME native, pinch dan performa perangkat masih **PENDING**. Fase ini belum
release-ready. Review independen selesai dan tiga temuan Important telah diperbaiki;
fokus awal textarea masih menjadi tindak lanjut minor. Tidak ada deployment atau
aktivasi live AI dalam pekerjaan ini.
