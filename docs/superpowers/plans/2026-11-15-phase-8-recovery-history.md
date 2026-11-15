# Phase 8 — Recovery and History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Execution method has not been selected.

**Goal:** Memulihkan draft lokal dan mengembalikan checkpoint server tanpa kehilangan edit baru atau melewati kontrol versi.
**Architecture:** Pisahkan mesin autosave dari hook React, simpan draft IndexedDB per akun/map/tab, dan sentralisasi document writes melalui layanan CAS dengan checkpoint D1 atomik.
**Tech Stack:** TypeScript, IndexedDB, Zustand, Hono/D1, Vitest fake timers, fake-indexeddb sebagai dev dependency; harness Worker fase 7.
**Spec:** [Desain fase 7–10](../specs/2026-11-15-phases-7-10-design.md), bagian batasan bersama dan fase 8. Prasyarat: fase 7 lulus.

## Global Constraints

- Dokumen v1, validasi shared, **900_000 byte UTF-8**. Autosave **800 ms / 5000 ms**; persist lokal debounce **250 ms**.
- Draft key `{userId,mapId,tabId}`, revision monotonik per draft; acknowledgement hanya membersihkan revisi terkirim.
- Checkpoint sebelum perubahan pertama, lalu interval **5 menit**; restore selalu checkpoint. Maksimum **20 snapshot / 30 hari** per map.
- Retry **1/2/4/8/16/30 detik**; berhenti pada **400/401/403/404/409/413**. Tidak ada auto-merge, PWA, atau cache binary offline.
- Akun lain tidak melihat draft; logout eksplisit dengan perubahan belum sync memerlukan konfirmasi sebelum cleanup.

## Review Focus

- Respons save lama datang setelah edit baru → revision acknowledgement tidak menghapus draft terbaru (Task 8.1).
- Dua tab, storage quota, browser reload, pergantian akun → draft terisolasi dan error lokal jujur (Task 8.1–8.3).
- Update/rename/restore balapan atau terjadi saat map masuk trash → CAS + checkpoint atomik tanpa phantom version (Task 8.2).
- Restore versi lama dengan gambar → aset tetap tersedia, title/version/cache konsisten (Task 8.2–8.3).
- Retry/401/conflict dan dialog recovery → tidak ada silent overwrite atau retry tanpa batas untuk error permanen (Task 8.1–8.3).

## Peta file

- `persist/draftRepository.ts`: IndexedDB adapter; `persist/saveController.ts`: state machine testable tanpa DOM.
- `server/lib/mapVersions.ts`: semua mutasi Doc + checkpoint; `server/routes/versions.ts`: list/detail/restore.
- `recovery/RecoveryDialog.tsx`, `panels/HistoryPanel.tsx`: keputusan pengguna dan preview read-only.
- Perubahan hook autosave, EditorPage/header, logout, API/cache, maintenance, dan migrasi dibuat pada task pemiliknya.

## Task 8.1 — Draft repository dan mesin autosave yang dapat diuji

**Files:** Create `src/features/editor/persist/draftRepository.ts`, `src/features/editor/persist/saveController.ts`, `tests/web/draftRepository.test.ts`, `tests/web/autosave.test.ts`; modify `src/features/editor/persist/autosave.ts`, `package.json`, `bun.lock`.

**Interfaces:**
- `DraftKey = {userId:string; mapId:string; tabId:string}`; `LocalDraft = DraftKey & {revision:number; baseVersion:number; doc:Doc; updatedAt:number}`.
- `DraftRepository`: `put(draft): Promise<void>`, `list(userId,mapId): Promise<LocalDraft[]>`, `acknowledge(key,sentRevision,newBaseVersion): Promise<void>`, `remove(key): Promise<void>`, `clearUser(userId): Promise<void>`.
- `acknowledge` menghapus hanya revision yang sama; revision lebih baru dipertahankan dan baseVersion diperbarui ke versi server yang baru di-ack dalam satu transaksi.
- `createSaveController(deps: {repository:DraftRepository; key:DraftKey; initialVersion:number; save:(doc:Doc,baseVersion:number)=>Promise<{version:number}>; onState:(s:SaveStatus)=>void}): SaveController`.
- `SaveController`: `changed(doc:Doc):void`, `flush():Promise<void>`, `retry():void`, `pause():void`, `settle():Promise<void>`, `resume():void`, `resetBase(doc:Doc,version:number):void`, `overwrite(doc:Doc,expectedVersion:number):Promise<void>`, `dispose():Promise<void>`. `settle` menunggu request berjalan selesai; `resetBase` hanya saat paused dan settled, tidak menjadwalkan save; `overwrite` memakai CAS dan tetap dapat kembali 409. `SaveStatus = {remote:"idle"|"saving"|"saved"|"retrying"|"error"|"conflict"; local:"pending"|"saved"|"error"; version:number; conflictVersion:number|null}`.

