# Oxymind — Desain fase 7–10

Tanggal: 2026-11-15. Baseline: `54cae04` (README: fase 6 selesai).
Status: cakupan empat fase disetujui pengguna; keputusan teknis di bawah adalah usulan untuk ditinjau sebelum implementasi. Dokumen ini tidak menyatakan fitur sudah dibangun.

## Tujuan dan urutan

Membuat Oxymind lebih mudah menerima data, lebih aman untuk pekerjaan panjang, lebih teratur untuk banyak map, lalu membantu pengguna membuat struktur dengan AI.

1. **Fase 7 — Impor dan validasi dokumen.** JSON Oxymind dan outline Markdown menjadi map baru yang valid.
2. **Fase 8 — Draft lokal dan riwayat versi.** Perubahan yang sudah tersimpan lokal bisa dipulihkan; versi server bisa ditinjau dan dikembalikan.
3. **Fase 9 — Organisasi workspace.** Folder satu tingkat, tag, pagination, dan operasi banyak map.
4. **Fase 10 — AI mind mapping.** Prompt menjadi pratinjau map; cabang terpilih bisa dikembangkan setelah pengguna menerima hasilnya.

Fase 7 adalah prasyarat fase 8 dan 10. Fase 9 dapat berdiri sendiri setelah kontrak API fase 7 stabil, tetapi urutan rilis tetap 7 → 8 → 9 → 10. Riwayat versi fase 8 harus tersedia sebelum AI diaktifkan untuk pengguna.

Rencana implementasi:

- [Fase 7](../plans/2026-11-15-phase-7-import-validation.md)
- [Fase 8](../plans/2026-11-15-phase-8-recovery-history.md)
- [Fase 9](../plans/2026-11-15-phase-9-workspace-organization.md)
- [Fase 10](../plans/2026-11-15-phase-10-ai-mind-mapping.md)

## Kondisi yang ditemukan

- `shared/doc.ts`: `Doc.schemaVersion = 1`, tree per sheet, anotasi memakai referensi ID.
- `server/lib/validate.ts`: root dan anotasi masih `z.any()`; pemeriksaan relasi/tree belum lengkap.
- `server/lib/http.ts` dan autosave menghitung panjang string, bukan byte UTF-8, untuk batas ukuran.
- `src/features/editor/persist/autosave.ts`: debounce 800 ms, max wait 5000 ms, konflik 409, tanpa draft persisten.
- `src/features/editor/store.ts`: undo/redo maksimum 100 snapshot di memori, hilang setelah reload.
- `server/routes/maps.ts`: pencarian judul, maksimum 200 map tanpa pagination; duplikasi masih menyalin image key milik map sumber.
- `migrations/0001_init.sql`: belum ada tabel versi, folder, tag, atau pemakaian AI.
- `/ai` masih placeholder; belum ada binding AI pada `server/env.ts` atau `alchemy.run.ts`.
- Baseline lokal: `bun run test` lulus 70 tes / 10 file; `bun run typecheck` lulus. Ini bukan bukti integrasi D1/R2 atau browser.

## Pendekatan

**Dipakai untuk planning:** memperluas React/Zustand, Hono, D1/R2, dan Alchemy yang ada secara bertahap. Pengguna memilih cakupan empat fase ini; detail implementasi ditentukan dalam dokumen ini sebagai usulan.

Alternatif realtime/CRDT memerlukan protokol sinkronisasi dan otorisasi bersama, sehingga menjadi proyek tersendiri. Alternatif AI dahulu melewatkan validator dan jalur pemulihan yang dibutuhkan saat hasil generasi salah. Tidak ada penggantian framework, microservice baru, atau editor baru.

## Batasan bersama

