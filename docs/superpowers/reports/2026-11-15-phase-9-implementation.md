# Phase 9 implementation report

Branch: `feature/phase-9-workspace-organization`.
Base: `5fef3059999c182ee0beb5a8cf4c4642f5f9480c` (final Phase 8 supplied and verified by parent).
Initial implementation HEAD: `27e00d7ea3f7c4d2b9f4ed1484a6ea86a4a02018`. Initial report/handoff HEAD: `4ca1fdf892534ba161eee129ff38b4c6d3ebe2f1`.
Review-fix source HEAD: `c1f87dc77bb3ba6077b2e05a8fce90ecd61a3a5e` (followed by a documentation-only handoff commit).

All tasks 9.1–9.3 were implemented by this agent in the assigned shared worktree. The complete approved design, complete Phase 9 plan including Review Focus, and Phase 8 implementation report were read. Applicable ancestor/repository scans found no AGENTS.md. The existing linked worktree and branch were verified before edits. No agent was spawned, no independent review was conducted here, and no predecessor worktree or other phase was edited. Parent owns the one final independent review; its completed findings and the subsequent fix pass are recorded below. No push, deployment, main merge, PR, preview tools or live service access was used.

## Task record

- [x] **9.1 — Metadata and lifecycle.** Forward-only `0003_workspace_organization.sql`; folders/tags with per-owner normalized uniqueness; optional folder FK with SET NULL; cascading map/tag junction; required folder/list and reverse-tag indexes. Authenticated CRUD returns 201/200/204, invalid names 400, duplicates 409 and inaccessible records 404. Names use NFKC, trim and JavaScript lowercase uniqueness. Details and lists include `folderId` and `tags`, with one tag query per page instead of N+1. Duplicate inherits same-owner folder/tags in its asset/map transaction; create/import/recovery copies default to null/empty. Metadata deletion preserves document content/version; purge cascades junctions. Empty migrations and a populated Phase 8 upgrade preserve documents, checkpoints and attachments.
- [x] **9.2 — Listing and atomic bulk.** Shared MapPage/MapListInput/BulkAction contracts. Explicit metadata projection excludes document JSON. Default page 50/max 100, limit+1, strict canonical base64url versioned cursor with query fingerprint and typed sort tuple. Owner/filter/normalized search/sort/folder/sorted tags/limit bind the cursor. Recent, created, title NOCASE and trash/recent all use ID tie-breakers. Literal LIKE escaping handles `%`, `_` and backslash. Folder/tag predicates enforce owner boundaries and tags match AND. Bulk 1–50 unique IDs supports move, add/remove tags, star/unstar, trash/restore; returns distinct IDs actually changed. Full-set ownership/reference, lifecycle and union-tag-limit checks execute inside the same D1 batch transaction as a conditional mutation. Invalid batches write nothing; constraint failure rolls back. Real concurrent requests exercise tag-cap and lifecycle races. Inherited final checkpoint/CAS UPDATE already includes `trashed_at IS NULL`; a bulk-trash injection between autosave validation and its write verifies both document and checkpoint rejection.
- [x] **9.3 — Consumers and UI.** TanStack infinite query, all-filter query keys, page flattening with ID deduplication and Load more; prior filter cursor chains are discarded on leaving a query. URL-backed search/sort/folder/repeated tag parameters; selection resets on route/search/debounce/filter/sort changes and caps at 50. Select-loaded selects only loaded IDs. CRUD dialog with explicit deletion confirmation, sidebar folder links, folder/tag controls, per-map organization action, native checkboxes/open buttons and bulk toolbar. Mobile markup exposes search/sort/filter/actions/load-more rather than hiding these controls. Loading, empty, metadata/list/fetch-more error and retry states are present; counts say maps loaded. All new copy is English. Array list cache writes were removed. Rename/star/create/duplicate/import/recovery-copy/trash/restore/purge/version restore and thumbnail/share paths were audited; lists invalidate as infinite data, target details invalidate or are removed/updated safely, and account transitions clear folder/tag caches. README and runnable `smoke:workspace` document these contracts.

`Doc.schemaVersion` remains 1. Folder/tag data never enters the document JSON. Existing shared validation, compact 900,000-byte document and streamed 1,000,000-byte API UTF-8 limits remain unchanged. Metadata operations do not increment `maps.version` or create checkpoints. Document restore remains monotonic and preserves current organization/star/share metadata. Existing attachment isolation, checkpoint/CAS, draft acknowledgement, account fence and recovery invariants remain covered by the predecessor regression suites.

## Decisions / rulings

