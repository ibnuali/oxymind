# Phase 10 — AI Mind Mapping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Execution method: inline executing-plans, Sol 6.1 medium; parent manages the single final independent review.

**Goal:** Membuat map dan mengembangkan cabang dari prompt melalui proposal yang ditinjau pengguna dan dapat di-undo.
**Architecture:** Hono memanggil satu adapter Workers AI dan mengembalikan struktur tervalidasi. Pembuatan map dan penerapan cabang tetap memakai jalur editor/persistence fase 7–8; inference tidak pernah menulis map langsung.
**Tech Stack:** Workers AI binding via Alchemy terpasang, TypeScript/Zod, Hono/D1, React/Zustand, Vitest mocked provider.
**Spec:** [Desain fase 7–10](../specs/2026-11-15-phases-7-10-design.md), bagian batasan bersama dan fase 10. Prasyarat rilis: validator fase 7 dan recovery/history fase 8, integrasi workspace fase 9.

## Global Constraints

- `AI_ENABLED=false` default; `AI_MODEL` wajib saat aktif. Model dan aktivasi live belum disetujui/dikonfigurasi.
- Prompt **1–4000 karakter**; text output **1–500 karakter**, title **1–200 karakter**; maksimal **100 topic baru**, depth **8**.
- Konteks expand hanya text/children subtree, maksimal **20_000 byte UTF-8**; tidak ada note/link/gambar/workspace lain.
- Timeout **30 detik**, tanpa automatic inference retry; lease request aktif **60 detik**.
- Quota **20 percobaan/user/hari UTC**, **200 percobaan global/hari UTC**, satu aktif/user. Attempt gagal tetap dihitung.
- Hasil proposal tidak menulis data; Apply eksplisit dan satu undo. Dokumen akhir tetap batas fase 7.

## Review Focus

- Model menghasilkan JSON salah, struktur terlalu besar, ID/URL/image field, atau instruksi dalam konteks → strict output validation, tidak ada tools (Task 10.1).
- Dua request serentak melewati quota atau double-click menghabiskan jatah → atomic reservation + pending UI (Task 10.2–10.3).
- Timeout/cancel dan respons terlambat → release lease yang cocok saja, tidak apply hasil lama (Task 10.2–10.3).
- Topic berubah/hilang atau user berganti map selama inference → fingerprint guard; cabang lain tetap dipertahankan (Task 10.3).
- Provider belum dikonfigurasi/bermasalah → error terkendali, tidak ada secret/prompt leak, fitur editor lain tetap bekerja (Task 10.2–10.3).

## Peta file

- `shared/ai.ts`: DTO request/proposal dan batas; `server/lib/ai/provider.ts`: port, `workersAi.ts`: adapter, `proposal.ts`: validasi/normalisasi.
- `server/lib/ai/usage.ts`, `server/routes/ai.ts`: reservation/lease dan endpoint; migrasi `0004_ai_usage.sql`.
- `src/features/ai/AiPage.tsx`, `AiPreview.tsx`, `src/features/editor/panels/AiPanel.tsx`, `ai/applyProposal.ts`: UI dan guard penerapan.

## Task 10.1 — Kontrak proposal dan adapter provider

**Files:** Create `shared/ai.ts`, `server/lib/ai/provider.ts`, `server/lib/ai/workersAi.ts`, `server/lib/ai/proposal.ts`, `tests/server/ai-proposal.test.ts`, `tests/server/ai-provider.test.ts`, `tests/fixtures/ai.ts`.

**Interfaces:**
- `AiTopic={text:string;children:AiTopic[]}`; `AiRequest={mode:"generate";prompt:string} | {mode:"expand";prompt:string;mapId:string;sheetId:string;topicId:string;context:AiTopic}`.
- `AiProposal={mode:"generate";title:string;root:AiTopic} | {mode:"expand";children:AiTopic[]}`; expand wajib setidaknya satu anak. Semua field lain ditolak.
- `AiProvider.generate(input:AiRequest,signal:AbortSignal):Promise<unknown>`; output provider dianggap untrusted.
- `parseAiProposal(raw:unknown,mode:AiRequest["mode"]):AiProposal` throws `INVALID_AI_OUTPUT`; normalisasi provider envelope hanya di adapter, bukan tolerant repair JSON generik.
- `proposalToDoc(proposal:Extract<AiProposal,{mode:"generate"}>,makeId:(kind:string)=>string):Doc` di `shared/ai.ts` memberi theme/layout default dari `createDoc` dan validator fase 7; dapat dipakai server maupun browser.

