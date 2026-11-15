# Oxymind — Desain fase 11: responsivitas dan kemudahan penggunaan mobile

Tanggal: 2026-11-16. Baseline inspeksi: `3dafa7c`.
Status: **planning**, belum diimplementasikan. Pengguna memilih **editing utama nyaman di ponsel**, dengan fitur lanjutan melalui menu. Detail desain di bawah merupakan usulan teknis, bukan persetujuan implementasi atau klaim hasil pengujian perangkat.

Rencana eksekusi: [Phase 11 implementation plan](../plans/2026-11-16-phase-11-mobile-usability.md).
Konteks: [desain fase 7–10](2026-11-15-phases-7-10-design.md) dan [laporan fase 10](../reports/2026-11-15-phase-10-implementation.md).

## Tujuan

Pengguna ponsel dapat membuka atau membuat map, memilih topic, menambah anak/saudara, mengedit teks, menghapus, undo/redo, menavigasi canvas, dan berpindah sheet tanpa mouse atau keyboard fisik. Status simpan dan jalur recovery tetap terbaca. Workspace, autentikasi, dialog, dan shared viewer harus mendukung perjalanan tersebut.

Keberhasilan diukur melalui alur yang bisa diselesaikan dengan sentuhan, bukan hanya halaman yang muat di layar kecil. Desktop tetap mendukung shortcut, wheel, dan drag yang sudah ada.

## Temuan pada baseline

- `src/features/workspace/WorkspacePage.tsx` sudah memiliki drawer, pencarian/sort mobile dan grid responsif. Drawer belum menggunakan mekanisme focus trap seperti `Modal`; filter dan bulk actions memanjang seiring jumlah tag/aksi.
- `src/features/editor/header/EditorHeader.tsx` memiliki Tools mobile, tetapi header masih memakai tiga kolom dengan AI, History, Share dan kontrol lain. Tools mobile hanya menyediakan PNG dari beberapa format ekspor desktop.
- `src/components/ui/button.tsx`, `icon-button.tsx` dan tombol lokal memakai tinggi/lebar 28–36 px; tombol Outliner bahkan 20 px. Ukuran dan kepadatan ini perlu dibenahi untuk sentuhan.
- `src/features/editor/canvas/MindMapCanvas.tsx` memakai satu `panRef`; belum ada pengelolaan pinch dua pointer. Drag topic mulai pada perpindahan 4 px tanpa membedakan mouse/touch. `pointercancel` memakai handler akhir drag yang juga dapat melakukan drop; fase 11 harus menjamin cancel tidak memutasi dokumen.
- `InlineEditor.tsx` berada di dalam transform canvas, mengandalkan blur/Enter untuk commit, dan belum memiliki guard composition pada handler lokal. Ukuran teks mengikuti style topic. Ini adalah risiko untuk keyboard layar dan IME yang perlu diuji.
- `PanelShell.tsx` berlebar 280 px; `EditorPage.tsx` menampilkannya sebagai overlay pada layar kecil tanpa kontrak modal mobile. Bottom bar tingginya 36 px.
- `Modal` sudah memiliki focus trap/restore, tetapi belum membatasi tinggi dan menyediakan scroll body/footer untuk viewport pendek. Shell memakai `h-screen`; CSS belum mengatur safe area atau visual viewport.
- Laporan fase 10 menyatakan pengujian browser/mobile/keyboard masih pending. Temuan di atas berasal dari inspeksi kode; belum merupakan reproduksi visual di perangkat.

## Pendekatan dan cakupan

Pendekatan yang direkomendasikan: **UI adaptif pada editor/store yang sama**, dengan kontrol sentuh eksplisit dan pengelola gesture. Ini mempertahankan tindakan editor, undo, validasi, autosave, serta recovery fase 7–10.

Alternatif penyesuaian CSS saja lebih kecil, tetapi tidak menyelesaikan pinch, accidental drag, dan ketergantungan pada keyboard. Editor mobile terpisah memberi kebebasan layout, tetapi menduplikasi perilaku editor dan pengujian persistence. Karena pengguna memprioritaskan editing utama, proposal memakai pendekatan adaptif; pengguna belum diminta menyetujui setiap detail teknis ini.