1. **Parent conducts final independent review.** This follows the explicit no-delegation instruction and overrides the executing-plans skill's agent-review step. Cost if wrong: author verification cannot replace a fresh reviewer; this report is not independent approval. Worktree and plan scratch ledger remain available for parent review.
2. **Bind ID arrays through `json_each(?)`.** Actual local D1 rejected the initial 100-map tag projection with “too many SQL variables”: 100 map IDs plus two owner bindings exceeded its limit. One JSON array binding handles page100 and bulk50 safely. Cost if wrong: requires JSON1, which the real D1 harness verifies.
3. **Use transaction-local status plus a guarded mutation with a MATERIALIZED validity CTE.** Every precondition is repeated in the mutation's SQL; no application read/validate/write gap exists. Validity materializes before row changes, including trash/tag changes that would otherwise alter their own predicate. Status read and mutation share the atomic D1 batch. Cost if wrong: depends on D1 batch atomicity and SQLite CTE support; local concurrent requests and post-mutation constraint rollback execute both contracts.
4. **Count organization names in Unicode code points after NFKC/trim.** This makes the 1–60-character rule explicit rather than counting UTF-16 surrogate units. Cost if wrong: a visible grapheme cluster can contain multiple code points.
5. **Drop the previous filter's query cache on leaving it.** This guarantees revisiting starts at page one with no previous cursor chain. Cost if wrong: additional reads compared with retaining all previously loaded pages. Selection also resets immediately on raw search changes and again when the debounced query switches.

Search normalization preserves the existing SQLite behavior: trim, truncate to100 characters as before, and normalize ASCII case for fingerprint equivalence. It does not promise Unicode case folding/full-text topic search. Cursor ownership is an extra fingerprint boundary; cursors are validated, not signed, and every query still independently checks the session owner and parameterizes values. Concurrent pagination follows current data, not a cross-page snapshot; UI deduplicates and mutation invalidation refreshes lists.

## Red → green and intermediate evidence

- Initial baseline could not find `vitest` (exit 127). `bun install --frozen-lockfile` succeeded without changing the lockfile. Repeated baseline: **184/184 tests, 29 files**, typecheck/build exit 0.
- **9.1 RED:** `bun run test -- tests/server/workspace-metadata.test.ts` failed 2/2: organization POST returned404 and legacy map metadata was undefined. **GREEN:** 3/3 tests, then 187/187 full suite and typecheck exit 0. The third test exercises a populated Phase 8 upgrade; ordinary worker fixtures migrate an empty DB through 0003.
- **9.2 RED:** `bun run test -- tests/server/map-listing.test.ts tests/server/map-bulk.test.ts` failed 6/6 before implementation. First implementation passed bulk but failed the100-map projection due to the actual D1 variable limit; JSON array bindings resolved it. A required Workers TextDecoder options field initially failed typecheck and was supplied. Focused integration then passed 9/9; full suite 196/196, 32 files and typecheck exit 0.
- Additional coverage strengthens NOCASE title ties with mixed ASCII case, exact ID ordering, trash/recent ties, cross-owner and malformed typed/versioned cursors, nonempty purge junction cascade, bulk50 and constraint rollback. These are additional verification of the implemented contracts, not claimed as separate pre-implementation RED cycles.
- **9.3 RED:** `bun run test -- tests/web/workspace.test.ts` could not load the absent selection/controller module. **GREEN:** 4/4 controller/cache tests after implementation. The tests use a real QueryClient/InfiniteQueryObserver to append/deduplicate, restart at page one, distinguish folder/tag keys and invalidate list/detail. A production bulk MutationObserver receiving 409 preserves cached maps and selection; cancellation does not invoke deletion. A temporary wrong Button variant and incomplete getNextPageParam test invocation failed typecheck and were corrected; final typechecks pass.
- Integrated local smoke drives the production API client, query options, MutationObserver, selection and URL helpers against application handlers with real Miniflare D1/R2 bindings. It seeds 205 tied-title maps, loads all pages, applies combined folder/two-tag/literal-search/sort/star/shared filters, performs bulk50 operations, verifies version invariance, checkpoint restore with organization preservation, owner isolation, cancellation, metadata deletion without map loss, URL serialization/reload, page100 and metadata-free import. This is a runnable harness, not browser interaction.

## Initial implementation verification

Executed locally on 2026-11-16 (Asia/Jakarta), after all source/test changes. Every command exited0:

| Command | Result |
| --- | --- |
| `bun run test` | **202/202 tests**, 34/34 files PASS |
| `bun run typecheck` | Web, server and infrastructure PASS |
| `bun run build` | PASS; non-fatal Vite >500 kB chunk warning, main 573.29 kB |
| `bun run smoke:workspace` | **18/18 tests**, 5/5 files PASS |
| `bun run smoke:import` | **6/6 scenarios**, 1/1 file PASS |
| `bun run smoke:recovery` | **43/43 tests**, 8/8 files PASS |
| `git diff --check` | PASS |

The task 9.3 completion command repeats `bun run test` before marking the ledger complete. The final report commit changes documentation only. No previously passing test was removed or skipped. All 184 predecessor tests remain in the 202-test suite.

