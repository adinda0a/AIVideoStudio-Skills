# Pengujian

```bash
npm install
npm test          # build + node --test "dist/tests/*.test.js"
```

Hasil terakhir: **67 test, 0 gagal**.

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

## Yang tidak diuji di sini

- Render video dan efek GPU (tidak ada Android SDK di lingkungan ini).
- Panggilan provider AI nyata (butuh kunci vendor). Alur diuji dengan provider palsu.
- Kompilasi kode Kotlin di `android/`.
- UI Compose.
- Server HTTP lewat socket (routing diuji langsung melalui `handleApiRequest`); server sudah dijalankan manual dan mengembalikan health + command yang benar.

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
