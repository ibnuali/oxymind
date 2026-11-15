# Phase 7 — Import and Validation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. This is planning only; execution method has not been selected.

**Goal:** Mengimpor JSON Oxymind/outline Markdown sebagai map baru dengan validasi shared dan aset yang terisolasi per map.
**Architecture:** Parser pure menghasilkan preview; server memvalidasi ulang dan membuat identitas baru sebelum insert. Validator yang sama melindungi update dan menjadi kontrak untuk fase 8/10.
**Tech Stack:** TypeScript, Zod yang sudah terpasang, React, Hono, D1/R2, Vitest; Miniflare sebagai dev dependency untuk integration test bila belum tersedia langsung.
**Spec:** [Desain fase 7–10](../specs/2026-11-15-phases-7-10-design.md), bagian batasan bersama dan fase 7.

## Global Constraints

- `schemaVersion: 1`; batas dokumen **900_000 byte UTF-8**, body JSON **1_000_000 byte UTF-8**; ukuran tepat batas diterima.
- **5000 topic per dokumen**, **64 tingkat dengan root di tingkat 1**, **50 sheet**; jalur ekspor/perbaikan untuk data lama yang tidak sesuai.
- File impor lokal maksimal **5_000_000 byte**; hanya JSON v1 dan subset Markdown di spec.
- Impor membuat map baru; image key impor dihapus dengan peringatan; duplikasi internal menyalin binary ke map baru.
- Jangan upgrade framework atau mengubah schema SQL awal. Ikuti UI Inggris dan otorisasi pemilik yang ada.

## Review Focus

- Unicode menghasilkan byte lebih banyak daripada panjang string → batas dihitung dengan TextEncoder (Task 7.1).
- Tree terlalu dalam, ID duplikat, referensi lintas sheet → error terstruktur sebelum traversal rekursif editor (Task 7.1).
- Remap ID meninggalkan anotasi atau preview berbeda dari hasil → fixture multi-sheet dan round-trip non-image (Task 7.2–7.3).
- Gambar duplikasi hilang setelah sumber dihapus atau cron berlomba dengan copy → copy terisolasi, kompensasi, grace period (Task 7.3).
- Impor gagal/berulang, data lama tidak sesuai → tidak menimpa map aktif; UI retry tidak menggandakan request aktif dan menyediakan ekspor (Task 7.4).

## Peta file

- `shared/validation.ts`: schema field, pengecekan struktur/integritas, ukuran; `shared/import.ts`: parser dan remapping.
- `server/lib/createMapFromDoc.ts`, `server/lib/mapAssets.ts`: create tervalidasi, ownership aset, copy/cleanup.
- `server/lib/documentAudit.ts`: audit/repair CAS data lama; runner lokal terautentikasi tidak menjadi endpoint publik.
- `src/features/workspace/ImportDialog.tsx`: preview dan submit; reuse Modal dan toast.
- Modifikasi route map, validator/body parser, autosave, API/query hooks, CreateMenu, maintenance sesuai task berikut.

## Task 7.1 — Validator bersama dan batas ukuran yang konsisten

**Files:** Create `shared/validation.ts`, `tests/shared/validation.test.ts`, `tests/fixtures/documents.ts`; modify `server/lib/validate.ts`, `server/lib/http.ts`, `server/routes/maps.ts`, `src/features/editor/persist/autosave.ts`; test `tests/server/document-validation.test.ts`.

**Interfaces:**
- `DocumentIssue = {code: string; path: (string | number)[]; message: string}`.
- `validateDoc(input: unknown): {ok: true; doc: Doc} | {ok: false; issues: DocumentIssue[]}`.
- `jsonByteLength(value: unknown): number`, exported constants `MAX_DOC_BYTES`, `MAX_TOPICS`, `MAX_DEPTH`, `MAX_SHEETS`.
- Pemeriksaan awal depth/count iteratif sebelum schema rekursif; runtime cycle ditolak, bukan stack overflow.

- [ ] Tulis tes field dan graph, termasuk semua template dan fixture hasil fitur fase 4–6. Assertions inti:
  ```ts
  expect(validateDoc(validMultiSheet).ok).toBe(true);
  expect(validateDoc(duplicateTopicIds).ok).toBe(false);
  expect(validateDoc(crossSheetRelationship).ok).toBe(false);
  expect(validateDoc(depth65).ok).toBe(false);
  expect(jsonByteLength({text: "🙂"})).toBe(new TextEncoder().encode(JSON.stringify({text: "🙂"})).length);
  ```
  Tambahkan batas tepat/lebih satu untuk byte, jumlah, dan depth; summary non-sibling, URL javascript, unknown schema, negative image dimension, unknown field.
