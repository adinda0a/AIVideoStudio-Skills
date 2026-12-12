# Universal AI Skills Integration Bridge

Bridge menghubungkan Skill engine ke banyak platform tanpa menganggap semua platform punya API yang sama. Setiap adapter mendeskripsikan kemampuannya sendiri; bridge memilih adapter, menerjemahkan perintah, menjalankan dengan timeout dan retry, menormalkan hasil, lalu memverifikasi.

## Yang benar-benar dijalankan

| Bagian | Status |
| --- | --- |
| `AdapterRegistry`, `AdapterLoader`, `AdapterManager` | Berfungsi dan diuji |
| Capability discovery + matching + limit | Berfungsi dan diuji |
| Authentication dari environment | Berfungsi dan diuji (tanpa menyimpan kunci) |
| Request translator + response normalizer | Berfungsi dan diuji |
| Error mapping, retry, timeout | Berfungsi dan diuji |
| Execution logging, verification | Berfungsi dan diuji |
| Adapter HTTP generik | Berfungsi; **belum diuji ke vendor nyata** |
| Adapter host Android | Berfungsi lewat handler; test memakai host palsu |
| Preset vendor | Konfigurasi nyata, **nonaktif** sampai env diisi |
| Job asynchronous | Implementasi: submit, poll, cancel, webhook, resume, timeout |
| Webhook provider | Implementasi: payload status diterapkan ke job |

Tidak ada endpoint privat, autentikasi yang dilewati, atau reverse engineering di repo ini.

## Arsitektur

```
UniversalCommand
      │
      ▼
AdapterManager
  1. validateCommand            (field wajib per jenis perintah)
  2. registry.forCommand        (adapter yang mendukung)
  3. rankAdapters               (configured, fitur, limit)
  4. ensureConfigured           (env kunci/base URL ada)
  5. adapter.translate          (URL, header, body)
  6. HTTP / host invoke         (timeout + retry)
  7. adapter.normalize          (media URI / job id / teks)
  8. verifyResult               (jenis output, aset/job, durasi)
  9. BridgeExecution + log
```

Jika satu langkah gagal, hasilnya `status: "failed"` dengan kode stabil. Tidak ada URL media yang dikarang.

## Perintah universal

`src/bridge/types.ts`

```ts
type UniversalCommandKind =
  | 'text-to-video' | 'image-to-video' | 'video-to-video'
  | 'text-to-image' | 'image-edit'
  | 'character-generation' | 'scene-generation'
  | 'camera-movement' | 'animation'
  | 'dialogue' | 'voice-generation' | 'music-generation' | 'sound-effects'
  | 'speech-to-text'
  | 'video-editing' | 'subtitle-generation' | 'export';
```

```ts
interface UniversalCommand {
  kind: UniversalCommandKind;
  prompt?: string;
  negativePrompt?: string;
  imageUri?: string;
  videoUri?: string;
  audioUri?: string;
  text?: string;
  language?: string;
  durationSeconds?: number;
  aspectRatio?: string;            // "16:9"
  resolution?: { width: number; height: number };
  seed?: number;
  fps?: number;
  characterId?: string;
  sceneId?: string;
  shotId?: string;
  camera?: { shotSize?; movement?; lensMm?; angle?; motivation? };
  style?: string;
  voice?: { voiceId?; gender?; age?; emotion?; language?; speed? };
  target?: { format?; codec?; width?; height?; fps?; bitrateKbps? };
  extras?: Record<string, unknown>;   // hanya untuk adapter terpilih
}
```

Input wajib per jenis ada di `COMMAND_REQUIRES` dan `validateCommand()`:

- `image-to-video` butuh `imageUri`
- `video-to-video` butuh `videoUri` dan prompt
- `voice-generation` / `dialogue` butuh `text` atau prompt
- `export` / `video-editing` butuh project di `extras`
- `speech-to-text` butuh `audioUri` atau `videoUri`

## Hasil universal

```ts
interface UniversalResult {
  adapterId: string;
  command: UniversalCommandKind;
  media: {
    kind: 'video' | 'image' | 'audio' | 'text' | 'subtitle' | 'job';
    uri?: string;
    mimeType?: string;
    width?: number;
    height?: number;
    durationSeconds?: number;
    text?: string;
    jobId?: string;
    pending?: boolean;
  };
  model?: string;
  usage?: { latencyMs?: number; costUsd?: number; units?: number };
}
```

`pending: true` berarti provider menerima job tetapi aset belum ada. Ini bukan sukses produksi.

## Adapter

Setiap adapter punya manifest:

```ts
interface AdapterManifest {
  id: string;                  // "http-video-generic"
  name: string;
  version: string;             // semver
  vendor: string;
  transport: 'http' | 'host' | 'custom';
  capabilities: {
    commands: UniversalCommandKind[];
    features: BridgeFeature[];
    limits: { maxDurationSeconds?; minDurationSeconds?; maxWidth?; maxHeight?; aspectRatios?; maxBatchSize? };
    outputs: MediaOutputKind[];
  };
  auth: AdapterAuthScheme;     // none | bearer | header | query (dari env)
  docsUrl?: string;
  local?: boolean;
  notes?: string;
}
```

Fitur yang dicatat: `character-reference`, `style-reference`, `camera-control`, `negative-prompt`, `seed-control`, `lip-sync`, `voice-cloning`, `async-job`, `webhook`, `batch`, `streaming`, `local-only`.

### Adapter HTTP generik

`HttpBridgeAdapter` cocok untuk vendor yang menerima JSON dan menjawab JSON. Perbedaan vendor adalah konfigurasi:

```json
{
  "id": "vendor-video",
  "name": "Vendor video",
  "vendor": "vendor",
  "baseUrlEnv": "VENDOR_BASE_URL",
  "path": "/v1/videos",
  "auth": { "type": "bearer", "envVar": "VENDOR_API_KEY" },
  "commands": ["text-to-video", "image-to-video"],
  "features": ["seed-control", "async-job"],
  "outputs": ["video"],
  "bodyMap": { "prompt": "prompt", "seconds": "durationSeconds", "image": "imageUri" },
  "response": { "uri": ["data.0.url", "url"], "jobId": ["id"] },
  "body": { "model": "vendor-video-1" }
}
```

Muat dari file:

```ts
const loader = new AdapterLoader(registry, process.env);
await loader.loadFile('./adapters.json');
```

File boleh berupa array atau `{ "adapters": [ ... ] }`. Definisi yang salah ditolak dengan daftar alasan; adapter lain tetap dimuat.

### Adapter host

`HostBridgeAdapter` menjalankan pekerjaan di proses aplikasi (Android, desktop, test). Aplikasi mendaftarkan handler:

```ts
const bridge = new AdapterManager();
bridge.attachHost({
  id: 'android-media3',
  name: 'Android Media3',
  capabilities: { commands: ['export', 'video-editing', 'text-to-video'], features: ['local-only'], outputs: ['video'] },
  async invoke(command, context) {
    // jalankan renderer; kembalikan { status, body: { uri, durationSeconds } }
  },
});
```

Tanpa handler, adapter melaporkan `configured: false`, bukan bekerja diam-diam.

## Capability matching

`rankAdapters()` memberi skor:

- adapter configured +100
- jumlah fitur yang didukung
- semua fitur yang diminta ada +20, tiap celah -5
- melanggar limit -20 per limit

`bestAdapter()` memilih ranking teratas yang tidak melanggar limit keras. `explainCapabilityGap()` menyebut setiap adapter dan alasannya:

```json
{
  "command": "text-to-video",
  "reason": "No registered adapter can run \"text-to-video\".",
  "adapters": [
    { "adapterId": "http-video-generic", "reason": "supports text-to-video but is not configured: missing AIVS_BRIDGE_VIDEO_BASE_URL, AIVS_BRIDGE_VIDEO_API_KEY" }
  ]
}
```

## Authentication

- Kunci hanya dibaca dari environment: `AuthResolver`.
- `bearer`, `header`, `query`, atau `none`.
- `status()` menyebut nama variabel yang kurang.
- Tidak ada kunci di file, log, atau respons. `preview()` dan log menampilkan `authorization: "[redacted]"`.
- `AuthResolver.redact()` mengganti nilai rahasia di objek sebelum ditulis di mana pun.

## Retry, timeout, error

`runWithTimeout()` memakai `AbortController` dan **selalu** menolak saat batas waktu, walaupun task mengabaikan signal. `withRetry()` mengulang hanya kode yang aman:

| Kode | Retry |
| --- | --- |
| `PROVIDER_RATE_LIMITED` (429) | ya |
| `PROVIDER_TIMEOUT` (408 / timeout lokal) | ya |
| `PROVIDER_UNAVAILABLE` (5xx / jaringan) | ya |
| `ADAPTER_AUTH_FAILED` (401/403) | tidak |
| `PROVIDER_REJECTED` (4xx lain) | tidak |
| `INVALID_PROVIDER_RESPONSE` | tidak |

Pemetaan status HTTP ada di `mapHttpStatus()`. Retry memakai backoff 250 ms, 500 ms, 1 s, maksimum 4 s.

## Verifikasi hasil

`verifyResult()` memeriksa:

1. Jenis output sama dengan yang diminta perintah.
2. Ada URI aset, atau job id + `pending` untuk job asynchronous.
3. Durasi yang dilaporkan positif.
4. Durasi tidak lebih dari 1,5× permintaan (bila bukan job).

Gagal verifikasi → `status: "failed"`, `error.code: "BRIDGE_VERIFICATION_FAILED"`, daftar cek ada di `verifications`.

## Preset adapter

`BRIDGE_PRESETS` di `src/bridge/adapters/presets.ts`. Semua nonaktif sampai env diisi.

| Preset | Perintah | Env |
| --- | --- | --- |
| `http-video-generic` | text/image/video-to-video, scene, camera, animation, character | `AIVS_BRIDGE_VIDEO_BASE_URL`, `AIVS_BRIDGE_VIDEO_API_KEY` |
| `meta-model-image` | text-to-image (Muse Image) | `META_API_KEY` |
| `http-image-generic` | text-to-image, image-edit | `AIVS_BRIDGE_IMAGE_BASE_URL`, `AIVS_BRIDGE_IMAGE_API_KEY` |
| `http-tts-generic` | voice-generation, dialogue | `AIVS_BRIDGE_TTS_BASE_URL`, `AIVS_BRIDGE_TTS_API_KEY` |
| `http-stt-generic` | speech-to-text | `AIVS_BRIDGE_STT_BASE_URL`, `AIVS_BRIDGE_STT_API_KEY` |
| `http-music-generic` | music-generation, sound-effects | `AIVS_BRIDGE_MUSIC_BASE_URL`, `AIVS_BRIDGE_MUSIC_API_KEY` |
| host | export, video-editing, subtitle, tergantung handler | tidak ada |

### Muse AI

Per Desember 2026, Meta **tidak** menyediakan API resmi untuk video Muse. Meta Model API resmi menyediakan **Muse Image** (text-to-image) dan **Muse Voice Transcribe** (speech-to-text), bukan video. Karena itu repo ini hanya menyiapkan preset `meta-model-image`; tidak ada adapter video Muse. Layanan pihak ketiga yang mengotomatisasi akun Muse bergantung pada akun berbayar dan ketentuan mereka, jadi tidak dipreset dan tidak didukung di sini.

## API

| Metode | Path | Fungsi |
| --- | --- | --- |
| GET | `/api/bridge/adapters` | Katalog adapter + status konfigurasi |
| GET | `/api/bridge/adapters/{id}` | Satu manifest + status |
| GET | `/api/bridge/capabilities` | Daftar perintah yang didukung |
| GET | `/api/bridge/capabilities?command=text-to-video` | Ranking + gap |
| POST | `/api/bridge/command` | Jalankan perintah universal |

Contoh:

```bash
curl -s -X POST localhost:3000/api/bridge/command \
  -H 'content-type: application/json' \
  -d '{"kind":"text-to-video","prompt":"drone shot of a beach","durationSeconds":5,"dryRun":true}'
```

Tanpa provider, balasan `422` dengan `error.code: "PROVIDER_NOT_CONFIGURED"` dan nama env yang kurang. Itu perilaku yang benar.

## Skill

| Skill | Fungsi |
| --- | --- |
| `bridge.capabilities` | Daftar adapter, perintah, status |
| `bridge.explain` | Apakah satu perintah bisa dijalankan dan oleh siapa |
| `bridge.generate` | Kirim satu perintah ke adapter terbaik |

`bridge.generate` memakai izin `ai:network` dan `ai:generate`. Tanpa izin atau provider, skill gagal; tidak ada fallback palsu.

## Menambah adapter

1. Pilih transport: `http` (vendor JSON) atau `host` (pekerjaan lokal).
2. Untuk HTTP, tambahkan konfigurasi JSON. Tidak perlu kelas baru.
3. Untuk perilaku khusus, implementasikan `BridgeAdapter` (`manifest`, `status`, `translate`, `normalize`, opsional `health`).
4. Daftarkan lewat `AdapterRegistry` atau `AdapterLoader`.
5. Tambahkan test: terjemahan body, normalisasi respons, error mapping, status nonaktif.

## Batasan

- Belum ada adapter yang diuji terhadap provider nyata di repo ini (butuh kunci vendor).
- Job asynchronous, polling, cancel, webhook dan resume diimplementasikan dan diuji dengan fetch palsu.
- Webhook diterapkan; vendor yang tidak mendukung webhook tetap bisa dipoll.
- Multipart upload (mis. STT OpenAI) belum didukung oleh adapter HTTP generik.
- Biaya provider tidak dihitung; `approximateCostUsd` hanya petunjuk.
