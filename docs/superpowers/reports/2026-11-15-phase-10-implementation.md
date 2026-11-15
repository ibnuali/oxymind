# Phase 10 implementation

Base: `6536a2207d702a59d73c27770dcff8ebf9e3027e`. Branch: `feature/phase-10-ai-mind-mapping`. Author: Sol 6.1 medium. No delegates; parent owns one final independent review. No preview browser tools, deployment, push, PR, paid inference or production enablement.

## Setup and interface decisions

Read full approved spec and plan, including Review Focus. No applicable AGENTS.md. Existing isolated worktree verified. Installed locked dependencies with `bun install`. Baseline: `bun run test`: 216 tests / 36 files passed.

Interfaces: strict proposal DTO feeds authenticated endpoints and preview/apply UI; local identity fingerprint never goes to provider; expansion context accepts locally unsaved plain text children, with server ownership and target-existence checks.

Ruling: allowlist only `@cf/meta/llama-3.3-70b-instruct-fp8-fast` as a development capability candidate. Official [JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) and [model parameters](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) checked 2026-11-16, plus installed Workers types and Alchemy beta.87 `src/Workers/AI.ts`: async worker env supports `Cloudflare.Workers.AI()`. Model supports JSON schema and max_tokens, nonstreaming; set output cap 8192. Candidate is not production model/quality/account approval; cost if wrong: candidate needs replacement before live release. Old 3.1 model URL reported unavailable. No SDK upgrade.

## Task 10.1

Implemented strict bounded plain-text proposal contracts, schema-v1 conversion with fresh IDs and phase7 validation, privacy context projection, one typed Workers AI adapter with structured output and no tools, local abort/late-result handling. No tolerant JSON repair. Provider envelope normalization only in adapter.

Red: missing module run, followed by callable placeholders: 16 failed / 5 passed, missing behavior. Green: 21 tests / 2 files. Covers Indonesian/English, malformed/extra fields/assets/URLs, missing/empty/long text/title, oversized output, 101 topics, depth9, empty expand, refusal/truncation, prompt role isolation, capped nonstreaming schema and cancellation.

Task10.1 final verification: `bun run typecheck` passed; focused commit `2f94d2a`.

## Task 10.2

Authenticated status and proposal endpoints, strict input validation, ownership/map/sheet/topic existence guards before quota, local unsaved context permitted, no inference writes. Atomic conditional lease plus guarded increments and remaining allowance in one D1 batch. Both user/global counters remain charged on failures; exact expiry and matching release protect newer requests. Maintenance deletes expired leases and counters older than 30 UTC days. Deadline and request cancellation settle even noncooperative providers, release in finally, no inference retry. Errors omit raw provider exceptions and inputs. No inference payload logging is introduced.

Infrastructure is off by default and in production; only explicitly configured `ai_evaluation` stage may bind the allowlisted Workers AI candidate. No provider secrets in frontend. No SDK version changes.

Red: 9 route/usage behavior failures against placeholders, followed by green 12 tests in real Miniflare D1/R2. Added regression: repeated active request identity previously incremented counters despite rejection (RED 1 failed / 6 passed); `changes()=1` ties each increment to successful previous reservation step, GREEN. Real harness checks empty/populated forward upgrade preserving maps/R2, user/global concurrent last slot, exact lease expiry, matching late release, UTC midnight, 20/21 and 200/201 boundaries, maintenance, counted invalid/provider/timeout failures, no-write inference, and simultaneous route calls. Test harness corrections: existing trash API uses DELETE map, and Hono error callback reverses the utility's arguments.

Task10.2 verification: `bun run test -- tests/server`: 98 tests / 16 files passed. `bun run typecheck` and `bun run build` passed (existing >500 kB chunk advisory). Quota replay regression included. No production/config activation performed.

## Task 10.3

