# Phase 9 — Workspace Organization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Execution method has not been selected.

**Goal:** Mengelola banyak map melalui folder, tag, pagination, dan operasi bulk yang aman.
**Architecture:** Metadata organisasi disimpan di D1 terpisah dari Doc. Query list memakai keyset pagination; operasi bulk dijalankan atomik dan dibatasi pemilik.
**Tech Stack:** Hono/D1, React/TanStack Query, Zod, Vitest, Worker test harness fase 7.
**Spec:** [Desain fase 7–10](../specs/2026-11-15-phases-7-10-design.md), bagian batasan bersama dan fase 9. Urutan rilis setelah fase 8.

## Global Constraints

- Folder satu tingkat, satu folder opsional per map; maksimum **10 tag per map**.
- Nama folder/tag **1–60 karakter**, trim + normalisasi NFKC/lowercase untuk uniqueness per owner.
- Halaman default **50**, maksimum **100**; bulk maksimum **50 ID unik**.
- Metadata organisasi tidak menaikkan versi Doc; otorisasi owner berlaku di semua query dan mutation.
- Hapus folder/tag tidak menghapus map; tidak ada bulk purge, team workspace, atau full-text topic search.

## Review Focus

- Nilai sort sama, perubahan antar halaman, cursor beda filter → deterministik, deduplikasi, mismatch 400 (Task 9.2).
- Folder/tag/map beda pemilik → tidak bisa terhubung atau terungkap (Task 9.1–9.2).
- Nama Unicode duplikat dan `%`/`_` dalam pencarian → normalisasi eksplisit, search literal (Task 9.1–9.2).
- Bulk sebagian invalid, tag melebihi batas, autosave setelah trash → transaksi seluruhnya gagal atau guard menolak (Task 9.2).
- Cache list masih memakai array lama atau selection bertahan setelah filter berubah → adaptasi semua consumer, selection reset (Task 9.3).

## Peta file

- `shared/workspace.ts`: DTO metadata dan query; `server/lib/workspace.ts`: ownership dan transaksi metadata.
- `server/lib/mapListing.ts`: query projection, sort/cursor; `server/routes/folders.ts`, `tags.ts`: CRUD metadata.
- `src/features/workspace/OrganizationDialog.tsx`, `BulkActionBar.tsx`, `workspaceSelection.ts`: UI/controller yang reuse modal/sidebar.
- Migrasi `0003_workspace_organization.sql` tidak mengubah Doc atau versi dokumen.

## Task 9.1 — Metadata folder/tag dan lifecycle

**Files:** Create `migrations/0003_workspace_organization.sql`, `shared/workspace.ts`, `server/lib/workspace.ts`, `server/routes/folders.ts`, `server/routes/tags.ts`, `tests/server/workspace-metadata.test.ts`; modify `server/index.ts`, `server/lib/maps.ts`, `server/routes/maps.ts`.

**Interfaces:**
- `Folder={id:string;name:string}`, `Tag={id:string;name:string}`; `MapSummary` menambah `folderId:string|null`, `tags:Tag[]`.
- Tabel `folders(id,owner_id,name,normalized_name,created_at)` dan `tags(...)`, UNIQUE `(owner_id,normalized_name)`; kolom maps `folder_id` nullable FK `ON DELETE SET NULL`; `map_tags(map_id,tag_id)` PK gabungan dengan kedua FK cascade. Tambahkan index list `(owner_id,folder_id,trashed_at)` dan reverse tag map lookup.
- `GET/POST /api/folders`, `PATCH/DELETE /api/folders/:id`; bentuk sama untuk tags. POST/PATCH `{name:string}`; GET `{folders:Folder[]}` / `{tags:Tag[]}`; create 201, rename 200, delete 204; nama duplikat 409.
- `normalizeOrganizationName(name:string): {name:string; normalizedName:string}`; display name trim/NFKC, normalizedName lowercase. Cross-owner reference selalu ditolak server walaupun FK valid.

- [ ] Tulis failing integration tests: CRUD/owner isolation, nama kosong/lebih60, nama Unicode ekuivalen, delete folder menjadi null, delete tag melepas junction, metadata map legacy default null/[], purge cascade.
- [ ] Jalankan `bun run test -- tests/server/workspace-metadata.test.ts`; harapkan FAIL.
- [ ] Implementasi migrasi dan CRUD. Projection detail/list mengembalikan tag tanpa query N+1; perubahan metadata tidak menyentuh `maps.version` atau JSON Doc. Duplicate map mewarisi folder/tag sumber dalam owner yang sama; import/AI-new default tanpa folder/tag.
- [ ] Jalankan tes + typecheck; uji migrasi DB kosong dan upgrade fase 8. Harapkan PASS.
- [ ] Commit `feat: organize maps with folders and tags`.

## Task 9.2 — Pagination, filter gabungan, dan bulk atomik

**Files:** Create `server/lib/mapListing.ts`, `tests/server/map-listing.test.ts`, `tests/server/map-bulk.test.ts`; modify `server/routes/maps.ts`, `server/lib/workspace.ts`, `shared/workspace.ts`, `server/lib/mapVersions.ts` bila guard trash belum tercakup.