- [ ] Tulis tes fake-indexeddb dan fake timers. Kasus inti setelah save revision 1 pending lalu revision 2 muncul:
  ```ts
  expect((await repository.list(userId, mapId))[0].revision).toBe(2);
  expect((await repository.list(userId, mapId))[0].baseVersion).toBe(2);
  expect(save).toHaveBeenCalledTimes(1); // before second scheduled save
  ```
  Uji debounce/max wait, dua tab, ordering transaksi, offline/reconnect, 401/409/413, quota error, dispose dan respons terlambat.
- [ ] Jalankan `bun run test -- tests/web/draftRepository.test.ts tests/web/autosave.test.ts`; harapkan FAIL.
- [ ] Implementasi repositori terurut dan controller single-flight; hanya transient network/5xx retry. Error storage tidak diberi label “saved locally”; remote save masih boleh berjalan. Dispose menghentikan timer/subscription, mempertahankan draft, dan mengabaikan state callback terlambat.
- [ ] Adaptasi hook autosave ke controller; pertahankan event visibility/pagehide sebagai best effort, bukan satu-satunya jaminan persist. Recovery memakai baseVersion draft, bukan menggantinya dengan versi server tanpa keputusan pengguna.
- [ ] Jalankan tes dan typecheck; harapkan PASS. Commit `feat: persist local drafts and make autosave recoverable`.

## Task 8.2 — Checkpoint D1 dan restore bertransaksi

**Files:** Create `migrations/0002_map_versions.sql`, `server/lib/mapVersions.ts`, `server/routes/versions.ts`, `tests/server/versions.test.ts`; modify `server/routes/maps.ts`, `server/index.ts`, `server/lib/maintenance.ts`, `server/lib/validate.ts`.

**Interfaces:**
- Tabel `map_versions(id,map_id,source_version,title,doc,created_at,reason)`; FK map cascade, UNIQUE `(map_id,source_version)`, index `(map_id,created_at DESC,id)`; reason `autosave|rename|restore`.
- `saveMapRevision(env:AppEnv, input:{ownerId:string; mapId:string; baseVersion:number; doc:Doc; starred?:boolean; reason:"autosave"|"rename"|"restore"; now:number}): Promise<{version:number; updatedAt:number; title:string}>`; 409 jika CAS gagal, 404 map trash/bukan owner.
- `GET /api/maps/:id/versions` → `{versions: VersionSummary[]}` maksimal 20; `VersionSummary={id:string;sourceVersion:number;title:string;createdAt:number;reason:string}`.
- `GET /api/maps/:id/versions/:versionId` → `{version:VersionSummary & {doc:Doc}}`.
- `POST /api/maps/:id/versions/:versionId/restore` body `{baseVersion:number}` → `{map:ApiMap}` dengan version meningkat.

- [ ] Tulis integration tests terhadap D1 harness: save pertama snapshots old version; save <5 menit tidak membuat snapshot baru; batas tepat 5 menit membuat checkpoint; rename juga tercatat; restore force-checkpoint, versi meningkat, 409 tidak menulis snapshot. Assertions:
  ```ts
  expect(restored.map.version).toBe(currentVersion + 1);
  expect(restored.map.doc).toEqual(checkpoint.doc);
  expect(await snapshotCountAfterConflict()).toBe(countBeforeConflict);
  ```
  Uji dua request bersamaan, trash race, owner lain, purge cascade, retain20/30hari, dan gambar hanya ada di checkpoint.