Implemented `/ai` prompt → plain-text preview → Create map → explicit confirmation. Reuses normal phase7 import and phase9 infinite map-list invalidation. Editor AI panel shows the exact text/children context and byte count before inference, with prompt and preview, Apply/Cancel. Selected subtree fingerprint includes local identity/structure and fields; proposal carries its scope identity. Changing map/sheet/selection/subtree or unmount cancels and discards old responses; changes outside the subtree remain. Apply rechecks identity, strict proposal and full candidate document before one store transaction, with full UUID topic IDs. Existing children append unchanged, one Undo restores exact document. Existing autosave/drafts/history continue unchanged. Output is React text, never HTML.

Ruling: reuse existing `useImportMap` in `src/lib/queries.ts` without adding a second AI creation hook — it already seeds map detail and invalidates all phase9 infinite list variants; mounted test checks these observable cache effects — cost if wrong: stale list/detail until refreshed (covered by regression).

Ruling: fingerprint the entire local source Topic including IDs and fields — stricter than text-only, detecting identity/structure/annotation edits while sending only projected text/children — tradeoff: editing a note/style in the selected subtree requires regeneration. Unrelated branches do not invalidate.

Ruling: restrict infrastructure activation to explicitly configured `ai_evaluation` stage, retaining production off even if generic AI env flags are accidentally set — implements separate live-release approval; cost: production activation needs a later reviewed infrastructure change. No infrastructure operation was executed.

Red: callable UI/application placeholders failed 14 / passed 4 of 18 initial regressions; implemented behavior passed all 18. Byte fixture was corrected to an exactly-900,000-byte valid document before testing appended overflow. Added mounted regressions for new request vs cancelled late request, post-preview target edits, unrelated edits, unmount abort, offline failure, context too large, expand double-submit/cancel, Escape confirmation/back-to-preview, create double-click/error and plain-text output rendering. Cancellation allowance refresh failed RED (1/23) before fix; now refetches status only, never inference. Stale guard was temporarily removed: all four stale edit/delete/sheet/map tests failed; restored guard passes. Final UI regressions: 26. Existing-child append, exact undo, topic/depth/byte limits and no inference writes are covered.

Local fake-provider smoke executes generate → no map writes → explicit import → reload/share/Markdown + JSON serialization → expand proposal → single Apply → offline IndexedDB draft → reconnect save → checkpoint → Undo/save/reload → checkpoint restore. Uses real Miniflare D1/R2 and production store/save controller. R2 retained object verified. Corrected smoke to use existing share API's `token` field. Quota/timeout/provider/privacy tests run alongside it. No browser automation was used.

## Scope checklist

- [x] Strict shared contracts, bounded parsing, recursive context projection, validated schema-v1 Doc conversion, typed single adapter and no tools/fallback.
- [x] Authenticated endpoints; owner/active map/sheet/topic/context guards; no inference writes; safe controlled errors.
- [x] Atomic D1 quotas, active lease/expiry/matching release; failures/timeouts counted; UTC boundaries; maintenance; empty/populated upgrade.
- [x] AI off default/production; SDK-compatible opt-in binding; no live/paid calls.
- [x] Generate preview/create confirmation; mounted duplicate/cancel/late/error/disabled tests and phase9 cache contract.
- [x] Expand explicit validated candidate application; stale-target guards; append, unrelated branches, one Undo; existing persistence/recovery/history.
- [x] Runnable `smoke:ai`, inherited import/recovery/workspace smokes, full tests/typecheck/build.
- [ ] Actual browser/mobile/keyboard visual smoke (not run; DOM Escape/handlers are not browser smoke).
- [ ] PENDING LIVE RELEASE: approved model/account configuration/cost gate, 10 Indonesian + 10 English prompts, quality/relevance/latency/valid-output rate and live failure/privacy/quota/recovery validation.
- [x] Parent-managed single independent review completed; see final assessment below.

## Deferred / operational limitations