Termasuk: workspace, auth, editor chrome, canvas gestures, edit teks mobile, panel/dialog, import/export/share, recovery/history, UI AI yang sudah ada, serta pengujian browser/perangkat. Perbaikan copy kegagalan pembuatan AI yang tercatat pada laporan fase 10 termasuk karena membantu pengguna jaringan mobile menghindari map duplikat.

Di luar cakupan: aplikasi native, PWA/service worker, first-load offline, kolaborasi realtime, format impor baru, perubahan schema/API/kuota, aktivasi live AI, redesign brand, dan optimasi besar renderer tanpa bukti masalah dari pengujian. Tidak ada deployment dalam pekerjaan planning ini.

## Batasan bersama

- Pertahankan React/TypeScript, Tailwind v4, Zustand/Immer, TanStack Query, dan jalur server yang ada; `Doc.schemaVersion = 1`. Tidak ada migrasi D1.
- Lebar dukungan minimum **320 CSS px**. Compact **<768 px**, tablet **768–1023 px**, desktop **≥1024 px**. Perilaku pointer ditentukan `pointerType`, bukan lebar layar; target sentuh juga berlaku pada perangkat `any-pointer: coarse`.
- Target interaktif UI utama minimal **44 × 44 CSS px** pada compact/coarse pointer; teks input/textarea/select minimal **16 CSS px** pada mode tersebut. Angka ini adalah target desain produk, bukan klaim sertifikasi aksesibilitas.
- Tidak ada horizontal scroll pada halaman/chrome. Panning canvas dan strip sheet yang sengaja dapat digulir adalah pengecualian lokal. Kontrol di luar transform tidak mengecil ketika canvas di-zoom; topic kecil dapat dicapai melalui zoom atau Outliner.
- Pakai tinggi viewport dinamis dengan fallback, `viewport-fit=cover`, dan padding `env(safe-area-inset-*)`. Jangan menonaktifkan browser zoom atau memasang `touch-action: none` pada seluruh aplikasi.
- Autosave **800 ms / max wait 5000 ms**, draft lokal **250 ms**, checkpoint dan konflik versi tetap mengikuti fase 8. Status lokal tidak boleh diklaim tersimpan di server.
- AI tetap off secara default/produksi, tanpa retry inference otomatis. Pengujian UI AI menggunakan fake provider; live AI tetap gate tersendiri.
- Copy UI baru berbahasa Inggris; dokumen planning berbahasa Indonesia.

## Keputusan pengalaman pengguna

### Workspace dan navigasi

Compact menampilkan judul, pencarian, Create, dan tombol navigasi yang jelas. Filter/sort/opsi tampilan masuk panel yang dapat digulir; ringkasan filter aktif dan tombol Clear tetap terlihat. Apply menerapkan draft filter sekaligus ke URL, Cancel membuang draft. Desktop mempertahankan kontrol yang ada.

Grid satu kolom pada compact; list mode yang sudah dipilih tetap layak dipakai pada 320 px dengan thumbnail diperkecil/disembunyikan bila perlu. Judul panjang terpotong secara visual tanpa mendorong menu keluar layar. Checkbox selection dan menu tindakan tidak membuka map. Bulk bar ringkas menunjukkan jumlah, Clear, dan Actions; pilihan aksi tetap memakai batas 50 dan semantik transaksi fase 9.

Drawer memiliki judul aksesibel, close button, focus trap, focus restore, background inert dan scroll lock. Pemilihan route menutup drawer. Saat melintasi breakpoint, drawer yang tak lagi terlihat melepas lock dan tidak muncul kembali secara mengejutkan. Load more, loading/error/empty states tetap bisa diakses.

### Chrome editor dan akses fitur

Compact header: Back, judul terpotong dengan akses Rename, Undo, Redo, More. Status penyimpanan memakai baris ringkas tersendiri yang dapat membungkus saat error. More menyediakan Share, semua format Export yang sudah ada (PNG/SVG/Markdown/JSON/Print), History, AI, gambar, dan fitur lanjutan. Opsi yang tidak didukung browser menjelaskan kegagalan, bukan hilang tanpa alasan.

