# Phase 11 — Mobile Usability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Metode eksekusi belum dipilih; pekerjaan saat ini hanya planning.

**Goal:** Membuat editing utama mind map nyaman dengan sentuhan di ponsel, sambil mempertahankan perilaku desktop dan keamanan persistence fase 7–10.
**Architecture:** Satu editor/store/action pipeline dengan shell responsif, overlay bersama, controller gesture, dan editor teks mobile di luar transform canvas. Semua mutasi tetap melalui action/store yang ada; viewport/gesture/overlay adalah state UI, bukan field `Doc`.
**Tech Stack:** React + TypeScript, Tailwind v4, Zustand/Immer, TanStack Query, Vitest + Testing Library/jsdom; smoke browser dan perangkat nyata untuk geometri serta keyboard/gesture native.
**Spec:** [Desain fase 11](../specs/2026-11-16-phase-11-mobile-usability-design.md). Baseline inspeksi `3dafa7c`; baca juga laporan fase 10 sebelum memulai.

## Global Constraints

- Planning saja; checklist kosong tidak menyatakan pekerjaan sudah diimplementasikan. Pengguna memilih editing utama nyaman di ponsel; keputusan desain rinci masih berupa proposal.
- Minimum **320 CSS px**; compact **<768 px**, tablet **768–1023 px**, desktop **≥1024 px**. Pointer behavior memakai `pointerType`, target sentuh juga pada `any-pointer: coarse`.
- Kontrol utama **44 × 44 CSS px**, form **16 CSS px** pada compact/coarse. Canvas topic yang di-zoom memiliki alternatif zoom/Outliner; jangan memperbesar geometri dokumen hanya untuk memenuhi ukuran tombol chrome.
- Editor teks modal ketika sesi dimulai pada **lebar <1024 px atau `any-pointer: coarse`**, dengan input minimal 16 px dan Save/Cancel minimal 44 px; inline hanya desktop ≥1024 px tanpa coarse pointer. Surface tetap selama satu sesi edit.
- Zoom canvas **0.25–4**, ambang tap/pan touch **8 CSS px**; pinch tidak memutasi dokumen.
- `Doc.schemaVersion = 1`, API/server/migrasi tidak berubah. Autosave **800 ms / max wait 5000 ms**, local draft **250 ms**; tidak ada zero-data-loss claim.
- Tidak ada PWA, native app, live AI activation, framework replacement, deployment atau automatic retry non-idempotent.
- Copy UI Inggris; dokumentasi Indonesia. Hormati browser zoom, reduced motion dan safe area.

## Review Focus

- Dua pointer, pointercancel/lost capture dan pergantian sheet → tidak ada drop/selection/mutasi tak disengaja; uji Task 11.4.
- Keyboard/IME terbuka lalu rotasi/resize → draft dan target tetap, Save satu kali, Cancel tanpa commit; uji Task 11.5.
- Overlay bersarang dan breakpoint berubah → satu pemilik focus trap, background keymap diam, scroll lock bersih; uji Task 11.1/11.3.
- Title/tag panjang, 50 sheet, tree dalam, tinggi landscape pendek → aksi utama dan status/error tetap bisa dicapai; uji Task 11.2/11.3/11.6.
- Offline/response lost/read-only → tidak salah menyatakan saved, tidak double-create, tidak mengirim write dari share; uji Task 11.3/11.5/11.6.

## Peta file dan batas tanggung jawab

- `src/lib/useResponsiveLayout.ts`, `useVisualViewport.ts`: media query dan geometri viewport, tanpa mengubah dokumen.
- `src/components/ui/overlay.tsx`, `modal.tsx`: lifecycle overlay, focus/scroll/inert dan layout dialog. PanelShell mengonsumsi primitive yang sama.
- `src/features/workspace/WorkspaceFilters.tsx`: kontrol filter reusable; URL/controller/query yang sudah ada tetap otoritas filter terapan.
- `src/features/editor/mobile/MobileEditorToolbar.tsx`, `MobileTopicEditor.tsx`, `TopicMoveControls.tsx`: kontrol sentuh menggunakan store/action lama.
- `src/features/editor/canvas/touchGestures.ts`: matematika/transisi gesture yang dapat diuji terpisah; `MindMapCanvas.tsx` tetap integrasi DOM/layout dan rendering.
- `src/features/editor/EditorPage.tsx`: pemilik mode UI dan wiring; `store.ts` tidak menerima state viewport/keyboard.
- Tes baru menggunakan ekstensi `.test.ts` dan `createElement` sesuai include Vitest saat ini. Tidak membuat `.test.tsx` yang tidak terdeteksi konfigurasi.

