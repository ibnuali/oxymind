# Phase 7 implementation report

Base: `c9d522a7ed89b2a71baa2eec2573cde2a1aa84fc`. Branch: `feature/phase-7-import-validation`.

Scope: tasks 7.1–7.4; schema v1 retained. No deployment, push, merge, or phases 8–10. Independent review disposition and the focused autosave correction are recorded below; orchestrator verifies the fix.

## Baseline audit

Read complete design/plan including Review Focus. Parent scan and repository search found no AGENTS.md. Existing linked worktree verified. Changes since doc baseline `54cae04`: brand assets/metadata, Turnstile registration/sign-in, phase plans; preserve all. Existing image signature verification, prefix purge (including thumbnails), attachment FK cascade, private file authorization and share access are retained. Duplicate still shared source keys at start; maintenance deleted unattached objects immediately. Phase 7 addresses these together.

Dependencies initially absent (`vitest: command not found`); installed via locked `bun install`. Initial unbounded stream RED fixture exhausted tool runtime; replaced with finite stream that still proves early cancellation.

## Task 7.1

Shared strict field/graph validator, iterative cycle/count/depth guards, UTF-8 compact document measurement, bounded streaming JSON reader, PATCH guard and client save guard. Template + rich multi-sheet fixture covers editor fields. RED: missing module and old body parser failures. GREEN: 15 tests / 2 files. Full-suite/typecheck results recorded below as work progresses.

## Material decisions

- Execute inline; no review agents per explicit user instruction.
- Field validation precedes external image stripping so malformed image fields are rejected. Ownership applies only after stripping for imports.

## Pending release evidence

Browser mobile/keyboard smoke and live production audit/repair are pending; no production access or preview tools used.

Task 7.1 full regression gate: 99 tests / 15 files pass; typecheck exit 0.

## Task 7.2

JSON/Markdown pure parser, typed issues with line numbers, skipped syntax warnings, image removal warnings, immutable per-sheet remapping of every annotation. JSON round-trip fixture compares all non-image payload after restoring identities. CRLF, mixed nested bullets, heading jumps, Unicode filename fallback, empty/malformed input, compact-byte and post-conversion topic limits covered. RED missing parser; GREEN 20 tests / 2 files (parser + validator), typecheck exit 0.

## Task 7.3

Static import route creates version 1 with fresh identities, no share token, strips external images and revalidates after remap. PATCH checks distinct keys against this map's attachments. Duplicate stages independent R2 binaries, then atomically inserts map + attachment rows via D1 batch; errors compensate staged objects. Existing immediate prefix purge retained. Maintenance now gives orphan images and thumbnails 24 hours of grace.

Legacy audit is owner-scoped and read-only by default; CLI requires explicit local state/database/bucket/owner. Repair requires explicit map/version, copies only assets belonging to the same owner, and atomically commits CAS document + conditional attachments. Missing/foreign assets are generic issues; malformed docs are reported without content. No HTTP audit endpoint exists. Repeat repair is a no-op; a lost CAS removes staged objects without attachment rows.

Evidence: real Miniflare D1/R2 migrations and two owner sessions. 12 tests / 3 files pass (import/assets/CLI); shared and body regression tests 55 / 8 files pass; typecheck exit 0. Includes successful save after import, unauthorized access, invalid/oversize imports, foreign image PATCH, source deletion, copy and D1 failure compensation, legacy structural/missing/foreign cases, stale and racing CAS, cron during staging, 24-hour orphan cleanup. CLI runs in a subprocess against persisted local D1/R2, not mocks. Expected injected D1 errors are exercised.

Ruling: local harness/CLI compatibility date is `2026-08-01`, supported by installed Miniflare/workerd (newest supported date `2026-08-06`); production configuration is untouched. This validates D1/R2 semantics locally, not production compatibility settings.

Ruling: copy binary via `arrayBuffer()` one object at a time because Miniflare's Node proxy streams lose known-length metadata. Existing uploads are capped at 5 MiB; legacy larger objects may use more memory. R2 cleanup cannot participate in D1 transactions: compensation is idempotent and maintenance removes residual orphans after grace if compensation itself fails.