Saat satu topic dipilih, toolbar di luar transform menampilkan **Add child, Edit, Add sibling, More**. More berisi Delete, Collapse/Expand, Move, Select multiple, serta akses Note/Style/Marker. Root tidak menawarkan Delete/Move/sibling yang tidak sah. Tanpa selection toolbar menampilkan petunjuk memilih topic, bukan aksi yang mengubah target sembarang. Undo/redo selalu dapat dicapai tanpa membuka menu.

Sheet picker, Add sheet, zoom +/− dan Fit tetap dapat dicapai; compact memakai picker agar 50 sheet tidak memenuhi layar. Label sheet/title panjang tidak menggeser kontrol. Landscape pendek boleh menggulir isi menu, dengan tombol Close/Done tetap tersedia.

### Kontrak gesture canvas

- Tap topic memilih topic; drag satu jari, termasuk yang berawal di topic, **menggeser canvas**. Ambang tap/pan **8 CSS px**. Tidak ada double-tap atau long-press yang wajib untuk editing.
- Dua touch pointer melakukan pinch/pan dengan pusat gesture sebagai anchor. Batas zoom tetap **0.25–4**. Pointer kedua membatalkan kandidat tap; transisi dua jari ke satu jari melakukan rebase agar canvas tidak melompat.
- Setelah drag/pinch tidak boleh muncul edit, selection, relationship, atau mutasi dokumen yang tidak diminta. Touch target resolution dilakukan pada akhir tap yang sah; bukan saat pointerdown.
- `pointercancel`, kehilangan capture, route/sheet switch dan unmount membersihkan state/listener/frame. Cancel tidak memanggil `dropTopic`, commit, atau aksi destruktif. Penambahan pointer kedua juga membatalkan kandidat drag mouse/pen bila ada.
- Mouse/pen mempertahankan drag topic, wheel dan shortcut desktop. Jalur pen memakai model drag mouse pada fase ini; tidak ada ink/stylus drawing. Read-only share memakai pan/pinch yang sama tanpa mutasi tree.
- **Move** adalah alternatif touch tanpa drag: pilih satu topic → Move → tap parent tujuan → konfirmasi **Move here**, append sebagai anak terakhir. Root/self/descendant ditolak; Cancel tidak mengubah dokumen; sukses satu undo. Aksi **Move up/down** pada menu topic mengurutkan di antara sibling. Gunakan action tree yang ada dan guard yang sama.
- **Select multiple** menyediakan mode toggle dengan hitungan dan Done/Cancel yang terlihat. Cancel mengembalikan selection sebelumnya. Relationship tetap dua tap source/target dengan tombol Cancel; Summary menggunakan multi-selection sibling yang sah. Pan/pinch tidak dihitung sebagai tap mode-mode tersebut.

### Edit teks dan keyboard layar

Saat sesi Edit/Add dimulai, gunakan editor teks modal di luar transform canvas bila **lebar <1024 px atau `any-pointer: coarse`**, dengan textarea minimal 16 px serta Save/Cancel minimal 44 px. Ini mencakup ponsel landscape, tablet dan desktop hibrida sentuh. Desktop ≥1024 px tanpa coarse pointer memakai inline editor yang ada. Satu pemilik draft mengendalikan nilai dan commit; perubahan orientasi/breakpoint selama editing tidak mengganti surface/remount atau melakukan commit otomatis. Pilihan surface ditetapkan sampai sesi edit berakhir.

Save memanggil `commitEdit(store, topicId, text)` sekali; Cancel memanggil `store.getState().endEdit()` tanpa mengubah teks. Topic kosong yang baru dibuat tetap ada ketika Cancel, mengikuti pemisahan aksi add dan edit; pengguna dapat Undo penambahannya. Menutup keyboard hanya mengubah viewport, bukan Save/Cancel. Enter adalah newline dalam editor mobile; IME composition tidak pernah men-trigger shortcut atau submit. Inline desktop mempertahankan Enter/Escape tetapi mengabaikannya selama composition.