## Task 11.1 — Fondasi viewport, kontrol dan overlay

**Files:** Create `src/lib/useResponsiveLayout.ts`, `src/lib/useVisualViewport.ts`, `src/components/ui/overlay.tsx`, `tests/web/mobile-layout.test.ts`, `tests/web/overlay.test.ts`. Modify `index.html`, `src/styles/index.css`, `src/components/ui/button.tsx`, `icon-button.tsx`, `modal.tsx`, `src/features/editor/keymap.ts`.

**Interfaces:**
- `useResponsiveLayout(): { compact: boolean; tablet: boolean; coarsePointer: boolean }`, memakai media query yang sama dengan breakpoint CSS; subscribe/unsubscribe perubahan query.
- `useVisualViewport(): { width: number; height: number; offsetTop: number; offsetLeft: number }`, fallback ke window saat API tidak tersedia; update resize/scroll dibatasi requestAnimationFrame.
- `Overlay({open,onClose,title,children,placement,className})`, props typed; placement `"center" | "right" | "fullscreen"`. Menyediakan dialog semantics, topmost focus trap, inert background, scroll lock dan focus restoration. Expose `isModalOverlayActive(): boolean` untuk guard keymap. Modal mempertahankan API publik dan mendelegasikan lifecycle ke Overlay.

- [ ] Tulis tes media query 767/768/1023/1024, coarse pointer di desktop, fallback viewport dan cleanup listener/frame; assert nilai yang dikembalikan sesuai input tanpa perlu menebak jenis perangkat dari user-agent.
- [ ] Tulis tes mounted: dua overlay → Escape hanya menutup paling atas; close mengembalikan fokus; unmount seluruh overlay memulihkan inert/scroll sebelumnya; trigger hilang memilih fallback yang masih ada; shortcut Delete/Undo tidak mengubah store ketika overlay aktif.
- [ ] Jalankan `bun run test -- tests/web/mobile-layout.test.ts tests/web/overlay.test.ts`; harapkan gagal karena kontrak baru belum ada.
- [ ] Implementasikan hook dan primitive; pertahankan atribut/style background sebelum diblokir, termasuk reference counting overlay bersarang. Focus trap hanya melihat kontrol terlihat/aktif. Jangan membuat efek yang autofocus ulang setiap keystroke.
- [ ] Tambahkan viewport-fit, fallback height lalu dynamic viewport height, safe-area utilities, target 44 px dan form 16 px pada compact/coarse, reduced-motion. Modal body scroll dan footer wrap tetap dapat dicapai; input fokus tidak memicu dismiss backdrop karena pointer event anak.
- [ ] Jalankan tes di atas dan `bun run typecheck`. Inspeksi dimensi aktual dan keyboard native dijadwalkan Task 11.6, bukan dibuktikan lewat class-string assertion.
- [ ] Commit terfokus: `feat: add responsive viewport and accessible overlays`.

## Task 11.2 — Workspace dan autentikasi untuk sentuhan