Failure-injection tests wrap actual proxy bindings because spyOn on Miniflare dynamic methods does not intercept calls. All underlying storage operations remain real.

## Task 7.4 and final coverage pass

Workspace Create New menu opens a responsive import modal using the existing focus trap/Escape behavior. File size/extension checks happen before reading. Preview shows title, counts, image/skipped-line warnings and structured errors. The controller ignores obsolete reads, cancels without creation, preserves preview after errors and prevents concurrent submissions/reselection/closing during a pending request. Mutation never retries creation automatically; timeout/error guidance asks the user to check the workspace. Successful creation seeds detail cache, invalidates lists and navigates to the new map.

The editor validates before creating its recursive store/canvas for legacy data. Original JSON remains downloadable; save failures show a persistent download action. A RED regression found that a missing legacy title crashed the existing JSON exporter; the exporter now supplies a safe filename while retaining all original data. A separate RED integration test found rename could rewrite an invalid stored document; rename now uses the same document/asset guards before CAS. Both are GREEN.

README describes supported grammar, exact limits, image behavior, retry ambiguity, local CLI state layout and the production audit prerequisite. The CLI and its subprocess test are included in server typecheck. Phase 7 code was formatted for maintainability before handoff.

## Final plan coverage

| Requirement / Review Focus | Implementation and evidence |
| --- | --- |
| Strict Doc v1 field contract, no foreign fields/non-finite numbers; empty labels allowed | `shared/validation.ts`; every template and rich editor-field fixture validated; invalid enum/structure checks use strict Zod objects |
| UTF-8 document/body limits, exact bounds | Shared TextEncoder measurement and streaming body reader; document/body exact and +1 tests, Unicode test, early stream cancellation; server exact-limit PATCH regression |
| 5,000 topics, 64 levels root=1, 50 sheets; cycles | Iterative guards before recursive schema; exact/+1 tests and runtime cycle rejection |
| Unique IDs by scope and same-sheet graph integrity | Duplicate sheet/topic/annotation tests; cross-sheet relationships, sibling/distinct summaries, boundary references |
| JSON/Markdown parser and image warnings | Parser fixtures cover multi-sheet JSON, malformed/oversize JSON, nested mixed bullets, heading jumps, CRLF, Unicode fallback, empty/skipped-only outline rejection, odd indent/tabs, code fences/skipped syntax |
| Immutable identity remap preserving non-image payload | Per-sheet mapping for all tree/annotation IDs/references; round-trip fixture and smoke checks for style, note, graph and multi-sheet content |
| Owner-only create/save and isolated duplication | Real authenticated Miniflare D1/R2 tests for 201/400/401/413, owner isolation, foreign image PATCH, post-import save and independent binary copy after source purge |
| No partial duplicate; compensation and cron races | Actual R2 copy failure, D1 abort rollback, cron during staging, cleanup failure + eventual maintenance, idempotent cleanup, 24-hour orphan grace for images/thumbnails |
| Legacy audit/repair with CAS and no content reports | Real persisted CLI subprocess audit + explicit successful repair; version unchanged by default audit; stale and concurrent CAS, missing/foreign assets, invalid structure, failed repair transaction and compensation |
| Preview/failure/cancel/pending safety | Flow tests: oversized/wrong file rejected before read, visible warning state, retained preview on failure, cancel/obsolete read, one active request, manual retry guidance |
| Import → editable/savable/exportable new map | `bun run smoke:import` exercises multi-sheet JSON and nested Markdown through controller + actual Hono API + real D1/R2, then edit/save/reload/export/parse; existing maps unchanged on cancel/bad file |
| Legacy export | Pre-editor validation gate and persistent save-error download action; malformed-title export regression preserves original JSON |
| Existing functionality | Full suite includes editor actions/undo/annotations, exports/layout/tree/templates/geometry, image signatures, auth/Turnstile and health regressions |
| Out-of-scope work | No SQL schema migration/initial schema edit, no phases 8–10, no deployment/push/merge, no preview tools or review agents |

## Independent final review and Important correction

