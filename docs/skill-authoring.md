# Membuat skill baru

## 1. Manifest

```ts
import { defineSkill, CLIP_PARAM, clipVerification, resolveSingleClip } from '../src/skills/helpers.js';
import { setColor } from '../src/timeline/ops.js';

export const mySkill = defineSkill(
  {
    id: 'video.warm_tone',            // domain.aksi, huruf kecil
    name: 'Warm tone',
    version: '1.0.0',                 // semver
    category: 'video',                // analysis|video|audio|subtitle|ai|social|system
    description: 'Warm the colour of one clip by a small amount.',
    parameters: {
      clipId: CLIP_PARAM,
      amount: { type: 'number', description: 'Warmth, 0 - 1.', default: 0.2, minimum: 0, maximum: 1 },
    },
    input: { requires: ['project', 'timeline', 'clips'], description: 'A project with a clip.' },
    output: { describes: 'Applied temperature.', fields: ['clipId', 'temperature'] },
    dependencies: { skills: [], capabilities: [] },
    permissions: ['project:read', 'timeline:write'],
    examples: [{ utterance: 'Bikin warnanya lebih hangat.', params: { amount: 0.2 } }],
    instructions: 'Use when the user asks for a warmer image. Do not exceed 0.4.',
  },
  async (context) => {
    const clip = resolveSingleClip(context, { kinds: ['video'] });
    const result = setColor(context.project, clip.id, { temperature: context.params.amount as number });
    return {
      summary: `Membuat "${clip.name}" lebih hangat (${result.color.temperature}).`,
      data: { clipId: clip.id, temperature: result.color.temperature },
      verifications: [
        clipVerification(clip, 'color.temperature', result.color.temperature, 'within', 0.005),
      ],
    };
  },
);
```

## 2. Aturan yang divalidasi

- `id` cocok `^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$`
- `version` semver (`1.0.0`)
- `description` minimal 10 karakter
- kategori valid; minimal satu `examples`; `instructions` minimal 10 karakter
- setiap parameter punya `description`; enum punya `values`; default harus valid
- `permissions` hanya dari daftar izin yang dikenal
- `execute` harus fungsi

Registry menolak skill yang melanggar dengan pesan per field.

## 3. Tipe parameter

`number`, `integer`, `boolean`, `string`, `enum` (dengan `values`), `clipRef`, `clipRefList`, `trackRef`, `path`, `numberList`, `json`.

String angka diterima dan dikonversi. Kunci tak dikenal ditolak — jangan kirim parameter yang tidak dideklarasikan.

## 4. Menulis `execute`

- Baca/mutasi `context.project` (draft). Engine yang menyimpan.
- Jangan menulis file, jangan memanggil jaringan langsung. Untuk AI gunakan `context.ai.run(capability, payload)`.
- Untuk undo/redo/save/load gunakan `context.engine`.
- Hasil wajib punya `summary` yang jelas untuk pengguna.
- Sertakan `verifications` yang membuktikan perubahan. Jangan memverifikasi nilai terhadap dirinya sendiri.

## 5. Verifikasi

```ts
{ kind: 'clip-property', clipId, path: 'color.brightness', op: 'within', value: 0.1, tolerance: 0.005 }
{ kind: 'project-property', path: 'settings.aspectRatio', op: 'eq', value: '9:16' }
{ kind: 'clip-count', op: 'eq', value: 3 }
{ kind: 'cue-count', op: 'gte', value: 1 }
{ kind: 'beat-count', op: 'gt', value: 0 }
{ kind: 'data-field', path: 'output.path', op: 'exists' }
{ kind: 'file-exists', path: '/abs/path.aivs.json' }
```

Operator: `eq`, `gt`, `gte`, `lt`, `lte`, `within`, `exists`, `changed`, `contains` (array berisi nilai atau objek dengan `type`/`id`/`name` sama).

## 6. Dependensi

```ts
dependencies: { skills: ['audio.beat_detect'], capabilities: ['media3-transformer'] }
```

Skill tidak akan berjalan bila dependensi tidak siap (`DEPENDENCY_UNRESOLVED`).

## 7. Mendaftarkan skill

Bawaan: tambahkan ke `src/skills/index.ts`.

Eksternal: buat modul JavaScript yang mengekspor array.

```js
export const skills = [mySkill];
```

Lalu:

```bash
AIVS_SKILLS_DIR=/path/to/skills npm run server
```

Validasi tetap sama; skill rusak dilaporkan di `/api/health`? Tidak — gunakan `loader.history()` atau `loader.assertClean()` di test/CI.

## 8. Test

Buat file di `tests/` dengan `node:test`. Minimal:

1. eksekusi sukses dan nilainya benar,
2. parameter salah ditolak,
3. izin kurang ditolak,
4. verifikasi gagal → rollback.

Gunakan helper `makeManager()` dan `registerSkill()` dari `tests/helpers.ts`.