- [ ] Jalankan `bun run test -- tests/shared/validation.test.ts tests/server/document-validation.test.ts`; harapkan FAIL karena validator belum ada.
- [ ] Implementasikan interface; Zod memeriksa field Topic/Sheet/anotasi sesuai `shared/doc.ts`, dengan graph checks terpisah. Ganti `z.any()` dan pemakaian `.length` untuk ukuran di server/client; parse body membatasi pembacaan stream berdasarkan byte, tidak hanya Content-Length.
- [ ] Pasang guard schema + graph untuk PATCH; ownership image dipasang Task 7.3 setelah jalur repair siap. Error 400 `INVALID_DOCUMENT` + issues, 413 ukuran, tanpa echo seluruh dokumen. Save yang membutuhkan perbaikan menampilkan opsi ekspor.
- [ ] Jalankan tes di atas dan `bun run typecheck`; harapkan PASS tanpa perubahan kontrak Doc v1.
- [ ] Commit terfokus: `feat: validate mind map documents consistently`.

## Task 7.2 — Parser JSON/Markdown dan preview deterministik

**Files:** Create `shared/import.ts`, `tests/shared/import.test.ts`; extend `tests/fixtures/documents.ts`.

**Interfaces:**
- `ImportWarning = {code: string; message: string; line?: number}`.
- `ImportPreview = {doc: Doc; warnings: ImportWarning[]; topicCount: number; sheetCount: number}`.
- `parseImport(text: string, format: "json" | "markdown", filename: string): ImportPreview` throws typed `ImportError` with issues.
- `remapDocIds(doc: Doc, mapId: string, makeId: (kind: string) => string): Doc`; mapping topic per sheet, semua referensi di-remap.
- `stripImportedImages(doc: Doc): {doc: Doc; removedCount: number}` dipakai browser dan server.

- [ ] Tulis fixture JSON multi-sheet dengan relationship/summary/boundary/image, Markdown heading/bullet/indent campur, dan malformed JSON. Assertions:
  ```ts
  expect(parseImport(json, "json", "map.json").warnings.some(w => w.code === "IMAGES_REMOVED")).toBe(true);
  expect(remapped.sheets[0].relationships[0].fromTopicId).toBe(remapped.sheets[0].root.id);
  expect(source).toEqual(originalSource);
  expect(() => parseImport("# Root\n   - Bad", "markdown", "map.md")).toThrow();
  ```
  Tambahkan no-heading fallback, non-Latin filename, empty input, skipped syntax warning, limit setelah konversi. JSON ekspor-impor mempertahankan konten non-image modulo ID.
- [ ] Jalankan `bun run test -- tests/shared/import.test.ts`; harapkan FAIL.
- [ ] Implementasikan grammar persis spec tanpa HTML rendering atau remote fetching. Heading pertama root; heading/bullet berikutnya mengikuti stack ancestor. Normalisasi CRLF, jangan menafsirkan exported annotations sebagai graph yang dapat dipulihkan. Buang gambar sebelum validasi ownership, laporkan jumlahnya.
- [ ] Jalankan tes parser dan validator; harapkan PASS. JSON pretty-printed berukuran di bawah limit file tetapi kompak di atas limit dokumen tetap gagal.
- [ ] Commit: `feat: parse JSON and Markdown map imports`.

## Task 7.3 — Create API, isolasi aset duplikasi, dan kompatibilitas lama

**Files:** Create `server/lib/createMapFromDoc.ts`, `server/lib/mapAssets.ts`, `server/lib/documentAudit.ts`, `scripts/audit-documents.ts`, `tests/helpers/worker.ts`, `tests/server/import.test.ts`, `tests/server/map-assets.test.ts`; modify `server/routes/maps.ts`, `server/lib/validate.ts`, `server/lib/maintenance.ts`, `package.json`, `bun.lock`.