- Pertahankan React + TypeScript + Zustand/Immer + TanStack Query, Hono Workers, D1, R2, dan Alchemy.
- `schemaVersion: 1` tetap; metadata folder/tag/versi berada di luar `Doc`.
- Batas dokumen adalah **900_000 byte UTF-8** dari JSON terkompaksi; body JSON API **1_000_000 byte UTF-8**. Ukuran tepat pada batas diterima.
- Batas usulan tree: **5000 topic per dokumen**, **64 tingkat dengan root di tingkat 1**, **50 sheet**. Audit kompatibilitas dokumen lama sebelum enforcement; dokumen lama yang melampaui batas tetap dapat diunduh untuk perbaikan, jangan dipangkas otomatis.
- ID topic unik dalam satu sheet; ID sheet unik dalam dokumen; ID anotasi unik per jenis per sheet. Semua referensi anotasi harus menuju topic dalam sheet yang sama. Summary hanya berisi anak langsung dari parent yang sama, tanpa duplikasi.
- Pertahankan seluruh field yang didefinisikan `shared/doc.ts`, URL HTTP(S), enum dan nilai style yang dipakai UI. Tolak field asing, angka non-finite, dimensi gambar nonpositif, dan bentuk struktur salah; label kosong tetap sah jika editor saat ini mengizinkannya.
- Semua endpoint data privat memeriksa pemilik; share token tetap read-only. Migrasi D1 baru bersifat forward-only; jangan mengubah `0001_init.sql`.
- Copy UI baru berbahasa Inggris, konsisten dengan aplikasi. Dokumen planning berbahasa Indonesia.
- Rilis tiap fase memerlukan unit/integration test relevan, typecheck, build, dan smoke test alur utama. Fase berikutnya tidak menutupi gate fase sebelumnya yang belum lulus.

## Fase 7: batas produk

Impor selalu membuat map baru; map yang sedang dibuka tidak ditimpa. Mendukung JSON hasil ekspor Oxymind v1 dan subset outline Markdown: heading `#`–`######`, bullet `-`, `*`, `+`, indent dua spasi per tingkat. Heading pertama menjadi judul dan root; tanpa heading gunakan nama file sebagai root. Heading selanjutnya menjadi topic menurut hierarki heading; bullet menjadi anak heading/topic bullet terdekat. Lompatan heading dilekatkan pada ancestor terdekat. Tab/indent ganjil ditolak dengan nomor baris; paragraf, code fence, quote, HTML, dan syntax lain diabaikan dengan peringatan. Inline markup tetap teks biasa. Markdown bukan format round-trip untuk anotasi/style.

Pratinjau memperlihatkan judul, jumlah sheet/topic, dan peringatan sebelum impor. File JSON berformat rapi boleh sampai **5_000_000 byte** saat dibaca lokal, tetapi hasil kompak tetap harus ≤900_000 byte. Server menerima JSON kompak, memvalidasi ulang, membuat ID map/sheet/topic/anotasi baru, dan menulis referensi hasil remap. Tidak menerima file `.xmind`, ZIP, OPML, PDF, URL remote, atau impor banyak file pada fase ini.

JSON ekspor sekarang hanya berisi key gambar, bukan binary. Impor menghapus seluruh referensi gambar dengan peringatan eksplisit; hasil preview dan hasil server harus sama. Portabilitas binary menjadi pekerjaan selanjutnya. Untuk duplikasi map internal, salin aset ke prefix map baru dan catat attachment baru; kegagalan copy tidak menghasilkan map parsial. Bersihkan staged objects saat gagal, dan gunakan grace period orphan minimal 24 jam agar cron tidak berlomba dengan proses copy/upload.

Validasi key gambar saat save harus cocok dengan attachment milik map tersebut. Sebelum enforcement, sediakan audit dan repair untuk duplikasi lama yang mereferensikan key map sumber: hanya salin bila sumber dimiliki pengguna yang sama, laporkan referensi tidak tersedia/beda pemilik tanpa membocorkan konten. Repair menggunakan CAS dan tidak menimpa edit baru. Jangan membuat editor lama mendadak tidak bisa menyimpan tanpa penjelasan dan opsi ekspor.

## Fase 8: batas produk

Draft menggunakan IndexedDB, berisi `{userId,mapId,tabId,revision,baseVersion,doc,updatedAt}`. Key mencakup tab agar dua tab tidak menimpa draft satu sama lain. Persist terurut pada perubahan (debounce lokal 250 ms), status lokal baru berubah setelah transaksi berhasil. Perubahan setelah acknowledgement terakhir masih dapat hilang jika proses browser mati; jangan menjanjikan zero data loss.

Saat membuka kembali map secara online, tawarkan draft yang berbeda dari server: pulihkan, unduh JSON, atau hapus. Pemulihan tidak otomatis menimpa server. Draft dengan baseVersion lama masuk jalur konflik; pilihan: load latest, simpan lokal sebagai map baru, atau overwrite dengan CAS terbaru. Reload latest harus memberi kesempatan menyimpan/mengekspor draft sebelum dibuang.