Inherited phase7 remap-byte preview Minor remains deferred and untouched. Existing build >500 kB chunk advisory remains. Cancel/timeout cannot guarantee upstream cancellation or prevent provider billing. Quotas cap attempts, not currency; global allowance can be exhausted by other users. UI recovery from transient status-load error requires reopening the view. An import request that loses its response may have created the map; check workspace before retrying (existing import semantics). No deployment, migration against production data, push, PR or main merge performed.

## Final local verification

All commands exit 0 on the implemented tree (2026-11-16 session; runner timezone shows UTC):

| Command | Result |
| --- | --- |
| `bun run test` | 280 tests / 43 files passed |
| `bun run typecheck` | Web, server, Alchemy passed |
| `bun run build` | Passed; existing >500 kB chunk advisory |
| `bun run smoke:ai` | 63 tests / 6 files passed; fake provider only, real D1/R2 and mounted DOM |
| `bun run smoke:import` | 6 tests / 1 file passed |
| `bun run smoke:recovery` | 43 tests / 8 files passed |
| `bun run smoke:workspace` | 32 tests / 7 files passed |
| `git diff --check` | Passed |

Final additional regressions accept exact 100-topic / depth8 / maximum text/title boundaries, reject a deeply hostile context without logs/reservation, and verify output strings cannot create HTML elements. Inherited gates ran on the implemented tree; only extra tests/report edits followed. Final full suite includes every added regression. No actual browser/mobile/keyboard smoke and no live AI quality/account validation is claimed.

Focused implementation commits:

1. `2f94d2a` — `feat: define validated AI map proposals` (Task10.1).
2. `b389839` — `feat: expose quota-limited AI proposals` (Task10.2).
3. `feat: preview and apply AI mind map suggestions` — Task10.3, runnable smoke, documentation and final formatting/boundary checks (final HEAD supplied in handoff).

Branch kept as-is per instruction. Parent performs one fresh-context independent review; no author self-review was substituted. All implementation code authored in this session; no agents spawned. The plan scratch ledger remains git-ignored for parent handoff until review finishes.

## Parent verification and completed independent review

Reviewed implementation HEAD: `08360e4ca553026e3a6ded8b406076940fcaee45`, against base `6536a2207d702a59d73c27770dcff8ebf9e3027e`. Parent inspected the phase diff, report and quota/routes/application code, then independently reran all gates on that HEAD: test **280/43 files**, typecheck, build, smoke:ai **63**, smoke:import **6**, smoke:recovery **43**, smoke:workspace **32**, all exit 0. The final handoff adds documentation only; implementation remains unchanged.

One fresh-context read-only Codex GPT-6-astra high reviewer inspected the entire phase diff and surrounding integration. Verdict: **ready for local integration with AI off; 0 Critical, 0 Important, 1 nonblocking Minor**. Reviewer independently ran test **280/43 files**, smoke:ai **63/6 files**, typecheck and phase diff check, all passing; it did not rerun build. No second reviewer or author substitute was used.

**Deferred Minor (new UI wording):** `src/features/ai/AiPage.tsx:38` suggests trying creation again when import fails. If the import committed but its response was lost, retry can create a duplicate. Non-idempotent import is inherited, but uncertainty-aware recovery guidance is missing in this new UI. Follow-up: state that creation may have succeeded, direct users to check the workspace before retrying, and add a mounted regression simulating committed import followed by a rejected response, asserting that guidance and no automatic retry. Recorded as nonblocking under the user's instruction to record Minors; no fix or regression pass for this finding is claimed. Inherited phase7 remap-byte preview Minor remains deferred separately.

Local implementation, verification and final review are complete. AI remains disabled by default and in production. Actual browser/mobile/keyboard behavior, real network-disconnect propagation and production operations remain unverified. Approved live model/account configuration and 10 Indonesian + 10 English quality evaluation remain **PENDING LIVE RELEASE**. The existing build chunk advisory is nonfatal. No push, PR, deployment or main merge occurred.
