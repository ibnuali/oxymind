# Phase 7 implementation report

Base: `c9d522a7ed89b2a71baa2eec2573cde2a1aa84fc`. Branch: `feature/phase-7-import-validation`.

Scope: tasks 7.1–7.4; schema v1 retained. No deployment, push, merge, or phases 8–10. Final independent review belongs to orchestrator.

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
