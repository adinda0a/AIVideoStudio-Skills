# Android integration module

Kode ini menghubungkan aplikasi Android AI Video Studio ke mesin skill lewat API JSON yang sama dengan konsol web.

> **Status:** source Kotlin ini **belum dikompilasi** di repo ini. Lingkungan build engine tidak punya JDK, Android SDK, atau Gradle plugin Android. Modul disiapkan untuk disalin ke proyek Gradle aplikasi. Lihat `docs/android-integration.md` untuk rencana lengkap.

## Isi

| File | Fungsi |
| --- | --- |
| `skills-client/src/main/java/.../SkillModels.kt` | Model JSON: project, timeline, clip, subtitle, execution record |
| `.../SkillsClient.kt` | HTTP client (`HttpURLConnection`): command, skill, plan, project, health |
| `.../EditorBridge.kt` | Kontrak untuk menerapkan project ke renderer dan preview |
| `.../Media3RenderPlan.kt` | Ubah `Project` menjadi rencana render untuk Media3 Transformer |
| `.../Media3Renderer.kt` | Implementasi `Media3Renderer`: EditedMediaItem + Composition + Transformer 1.5.1 |
| `.../TimelineSynchronizer.kt` | Sinkronisasi project engine ↔ editor, konflik revisi, diff |
| `.../MediaImportService.kt` | Import SAF + metadata `MediaMetadataRetriever` |
| `.../ExportController.kt` | State export, cek file hasil, daftar fitur yang belum didukung |
| `.../AudioSampleExtractor.kt` | Ekstraksi PCM + koordinator beat detection |
| `.../ProjectRepository.kt` | Autosave project dengan Room |
| `.../SkillsViewModel.kt` | State holder Compose (command, approval, undo/redo) |
| `.../FilmClient.kt` | HTTP client untuk `/api/film/*` |
| `.../FilmStudioViewModel.kt` | State holder Compose untuk produksi film |

## Cara pakai

1. Salin folder `skills-client` ke proyek Gradle aplikasi (atau tambahkan sebagai modul `:skills-client`).
2. Pastikan `kotlinx-serialization-json`, `androidx.lifecycle`, `androidx.room`, dan Media3 tersedia.
3. Tambahkan `<uses-permission android:name="android.permission.INTERNET" />`.
4. Daftarkan `Media3TransformerRenderer` sebagai `Media3Renderer` di `EditorBridge`.
5. Jalankan engine: `npm run build && npm run server`, lalu atur `SkillsClient(baseUrl = "http://<host>:3000")`.

## Media3

`build.gradle.kts` memakai `androidx.media3` **1.5.1** untuk `media3-transformer`, `media3-effect`, dan `media3-common`.

`Media3TransformerRenderer` mengimplementasikan:

- satu `EditedMediaItem` per clip dengan `setClippingConfiguration`,
- `Composition.Builder` dari sequence klip,
- `RgbAdjustment` sederhana untuk warna,
- export ke MP4 dengan listener + coroutine,
- `PlanCapabilityReporter` yang menyebut fitur yang belum diterapkan.

Fitur yang **belum** diterapkan renderer dan harus ditambahkan di aplikasi: speed, reverse, keyframe, transisi, mask, motion tracking, efek shader, subtitle overlay, dan audio mixing. UI harus menampilkan daftar ini sebelum export; jangan diam-diam membuang fitur.

## Batasan

- Tidak ada build Android di repo ini. Semua kode Kotlin belum diuji di perangkat.
- ExportController memakai file terbaru di folder output; aplikasi sebaiknya memberi path eksplisit.
- Polling project setelah command; belum ada push/WebSocket.
- Token/auth belum ada: jangan buka server ke internet tanpa menambahkan autentikasi.
- Film client sengaja memakai `JsonObject` agar schema tetap milik engine.