**Files:** Create `src/features/workspace/WorkspaceFilters.tsx`, `tests/web/mobile-workspace.test.ts`. Modify `WorkspacePage.tsx`, `Sidebar.tsx`, `MapCard.tsx`, `BulkActionBar.tsx`, `CreateMenu.tsx`, `TemplateGallery.tsx`, `OrganizationDialog.tsx`, `src/features/auth/AuthShell.tsx`, `Field.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `TurnstileWidget.tsx`.

**Interfaces:** Gunakan Overlay/compact dari 11.1. Ekstrak kontrol filter dengan props typed dari state/handler `WorkspacePage` saat ini; satu draft lokal berisi `q`, `sort`, `folderId`, `tagIds`, `layout`. Apply memperbarui URL/controller yang ada sekali; Cancel tidak mengubah filter terapan. `MapCardProps`, `BulkAction` dan hook API tetap kompatibel.

- [ ] Tulis mounted tests `mobile-workspace.test.ts`: drawer focus/close pada navigasi dan breakpoint; filter Apply/Cancel serta URL reload; tap checkbox/menu tidak memanggil onOpen; list/grid dengan judul 200 karakter; bulk pending tidak mengirim dua mutasi; clear/filter change mengikuti selection reset fase 9.
- [ ] Jalankan `bun run test -- tests/web/mobile-workspace.test.ts tests/web/workspace-components.test.ts`; tes baru gagal sebelum UI adaptif ada, tes lama tetap menjadi baseline.
- [ ] Implementasikan drawer memakai Overlay, filter/sort/layout panel compact dan ringkasan filter aktif. Gunakan kontrol filter sama pada desktop, tanpa state query yang diduplikasi. Compact bulk toolbar membuka aksi yang ada dalam overlay.
- [ ] Sesuaikan header/list/grid, checkbox hit area, menu close, Create/Import entry, sidebar panjang, tag panjang dan form auth/captcha agar tidak overflow. Form tetap memiliki label/autocomplete/type yang benar; jangan mengubah validasi, auth atau captcha verification.
- [ ] Jalankan `bun run test -- tests/web/mobile-workspace.test.ts tests/web/workspace-components.test.ts tests/web/organization-dialog.test.ts tests/web/register.test.ts` dan `bun run smoke:workspace`.
- [ ] Commit terfokus: `feat: make workspace and auth comfortable on mobile`.

## Task 11.3 — Chrome editor, panel adaptif dan shared viewer

**Files:** Create `src/features/editor/mobile/MobileEditorToolbar.tsx`, `tests/web/mobile-editor-chrome.test.ts`, `tests/web/mobile-share.test.ts`. Modify `src/features/editor/EditorPage.tsx`, `header/EditorHeader.tsx`, `bottom/BottomBar.tsx`, `panels/PanelShell.tsx`, `panels/OutlinerPanel.tsx`, `canvas/SelectionOverlay.tsx`, `src/features/share/SharePage.tsx`, `ShareDialog.tsx`.

**Interfaces:**
- `MobileEditorToolbar` mengonsumsi `selectedIds`, apakah topic adalah root, dan callback `onAddChild`, `onAddSibling`, `onEdit`, `onMore`; tidak menyalin Doc.
- Header memakai handler Undo/Redo dari store; menu mengonsumsi handler export/share/history/panel yang sudah ada. `MindMapHandle.fit/setZoom/zoomIn/zoomOut/centerOn` tetap API publik canvas.
- PanelShell memakai Overlay fullscreen pada compact, right pada tablet, aside 280 px pada desktop. Pemilik nilai draft tetap hidup saat placement berubah. Modal anak mengikuti overlay stack 11.1.

- [ ] Tulis tes mounted untuk pemilihan topic/root/no selection, callback aksi tepat satu kali, undo/redo disabled state, akses semua format ekspor/History/AI/Share lewat More, 50 sheet melalui picker dan focus kembali setelah close.
- [ ] Tulis tes shared viewer: zoom/Fit/switch sheet tidak mengubah snapshot Doc/revision dan tidak mengirim write request; tidak ada edit/action toolbar. Gunakan `MindMapHandle` nyata atau controlled ref spy untuk wiring, gesture diuji terpisah 11.4.
- [ ] Jalankan `bun run test -- tests/web/mobile-editor-chrome.test.ts tests/web/mobile-share.test.ts`; harapkan tes baru gagal sebelum fitur tersedia.
- [ ] Implementasikan header compact, status simpan terpisah, toolbar 4 aksi, More lengkap dan sheet picker. Reuse `addChild`, `addSibling`, `deleteSelection`, `beginEdit`, undo/redo; root guard tetap sama. Sembunyikan overlay add yang berskala canvas pada compact agar tidak ada dua kontrol bertumpuk.
- [ ] Adaptasikan PanelShell dan semua pemanggilnya agar placement berubah tanpa kehilangan nilai Note/AI. Outliner indent visual maksimum 6 level, target sentuh jelas; pemilihan hasil menutup panel compact dan memusatkan topic. Jangan mengubah struktur/depth tree.
- [ ] Gunakan shell/header/sheet/zoom responsif pada shared viewer dengan `readOnly` tetap. Audit dialog Share dan fallback pesan download/copy gagal, tanpa menambah browser API baru yang tidak diperlukan.
- [ ] Jalankan tes task, `bun run test -- tests/web/editor.test.ts tests/web/editor-annotation-reconciliation.test.ts tests/web/export.test.ts`, dan `bun run typecheck`.
- [ ] Commit terfokus: `feat: expose mobile editing controls and responsive panels`.

## Task 11.4 — Gesture aman, Move dan multi-selection

**Files:** Create `src/features/editor/canvas/touchGestures.ts`, `src/features/editor/mobile/TopicMoveControls.tsx`, `tests/web/touch-gestures.test.ts`, `tests/web/mobile-canvas.test.ts`. Modify `canvas/MindMapCanvas.tsx`, `canvas/TopicNode.tsx`, `canvas/NodeLayer.tsx`, `src/features/editor/EditorPage.tsx`, `mobile/MobileEditorToolbar.tsx`, `actions.ts` hanya bila guard/action reusable diperlukan.

**Interfaces:**
- Controller lokal dari `createTouchGestureController(callbacks)` menyediakan `pointerDown(sample)`, `pointerMove(sample)`, `pointerUp(sample)`, `pointerCancel(pointerId)`, `reset()`; `sample={pointerId:number,x:number,y:number}` memakai koordinat CSS px relatif canvas.
- Callbacks `getViewport(): ViewportState`, `onViewport(next:ViewportState):void`, `onTap(point:{x:number;y:number}):void`. Controller mengelola pointer map, ambang 8 px dan clamp 0.25–4; tidak memiliki akses editor store.
- Canvas menerjemahkan tap sah ke selection/relationship/move sesuai mode. Move UI state `{sourceId, targetId}` scoped ke map/sheet; confirm menggunakan `dropTopic(store, sourceId, targetId, "inside"): boolean`. Move up/down memakai `"before"`/`"after"` sibling, tanpa copy tree algorithm. `moveTopicTo(store, topicId, parentId, index?): boolean` sudah menyediakan guard root/self/descendant dan annotation reconciliation.

- [ ] Tulis pure tests: drift <8 px menghasilkan satu tap; ≥8 px menghasilkan pan dan nol tap; pinch 1→2 pointer, clamp 0.25/4 dan zoom anchor; 2→1 rebase kontinu; jarak awal nol/third pointer tidak menghasilkan NaN; cancel/reset tanpa tap dan tanpa residual pointer.
- [ ] Tulis mounted regressions: drag touch berawal pada node hanya pan; pinch tidak memilih/mengedit; pointercancel setelah kandidat drop mouse tidak memanggil `dropTopic`; lost capture/unmount/sheet change melepas listener; mouse drag/drop tetap bekerja; read-only dapat pan mulai di node tanpa write.
- [ ] Tulis Move/multi-select tests: root/self/descendant ditolak; confirm append memindah sekali dan satu Undo mengembalikan Doc persis; reorder first/last disabled; Cancel tidak mutasi; selection mode Cancel mengembalikan selection awal; relationship dibatalkan tombol tanpa Esc; pan tidak menghitung tap target.
- [ ] Jalankan `bun run test -- tests/web/touch-gestures.test.ts tests/web/mobile-canvas.test.ts`; verifikasi kegagalan mencerminkan perilaku yang belum tersedia.
- [ ] Implementasikan controller dan integrasi DOM. Touch routing harus mencakup event yang berawal di TopicNode; hindari stopPropagation yang menghilangkan pointer kedua. `touch-action: none` terbatas permukaan canvas. Pisahkan drag finish sukses dari cancel; cleanup tidak menyimpan drop.
- [ ] Implementasikan Move here/Cancel dan Move up/down, mode select multiple serta Cancel relationship yang terlihat. Mode di-reset pada map/sheet change dan tidak disimpan dalam Doc. Gunakan action existing agar validator, annotation reconciliation dan satu undo tetap berlaku.
- [ ] Jalankan tes task, `bun run test -- tests/web/editor.test.ts tests/web/hitTest.test.ts tests/web/editor-annotation-reconciliation.test.ts`, dan `bun run typecheck`.
- [ ] Commit terfokus: `feat: add safe touch gestures and explicit topic moves`.

## Task 11.5 — Edit teks, keyboard dan alur pendukung

**Files:** Create `src/features/editor/mobile/MobileTopicEditor.tsx`, `tests/web/mobile-topic-editor.test.ts`, `tests/web/mobile-flows.test.ts`. Modify `canvas/InlineEditor.tsx`, `canvas/MindMapCanvas.tsx`, `src/features/editor/EditorPage.tsx`, `panels/NotePanel.tsx`, `panels/StylePanel.tsx`, `panels/MarkerPanel.tsx`, `panels/HistoryPanel.tsx`, `panels/AiPanel.tsx`, `recovery/RecoveryDialog.tsx`, `src/features/workspace/ImportDialog.tsx`, `src/features/ai/AiPage.tsx`, `AiProposalForm.tsx`, `AiPreview.tsx`, `src/components/ToastProvider.tsx`, `tests/web/ai.test.ts`.

**Interfaces:** `MobileTopicEditor({initialText:string,onSave:(text:string)=>void,onCancel:()=>void})` memakai Overlay dan hook visual viewport 11.1. Pemilik sesi menyimpan mapId/sheetId/topicId dan surface yang dipilih saat beginEdit (`compact || tablet || coarsePointer` memilih modal); Save memanggil `commitEdit(store,topicId,text): void`, Cancel `store.getState().endEdit(): void`. Resize tidak mengakhiri sesi atau mengganti surface. Modal teks di tablet/coarse juga memakai input minimal 16 px dan Save/Cancel minimal 44 px, walaupun chrome tablet fine-pointer lain tetap mengikuti aturan global.

- [ ] Tulis tes Save sekali meski tap berulang, Cancel/Escape/backdrop tanpa commit, Enter newline, IME Enter tidak submit, keyboard resize tidak commit, rotate/breakpoint tidak kehilangan teks, target stale tidak menerima commit. Mulai sesi pada 390×844, 844×390, 768×1024 memilih modal; 1440×900 coarse memilih modal dan fine-only memilih inline. Topic baru yang di-Cancel tetap kosong dan dapat di-Undo sesuai spec.
- [ ] Tambahkan regresi InlineEditor composition guard serta lifecycle StrictMode/unmount: perpindahan surface tidak boleh menjalankan fallback auto-commit lama. UI navigasi sheet/map menunggu Save/Cancel dan tidak membawa draft ke target lain.
- [ ] Tulis flow tests dengan save controller asli: edit Save → acknowledged local draft/offline → reconnect server save; conflict/recovery tetap menawarkan pilihan yang ada. Uji hanya dokumen yang telah di-Save dari form; jangan mengklaim transient textarea sudah persisted.
- [ ] Tambahkan regresi AI create committed-but-response-lost: tampilkan kemungkinan sudah dibuat dan link ke workspace, tidak retry otomatis. Pending Generate/Create/Apply tetap single-submit; AI disabled tidak menghalangi editor.
- [ ] Jalankan `bun run test -- tests/web/mobile-topic-editor.test.ts tests/web/mobile-flows.test.ts tests/web/ai.test.ts`; harapkan tes baru gagal sebelum perubahan.
- [ ] Implementasikan editor teks mobile di luar transform. Satu nilai draft/satu pemilik commit; hindari memasang InlineEditor dan MobileTopicEditor sekaligus. Tambahkan komposisi guard di inline desktop dan navigation intent guard untuk sesi yang belum selesai.
- [ ] Audit panel/dialog yang disebut di Files: input 16 px, close/action ≥44 px, footer reachable, scroll body, panjang preview/error membungkus, gambar/file picker dan loading/cancel jelas. Toast tidak menutup kontrol utama; live region status hanya mengumumkan perubahan status, bukan setiap keystroke.
- [ ] Jalankan tes task, `bun run smoke:recovery`, `bun run smoke:import`, `bun run smoke:ai`, dan `bun run typecheck`.
- [ ] Commit terfokus: `feat: support mobile text editing and keyboard-safe flows`.

## Task 11.6 — Regresi, pengujian perangkat dan handoff

**Files:** Modify `package.json`, `README.md`. Create `tests/fixtures/mobile.ts`, `docs/superpowers/reports/2026-11-16-phase-11-mobile-validation.md` saat eksekusi (gunakan tanggal aktual jika berbeda). Sesuaikan fixture pemakai pada test task 11.2–11.5 bila diperlukan.

**Interfaces:** `package.json` script `test:phase11` menjalankan sembilan file tes baru 11.1–11.5 secara eksplisit. Fixture mobile menggunakan schema-v1 valid dan ID deterministik, tanpa produksi/AI live. Laporan memisahkan automated DOM, browser emulation dan perangkat nyata.

- [ ] Buat fixture title 200, tag 60/10 per map, 50 sheet, topic panjang dan depth64, serta 50/800/5000 topic dalam batas validator. Masukkan fixture pada tes terkait; validasi fixture terlebih dahulu agar kegagalan UI bukan input invalid.
- [ ] Tambahkan `test:phase11`: `vitest run tests/web/mobile-layout.test.ts tests/web/overlay.test.ts tests/web/mobile-workspace.test.ts tests/web/mobile-editor-chrome.test.ts tests/web/mobile-share.test.ts tests/web/touch-gestures.test.ts tests/web/mobile-canvas.test.ts tests/web/mobile-topic-editor.test.ts tests/web/mobile-flows.test.ts`. Daftar ini berisi **sembilan** file baru; `ai.test.ts` adalah regresi existing dan tetap tercakup smoke:ai/full suite.
- [ ] Jalankan `bun run test:phase11`, `bun run test`, `bun run typecheck`, `bun run build`, `bun run smoke:import`, `bun run smoke:recovery`, `bun run smoke:workspace`, `bun run smoke:ai`; simpan exit code/jumlah tes dan warning build aktual. Jangan menyalin hasil fase 10 sebagai bukti fase 11.
- [ ] Jalankan smoke browser pada matriks viewport spec. Periksa `document.documentElement.scrollWidth <= clientWidth`, bounding box target utama ≥44 px pada compact/coarse, dialog/footer terlihat, zoom 200%, keyboard navigation/focus, panjang konten dan breakpoint crossing. Jalankan public share tanpa login; tidak boleh ada write. Gunakan browser tooling yang tersedia dan diizinkan saat eksekusi; planning ini tidak memasang dependency atau menjalankan server.
- [ ] Jalankan touch-only alur lengkap pada Safari iOS dan Chrome Android nyata: edit, IME, keyboard, rotate, pan/pinch, Move, Undo, 50 sheet, import file, export/download, share, offline/reconnect/conflict/recovery. Log versi OS/browser, device, viewport, langkah, hasil, bukti dan issue. Browser emulation atau synthetic PointerEvent bukan pengganti tes keyboard/pinch perangkat.
- [ ] Uji map 50/800/5000 topic dan deep64 pada device yang sama; catat waktu load, respons pan/edit dan crash/hang. Pertahankan culling >800 nodes dan memoization; lakukan optimasi terarah hanya jika hasil menunjukkan blocker, lalu ulangi tes yang terdampak.
- [ ] Lakukan pemeriksaan usability berbasis tugas: tanpa shortcut/hover, semua aksi utama terlihat atau melalui menu berlabel; tidak ada pan yang memindahkan topic; Save/Cancel selalu dapat dicapai. Catat jumlah langkah dan hambatan tanpa mengarang hasil studi pengguna.
- [ ] Tulis laporan PASS/FAIL/PENDING per gate dan tautkan dari README. Jangan mengubah status fase 11 menjadi selesai jika device gate belum tersedia/lulus. Gate live AI/produksi fase lama tetap dinyatakan terpisah.
- [ ] Jalankan `git diff --check`; commit terfokus: `test: verify mobile editing and responsive regressions`.

## Handoff planning

Implementasi belum dimulai dan tes mobile belum dijalankan. Rekomendasi eksekusi: berurutan pada satu editor/store agar perubahan overlay, gesture dan editing tidak berkonflik. Setelah desain/rencana ditinjau, pilih metode eksekusi sesuai instruksi pengguna; jangan menganggap jawaban prioritas mobile sebagai izin deploy atau aktivasi AI.
