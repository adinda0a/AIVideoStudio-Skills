# Provider AI

Repo ini tidak menyertakan model AI. Skill AI hanya berjalan bila ada provider yang terdaftar dan terkonfigurasi. Tanpa provider, skill berhenti dengan `PROVIDER_UNAVAILABLE` beserta daftar kapabilitas yang dibutuhkan. Itu bukan kegagalan palsu: tidak ada media yang dibuat.

## Kapabilitas

`image-generation`, `video-generation`, `background-removal`, `object-removal`, `image-enhancement`, `video-enhancement`, `scene-detection`, `subject-detection`, `tracking`, `creative-suggestion`, `speech-to-text`, `translation`.

## Kontrak HTTP

`HttpAiProvider` mengirim:

```http
POST {baseUrl}{pathTemplate}
content-type: application/json
authorization: Bearer {apiKey}

{
  "capability": "image-generation",
  "model": "nama-model",
  "payload": { "prompt": "sunset over the sea", "width": 1080, "height": 1920 }
}
```

`pathTemplate` default `/{capability}`, bisa diubah dengan `AIVS_AI_PATH_TEMPLATE`.

Balasan yang diterima: `{ "output": { ... } }` atau objek output langsung.

## Bentuk output per kapabilitas

| Kapabilitas | Output minimum |
| --- | --- |
| `image-generation` | `{ "uri": "https://... atau content://..." , "width"?, "height"? }` |
| `video-generation` | `{ "uri": "...", "duration"?, "width"?, "height"? }` |
| `background-removal` | `{ "maskUri": "..." }` |
| `object-removal` | `{ "maskUri": "..." }` |
| `image-enhancement` / `video-enhancement` | `{ "processedUri"?: "..." }` |
| `scene-detection` | `{ "scenes": [{ "start": 0, "end": 3.2, "label": "intro" }] }` |
| `subject-detection` | `{ "subjects": [{ "label": "person", "confidence": 0.9 }] }` |
| `tracking` | `{ "points": [{ "time": 0.0, "x": 0.5, "y": 0.4, "scale": 1.0 }] }` |
| `creative-suggestion` | `{ "suggestions": [{ "idea": "...", "reason": "..." }] }` |
| `speech-to-text` | `{ "segments": [{ "start": 0, "end": 1.5, "text": "..." }] }` |
| `translation` | `{ "translations": { "cue-id": "teks terjemahan" } }` |

Bila field wajib tidak ada, skill gagal dengan `SKILL_FAILED` dan perubahan di-rollback.

## Konfigurasi

```bash
export AIVS_AI_BASE_URL="https://provider.example.com/v1"
export AIVS_AI_API_KEY="..."            # jangan commit
export AIVS_AI_MODEL="model-name"
export AIVS_AI_CAPABILITIES="image-generation,video-generation,scene-detection,tracking,translation,speech-to-text"
export AIVS_AI_PROVIDER_ID="vendor-name"
export AIVS_AI_PATH_TEMPLATE="/{capability}"
```

Registry dibuat otomatis oleh `AIVideoStudioSkills.create()` lewat `createAiRegistryFromEnv()`. Untuk kode/tes, daftarkan provider sendiri:

```ts
const registry = new AiProviderRegistry();
registry.register(new HttpAiProvider({ ... }));
const manager = await AIVideoStudioSkills.create({ aiRegistry: registry });
```

## Izin

Memanggil provider butuh izin `ai:network`; membuat/menghapus media dengan AI butuh `ai:generate`. Keduanya tidak diberikan secara default.

## Batasan

- Hanya pola request/response JSON. Streaming belum didukung.
- Timeout 60 detik, tanpa retry otomatis.
- Belum ada penagihan/kuota; aplikasi Android harus menambahkan kontrol biaya.
- Kebijakan privasi media ditentukan provider; dokumentasikan ke pengguna.

## Pengujian tanpa provider asli

Test memakai `FakeProvider` di `tests/helpers.ts` untuk membuktikan alur: provider dipanggil, hasil divalidasi, aset ditambahkan, verifikasi berjalan. Itu adalah test, bukan provider produksi.
