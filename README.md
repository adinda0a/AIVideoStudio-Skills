# AIVideoStudio-Skills

Sistem **AI Skills** modular untuk aplikasi Android **AI Video Studio**. Repo ini berisi mesin skill yang nyata: registry, NLU bahasa Indonesia + Inggris, operasi timeline, verifikasi hasil, undo/redo, penyimpanan project, API JSON, dan jembatan ke aplikasi Android (Kotlin, Media3, Room, SAF).

Repo ini tidak merender video. Repo ini memiliki dan mengubah **model project** (timeline, clip, warna, efek, subtitle, beat) dan memverifikasi setiap perubahan. Renderer ada di aplikasi Android.

## Status jujur

| Bagian | Status |
| --- | --- |
| Skill registry, loader, validator, dependency, permission, engine, verifikasi, journal, versi | Berfungsi dan diuji |
| NLU Indonesia/Inggris, singkatan, typo, perintah campuran, konteks lanjutan, klarifikasi | Berfungsi dan diuji |
| 76 skill video, audio, subtitle, sosial, analisis, sistem | Berfungsi pada model timeline; diuji |
| Beat detection dari sampel PCM | Berfungsi dan diuji (algoritma energi); butuh PCM dari Android |
| AI image/video/enhancement/scene/tracking | Kode dan alur siap, **butuh provider + API key**; tanpa provider gagal dengan `PROVIDER_UNAVAILABLE` |
| Speech-to-text / terjemahan subtitle | Butuh provider; transcript manual sudah didukung |
| Render Media3, efek GPU, tracking visual | **Belum ada di repo ini**; lihat `docs/android-integration.md` |
| Integrasi Kotlin | Kode klien ada di `android/`, **belum dikompilasi** di lingkungan ini (tidak ada JDK/Android SDK) |

Pengujian: **67 test lulus** (`npm test`), mencakup timeline, engine, verifikasi, rollback, izin, persetujuan, undo/redo, save/load, NLU, beat detection, subtitle SRT/VTT, AI provider palsu, dan API.

## Mulai cepat

```bash
npm install
npm run build
npm test                 # 67 test
npm run server           # http://localhost:3000 (konsol web + API JSON)
npm run cli -- "bikin video ini lebih cinematic"
npm run cli -- --list
```

Konsol web di `http://localhost:3000` memakai API yang sama dengan aplikasi Android.

## Arsitektur singkat

```
Perintah pengguna (ID/EN)
        │
        ▼
NLU: normalize → entity → intent score → resolver ──► klarifikasi bila ambigu
        │
        ▼
SkillExecutionEngine
  validate skill + versi + parameter
  cek dependensi (skill & kapabilitas host)
  cek izin (permission) dan persetujuan (approval)
  jalankan skill pada DRAFT project
        │
        ▼
Verifikasi hasil pada state nyata ── gagal? → rollback otomatis
        │
        ▼
EditorService: commit + revisi + history (undo/redo) + simpan JSON
        │
        ▼
Journal (JSONL) + ExecutionRecord (status, verifikasi, error)
```

## Struktur repo

```
src/
  core/        registry, loader, validator, dependency, permission, engine,
               verifikasi, journal, version, error
  timeline/    model project + operasi nyata (trim, split, merge, speed, ...)
  audio/       deteksi beat dari PCM, fade, noise reduction, ducking
  subtitle/    SRT/VTT parser + operasi subtitle
  nlu/         normalisasi, entitas, lexicon intent, resolver, konteks
  skills/      76 skill bawaan (video, audio, subtitle, social, ai, system)
  editor/      EditorService: project, history, save/load
  api/         protokol JSON + konsol web
  manager.ts   fasad AIVideoStudioSkills
  server.ts    server HTTP
  cli.ts       klien command line
tests/         67 unit + integration test (node:test)
android/       klien Kotlin + adegan integrasi Media3/Room/SAF
docs/          arsitektur, API, NLU, keamanan, integrasi, katalog skill
```

## Dokumentasi

- [Arsitektur](docs/architecture.md)
- [API JSON](docs/api.md)
- [Pemahaman bahasa](docs/nlu.md)
- [Keamanan dan verifikasi](docs/security.md)
- [Membuat skill baru](docs/skill-authoring.md)
- [Integrasi Android](docs/android-integration.md)
- [Provider AI](docs/ai-providers.md)
- [Pengujian](docs/testing.md)
- [Katalog 76 skill](docs/skill-catalog.md) (dibuat otomatis: `npm run docs:skills`)

## Keamanan

- Setiap perintah divalidasi sebelum dijalankan.
- Izin default: edit boleh, hapus project dan AI berbayar **tidak** boleh.
- Skill destruktif butuh persetujuan pengguna.
- Verifikasi gagal → perubahan di-rollback, project tidak rusak.
- Tidak ada file pengguna yang dihapus. Hapus clip hanya menghapus entri timeline.
- Semua eksekusi dicatat di journal.

## Kebutuhan integrasi eksternal

1. **Renderer Android**: Media3 Transformer + MediaCodec + OpenGL ES untuk menerapkan timeline, efek, transisi, masking.
2. **Provider AI**: endpoint JSON untuk image/video generation, enhancement, scene detection, tracking, ASR, translation.
3. **PCM audio**: Media3/MediaCodec mengekstrak sampel untuk `audio.beat_detect`.
4. **Penyimpanan media**: Storage Access Framework untuk memilih dan membaca file.

Lihat [docs/android-integration.md](docs/android-integration.md) untuk cara menghubungkan semuanya.