- [ ] Jalankan `bun run test -- tests/server/versions.test.ts`; harapkan FAIL.
- [ ] Tambah migrasi dan layanan batch D1 atomik: conditional insert/upsert checkpoint memeriksa owner/version/trash, lalu conditional UPDATE dengan predicate yang sama. Semua `doc` dan rename writes melewati layanan ini; wajib baseVersion untuk keduanya. Star-only tetap di luar versi dokumen; PATCH yang menggabungkan Doc dan starred meneruskan optional starred ke layanan, hanya mengubahnya jika diminta. Metadata lain tidak tertimpa. Baca hasil `meta.changes` untuk menentukan 409 dan rollback on SQL error.
- [ ] Implementasi endpoint dengan validator fase 7; restore mempertahankan metadata map dan memeriksa attachment. Pruning 20 dilakukan setelah checkpoint dalam transaksi; maintenance menghapus checkpoint >30 hari. Jangan GC attachment yang masih milik map aktif hanya karena hilang dari Doc terbaru.
- [ ] Jalankan migration pada DB kosong dan fixture fase 6, tes, typecheck; harapkan PASS. Commit `feat: add transactional map checkpoints and restore`.

## Task 8.3 — Recovery, history UI, dan koordinasi seluruh penulis

**Files:** Create `src/features/editor/recovery/RecoveryDialog.tsx`, `src/features/editor/recovery/recoveryFlow.ts`, `src/features/editor/panels/HistoryPanel.tsx`, `tests/web/recovery.test.ts`; modify `src/features/editor/EditorPage.tsx`, `src/features/editor/header/EditorHeader.tsx`, `src/features/editor/persist/autosave.ts`, `src/features/workspace/WorkspacePage.tsx`, `src/features/workspace/Sidebar.tsx`, `src/lib/api.ts`, `src/lib/queries.ts`, `README.md`.

**Interfaces:** `api.maps.versions(id)`, `api.maps.version(id,versionId)`, `api.maps.restoreVersion(id,versionId,{baseVersion})` mengikuti Task 8.2. `resolveRecovery(action:"restore-local"|"save-copy"|"discard", draft:LocalDraft, server:MapDetail): Promise<void>` melalui controller/adapter, tidak mengubah version secara diam-diam.

- [ ] Tulis tes recovery: startup autosave paused sampai pilihan; draft lama menghasilkan konflik; keep-copy memakai import fase 7 dan mengingatkan penghapusan gambar; discard menghapus hanya draft terpilih. Uji history preview tidak memutasi store, restore saat dirty meminta save/keep-copy/discard, dan stale restore 409 mempertahankan dokumen.
- [ ] Jalankan `bun run test -- tests/web/recovery.test.ts`; harapkan FAIL.
- [ ] Implementasi dialog draft (termasuk draft tab sebelumnya), status local/remote, riwayat metadata dan preview. Restore pause/settle in-flight autosave dahulu; sesudah sukses replaceDoc dari respons, reset controller version, invalidasi detail/list, dan regenerasi thumbnail. Jangan mempertahankan undo stack yang mengacu ke versi sebelum restore.
- [ ] Update rename workspace/editor agar mengirim baseVersion; editor rename harus melalui state/controller yang sama supaya save lama tidak mengembalikan judul. Logout dengan dirty draft menawarkan cancel atau logout-and-discard; setelah konfirmasi hentikan penulis, clearUser, lalu navigasi. Login akun lain tidak memunculkan recovery milik akun sebelumnya.
- [ ] Jalankan `bun run test`, `bun run typecheck`, `bun run build`; harapkan exit 0.
- [ ] Smoke dua tab: edit bersamaan, offline lalu edit/reconnect, reload setelah local acknowledgement, expired session, checkpoint/restore dengan gambar, logout/login akun berbeda. Uji error/quota IndexedDB di harness; jangan mengklaim offline cold start didukung.
- [ ] Dokumentasikan checkpoint sampling/retensi dan batas recovery; commit `feat: add draft recovery and version history UI`.

## Definition of done

Draft yang telah di-ack IndexedDB pulih setelah reload online; konflik tidak membuang edit; checkpoint/restore atomik dan terotorisasi; race tests lulus. Tabel baru telah diuji upgrade. Histori bukan backup penuh atau janji menyimpan setiap versi.
