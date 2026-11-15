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
