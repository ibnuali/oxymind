# Phase 8 implementation report

Branch: `feature/phase-8-recovery-history`. Base: `679429ab5644840f8b01a8ddfe2c7eb88727f880`.

Scope: all tasks 8.1–8.3 in the assigned shared worktree. The complete approved design, phase 8 plan (including Review Focus), and phase 7 report were read. Repository/nested instruction scans found no AGENTS.md. No delegation, review agent, deployment, merge, push, predecessor-worktree edit, or implementation of another phase was performed. Parent supplied the completed independent Astra high review of `679429ab5644840f8b01a8ddfe2c7eb88727f880..2fe4c421c294d25c1c58ea19f5dc4382ccd5f554`: 0 Critical, 2 Important, 1 Minor. All three findings were fixed in the authorized final pass below; no further reviewer was launched.

## Task checklist

- [x] 8.1: Ordered IndexedDB repository; account/map/session keys, monotonic revision writes, transactional acknowledgement, conditional selected-revision deletion, account cleanup fence; testable single-flight controller; autosave hook adapter.
- [x] 8.2: Forward migration; shared atomic D1 checkpoint/CAS/pruning statements; save/rename/restore and legacy asset repair integration; metadata-only list, detail and restore endpoints; expiry maintenance, attachment retention and purge cascade.
- [x] 8.3: Startup recovery gate and dialog; separate local/server status, download/copy/discard/explicit overwrite; read-only history and dirty-edit choices; restore store/version/cache reset and serialized forced thumbnail refresh; coordinated editor/workspace rename and account logout/login; runnable smoke and documentation.

## Implementation and material decisions

`Doc.schemaVersion` remains 1. Shared validation and the 900,000/1,000,000 UTF-8 byte limits remain authoritative. Production autosave still calls `buildAutosavePayload`, which omits the separate rename title field; the phase 7 empty/whitespace/padded-title regressions remain covered. API data stays owner-only, share access stays read-only, and map assets retain their isolation.

Draft persistence debounces at 250 ms and reports success only after transaction completion. Each mounted editor receives a fresh tab/session ID, avoiding cloned sessionStorage identity when a browser duplicates a tab; drafts from earlier mounts remain discoverable by account/map. IndexedDB serializes all operations, including opening. Old acknowledgements update the base of a newer persisted revision without deleting it. Discard/transfer of a previously listed draft conditionally deletes only that revision, preserving edits subsequently made in its source tab. Recovery transfers to the current key before removing the old copy; if persistence fails, the old copy remains. Invalid drafts stay downloadable instead of entering the canvas.

The controller keeps one remote request active, persists independently, and suppresses late UI callbacks after disposal. Save remains 800 ms debounce / 5 s maximum wait. Transient network/5xx errors back off 1/2/4/8/16/30 seconds, capped at 30 seconds; typing preserves that backoff. Online events accelerate transient retries. All HTTP errors below 500 stop automatic retries, including the specified 400/401/403/404/409/413. An explicit Retry save action can retry after user correction; overwrite still uses CAS and can conflict again. A 401 retains the account's draft.

Startup pauses remote autosave until draft lookup and the user's recovery decision. Old drafts retain their old base, producing a conflict rather than adopting the server's version silently. Load latest explicitly confirms discard and offers JSON/copy first. Copy uses phase 7 import, displays the image-removal warning, and has no automatic create retry. Timeouts may already have created a copy; README tells users to check the workspace.

Explicit logout confirms disposal across tabs, including when no committed draft is currently visible, since another tab can still be inside its local debounce. Cancel is a normal result and leaves the account/writers unchanged. Confirmation stops registered writers, waits for their work, then atomically deletes drafts and marks the account fenced in IndexedDB. BroadcastChannel tells other tabs to stop and sign in again; the persistent fence rejects late writes even if message delivery is delayed. Explicit same-account login re-enables writes; account changes clear sensitive map caches. A storage cleanup failure is reported instead of claiming cleanup succeeded.

All active document writes use shared checkpoint/CAS transaction statements. The legacy repair CLI uses those same statements inside its staged-attachment batch, retaining its extra original-document predicate and R2 compensation. This prevents repair from bypassing history or updating trash. Its old invalid image references can appear in a pre-repair checkpoint; restore still enforces current attachment ownership and never imports a foreign key.

A checkpoint records the state before the first write and subsequently at the exact 5-minute boundary or later. Restore always checkpoints/upserts the preceding source version. Conditional INSERT and UPDATE share owner/version/trash predicates, and D1 batch rollback covers SQL failures. `changes()` gates pruning after a successful update. Maximum count is 20 and maximum age 30 days; expired detail/restore requests are rejected even before maintenance runs. Restore increments the active version and preserves other map metadata. Attachments remain for the lifetime of the map, including references only in checkpoints; purge cascades history and deletes R2 objects.