**Interfaces:**
- `MapListInput={filter:MapFilter;q?:string;sort:MapSort;folderId?:string;tagIds?:string[];cursor?:string;limit?:number}`; folderId `unfiled` berarti null, omitted berarti semua.
- `MapPage={maps:MapSummary[];nextCursor:string|null}`; `GET /api/maps` memakai `folderId`, repeated `tagId`, `cursor`, `limit`, dan query existing. Tanpa query tambahan tetap halaman pertama.
- `listMaps(db:D1Database,ownerId:string,input:MapListInput): Promise<MapPage>`; cursor base64url JSON versioned dengan fingerprint query dan last sort tuple.
- Sort `recent`: `COALESCE(last_opened_at,updated_at) DESC,id DESC`; trash/recent: `trashed_at DESC,id DESC`; `created`: `created_at DESC,id DESC`; `title`: `title COLLATE NOCASE ASC,id ASC`.
- `BulkAction = {type:"move";folderId:string|null} | {type:"add-tags"|"remove-tags";tagIds:string[]} | {type:"star";starred:boolean} | {type:"trash"|"restore"}`.
- `POST /api/maps/bulk` `{ids:string[];action:BulkAction}` → `{updatedIds:string[]}`. 400 malformed/limit, 404 inaccessible target tanpa informasi target mana, 409 lifecycle/tag-limit conflict.

- [ ] Tulis failing tests: 201+ map bisa diambil seluruhnya tanpa duplicate pada dataset stabil; sort ties, encoded cursor invalid/filter mismatch, filter AND tag, literal `%`/`_`, folder beda owner, projection tanpa doc. Assertions:
  ```ts
  expect(new Set(allPages.flatMap(p => p.maps.map(m => m.id))).size).toBe(205);
  expect(JSON.stringify(page)).not.toContain('"doc":');
  expect(invalidCursorResponse.status).toBe(400);
  ```
  Bulk: satu ID beda owner tidak mengubah map lain; 51 ID/duplicate ID ditolak; add-tag ke map yang sudah 10 gagal seluruh batch; restore hanya trash, tindakan lain hanya aktif.
- [ ] Jalankan `bun run test -- tests/server/map-listing.test.ts tests/server/map-bulk.test.ts`; harapkan FAIL.
- [ ] Implementasi query terparameterisasi, limit+1, cursor strict parse, escape LIKE. Metadata tag dimuat sekali per halaman. Fingerprint mencakup normalized q/filter/sort/folder/sorted tag IDs dan limit; owner selalu dari session.
- [ ] Implementasi bulk dengan precondition lengkap di transaksi yang sama dengan mutation. Jangan read-validate lalu write tanpa guard: gunakan SQL conditional statements berlandaskan target set yang valid seluruhnya, cek perubahan/hasil dan rollback pada constraint failure. Batas tag menghitung gabungan existing+requested, bukan panjang request saja. Buktikan race dengan integration test dua request.
- [ ] Pastikan CAS fase 8 memeriksa `trashed_at IS NULL` dalam UPDATE akhir, sehingga autosave yang bersaing dengan bulk trash tidak menulis ke trash. Metadata tidak menimpa doc/star/folder yang tidak diminta.
- [ ] Jalankan integration test, typecheck; harapkan PASS. Commit `feat: paginate and bulk-manage workspace maps`.

## Task 9.3 — UI organisasi dan adaptasi cache pagination

**Files:** Create `src/features/workspace/OrganizationDialog.tsx`, `src/features/workspace/BulkActionBar.tsx`, `src/features/workspace/workspaceSelection.ts`, `tests/web/workspace.test.ts`; modify `src/features/workspace/WorkspacePage.tsx`, `Sidebar.tsx`, `MapCard.tsx`, `src/lib/api.ts`, `src/lib/queries.ts`, `README.md`.

**Interfaces:** `api.maps.list(input:MapListInput):Promise<MapPage>`, `api.maps.bulk(input:{ids:string[];action:BulkAction}):Promise<{updatedIds:string[]}>`; folder/tag methods mengikuti Task 9.1.
- `useMaps` beralih ke infinite query dengan query key semua filter/sort; konsumen mengambil pages lalu deduplikasi ID.
- `WorkspaceSelection`: selected ID set maksimum50, `toggle(id):void`, `clear():void`; select-all hanya map yang sudah dimuat, tidak semua hasil server.
- Folder/tag aktif disimpan dalam URL search params workspace; ganti filter/search/sort menghapus selection dan pagination cursor.

- [ ] Tulis tes controller/cache: load more append tanpa duplikat, filter reset, 50-item cap, cancel delete folder, bulk failure tidak optimistis menghilangkan map. Query keys berbeda untuk folder/tag berbeda.
- [ ] Jalankan `bun run test -- tests/web/workspace.test.ts`; harapkan FAIL.
- [ ] Implementasi folder/tag di sidebar/filter, modal CRUD, menu pindah/tag, checkbox selection dan bulk toolbar. Empty/loading/error states dan Load more tersedia di mobile; teks count menunjukkan jumlah dimuat, bukan total database.
- [ ] Perbarui seluruh mutation hooks yang sekarang memakai `setQueriesData<MapSummary[]>`: gunakan invalidation konsisten pada infinite pages, serta invalidasi detail map target. Audit rename/star/duplicate/import/trash/restore/purge, recovery-copy, dan version restore agar tidak berasumsi array list lama.
- [ ] Jalankan `bun run test`, `bun run typecheck`, `bun run build`; harapkan exit 0.
- [ ] Smoke 205 fixture map, folder/tag/search/sort gabungan, bulk50, keyboard/mobile, delete folder tanpa kehilangan map, reload URL filter. Dua akun tidak saling melihat metadata.
- [ ] Dokumentasikan pagination dan metadata behavior; commit `feat: add workspace folders tags and bulk controls`.

## Definition of done

Seluruh map terjangkau lewat pagination; filter/bulk berotorisasi dan atomik; cache infinite query konsisten; penghapusan metadata tidak menghapus konten; migrasi dan alur lama lulus.