Real binding evidence includes: fresh 0001→0002→0003 migration; populated 0002→0003 upgrade preserving all existing map columns and history/attachment rows; two simultaneous add-tag requests from nine tags yield exactly one 200 and one 409 with ten final tags; competing trash/tag batches yield all target junctions or none; a post-write UNIQUE constraint violation rolls back bulk50 star changes; successful bulk50 tag/trash/restore reaches all 50 rows; and bulk trash arriving during autosave's validation/write interval leaves the original version/document and no phantom checkpoint. Prior import/recovery smoke continues exercising real local R2 image/storage behavior; Phase 9 primarily changes D1 metadata.

## Limits, residual issues and handoff

- **Completed independent review / pending parent verification:** parent supplied the completed independent Astra high review with **0 Critical, 1 Important, 1 Minor**, and explicitly accepted both fixes. Both findings are addressed below with mounted regression evidence. No second reviewer was requested or run. Parent will inspect the final diff and rerun gates; author verification does not constitute an independent re-review.
- **Pending browser gate:** real layout at desktop/mobile widths; keyboard traversal and focus restoration in organization dialogs/map menus; checkbox-versus-open behavior; mobile select controls, bulk toolbar wrapping, scroll and Load more. No browser was driven, no `preview_*` was used, and no browser/mobile/keyboard pass is claimed. URL/controller/cache tests are executable but do not prove rendered browser interaction. Inherited Phase 7/8 browser, real IndexedDB quota/reload and cross-tab delivery checks remain pending.
- **Pending live/production gate:** backup and migration on a production-data copy, live owner audit and inherited legacy document/assets audit/repair, production D1/R2 deployment and compatibility-date verification. Local workerd uses the inherited supported `2026-08-01` compatibility date; production configuration was not changed or exercised.
- Build retains the existing non-fatal large-chunk warning. Pagination intentionally offers live-data semantics and ID deduplication, not snapshot isolation. No full-text search, nested folders, teams or bulk purge was added. The inherited Phase 7 image-stripping/import-size Minor is unchanged by this phase.
- Keep branch/worktree for parent review. Do not infer permission to push, merge, create a PR or deploy from this handoff.

## Focused commits

- `06720fd8de8062c169c358bddec54fc5bd6d81a3` — `feat: organize maps with folders and tags` (Task 9.1).
- `d860cce0846a300a221ddbe060fe848c1d087a40` — `feat: paginate and bulk-manage workspace maps` (Task 9.2).
- `27e00d7ea3f7c4d2b9f4ed1484a6ea86a4a02018` — `feat: add workspace folders tags and bulk controls` (Task 9.3, final runnable smoke and expanded regressions; includes consistent formatting of the new backend code).
- Subsequent documentation commit — this report and final handoff evidence.

## Completed independent review fix pass — 2026-11-16

Work started from the supplied HEAD `4ca1fdf892534ba161eee129ff38b4c6d3ebe2f1`, still on the assigned linked worktree/branch and Phase 8 base `5fef3059999c182ee0beb5a8cf4c4642f5f9480c`. All source changes and regression tests in this pass were authored directly by GPT-6.1-sol, medium reasoning. No delegation, additional reviewer, push, PR, deployment, main merge, browser or `preview_*` tool was used. Read the Phase 9 spec, plan, existing report and relevant debugging, review-reception, TDD, execution, worktree and verification skill instructions. The explicit parent instruction authorizes fixing the input-loss Minor alongside the Important and supersedes the skill default to defer Minors. Existing implementation tasks were not repeated.

### Important — stale workspace selection after per-map mutations

The reviewed `WorkspacePage.tsx:718` card actions changed maps without reconciling the selection used around line 222. In Starred, selecting A then removing its star removed its card after refetch but retained A in selection. Selecting B and bulk trashing submitted hidden A+B. Card trash similarly retained a selected target whose lifecycle no longer permitted a later bulk operation, producing a 409. Rename moving a map out of search, restore, purge and organization changes shared the same risk.

The page now intersects selection with loaded IDs during the render of a successful settled list result. This synchronizes cards, selection count and event handlers without waiting for a post-render effect. Pending fetches and failed refreshes do not discard the last valid selection. Successful rename, star/unstar, trash, restore and purge callbacks remove their target; per-map organization removes only its submitted IDs, preserving unrelated valid selection. Failed mutations leave selection intact. Bulk submission and selection controls are guarded while list fetching or a relevant map mutation is pending, including the interval between mutation success and list refresh. The bulk handler also checks this guard before submitting.

