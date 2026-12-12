# Pengujian

```bash
npm install
npm test          # build + node --test "dist/tests/*.test.js"
```

Hasil terakhir: **114 test, 0 gagal** (Phase 3.1 menambah 2 test pipeline media).

## Cakupan

| File | Yang diuji |
| --- | --- |
| `tests/version.test.ts` | semver, range `^ ~ x`, pemilihan versi tertinggi |
| `tests/timeline.test.ts` | trim, split, merge, speed, crop, warna, efek, keyframe, transisi, celah, snap beat, preset cinematic/social, fit durasi |
| `tests/engine.test.ts` | validasi, izin, approval, rollback verifikasi, dry run, undo/redo, save/load, journal, dependensi |
| `tests/nlu.test.ts` | 10 contoh perintah, typo, singkatan, campuran bahasa, konteks lanjutan, klarifikasi, unknown, save |
| `tests/audio.test.ts` | beat detection pada click track 120 BPM, audio terlalu pendek, beat sync, volume/fade/noise/voice, ducking, analisis audio |
| `tests/subtitle.test.ts` | SRT/VTT round-trip, subtitle otomatis dari segment, pemecahan cue panjang, tanpa provider, terjemahan provider, import/edit/animasi/export, shift/normalize |
| `tests/ai.test.ts` | provider palsu: image gen menambah aset+clip, tanpa provider gagal, scene detection memotong clip, tracking tersimpan, background removal, output buruk → rollback, creative suggestions |
| `tests/api.test.ts` | health, skills, detail skill, command (executed/clarify/unknown), approval, plan multi-langkah, select, 404 |
| `tests/integration.test.ts` | sesi edit penuh + save + reload, loader modul eksternal, versi ganda registry, manifest invalid, siklus dependensi, round-trip JSON project |
| `tests/bridge.test.ts` | registry + loader, capability matching + limit, terjemahan body/header (kunci diredaksi), auth kurang env, error 401/429/5xx, retry, timeout, normalizer, host adapter, verifikasi durasi, preset nonaktif |
| `tests/film.test.ts` | genre + story deterministik, 13 preset gaya, movement beralasan, script + revisi dialog, kontinuitas, 13 field storyboard, cinematography, karakter terkunci, animation/lip sync, audio timing, quality review |
| `tests/film-pipeline.test.ts` | idea → storyboard, pause/resume, stage blocking, generate lewat host palsu, revisi satu dialog, ganti kamera/kostum, ubah durasi, regenerate satu scene, quality + export, persistensi |
| `tests/bridge-api.test.ts` | health adapter, katalog, detail, gap, generate tanpa provider, route film (create/advance/pause/quality/export/error) |
| `tests/jobs.test.ts` | submit, poll, cancel, webhook, persistensi job |
| `tests/assets.test.ts` | import file, probe WAV/PNG, pencarian, download data URI, penghapusan dengan persetujuan |
| `tests/studio.test.ts` | pipeline provider → job → download aset → attach job |
| `tests/assistant.test.ts` | perencanaan perintah trim, klarifikasi tanpa clip |
| `tests/media-pipeline.test.ts` | unduh aset HTTP nyata, simpan file, tambah clip, resume job DOWNLOADING |
| `tests/android-bridge.test.ts` | kontrak JSON project + film untuk model Kotlin, keberadaan API di `FilmClient`/`FilmStudioViewModel`, pemakaian Media3 di renderer, versi Media3 1.5.1 |

## Yang tidak diuji di sini

- Render video dan efek GPU (tidak ada Android SDK di lingkungan ini).
- Panggilan provider AI nyata (butuh kunci vendor). Alur diuji dengan provider palsu.
- Kompilasi kode Kotlin di `android/`.
- UI Compose.
- Server HTTP lewat socket (routing diuji langsung melalui `handleApiRequest`); server sudah dijalankan manual dan mengembalikan health + command yang benar.
- Provider AI nyata dan adapter vendor nyata. Semua test provider memakai mock atau host palsu, terpisah dari kode adapter.
- Render Media3 dan kualitas gambar hasil render.

## Mock vs provider nyata

- Test bridge memakai `fetch` palsu dan `HostHandler` palsu. Tidak ada panggilan jaringan.
- Test film memakai host palsu yang mengembalikan URI lokal.
- Test Android adalah **contract test offline**, bukan hasil kompilasi Kotlin. Ia memeriksa field JSON dan deklarasi sumber, bukan perilaku Media3 di perangkat.
- Tidak ada test yang boleh lulus dengan mengarang URI media. Verifikasi bridge menolak hasil tanpa aset atau job id.

## Menambah test

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeManager } from './helpers.js';

test('nama test', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const record = await manager.executeSkill('video.trim', { edge: 'start', amount: 1 });
    assert.equal(record.status, 'success');
  } finally {
    await cleanup();
  }
});
```

Aturan: setiap skill baru butuh minimal satu test sukses dan satu test penolakan. Jangan melemahkan assertion untuk membuat test lulus.