- [x] Tulis tes output valid Bahasa Indonesia/Inggris, malformed JSON, extra fields, 101 nodes, depth9, empty children expand, missing text, huge response, refusal/truncated output. Assertions:
  ```ts
  expect(() => parseAiProposal(withImageKey, "generate")).toThrow();
  expect(validateDoc(proposalToDoc(validProposal, makeId)).ok).toBe(true);
  expect(() => parseAiProposal(nodes101, "expand")).toThrow();
  ```
  Uji serialization context tidak mengandung note/link/image dan tidak menggunakan isi prompt sebagai system instructions.
- [x] Jalankan `bun run test -- tests/server/ai-proposal.test.ts tests/server/ai-provider.test.ts`; harapkan FAIL.
- [x] Implementasi adapter `env.AI.run()` dengan non-streaming structured output dan output-token cap yang cocok dengan model yang dipilih. Batasi decoding output **100_000 byte** sebelum parse; output hanya subtree plain text. AbortSignal menghentikan penantian dan mengabaikan late response jika binding tidak mendukung cancellation upstream.
- [x] Buat konfigurasi model typed/allowlisted berdasarkan model yang telah diverifikasi saat implementasi; periksa docs resmi JSON mode dan SDK lokal, jangan menyalin contoh model sebagai keputusan produksi. Local/unit test memakai fake provider, tidak memanggil inference berbayar.
- [x] Jalankan tes dan typecheck; harapkan PASS. Commit `feat: define validated AI map proposals`.

## Task 10.2 — Endpoint AI, quota atomik, dan konfigurasi

**Files:** Create `migrations/0004_ai_usage.sql`, `server/lib/ai/usage.ts`, `server/routes/ai.ts`, `tests/server/ai-routes.test.ts`, `tests/server/ai-usage.test.ts`; modify `server/index.ts`, `server/env.ts`, `server/lib/http.ts`, `server/lib/maintenance.ts`, `alchemy.run.ts`, `.env.example`.

**Interfaces:**
- `GET /api/ai/status` (authenticated) → `{enabled:boolean;remainingToday:number}`; enabled false jika konfigurasi belum lengkap.
- `POST /api/ai/proposals` body `AiRequest` → `{requestId:string;proposal:AiProposal;remainingToday:number}`; POST tidak menyimpan doc.
- Errors: 400 input; 401 auth; 404 map inaccessible; 413 context terlalu besar; 429 quota/in-flight; 502 provider/invalid output; 503 disabled; 504 timeout. Tambahkan 502/503/504 ke `ApiStatus`.
- Tabel `ai_usage(scope,day_utc,attempts)` PK `(scope,day_utc)`, scope `global` atau `user:<id>`; `ai_leases(user_id PRIMARY KEY,request_id,expires_at)`.
- `reserveAiAttempt(db:D1Database,userId:string,requestId:string,now:number):Promise<{remainingToday:number}>`; `releaseAiAttempt(db,userId,requestId):Promise<void>` hanya melepas lease request yang cocok, tidak mengurangi usage.
- `AppEnv`: `AI?:Ai`, `AI_ENABLED?:string`, `AI_MODEL?:string`; infrastructure hanya mengikat `Cloudflare.Workers.AI()` untuk stage AI yang dikonfigurasi. Tidak ada token provider di bundle frontend.

- [x] Tulis failing integration tests untuk unauthorized/disabled sebelum reservation, map owner mismatch, invalid context, batas UTC, ke20/21 user dan ke200/201 global, concurrent reservation, lease expiry/late release, timeout/provider malformed. Uji response/log tidak mengandung prompt atau raw provider body.
- [x] Jalankan `bun run test -- tests/server/ai-routes.test.ts tests/server/ai-usage.test.ts`; harapkan FAIL.
- [x] Implementasi validasi request dan ownership sebelum reserve; expand memeriksa map/sheet/topic masih ada di server, menerima subtree lokal plain text sebagai konteks tak tepercaya (boleh belum tersimpan), tidak mengambil data tambahan. Callback provider dipisahkan sehingga tes dapat menginjeksi stub.
- [x] Implementasi reservasi dalam satu transaksi D1: semua batas dan lease dievaluasi sebelum counter user/global bertambah. Pakai request_id lease sebagai guard seluruh increment; jangan independent read-then-increment. Race satu slot tersisa harus menghasilkan tepat satu keberhasilan. Daily cleanup counter >30 hari dan expired lease.
- [x] Implementasi deadline30s dan finally release, tanpa retry inference otomatis. Jika timeout, job provider mungkin masih berjalan; abaikan hasil. Client cancel tidak mengembalikan quota. Log metadata saja; quota bukan batas rupiah/dolar.
- [x] Konfigurasikan stage lokal off/default, test mock aktif, produksi off sampai model/account diputuskan. Verifikasi `alchemy.run.ts` memakai API binding SDK terpasang; tidak upgrade versi beta untuk fitur ini.
- [x] Jalankan seluruh tes server, typecheck, build; harapkan PASS. Commit `feat: expose quota-limited AI proposals`.