`tests/web/workspace-components.test.ts` mounts the actual WorkspacePage, MapCard/menu, dialogs, BulkActionBar, router, toast provider and TanStack Query hooks. It substitutes only HTTP fetch responses and drives real DOM events. Six menu workflows cover remove-star, trash, rename out of a search, restore, purge and organization followed by selecting B and asserting the actual API bulk request body contains **only B**. Additional cases preserve A+B on failed mutation/refetch, remove only a successful target when its refresh fails, block bulk during the delayed refresh, and retain still-visible B when a successful list refresh removes A. These are ten mounted component integration tests, distinct from the pre-existing disconnected selection/controller tests.

### Minor — late organization completion erased newer input

`OrganizationDialog.tsx` previously cleared `name` and `editing` unconditionally after save. While a folder request was pending, the user could switch to Tags or change Name; its late completion then erased the new tag draft. The delete continuation could similarly clear a changed rename form.

The dialog now disables tabs, Name, Cancel rename, row Rename/Delete and Done during a mutation; modal close and repeated submit are also guarded. This holds form identity stable through mutation and invalidation completion, including delete cleanup. On failure the original input/editing identity remains available for retry. `tests/web/organization-dialog.test.ts` mounts the real dialog and query hooks: delayed create/rename/delete cases verify identity controls stay locked, a blocked Tags click preserves input, and the form unlocks for a new tag draft after completion. A delayed 409 preserves rename input and succeeds on retry. Four mounted tests cover this finding.

### Red → green evidence and harness limits

- Before either production fix, the initial mounted suite exposed missing pending guards and stale selection. Harness issues (an ambiguous toolbar locator when the organization modal is open, and reusing an already-consumed Response across refetches) were corrected; these were test setup failures, not product findings.
- With the corrected fourteen-test harness and both production files temporarily restored verbatim from `4ca1fdf`, **10 failed / 4 passed**. The three delayed organization create/rename/delete cases failed because Name remained editable; selection reconciliation cases still displayed two selected IDs after A disappeared.
- A second baseline run of the final ten workspace tests, with the original WorkspacePage restored and pending assertions limited to the explicit timing case, produced **7 failed / 3 passed**. Remove-star and search-rename directly failed on the bulk payload: actual `ids: ["A", "B"]` versus expected `["B"]`; restore/purge and the successful-refetch/failed-refresh target cases also failed. Original files were restored to the fixes immediately after these runs.
- With fixes restored, the focused mounted tests passed **14/14**; final full-suite and workspace-smoke runs below also include all fourteen. No existing test was removed or skipped. Intermediate test typecheck failures (unsupported `exact` role-query option and an overly narrow inferred mount argument) were corrected before final gates.
- Added jsdom, React Testing Library and user-event as development-only dependencies, with the lockfile updated. Both new files are included in `smoke:workspace`. This harness executes real React DOM components, event handlers, mutation hooks and query notifications with controlled HTTP responses; it does **not** render a real browser or prove CSS layout, mobile presentation, browser focus behavior or live API behavior. Existing server/smoke suites separately exercise real local Miniflare D1/R2 bindings; those suites remain required and passed.

### Final verification after all source/test changes

Executed locally on 2026-11-16 (Asia/Jakarta); every command exited 0:

| Command | Result |
| --- | --- |
| `bun run test` | **216/216 tests**, **36/36 files** PASS |
| `bun run typecheck` | Web, server and infrastructure PASS |
| `bun run build` | PASS; existing non-fatal >500 kB chunk warning, main 573.29 kB |
| `bun run smoke:workspace` | **32/32 tests**, **7/7 files** PASS, including mounted regressions and real local D1/R2 workspace suites |
| `bun run smoke:import` | **6/6 scenarios**, **1/1 file** PASS |
| `bun run smoke:recovery` | **43/43 tests**, **8/8 files** PASS |
| `git diff --check` | PASS |

No backend, migration, Doc schema, UTF-8 limits, ownership logic or UI language changes were made. `Doc.schemaVersion` stays 1 and all new UI copy remains English. Real local D1/R2 migration, concurrency, ownership, import and recovery checks retain the coverage described in the initial report. Browser/mobile/keyboard, live and production gates remain unperformed; no pass is claimed for them. The inherited Phase 7 import-size Minor remains outside this fix scope. Remaining findings from the completed Phase 9 independent review: **0 Critical, 0 Important, 0 Minor** after these two fixes, subject to the parent's diff inspection and gate rerun.

### Focused fix commits

- `8c9f53d56bd93cb926c94fa5c6234d68032b3f9a` — `fix: reconcile workspace selection after map mutations and refreshes` (Important, ten mounted workspace regressions and DOM harness dependencies).
- `c1f87dc77bb3ba6077b2e05a8fce90ecd61a3a5e` — `fix: protect organization input while mutations are pending` (Minor, four delayed mounted dialog regressions).
- Subsequent documentation-only commit updates this report. Keep the shared branch/worktree for parent verification; no integration action is authorized by this handoff.
