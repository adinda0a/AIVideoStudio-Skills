# AIVideoStudio-Skills

Sistem **AI Skills** modular untuk aplikasi Android **AI Video Studio**. Repo ini berisi mesin skill yang nyata: registry, NLU bahasa Indonesia + Inggris, operasi timeline, verifikasi hasil, undo/redo, penyimpanan project, API JSON, **universal integration bridge** untuk banyak provider AI, **studio produksi film AI**, dan jembatan ke aplikasi Android (Kotlin, Media3, Room, SAF).

Repo ini tidak merender video. Repo ini memiliki dan mengubah **model project** (timeline, clip, warna, efek, subtitle, beat) dan **dokumen produksi film** (cerita, script, karakter, storyboard, sinematografi, audio), lalu memverifikasi setiap perubahan. Renderer ada di aplikasi Android.

## Status jujur

| Bagian | Status |
| --- | --- |
| Skill registry, loader, validator, dependency, permission, engine, verifikasi, journal, versi | Berfungsi dan diuji |
| NLU Indonesia/Inggris, singkatan, typo, perintah campuran, konteks lanjutan, klarifikasi | Berfungsi dan diuji |
| 85 skill video, audio, subtitle, sosial, analisis, sistem, bridge, film | Berfungsi pada model/dokumen; diuji |
| Beat detection dari sampel PCM | Berfungsi dan diuji (algoritma energi); butuh PCM dari Android |
| AI image/video/enhancement/scene/tracking | Kode dan alur siap, **butuh provider + API key**; tanpa provider gagal dengan `PROVIDER_UNAVAILABLE` |
| Universal adapter bridge (registry, matching, auth, retry, normalizer, verifikasi) | Berfungsi dan diuji dengan mock |
| Adapter provider nyata (video, image, TTS, STT, music, Meta Muse Image) | Konfigurasi nyata, **nonaktif** sampai env diisi; belum diuji ke vendor nyata |
| Film studio: story → script → storyboard → sinematografi → audio → quality | Berfungsi dan diuji |
| Scene generation film | Kode nyata lewat bridge; **butuh adapter configured** |
| Render Media3, efek GPU, assembly video, mix audio | **Belum ada di repo ini**; lihat `docs/android-integration.md` |
| Integrasi Kotlin (renderer, sync, import, export, film VM) | Kode ada di `android/`, **belum dikompilasi** (tidak ada JDK/Android SDK) |

Pengujian: **136 test lulus** (`npm test`), mencakup timeline, engine, verifikasi, rollback, izin, persetujuan, undo/redo, save/load, NLU, beat detection, subtitle SRT/VTT, AI provider palsu, bridge (registry, matching, auth, retry, normalizer, error), film (story, script, storyboard, kamera, karakter, audio, pipeline, kualitas), API, kontrak Android, dan Universal Skills (loader, registry, installer, dependency, permission, version, fallback).

## Mulai cepat

```bash
npm install
npm run build
npm test                 # 136 test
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

Provider AI  ◄── Universal Bridge (adapter, matching, auth, retry,
Film Studio  ◄──  normalizer, verifikasi) ◄── perintah universal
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
  skills/      85 skill bawaan (video, audio, subtitle, social, ai, system,
               bridge, film)
  bridge/      adapter registry/loader/manager, capability matching, auth,
               translator, normalizer, retry, preset provider
  film/        story, script, storyboard, cinematography, characters,
               animation, audio, tokusatsu, scene generation, pipeline
  editor/      EditorService: project, history, save/load
  api/         protokol JSON + konsol web
  manager.ts   fasad AIVideoStudioSkills
  server.ts    server HTTP
  cli.ts       klien command line
tests/         136 unit + integration test (node:test)
android/       klien Kotlin + adegan integrasi Media3/Room/SAF/film
docs/          arsitektur, API, NLU, bridge, film, keamanan, integrasi, katalog
```

## Dokumentasi

- [Arsitektur](docs/architecture.md)
- [API JSON](docs/api.md)
- [Pemahaman bahasa](docs/nlu.md)
- [Universal integration bridge](docs/bridge.md)
- [Studio produksi film](docs/film-production.md)
- [Keamanan dan verifikasi](docs/security.md)
- [Membuat skill baru](docs/skill-authoring.md)
- [Integrasi Android](docs/android-integration.md)
- [Provider AI](docs/ai-providers.md)
- [Pengujian](docs/testing.md)
- [Katalog 85 skill](docs/skill-catalog.md) (dibuat otomatis: `npm run docs:skills`)
- [Universal Skills](docs/universal-skills.md)
- [Using SKILL.md in other AI tools](docs/using-skill-md.md)
- [Phase 7 report](docs/phase7-report.md)

## SKILL.md

Entry point: [`SKILL.md`](SKILL.md). It points to the main Skill at
[`skills/universal-ai-skills/SKILL.md`](skills/universal-ai-skills/SKILL.md).
Any AI tool that reads Markdown can use these files. See
[Using SKILL.md](docs/using-skill-md.md).

## Keamanan

- Setiap perintah divalidasi sebelum dijalankan.
- Izin default: edit boleh, hapus project dan AI berbayar **tidak** boleh.
- Skill destruktif butuh persetujuan pengguna.
- Verifikasi gagal → perubahan di-rollback, project tidak rusak.
- Tidak ada file pengguna yang dihapus. Hapus clip hanya menghapus entri timeline.
- Semua eksekusi dicatat di journal.
- Kunci provider hanya dibaca dari environment, tidak ditulis ke file atau log, dan diredaksi.

## Kebutuhan integrasi eksternal

1. **Renderer Android**: Media3 Transformer 1.5.1 + MediaCodec + OpenGL ES untuk menerapkan timeline, efek, transisi, masking.
2. **Provider AI**: endpoint JSON untuk image/video generation, TTS, STT, music, enhancement, scene detection, tracking, ASR, translation. Daftarkan lewat adapter (`docs/bridge.md`).
3. **PCM audio**: Media3/MediaCodec mengekstrak sampel untuk `audio.beat_detect`.
4. **Penyimpanan media**: Storage Access Framework untuk memilih dan membaca file.

Lihat [docs/android-integration.md](docs/android-integration.md) untuk cara menghubungkan semuanya.