**Interfaces:**
- `POST /api/maps/import` body `{doc: Doc}`, result 201 `{map: ApiMap; warnings: ImportWarning[]}`. Route statis dipasang sebelum `/:id`.
- `createMapFromDoc(env: AppEnv, ownerId: string, input: Doc): Promise<{map: ApiMap; warnings: ImportWarning[]}>` menggunakan validator, strip images, remap IDs, insert versi 1 tanpa share token.
- `assertMapImagesOwned(db: D1Database, mapId: string, doc: Doc): Promise<void>` memeriksa distinct key terhadap attachments map ini.
- `cloneMapAssets(env: AppEnv, sourceMapId: string, targetMapId: string, doc: Doc): Promise<{doc: Doc; attachments: {id:string; key:string; mime:string; size:number}[]; stagedKeys:string[]}>`.
- Audit CLI default read-only; `--repair` eksplisit menjalankan copy untuk key sumber milik owner yang sama, CAS doc, dan compensation saat gagal. Jangan menyimpan isi doc/token di laporan.

- [ ] Siapkan harness Miniflare D1/R2 lokal + migrations + sesi dua owner dalam task ini; tulis failing integration tests untuk 201 import, 400 invalid, 413 overlimit, 401 anonymous, dan PATCH image beda map. Uji source deletion tidak merusak duplikat; simulasi kegagalan copy/DB dan cleanup staged keys.
- [ ] Jalankan `bun run test -- tests/server/import.test.ts tests/server/map-assets.test.ts`; harapkan FAIL.
- [ ] Implementasikan import route dan clone: stage R2 copy, transaksi insert map + attachments, cleanup ketika gagal. Duplicate internal memakai clone dan ID remap, bukan strip seperti impor eksternal. Grace period 24 jam untuk orphan tanpa attachment; purge eksplisit tetap segera.
- [ ] Implementasikan audit/repair dan uji stale CAS, missing asset, beda owner, legacy structural violation. Jalankan audit pada fixture legacy sebelum mengaktifkan ownership check; repair tidak boleh mengubah dokumen pengguna lain. Tampilkan laporan per ID + issue dan sediakan ekspor JSON dari UI lama jika repair tidak memungkinkan.
- [ ] Jalankan integration test, shared test, typecheck; harapkan PASS. Catat bahwa cleanup R2 bukan transaksi D1: retry idempotent dan cron menutup kegagalan kompensasi.
- [ ] Commit: `feat: import maps with isolated and validated assets`.

## Task 7.4 — UI impor dan gate rilis

**Files:** Create `src/features/workspace/ImportDialog.tsx`, `src/features/workspace/importFlow.ts`, `tests/web/importFlow.test.ts`; modify `src/features/workspace/CreateMenu.tsx`, `src/features/workspace/WorkspacePage.tsx`, `src/lib/api.ts`, `src/lib/queries.ts`, `src/features/editor/EditorPage.tsx`, `README.md`.

**Interfaces:** `api.maps.import(input: {doc: Doc}): Promise<{map: MapDetail; warnings: ImportWarning[]}>`; hook `useImportMap()` invalidasi list dan seed cache detail. Controller `prepareImport(file: File): Promise<ImportPreview>` memakai File.size sebelum membaca dan parser Task 7.2.

- [ ] Tulis `tests/web/importFlow.test.ts`: oversize gagal sebelum `file.text`, ekstensi salah ditolak, warning gambar terlihat pada state preview, failure menjaga preview, cancel tidak memanggil API, dua submit saat pending hanya satu request.
- [ ] Jalankan `bun run test -- tests/web/importFlow.test.ts`; harapkan FAIL.
- [ ] Implementasikan flow pilih file → preview/warnings → Import → navigasi ke map baru. Request timeout tidak auto-retry create; pengguna memeriksa workspace sebelum retry manual. Error per field/baris terbaca; keyboard/focus menggunakan Modal existing. Invalid legacy doc memiliki aksi Download JSON.
- [ ] Jalankan `bun run test`, `bun run typecheck`, `bun run build`; harapkan exit 0.
- [ ] Smoke lokal: ekspor JSON multi-sheet lalu impor, Markdown bertingkat, gambar warning, file salah, mobile/keyboard; semua konten non-image dan anotasi tetap terhubung. Pastikan map aktif tidak berubah saat cancel/gagal.
- [ ] Perbarui README dengan format yang didukung dan batas gambar, catat hasil gate; commit `feat: add map import preview and workflow`.

## Definition of done

Semua task/gate lulus; JSON/Markdown menghasilkan map baru yang bisa diedit, disimpan ulang, dan diekspor; server menolak data invalid; duplikasi gambar terisolasi. Audit legacy dan hasil repair tercatat sebelum enforcement produksi. Tidak deploy sebagai bagian dari tugas planning ini.