Autosave tetap 800 ms / 5000 ms. Single in-flight save per editor; acknowledgement hanya menghapus revisi lokal yang benar-benar dikirim. Reconnect memakai backoff 1/2/4/8/16/30 detik, berhenti pada 401/403/404/409/413 dan validasi 400. Event online hanya mempercepat retry, bukan bukti jaringan sehat. 401 mempertahankan draft untuk login kembali sebagai akun yang sama. Logout eksplisit menghentikan penulisan dan membersihkan draft akun itu; beri konfirmasi jika ada perubahan yang belum tersimpan ke server. Akun lain tidak dapat membaca draft tersebut melalui UI.

Riwayat server menyimpan snapshot **sebelum perubahan pertama**, kemudian paling sering tiap **5 menit** per map; restore selalu membuat snapshot keadaan sebelum restore. Simpan maksimum **20 snapshot** dan maksimum umur **30 hari**. UI menjelaskan bahwa ini checkpoint, bukan semua ketikan atau semua versi. Snapshot disimpan sebagai JSON di D1 bersama metadata; mulai sederhana tanpa koordinasi snapshot di R2.

Update dokumen, rename, dan restore memakai satu layanan CAS/transaksi D1 untuk snapshot + perubahan map. Restore membuat versi aktif `currentVersion + 1`; tidak memundurkan nomor versi, ownership, folder/tag, star, atau share token. Snapshot memiliki `sourceVersion` unik per map, dapat di-upsert untuk restore checkpoint yang sudah ada. Daftar riwayat hanya metadata; detail diambil terpisah. Semua endpoint menolak map trash/beda pemilik. Aset map tetap dipertahankan selama map masih ada, termasuk aset yang hanya dirujuk snapshot; purge menghapus riwayat dan aset.

Tidak termasuk PWA, service worker, membuka aplikasi pertama kali tanpa koneksi, cache binary gambar offline, atau merge tree otomatis.

## Fase 9: batas produk

Folder hanya satu tingkat; satu map memiliki nol/satu folder. Tag banyak-ke-banyak, maksimum **10 tag per map**. Nama folder/tag trim **1–60 karakter**, unik per pemilik memakai normalisasi lowercase JavaScript. Nama Unicode didukung; normalisasi juga NFKC. Folder/tag beda pemilik tidak pernah bisa ditautkan. Menghapus folder memindahkan map ke All Maps (folder null), menghapus tag hanya melepaskan label; keduanya tidak menghapus map.

List memakai limit default **50**, maksimum **100**, `nextCursor: string | null`, dan urutan deterministik dengan ID sebagai tie-breaker. Cursor memuat tuple sort + fingerprint filter/q/folder/tag; cursor salah atau tidak cocok menghasilkan 400. Isi cursor tidak dipakai sebagai SQL mentah. Gunakan projection metadata tanpa `maps.doc`, dan limit+1 untuk menentukan halaman berikutnya. Mutasi sort selama pagination mengikuti data terbaru; UI deduplikasi ID dan invalidasi list saat mutasi, tanpa janji snapshot lintas halaman.

Pencarian tetap judul map, case-insensitive sesuai perilaku SQLite sekarang; `%`, `_`, dan escape character diperlakukan literal. Gabungkan folder, tag (AND), starred/shared/trash, dan sort. Tidak menambahkan pencarian full-text semua topic.

Bulk maksimal **50 ID unik**: pindah folder, tambah/hapus tag, star/unstar, trash, restore. Validasi seluruh target sebelum melakukan perubahan; satu target tidak sah menggagalkan seluruh transaksi. Tidak ada bulk purge. Respons hanya ID map yang berubah; client invalidasi cache list/detail. Metadata organisasi tidak menaikkan versi dokumen; trash/restore juga harus dihormati guard CAS agar autosave yang terlambat tidak menulis ke map trash.

## Fase 10: batas produk dan keputusan integrasi