## Task 10.3 — Generate/expand UI dan gate rilis live

**Files:** Create `src/features/ai/AiPage.tsx`, `src/features/ai/AiPreview.tsx`, `src/features/editor/panels/AiPanel.tsx`, `src/features/editor/ai/applyProposal.ts`, `tests/web/ai.test.ts`; modify `src/App.tsx`, `src/features/workspace/WorkspacePage.tsx`, `src/features/editor/EditorPage.tsx`, `src/features/editor/header/EditorHeader.tsx`, `src/lib/api.ts`, `src/lib/queries.ts`, `README.md`.

**Interfaces:** `api.ai.status()` dan `api.ai.propose(input:AiRequest,signal?:AbortSignal)` sesuai Task 10.2.
- `ExpansionTarget={mapId:string;sheetId:string;topicId:string;fingerprint:string}`; fingerprint deterministik dari text+children subtree saat request (termasuk identitas/struktur untuk mendeteksi perubahan), disimpan lokal, tidak dikirim ke provider.
- `applyExpansion(store:EditorStoreApi,target:ExpansionTarget,proposal:Extract<AiProposal,{mode:"expand"}>): {ok:true}|{ok:false;reason:"STALE_TARGET"|"INVALID_DOCUMENT"}`; buat ID baru dan validasi kandidat sebelum satu `store.apply()`.

- [x] Tulis tests: preview tidak memutasi doc; cancel tidak membuat map; create memakai import API hanya setelah konfirmasi; expand menambah anak lama, satu undo mengembalikan doc persis; stale/deleted target ditolak, perubahan cabang lain dipertahankan, limit5000/depth64/byte tidak diterobos. Assertions:
  ```ts
  expect(store.getState().doc).toEqual(beforePreview);
  expect(applyExpansion(store, staleTarget, proposal)).toEqual({ok:false,reason:"STALE_TARGET"});
  store.getState().undo();
  expect(store.getState().doc).toEqual(beforeApply);
  ```
  Uji dua submit, cancel response race, berpindah map/sheet, 429 dan disabled/error states.
- [x] Jalankan `bun run test -- tests/web/ai.test.ts`; harapkan FAIL.
- [x] Ganti placeholder `/ai` dengan prompt + Generate + preview + Create map. Pembuatan map memakai `proposalToDoc` dari `shared/ai.ts`; endpoint import fase 7 menetapkan identitas final. Cache list memakai pola fase 9.
- [x] Tambahkan panel expand: selected topic context summary, prompt, preview plain text, Apply/Cancel. Capture request identity + target fingerprint, abort/ignore saat unmount/target context berganti; apply harus menolak jika active map/sheet berbeda. Satu transaksi store masuk autosave/recovery/history normal. Jangan render raw HTML dari output.
- [ ] Jalankan `bun run test`, `bun run typecheck`, `bun run build`; harapkan exit 0. Smoke dengan fake provider: generate/create/reload/share/export, expand/undo/reload, offline/429/timeout, keyboard/mobile.
- [ ] Sebelum live: pilih dan catat model AI yang mendukung kontrak dan output token cap, evaluasi minimal 10 prompt Indonesia + 10 Inggris untuk struktur relevan/valid; satu malformed/failure tidak boleh mengubah map. Verifikasi quota, log privacy, account configuration, dan restore checkpoint. Catat model, tanggal, latency, valid-output rate serta hasil quality review; jangan menyatakan fase live selesai hanya karena mock lulus.
- [x] Dokumentasikan batas, konfigurasi, usage, dan cara mematikan `AI_ENABLED`; commit `feat: preview and apply AI mind map suggestions`.

## Definition of done

Generate/expand berjalan melalui proposal tervalidasi dan konfirmasi pengguna, dapat dipulihkan/undo, quota race-safe, dan seluruh gate lulus. Kode dapat digabung dalam keadaan AI off; aktivasi live merupakan gate terpisah yang menunggu model/config dan smoke aktual. Planning ini tidak melakukan deploy atau live inference.

Implementation evidence: [Phase10 report](../reports/2026-11-15-phase-10-implementation.md). All local gates passed; the mixed smoke checkbox remains open for actual browser/mobile/keyboard validation. Live-release and parent independent review gates remain pending. No live/paid inference or production enablement.
