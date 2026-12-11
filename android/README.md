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
| `.../AudioSampleExtractor.kt` | Ekstraksi PCM + koordinator beat detection |
| `.../ProjectRepository.kt` | Autosave project dengan Room |
| `.../SkillsViewModel.kt` | State holder untuk Compose (command, approval, undo/redo) |

## Cara pakai

1. Salin folder `skills-client` ke proyek Gradle aplikasi (atau tambahkan sebagai modul `:skills-client`).
2. Pastikan `kotlinx-serialization-json`, `androidx.lifecycle`, dan `androidx.room` tersedia.
3. Tambahkan `<uses-permission android:name="android.permission.INTERNET" />`.
4. Implementasikan `EditorBridge` dengan Media3 Transformer.
5. Jalankan engine: `npm run build && npm run server`, lalu atur `SkillsClient(baseUrl = "http://<host>:3000")`.

## Batasan

- Tidak ada renderer di modul ini. `Media3RenderPlan` hanya menyiapkan data.
- Ekstraksi PCM konkret bergantung pipeline audio aplikasi; antarmuka sudah disiapkan.
- Polling project setelah command; belum ada push/WebSocket.
- Token/auth belum ada: jangan buka server ke internet tanpa menambahkan autentikasi.