History preview renders snapshot content and images without a store mutation. Restore pauses/settles autosave, asks Save first / Save as new map / Discard edits / Cancel when dirty, then adopts the exact returned document/version and clears undo/redo via `replaceDoc`. Cache updates never stamp a stale cached document with a newer metadata-only response version. Forced thumbnail requests bypass throttling and queue behind older uploads, so an old upload cannot finish after the replacement thumbnail.

## Rulings

1. Final fresh-context review is performed by the parent, following the explicit instruction not to delegate here. Cost if wrong: author verification alone cannot replace independent review; do not treat this handoff as the Astra gate.
2. The phase 7 invalid-legacy rename regression now supplies mandatory `baseVersion`, so it continues testing document rejection instead of failing earlier request validation. Cost if wrong: old clients that omit the now-required rename version receive 400; both current rename entry points have been updated.

## Red → green evidence

- 8.1 repository/controller tests first failed on absent modules. Initial GREEN: 11 tests; full regression 152 tests and typecheck passed.
- 8.2 tests first failed on the absent service. Actual local D1/R2 GREEN: 7 tests, then expanded to 9; first-save/boundary/restore, concurrent saves and update/rename/restore races, transaction abort, trash race, ownership, retention, purge and image snapshots all execute real D1/R2. A populated phase-six database upgrade preserves map and attachment rows; every standard harness also migrates an empty database.
- 8.3 recovery tests first failed on the absent flow module. Additional observed failures before their fixes: logout allowed late writes after clear; selected-draft deletion removed a newer source-tab revision; legacy repair omitted a checkpoint; cache helper was missing and then promoted stale documents; invalid local draft entered the editor; serialized thumbnail writer was absent; typing bypassed transient backoff; logout could not be cancelled when only another tab might hold uncommitted work. Focused tests passed after each change.
- Intermediate failures: fake timers combined with IndexedDB scheduling stalled the first combined run; timing tests now use an in-memory repository, while fake-indexeddb tests run with real scheduling. Required rename CAS initially changed the old regression's error code; adding its base restored its intended assertion. A Node/Workers URL type mismatch in migration tests was fixed with `node:url`. A temporary missing recovery import during task 8.3's RED stage failed typecheck until that module was implemented. An experimental combined DOM/Workers smoke typecheck exposed the existing password helper's incompatible BufferSource types; that experimental config was removed rather than altering unrelated predecessor code. Standard web/server/infrastructure typechecks and executable Vitest smoke are the reported gates.

## Reproducible final verification

Executed locally on 2026-11-16 (Asia/Jakarta), after the final review fixes and final test placement:

| Command | Result |
| --- | --- |
| `bun run test` | 184/184 tests, 29/29 files PASS, exit 0 |
| `bun run typecheck` | web, server and infrastructure PASS, exit 0 |
| `bun run build` | PASS, exit 0; non-fatal Vite chunk-size warning, main chunk 569.54 kB |
| `bun run smoke:recovery` | 43/43 tests, 8/8 files PASS, exit 0 |
| `bun run smoke:import` | 6/6 scenarios, 1/1 file PASS, exit 0 |
| `git diff --check` | PASS, exit 0 |

`smoke:recovery` executes production repository/controller/recovery/store and payload code. Its combined smoke uses fake-indexeddb with actual local Miniflare D1/R2 application handlers: two independent tab controllers, committed local draft then online reload, offline failure/reconnect, stale-tab conflict, expired session with no online-triggered retry, checkpoint-only image restoration, undo reset, logout fence and account isolation. Included focused tests cover local quota errors, timing, permanent errors, late acknowledgement/disposal, dirty history decisions, read-only preview, cache ordering and thumbnail serialization. Quota coverage includes a forced QuotaExceededError inside the fake IndexedDB object-store write, verifying transaction abortion leaves no committed draft, as well as controller status under a failed repository write. Local D1/R2 race/failure wrappers inject events around real bindings, rather than replacing SQL/storage with hand-written mocks.

## Limits and handoff

- No browser was driven and no `preview_*` tools were used. Browser layout, keyboard/focus interaction, real browser IndexedDB quota/reload behavior, cross-tab BroadcastChannel delivery and mobile interactions remain unexecuted browser checks. The runnable harness smoke is explicitly distinct from browser/live/production testing.
- Local workerd uses compatibility date `2026-08-01`, supported by the installed runtime, as in phase 7. No production dataset backup, migration, audit, deployment or production compatibility-date check ran.
- Recovery covers locally acknowledged drafts; recent edits before acknowledgement can be lost. Browser storage is not a backup. Offline cold start and offline binary image caching remain outside scope.
- All 2 Important and 1 Minor findings supplied by the independent phase 8 review are addressed; none of those findings is deferred. The phase 7 image-stripping/import-size Minor remains unchanged. Parent will independently verify this fix pass; no additional reviewer was launched.