The orchestrator supplied a read-only Astra high review of the full range `c9d522a7ed89b2a71baa2eec2573cde2a1aa84fc..824ed505f1712b9e5c3755915c2b4427f5048d72`: no Critical findings, one Important finding, and one Minor finding. The reviewer independently passed **137/137 tests**, typecheck and diff checks, and found no additional asset defects. This implementation pass started no delegation or new review; the orchestrator will verify the fix.

**Important — fixed:** shared validation correctly permits empty document titles, but production autosave sent `{doc, title: doc.title, baseVersion}`. The separate PATCH rename field requires a nonempty trimmed title, so importing an empty title succeeded with 201 while editing/saving failed with 400 `VALIDATION_ERROR`. The previous smoke used a hand-written doc-only PATCH and missed the production payload mismatch.

Autosave now uses `buildAutosavePayload` from `src/features/editor/persist/autosavePayload.ts`, returning `{doc, baseVersion}`. The production hook and import smoke both call this helper. Existing server behavior derives metadata from `doc.title` (up to 200 characters) without requiring the separate rename field; no validator or empty-label/title contract was tightened.

**RED → GREEN evidence:** first extracted the existing payload unchanged into a shared builder and added four real Miniflare D1/R2 import → edit → autosave-payload PATCH → reload regressions. `bun run smoke:import` failed as expected: empty and whitespace-only titles returned 400 `VALIDATION_ERROR`; a padded nonempty title incorrectly lost whitespace in metadata (three failures, three passes). Removing the redundant title made all six smoke scenarios pass. The tests verify save acknowledgment/version, complete reloaded document, and workspace-list metadata for empty, whitespace-only, renamed normal and padded titles; empty sheet title/root label also survive. The existing multi-sheet smoke now uses the same production payload builder.

An intermediate typecheck exposed browser globals pulled into the server test compilation by importing the hook module. The pure builder was moved to its own browser-independent module and test response types use the server contract. All five requested gates were rerun after that change and passed, as recorded below.

**Minor — deferred by orchestrator:** preview validates documents with original IDs; server UUID remapping can increase compact size beyond 900,000 bytes, yielding 413 after an accepted preview. Server revalidation safely enforces the final bound, with no silent truncation. This is a predictable edge-case UX limitation; no implementation change was made for this Minor.

## Reproducible final verification

Executed locally on 2026-11-16 (Asia/Jakarta), after the final implementation changes:

| Command | Result |
| --- | --- |
| `bun run test` | **141/141 tests, 21/21 files PASS**, exit 0 |
| `bun run typecheck` | web, server (including audit CLI/tests), infrastructure **PASS**, exit 0 |
| `bun run build` | **PASS**, exit 0; Vite reports a non-fatal chunk-size warning (main chunk about 555 kB) |
| `bun run test:phase7` | **56/56 tests, 8/8 files PASS**, exit 0 |
| `bun run smoke:import` | **6/6 scenarios, 1/1 file PASS**, exit 0 |
| `bun run audit:documents --help` | **PASS**, usage printed, exit 0 |
| `git diff --check` | **PASS**, no whitespace errors |

Miniflare tests execute application handlers in Node using actual local workerd D1/R2 bindings, not hand-written SQL/storage mocks. Fault wrappers inject specific failures/races around those real bindings. CLI subprocess tests use persisted disposable local D1/R2 and verify default read-only reports, explicit CAS repair and no document/title content in output.

### Pending evidence and limitations

- **Pending:** browser mobile layout, keyboard/focus smoke. Existing Modal behavior is reused, but no browser interaction is claimed; user explicitly prohibited `preview_*`.
- **Pending before production enforcement:** live dataset backup, legacy audit/repair and follow-up audit. Fixture audits/repairs ran locally; no production audit, deployment or credentials were used.
- Local workerd date differs from production settings, as described above; local tests do not prove production compatibility-date behavior.
- A timed-out import may already exist. No automatic create retry or cross-request idempotency promise is made.
- Binary copying buffers one object at a time; unusually large legacy binaries can require more memory. R2 compensation is best-effort, with idempotent cleanup and orphan grace/cron as fallback.

All implementable tasks 7.1–7.4 are complete locally. The pending browser and production evidence remain release gates, not claimed successes.