Backdrop/Close/Escape saat editor mobile aktif diperlakukan sebagai Cancel. Route/sheet change melalui UI harus menyelesaikan sesi lewat Save/Cancel sebelum navigasi; tidak ada auto-commit ke target yang baru. Ini bukan janji menyelamatkan teks yang belum di-Save ketika OS mematikan browser. Draft dokumen yang sudah diakui tetap mengikuti fase 8.

Gunakan `window.visualViewport` bila tersedia untuk tinggi/offset area terlihat, dengan fallback CSS/dimensi window. Scroll hanya pada body dialog; textarea dan Save/Cancel dapat dijangkau ketika keyboard muncul. Bersihkan listener pada unmount. Perubahan viewport tidak boleh menjalankan auto-fit yang menghilangkan posisi pengguna. Pengujian keyboard nyata wajib karena mock viewport bukan bukti perilaku OS.

### Panel, dialog dan aksesibilitas

Compact: panel modal penuh dalam area viewport yang terlihat, dengan judul/Close tetap tersedia dan body yang dapat digulir. Tablet: drawer sisi kanan maksimum 360 px dengan backdrop. Desktop: panel 280 px yang dock, tanpa focus trap. PanelShell dan Modal berbagi mekanisme overlay, tidak membuat focus trap yang saling berebut. Hanya overlay paling atas menangani Escape/Tab; menutup dialog anak mengembalikan fokus ke pemicunya di panel.

Mengubah orientasi mempertahankan draft Note/AI/filter dan selection. Focus trap tidak boleh memfokuskan elemen tersembunyi; jika pemicu sudah unmount, fokus kembali ke kontrol/logical container yang masih ada. Background keymap editor dinonaktifkan selama modal aktif. Outliner membatasi indent tampilan tree dalam menjadi maksimum 6 tingkat, tetap menyimpan depth semantik dan akses label penuh.

Audit form login/register, captcha, import, organization, rename, share, recovery/conflict, history/restore, annotation, AI prompt/preview/confirmation, dan toast. Pesan panjang membungkus, input tidak menimbulkan overflow, pending action tidak double-submit, dan error tetap tersedia setelah keyboard ditutup. Status save menggunakan live region yang tidak mengumumkan setiap ketikan; animasi menghormati reduced motion. Placeholder yang belum berfungsi tidak diperkenalkan ke menu mobile.

Untuk error Create map AI dengan respons hilang, jelaskan bahwa map mungkin sudah dibuat dan arahkan ke workspace sebelum retry manual. Jangan menambah automatic retry atau mengklaim kegagalan pasti tidak membuat data.

### Shared viewer

Read-only share memiliki header ringkas, sheet picker dan Fit/zoom yang bisa disentuh. Pan/pinch dapat dimulai di topic maupun area kosong. Tidak menampilkan edit toolbar, add/delete/move, AI, atau input edit; gesture dan pergantian sheet tidak mengubah `Doc` dan tidak mengirim write request.

## Prioritas dan urutan

1. **11.1 Fondasi:** viewport/safe area, ukuran kontrol, overlay/focus/scroll.
2. **11.2 Workspace:** navigasi, filter, selection/bulk dan auth.
3. **11.3 Editor chrome:** aksi utama, menu lengkap, panel/sheet dan shared viewer.
4. **11.4 Gesture:** tap/pan/pinch/cancel, move dan multi-selection tanpa keyboard.
5. **11.5 Editing:** editor teks mobile, IME, keyboard dan state continuity; perbaikan UI recovery/AI terkait.
6. **11.6 Validasi:** regresi, smoke browser, perangkat nyata dan laporan bukti.

11.2 dan 11.3 bergantung pada 11.1; 11.4 mengikuti kontrak kontrol 11.3; 11.5 menyatukan seluruh alur. Seluruh langkah merupakan satu fase; jangan menyebut fase selesai hanya karena layout telah membaik.

## Kriteria penerimaan dan bukti

