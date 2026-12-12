# Integrasi Android

Repo ini berisi **mesin skill**. Aplikasi Android memegang UI, media, dan renderer. Dokumen ini menjelaskan cara menghubungkan keduanya, apa yang sudah ada, dan apa yang harus dibuat di sisi aplikasi.

## Pilihan topologi

**A. Engine di perangkat** (disarankan untuk produksi)

- Modul `android/skills-client` + engine TypeScript yang dijalankan di host lain, atau port engine ke Kotlin nanti.
- Saat ini engine berjalan sebagai proses Node. Untuk 100% offline, engine harus diporting ke Kotlin; logika dan kontraknya sudah stabil.

**B. Engine di server lokal/LAN** (dipakai sekarang)

- Server Node berjalan di perangkat pengembang atau di LAN.
- Aplikasi memanggil `POST /api/command` dan menerima `ExecutionRecord`.
- Cocok untuk pengembangan dan demo.

**C. Engine tertanam via WebView/QuickJS** — tidak disarankan: boros dan sulit dites.

## Kontrak data

Model project di Kotlin (`SkillModels.kt`) mengikuti `src/timeline/model.ts`. Field utama:

```kotlin
@Serializable data class Project(
  val schemaVersion: Int, val id: String, val name: String,
  val revision: Int, val settings: ProjectSettings,
  val assets: List<MediaAsset>, val tracks: List<Track>,
  val subtitles: SubtitleTrack, val beats: List<BeatMarker>,
  val appliedPresets: List<String> = emptyList()
)
```

Semua waktu dalam **detik** (`Double`).

## Alur AI Auto Edit

1. Pengguna bicara/mengetik: "Bikin video ini lebih cinematic."
2. `SkillsClient.command(text)` → server.
3. Server: NLU → pilih skill → validasi → eksekusi pada draft → verifikasi → commit.
4. Balasan berisi `status`, `message`, `record.verifications`, dan `plan`.
5. `TimelineStateHolder` menerapkan project baru ke UI (Compose) dan memicu rebuild render plan.
6. `Media3Renderer` (dibuat di aplikasi) menerapkan perubahan.

Jika `status == "approval_required"`, tampilkan dialog. Kirim ulang dengan `approved = true`.

Jika `status == "clarify"`, tampilkan `question` dan `options`.

## Alur Manual Editor + AI Co-Editor

- Edit manual memakai `EditorCommands` lokal (drag, trim, split).
- Sebelum meminta AI mengubah bagian tertentu, kirim pilihan: `POST /api/select {clipIds}`.
- AI hanya mengubah draft di server; hasil dikembalikan sebagai project baru dengan `revision` naik.
- Undo/redo: `system.undo` / `system.redo` memakai history server. Untuk edit manual lokal, simpan snapshot lokal dan kirim project ke server setelah settle (debounce) lewat endpoint project baru — belum ada di API; gunakan `POST /api/plan` + skill yang sesuai, atau tambahkan endpoint `PUT /api/project` bila diperlukan.

## Render: Media3 Transformer

Engine menyimpan parameter, bukan piksel. Renderer harus:

| Data | API Android |
| --- | --- |
| Potong & susun clip | `EditedMediaItem.Builder.setClippingConfiguration` / `Composition` |
| Kecepatan | `SpeedChangeEffect` atau `setSpeed` pada Media3 Transformer |
| Warna (brightness/contrast/saturation/temperature/gamma) | `RgbAdjustment`/`HslAdjustment` atau custom `GlEffect` |
| Blur, sharpen, vignette, grain, glitch, VHS, glow | `GlEffect` kustom (OpenGL ES shader) |
| Transisi | `Crossfade`/`Presentation` di `Composition` |
| Masking & background removal | `GlEffect` dengan mask texture dari `maskUri` |
| Tracking | `OverlayEffect`/transform per keyframe dari `clip.tracking.points` |
| Subtitle | `OverlayEffect` + `TextOverlay` / `SubtitlePainter` |
| Fade audio | `VolumeScalingAudioProcessor` atau `audio-fade-in/out` effect |
| Noise reduction / voice enhance | `AudioProcessor` (mis. RNNoise, EQ, compressor) |

`Media3RenderPlan.kt` mengubah `Project` menjadi daftar `RenderClip` (uri, sumber in/out, timeline start, speed, volume, efek). Itu input untuk implementasi Transformer di aplikasi.

## Audio untuk beat detection

1. Dekode audio (Media3 `Transformer`/`ExoPlayer` audio sink atau `MediaExtractor` + `MediaCodec`).
2. Konversi ke mono float `-1..1`.
3. Kirim ke:

```json
POST /api/skill
{ "skillId": "audio.beat_detect", "params": { "samples": [0.0, 0.12, ...], "sampleRate": 44100 } }
```