Usulan provider awal: **Cloudflare Workers AI**, melalui `AiProvider.generate(input, signal): Promise<unknown>` dan satu adapter. Binding async tersedia pada SDK Alchemy terpasang sebagai `Cloudflare.Workers.AI()`. Tidak perlu gateway, vector database, atau framework agent. Model tepat dan biaya belum dipilih: menjadi gate konfigurasi sebelum live inference; cek dukungan JSON schema dan kualitas Bahasa Indonesia/Inggris saat implementasi. `AI_ENABLED=false` secara default; `AI_MODEL` wajib saat aktif. Tidak ada fallback provider diam-diam.

Dua aksi: generate map dari prompt, dan expand satu topic. Input prompt **1–4000 karakter**, output maksimal **100 topic baru**, kedalaman AI **8 tingkat**; hanya `{text,children}` (text **1–500 karakter**) dan title **1–200 karakter**. Server menetapkan ID; model tidak boleh menentukan ID, URL, image key, style, SQL, atau aksi aplikasi. Output selalu diperiksa kembali oleh validator fase 7.

Expand mengirim hanya prompt dan subtree terpilih (maksimum **20_000 byte UTF-8**, tolak jika lebih), tanpa seluruh workspace, note, link, atau gambar. Konteks merupakan input tak tepercaya, bukan instruksi sistem. Context yang dikirim ditampilkan/diterangkan sebelum Generate; generate hanya berjalan atas aksi pengguna.

Provider tidak menulis map. Respons berupa proposal tervalidasi yang ditampilkan sebagai preview. Generate baru memakai endpoint pembuatan dari Doc setelah pengguna memilih Create map. Expand menambahkan anak, tidak mengganti anak lama; satu `store.apply()` menjadi satu langkah undo. Simpan fingerprint subtree sumber saat request; jika topic hilang/berubah atau map/sheet berpindah, proposal tidak dapat diterapkan dan pengguna harus generate ulang. Perubahan pada cabang lain boleh tetap ada.

Timeout **30 detik**, tanpa retry inference otomatis. Cancel/timeout tidak menjamin provider berhenti menagih; respons terlambat harus diabaikan. Quota aplikasi: **20 percobaan per pengguna per hari UTC**, **200 percobaan global per hari UTC**, satu request aktif per pengguna dengan lease **60 detik**. Reserve atomik sebelum inference; timeout/failure tetap memakai jatah agar retry tidak menjadi loophole. Quota ini membatasi request, bukan janji batas biaya dalam mata uang. Tidak ada log prompt, subtree, atau output mentah; hanya ID request, durasi, model, status, jumlah topic, dan usage jika provider mengembalikan.

Tidak termasuk chat, pencarian web, RAG, file summarization, agent tools, billing, BYOK, atau realtime collaboration. Aktivasi produksi memerlukan model yang sudah diuji, quota, dan verifikasi konfigurasi akun; mock-only tidak memenuhi gate live AI.

Referensi integrasi (diperiksa saat planning; verifikasi ulang saat implementasi):
- [Workers AI bindings](https://developers.cloudflare.com/workers-ai/configuration/bindings/)
- [Workers AI JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/)

## Rilis dan hal yang diserahkan ke implementer

Pecah satu fase menjadi PR yang dapat diuji; jangan deploy empat fase sekaligus. Nomor migrasi yang diusulkan: `0002_map_versions.sql`, `0003_workspace_organization.sql`, `0004_ai_usage.sql`; gunakan nomor berikutnya jika repository berubah. Backup dan uji migrasi pada salinan data sebelum produksi. Rollback aplikasi harus mempertahankan schema tambahan, bukan menjalankan migrasi destruktif mundur.

Implementer boleh memilih penempatan komponen kecil, detail visual yang mengikuti modal/panel yang ada, dan test harness lokal D1/R2 yang kompatibel dengan dependensi terpasang. Model AI dan aktivasi layanan berbayar tetap keputusan konfigurasi tersendiri. Tidak ada estimasi tanggal karena kapasitas kerja dan model AI belum ditentukan.

## Review planning

Builder check independen pada 2026-11-15 tidak menemukan pertanyaan penghambat dalam empat cakupan yang disepakati. Self-review rencana memeriksa coverage spec, konsistensi interface lintas fase, skenario kegagalan, dan tautan dokumen. Baseline tes di atas adalah hasil sebelum perubahan paralel branding/auth di workspace; jalankan kembali baseline saat memulai implementasi. Persetujuan cakupan tidak berarti aktivasi AI atau deployment telah diminta.
