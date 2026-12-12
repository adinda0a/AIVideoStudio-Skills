# API JSON

Server: `npm run build && npm run server` → `http://localhost:3000` (port dari `PORT`).
Semua respons JSON. CORS terbuka untuk pengembangan lokal.

## Endpoint

| Metode | Path | Fungsi |
| --- | --- | --- |
| GET | `/` | Konsol web |
| GET | `/api/health` | Status, jumlah skill, provider, izin, kapabilitas host |
| GET | `/api/skills` | Daftar manifest skill |
| GET | `/api/skills/{id}` | Detail satu skill + versi + kesiapan |
| GET | `/api/project` | Model project aktif |
| GET | `/api/history` | Kedalaman undo/redo |
| GET | `/api/journal?limit=20` | Record eksekusi terakhir |
| GET | `/api/context` | Konteks percakapan |
| POST | `/api/command` | Perintah bahasa alami |
| POST | `/api/skill` | Jalankan skill dengan parameter eksplisit |
| POST | `/api/plan` | Jalankan rencana multi-langkah |
| POST | `/api/select` | Set pilihan clip/cue aktif |
| GET | `/api/bridge/adapters` | Katalog adapter + status konfigurasi |
| GET | `/api/bridge/adapters/{id}` | Manifest + status satu adapter |
| GET | `/api/bridge/capabilities` | Daftar perintah universal yang didukung |
| GET | `/api/bridge/capabilities?command=text-to-video` | Ranking adapter + gap |
| GET | `/api/bridge/executions?limit=20` | Log eksekusi bridge terakhir (tanpa kunci) |
| POST | `/api/bridge/command` | Jalankan perintah universal |
| GET | `/api/providers` | Status provider nyata, env yang dibutuhkan, biaya |
| POST | `/api/providers/{id}/probe` | Uji kunci provider secara nyata |
| GET/POST | `/api/jobs` | Daftar / buat+submit job asynchronous |
| GET/POST | `/api/jobs/{id}` | Status job; cancel / webhook / wait |
| GET/POST | `/api/assets` | Daftar / impor / unduh aset |
| GET/POST | `/api/assets/{id}` | Detail, rename, duplicate, relink, delete |
| POST | `/api/studio/plan` | Rencana AI generation tanpa menjalankan |
| POST | `/api/studio/generate` | Jalankan pipeline AI → aset → timeline |
| POST | `/api/studio/resume` | Lanjutkan job yang belum selesai |
| POST | `/api/assistant` / `/api/assistant/plan` | Asisten edit bahasa alami |
| GET | `/api/film` | Daftar project film |
| POST | `/api/film` | Buat project film dari ide |
| GET | `/api/film/{id}` | Dokumen film |
| GET | `/api/film/{id}/quality` | Quality review |
| POST | `/api/film/{id}/advance` | Stage berikutnya |
| POST | `/api/film/{id}/run-to` | Sampai stage target |
| POST | `/api/film/{id}/pause` / `resume` | Hentikan / lanjutkan |
| POST | `/api/film/{id}/save` | Simpan dokumen |
| POST | `/api/film/{id}/generate-scenes` | Generate klip lewat bridge |
| POST | `/api/film/{id}/regenerate-scene` | Ulangi satu scene |
| POST | `/api/film/{id}/revise-dialogue` | Revisi satu dialog |
| POST | `/api/film/{id}/camera` | Ganti angle/movement/lensa |
| POST | `/api/film/{id}/costume` | Ganti kostum dengan alasan |
| POST | `/api/film/{id}/duration` | Ubah durasi total |
| POST | `/api/film/{id}/export` | Rencana ekspor |
| POST | `/api/film/{id}/continuity` | Cek kontinuitas script |

## POST /api/command

```json
{
  "text": "Kasih efek slowmo di bagian ini",
  "approved": false,
  "dryRun": false,
  "clipIds": ["clip-ab12"],
  "cueId": "cue-1"
}
```

Balasan (sukses):

```json
{
  "ok": true,
  "status": "executed",
  "message": "Membuat \"Interview\" menjadi slow motion 0.5x (durasi 16s).",
  "utterance": "Kasih efek slowmo di bagian ini",
  "skillId": "video.slow_motion",
  "intentId": "slow_motion",
  "confidence": 0.72,
  "plan": {
    "goal": "Slow a clip down.",
    "steps": [{ "skillId": "video.slow_motion", "params": { "speed": 0.5, "clipId": "clip-ab12" } }],
    "rationale": "Command dipetakan ke video.slow_motion. ..."
  },
  "record": {
    "executionId": "0b1f...",
    "skillId": "video.slow_motion",
    "status": "success",
    "durationMs": 4,
    "projectRevisionBefore": 3,
    "projectRevisionAfter": 4,
    "verifications": [{ "description": "Clip: speed is about 0.5.", "passed": true }],
    "warnings": [],
    "artifacts": [],
    "data": { "speed": 0.5, "duration": 16 }
  }
}
```

Status kemungkinan:

| status | HTTP | Arti |
| --- | --- | --- |
| `executed` | 200 | Skill berhasil dan terverifikasi |
| `dry_run` | 200 | Divalidasi tanpa menyimpan |
| `clarify` | 200 | Informasi kurang; lihat `question` dan `options` |
| `unknown` | 200 | Perintah tidak dikenali; lihat `suggestions` |
| `approval_required` | 202 | Perlu `approved: true` |
| `rejected` | 422 | Gagal validasi/izin/dependensi/provider |

## POST /api/skill

```json
{ "skillId": "video.trim", "params": { "edge": "start", "amount": 1.5 }, "approved": false }
```

Balasan: `{ "ok": true, "status": "success", "record": { ... } }`.

## POST /api/plan

```json
{
  "steps": [
    { "skillId": "video.trim", "params": { "edge": "start", "amount": 1 } },
    { "skillId": "video.brightness", "params": { "value": 0.1 } },
    { "skillId": "system.save_project", "params": {} }
  ]
}
```

Balasan: `plan.status` = `success` | `partial` | `failed`, plus `plan.records`.

## POST /api/select

```json
{ "clipIds": ["clip-1", "clip-2"], "cueId": "cue-3" }
```

## POST /api/bridge/command

```json
{
  "kind": "text-to-video",
  "prompt": "aerial drone shot of a beach",
  "durationSeconds": 5,
  "dryRun": true,
  "adapterId": "http-video-generic"
}
```

Balasan sukses: `{ "ok": true, "status": "success", "execution": { "adapterId": ..., "result": { "media": { "uri": ... } }, "verifications": [...] } }`.

`status`: `success` | `pending` | `dry_run` | `failed`. Tanpa provider: HTTP 422, `ok: false`, `execution.error.code: "PROVIDER_NOT_CONFIGURED"` dengan nama env yang kurang. Detail di [bridge.md](bridge.md).

## POST /api/film

```json
{ "idea": "Seorang pahlawan muda melindungi kota dari monster raksasa.", "durationMinutes": 2 }
```

Balasan: `201 { "ok": true, "film": { "id": "film-ab12cd34", "stage": "idea", ... } }`.

`POST /api/film/{id}/advance` menjalankan satu stage dan mengembalikan `stage` baru. Stage yang belum punya bukti ditolak dengan HTTP 409 dan `error.code: "STAGE_BLOCKED"`. Detail di [film-production.md](film-production.md).

## Kode error

| Kode | Arti |
| --- | --- |
| `SKILL_NOT_FOUND` | Id/versi tidak ada |
| `INVALID_PARAMETERS` | Parameter salah atau kurang |
| `MISSING_PERMISSION` | Izin belum diberikan |
| `APPROVAL_REQUIRED` | Perlu persetujuan pengguna |
| `DEPENDENCY_UNRESOLVED` | Skill/kapabilitas dependensi belum ada |
| `VERIFICATION_FAILED` | Perubahan tidak sesuai harapan, sudah di-rollback |
| `PROVIDER_UNAVAILABLE` | Provider AI belum dikonfigurasi atau gagal |
| `MEDIA_REQUIRED` | Butuh data media (mis. PCM audio) |
| `CLIP_NOT_FOUND` / `TRACK_NOT_FOUND` | Target tidak ada |
| `INVALID_TIMELINE` / `INVALID_PROJECT` | Model project tidak konsisten |
| `NOTHING_TO_UNDO` / `NOTHING_TO_REDO` | Riwayat kosong |
| `IO_ERROR` | Gagal baca/tulis file project |
| `SKILL_FAILED` | Kegagalan di dalam skill/provider |
| `NO_CAPABLE_ADAPTER` | Tidak ada adapter yang mendukung perintah |
| `PROVIDER_NOT_CONFIGURED` | Adapter ada tetapi env kunci/base URL belum diisi |
| `UNSUPPORTED_COMMAND` | Adapter terpilih tidak mendukung perintah |
| `INVALID_COMMAND` | Field perintah universal tidak valid |
| `ADAPTER_AUTH_FAILED` | Provider menolak kredensial (401/403) |
| `PROVIDER_RATE_LIMITED` | Provider membatasi laju (429) |
| `PROVIDER_TIMEOUT` | Provider melewati batas waktu |
| `INVALID_PROVIDER_RESPONSE` | Respons provider tidak berisi aset/teks |
| `BRIDGE_VERIFICATION_FAILED` | Hasil provider tidak lolos verifikasi |
| `FILM_NOT_FOUND` / `SCENE_NOT_FOUND` / `SHOT_NOT_FOUND` / `LINE_NOT_FOUND` | Target film tidak ada |
| `STAGE_BLOCKED` | Stage butuh bukti yang belum ada |
| `QUALITY_FAILED` | Quality check punya error; butuh perbaikan atau `force` + alasan |
| `CONTINUITY_VIOLATION` | Perubahan penampilan tanpa alasan yang sah |
| `INVALID_STAGE` | Nama stage tidak dikenal |

## Klien

Package `src/api/protocol.ts` mengekspor `handleApiRequest(manager, method, path, body)` sehingga server, test, dan host lain memakai logika routing yang sama.

Contoh curl:

```bash
curl -s -X POST localhost:3000/api/command \
  -H 'content-type: application/json' \
  -d '{"text":"naikin brightness tapi jangan terlalu terang"}'
```