- Ukuran uji: **320×568, 360×800, 390×844, 430×932, 844×390, 768×1024, 1024×768, 1440×900** CSS px; uji tambahan tepat pada 767/768 dan 1023/1024 untuk transisi overlay.
- Pada seluruh ukuran, chrome/halaman tidak overflow horizontal; tombol utama ≥44 px di compact/coarse, form ≥16 px, safe area tidak menutup aksi, scroll dialog mencapai bagian akhir. Periksa juga browser/text zoom 200% pada auth/workspace/dialog; canvas menyediakan zoom/Fit sendiri tanpa menonaktifkan browser zoom.
- Dengan sentuhan saja: login → buat/buka map → pilih → tambah child/sibling → edit dan Save → Delete → Undo/Redo → pindah parent/reorder → switch sheet → save acknowledgement → reload, hasil sesuai. Semua langkah memiliki affordance terlihat, tanpa shortcut, hover, atau long-press wajib.
- Pan/pinch/cancel berulang tidak mengubah dokumen/history/revision; Move yang dikonfirmasi dan edit Save menggunakan jalur action/persistence yang sama. Cancel IME, gesture, dan dialog tidak menerapkan perubahan tersembunyi.
- Rotasi saat textarea/Note/AI preview terbuka tidak kehilangan draft; keyboard tidak menutup Save/Cancel; fokus kembali benar. Pilihan map/sheet lain tidak menerima edit lama.
- Uji title panjang 200 karakter, tag 60 karakter, 10 tag/map, 50 sheet, topic panjang tanpa spasi, tree dalam hingga 64 tingkat, serta fixture 50/800/5000 topic dalam batas validator. Catat device, latensi interaksi dan kendala; tidak ada target FPS universal tanpa baseline perangkat. Crash/hang yang menghalangi alur utama pada dokumen valid adalah blocker.
- Jaringan putus/reconnect, status lokal vs server, konflik, recovery dan download JSON tetap bisa dioperasikan. AI off dan fake-provider preview tidak mengubah scope rilis live.
- Jalankan seluruh test/typecheck/build dan smoke fase 7–10. Tambahkan tes gesture, mounted interaction dan satu command `test:phase11`; tes DOM tidak dipakai untuk mengklaim geometri/keyboard native.
- Browser smoke pada Chromium dan WebKit bila runner tersedia; **Safari iOS dan Chrome Android perangkat nyata** wajib untuk keyboard, pinch, safe area, file picker dan download/share. Catat versi browser/OS, perangkat, viewport, hasil dan bukti screenshot/rekaman. Simulator/emulasi diberi label terpisah. Jika perangkat tidak tersedia, gate tersebut tetap **PENDING**, bukan dianggap lulus.

## Keputusan implementer dan risiko

Implementer boleh memilih helper CSS dan pemisahan komponen kecil sesuai pola repo. Jangan menambah UI/gesture library atau dependency browser-runner tanpa kebutuhan yang terukur; gunakan Vitest/Testing Library yang sudah ada dan catat browser harness yang benar-benar dipakai saat eksekusi.

Risiko utama adalah gesture yang mengubah tree, state hilang saat breakpoint berubah, focus trap bertumpuk, keyboard menutup aksi, dan status simpan menyesatkan. Test plan mengikat masing-masing pada task pemiliknya. Gate produksi dan live AI yang tertunda dari fase sebelumnya tetap terpisah; fase 11 tidak menghapusnya.

## Review planning

Builder check independen menemukan satu ambiguitas penting: pilihan editor teks ketika editing dimulai pada lebar tablet/ponsel landscape. Keputusan teknis planner: modal pada lebar <1024 px atau coarse pointer; inline hanya desktop tanpa coarse pointer. Aturan itu telah dimasukkan ke desain dan tes Task 11.5. Pilihan ini mendukung prioritas editing ponsel dari pengguna, bukan preferensi perangkat tambahan yang diklaim telah disetujui pengguna.

Self-review memeriksa coverage enam task, signature action yang sudah ada, batas zoom/pointer, status planning, tautan lokal dan whitespace. Review ini bukan pengujian UI atau persetujuan implementasi.
