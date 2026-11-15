# Phase 9 implementation report

Branch: `feature/phase-9-workspace-organization`.
Base: `5fef3059999c182ee0beb5a8cf4c4642f5f9480c` (final Phase 8 supplied and verified by parent).
Implementation HEAD: `27e00d7ea3f7c4d2b9f4ed1484a6ea86a4a02018` (the subsequent report commit records this handoff).

All tasks 9.1–9.3 were implemented by this agent in the assigned shared worktree. The complete approved design, complete Phase 9 plan including Review Focus, and Phase 8 implementation report were read. Applicable ancestor/repository scans found no AGENTS.md. The existing linked worktree and branch were verified before edits. No agent was spawned, no independent review was conducted here, and no predecessor worktree or other phase was edited. Parent owns the one final independent review. No push, deployment, main merge, PR, preview tools or live service access was used.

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

## Exact final verification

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

- **Pending parent gate:** one final independent whole-branch review. No independent Phase 9 findings have been received or graded here. No known local test/typecheck/build failure remains; this is not a claim that independent review is clean.
- **Pending browser gate:** real layout at desktop/mobile widths; keyboard traversal and focus restoration in organization dialogs/map menus; checkbox-versus-open behavior; mobile select controls, bulk toolbar wrapping, scroll and Load more. No browser was driven, no `preview_*` was used, and no browser/mobile/keyboard pass is claimed. URL/controller/cache tests are executable but do not prove rendered browser interaction. Inherited Phase 7/8 browser, real IndexedDB quota/reload and cross-tab delivery checks remain pending.
- **Pending live/production gate:** backup and migration on a production-data copy, live owner audit and inherited legacy document/assets audit/repair, production D1/R2 deployment and compatibility-date verification. Local workerd uses the inherited supported `2026-08-01` compatibility date; production configuration was not changed or exercised.
- Build retains the existing non-fatal large-chunk warning. Pagination intentionally offers live-data semantics and ID deduplication, not snapshot isolation. No full-text search, nested folders, teams or bulk purge was added. The inherited Phase 7 image-stripping/import-size Minor is unchanged by this phase.
- Keep branch/worktree for parent review. Do not infer permission to push, merge, create a PR or deploy from this handoff.

## Focused commits

- `06720fd8de8062c169c358bddec54fc5bd6d81a3` — `feat: organize maps with folders and tags` (Task 9.1).
- `d860cce0846a300a221ddbe060fe848c1d087a40` — `feat: paginate and bulk-manage workspace maps` (Task 9.2).
- `27e00d7ea3f7c4d2b9f4ed1484a6ea86a4a02018` — `feat: add workspace folders tags and bulk controls` (Task 9.3, final runnable smoke and expanded regressions; includes consistent formatting of the new backend code).
- Subsequent documentation commit — this report and final handoff evidence.