Untuk file besar, kirim per bagian (mis. 30 detik) lalu gabungkan; atau port `detectBeats` ke Kotlin (algoritmanya kecil: energi per frame 20 ms, flux positif, tempo dari median interval).

Tanpa sampel, skill ini menolak dengan `MEDIA_REQUIRED`/klarifikasi. Itu disengaja: tidak ada deteksi palsu.

## Storage Access Framework

- Pilih media: `ActivityResultContracts.OpenMultipleDocuments` dengan `arrayOf("video/*","audio/*","image/*")`.
- Simpan uri yang dapat dibaca persisten: `takePersistableUriPermission`.
- Kirim `uri` sebagai `asset.uri` ke project (skill `video.add_clip` menerima `assetId`, jadi daftarkan aset di project lebih dulu).
- File project JSON disimpan di `filesDir` atau folder SAF pilihan pengguna. Engine memakai path absolut; di Android, ekspor/impor file project dilakukan aplikasi.

## Room

`ProjectRepository.kt` menyediakan autosave:

```kotlin
@Entity(tableName = "projects")
data class ProjectEntity(
  @PrimaryKey val id: String,
  val name: String,
  val revision: Int,
  val json: String,
  val updatedAt: Long
)
```

Simpan project setelah `executionId` berhasil; simpan juga snapshot sebelum AI berjalan bila ingin undo lokal.

## Kotlin client

```kotlin
val client = SkillsClient(baseUrl = "http://192.168.1.10:3000")
val outcome = client.command("potong bagian awal sedikit")
when (outcome.status) {
  "executed" -> state.applyProject(client.project())
  "clarify" -> ui.showQuestion(outcome.question, outcome.options)
  "approval_required" -> ui.showApproval { client.command(text, approved = true) }
  else -> ui.showError(outcome.message)
}
```

`SkillsClient` memakai `HttpURLConnection` (tanpa dependensi tambahan) dan `kotlinx.serialization` untuk parsing. Panggilan jaringan dilakukan di `Dispatchers.IO`.

## Izin Android

| Izin skill | Padanan Android |
| --- | --- |
| `media:read` | `READ_MEDIA_VIDEO`, `READ_MEDIA_AUDIO`, SAF |
| `media:write` | SAF / `MediaStore` |
| `ai:network` | `INTERNET` + persetujuan pengguna |
| `ai:generate` | persetujuan berbayar / kuota |
| `project:delete` | konfirmasi dialog + hapus file project saja |

## Renderer, sinkronisasi, import, export (Phase 2)

| File | Peran | Status |
| --- | --- | --- |
| `Media3Renderer.kt` | `Media3TransformerRenderer`: clipping, `Composition`, `RgbAdjustment`, export MP4, laporan fitur yang belum didukung | Belum dikompilasi |
| `TimelineSynchronizer.kt` | Terapkan project terverifikasi, deteksi konflik revisi, diff clip | Belum dikompilasi |
| `MediaImportService.kt` | Salin file SAF ke storage aplikasi + metadata durasi/resolusi/audio | Belum dikompilasi |
| `ExportController.kt` | State flow export, validasi file hasil, daftar fitur yang hilang | Belum dikompilasi |
| `FilmClient.kt` | Panggilan `/api/film/*` | Belum dikompilasi |
| `FilmStudioViewModel.kt` | State Compose: stage, shot terbuat/terencana, quality report | Belum dikompilasi |

Aturan sinkronisasi:

- Engine adalah sumber kebenaran untuk edit yang sudah diverifikasi.
- Jika revisi lokal lebih tinggi dari revisi engine, `TimelineSynchronizer` mengembalikan `Conflict`; jangan timpa.
- Setelah apply berhasil, autosave Room dijalankan.
- Renderer harus melaporkan fitur yang tidak bisa diterapkan lewat `PlanCapabilityReporter`.

## Yang belum ada di repo

- Kompilasi dan pengujian perangkat untuk renderer Media3, efek GPU, import, dan export.
- Ekstraksi PCM konkret (bergantung pipeline aplikasi).
- Polling job provider asynchronous.
- Port engine ke Kotlin.
- Kompilasi modul Kotlin: lingkungan ini tidak punya JDK/Android SDK. Modul `android/skills-client` disiapkan untuk dimasukkan ke proyek Gradle aplikasi.

## Langkah menambahkan ke aplikasi

1. Salin `android/skills-client` ke proyek Gradle Anda.
2. Tambahkan dependency: `kotlinx-serialization-json`, `androidx.media3:media3-transformer`, `androidx.room:room-runtime` (opsional).
3. Tambahkan `INTERNET` di manifest.
4. Implementasikan `EditorBridge` untuk menerapkan `Project` ke renderer.
5. Jalankan engine: `npm run server` (LAN) atau port engine ke Kotlin.