Keep this branch/worktree for parent review; no integration action is authorized or needed here.

## Focused implementation commits

- `44948d391d628d81da07b4d3462fc919af6915da` — ordered drafts and recoverable single-flight autosave.
- `141d61feaf92bda05cf32f0d8be5d947d899fac1` — transactional D1 checkpoint/restore service and migration.
- `a30f2fcdf55878f149b9aceebb7f1c8e82641cd6` — complete recovery/history/logout/rename UI integration, race regressions and runnable smoke.
- This report and the additional IndexedDB transaction-abort regression are committed in the final verification commit.

## Independent review and final fix pass

Review: independent Astra high, base `679429ab5644840f8b01a8ddfe2c7eb88727f880` through reviewed HEAD `2fe4c421c294d25c1c58ea19f5dc4382ccd5f554`; **0 Critical, 2 Important, 1 Minor**. Parent inspected and agreed with both Important findings and explicitly authorized resolving the Minor in the same pass. No new design approval or delegated review was needed.

1. **Important — stale keep-copy after quota failure: fixed** in `6a90f3b`. History restore now obtains the current in-memory document through a required `getDoc` adapter wired to the editor store, instead of treating a previous IndexedDB row as the latest edit. A failed copy rejects before restore, replacement, draft removal or undo reset. The regression commits an older document through the real repository backed by fake-indexeddb, then fails repository writes with `QuotaExceededError` while the store holds `LATEST UNSAVED` and changed Unicode topic content. Both successful-copy and rejected-copy cases assert exact latest document preservation; rejected copy additionally retains dirty state, undo history and the older committed draft and makes no restore call.
2. **Important — stuck validation save flight: fixed** in `c68b255`. A promise microtask assigns `flight` before executing validation and its cleanup. Locally invalid documents now release the flight even when no server request starts. The regression sends a duplicate-topic-ID document, confirms local validation rejection and zero remote calls, corrects the document, invokes the same overwrite path as explicit Retry save, verifies exactly one successful save with the corrected document/base, then successfully pauses, settles and resets the base. Existing single-flight, newer-revision acknowledgement, permanent-error blocking and late-disposal callback regressions remain green.
3. **Minor — absent thumbnail after throttled saves: fixed** in `3d403ce`. Ordinary autosave/rename revisions retain the previous thumbnail key. Restore still clears the key and the existing forced writer still bypasses throttling and queues behind old uploads. The combined harness regression performs two real D1 saves within the throttle interval, uses the production thumbnail writer with real local R2/D1 writes, advances the clock through inactivity without another request and verifies the previous thumbnail remains readable. It then restores a checkpoint, verifies invalidation, forces replacement and verifies its content. Ordinary thumbnails may display the previous save until the next permitted upload; this is the explicitly selected retention remedy, not a promise of trailing uploads.

Exact red → green evidence:

| Command / regression | RED before production fix | GREEN after fix |
| --- | --- | --- |
| `bun run test -- tests/web/recovery.test.ts tests/web/autosave.test.ts` | 3 failed, 20 passed: both quota/copy variants copied `older persisted` instead of the exact latest document; corrected validation retry made zero remote saves | 23/23 passed, 2/2 files, exit 0 |
| `bun run test -- tests/server/versions.test.ts` (initial thumbnail regression placement) | 1 failed, 9 passed: after two saves/inactivity thumbnail GET returned 404 instead of 200 | `bun run test -- tests/server/versions.test.ts tests/web/thumbnail.test.ts`: 11/11 passed, 2/2 files, exit 0 |
| Final combined regression placement in `tests/smoke/recovery-smoke.test.ts` | Same production writer/D1/R2 scenario as above | Included in final 184/184 suite and 43/43 recovery smoke, exit 0 |

An intermediate typecheck failed because the initial server-test placement imported the client thumbnail module and pulled DOM APIs into the server-only TypeScript program. The combined regression was moved into the existing mixed client/Worker smoke harness, which is executed by Vitest and excluded from the separate DOM/Workers typecheck programs. No compiler settings or predecessor code were changed to hide that failure. The final standard web/server/infrastructure typechecks all pass. The initial clean baseline was 180/180 before adding these four regression cases.

Final verification is the table above: full tests 184/184, recovery smoke 43/43, import smoke 6/6, typecheck/build/diff check exit 0. Build retains the non-fatal main-chunk warning. Schema 1, UTF-8 validation/limits, ownership and English UI remain intact. No browser, preview tools, live services, production migration, push, deployment, merge or predecessor-worktree edits were used. This fix pass adds no remaining or deferred phase 8 review finding; parent independent verification remains the handoff gate.
