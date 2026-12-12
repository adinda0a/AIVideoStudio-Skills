# Arsitektur

## Prinsip

1. **Satu sumber kebenaran**: model `Project` (`src/timeline/model.ts`). Semua skill mengubah draft dari model ini.
2. **Tidak ada klaim tanpa bukti**: setiap skill menyatakan apa yang harus benar setelah eksekusi (`VerificationSpec`), dan engine memeriksanya pada state nyata.
3. **Kegagalan tidak merusak project**: verifikasi gagal → perubahan di-rollback.
4. **Izin eksplisit**: skill tidak berjalan tanpa izin dan persetujuan yang sesuai.
5. **Tanpa layanan palsu**: AI hanya berjalan dengan provider nyata.

## Lapisan

```
┌──────────────────────────────────────────────────────┐
│ Klien: konsol web, CLI, aplikasi Android (Kotlin)     │
└───────────────────────┬──────────────────────────────┘
                        │ JSON (POST /api/command)
┌───────────────────────▼──────────────────────────────┐
│ AIVideoStudioSkills (manager.ts)                     │
│  registry · loader · permissions · dependencies      │
│  editor · journal · engine · conversation context    │
└───┬───────────────────┬──────────────────┬───────────┘
    │                   │                  │
    ▼                   ▼                  ▼
 NLU               SkillExecutionEngine   AI providers
 (intent → plan)   (validasi, draft,      (HTTP provider,
                    verifikasi, commit)    registry kapabilitas)
                        │
                        ▼
                  EditorService
                  (project, revisi, undo/redo, file JSON)
```

### Skill registry (`src/core/registry.ts`)

- Menyimpan banyak versi per skill; `get(id, range)` memilih versi tertinggi yang cocok.
- Menolak skill tidak valid dan versi duplikat.
- `search()` memberi skor pada id, nama, deskripsi, tag, dan contoh perintah.

### Skill loader (`src/core/loader.ts`)

- `loadStatic()` untuk skill bawaan.
- `loadModule(path)` mengimpor modul JavaScript yang mengekspor `skills`.
- `loadDirectory()` / `loadExternal()` untuk skill dari `AIVS_SKILLS_DIR`.
- Skill yang rusak dicatat di laporan, host tidak berhenti.

### Validator (`src/core/validator.ts`)

- Memeriksa manifest: id, semver, deskripsi, kategori, parameter, input, output, dependensi, izin, contoh, instruksi.
- Memvalidasi parameter: tipe, wajib, rentang, enum, nilai default, kunci tak dikenal.

### Dependency manager (`src/core/dependency.ts`)

- Urutan eksekusi topologis, deteksi siklus.
- Dependensi skill dan kapabilitas host (mis. `media3-transformer`).

### Permission manager (`src/core/permissions.ts`)

- Izin default: baca project, tulis timeline/audio/subtitle, baca/tulis media, simpan project.
- Tidak default: `project:delete`, `ai:network`, `ai:generate`.

### Execution engine (`src/core/engine.ts`)

Urutan satu eksekusi:

1. Cari skill (versi sesuai).
2. Validasi parameter.
3. Cek dependensi dan kapabilitas host.
4. Cek izin.
5. Cek persetujuan (`requiresApproval`, `project:delete`).
6. Clone project → draft.
7. Jalankan skill pada draft (atau langsung pada editor untuk undo/redo/save/load).
8. Deteksi perubahan nyata (fingerprint).
9. Commit draft (revisi +1) atau tandai aksi langsung.
10. Jalankan verifikasi pada project setelah commit.
11. Gagal → rollback; sukses → `ExecutionRecord`.
12. Tulis journal.

`dryRun` menjalankan skill tetapi tidak menyimpan perubahan.

### Verifikasi (`src/core/verification.ts`)

Jenis: `revision-increased`, `clip-count`, `clip-property`, `project-property`, `cue-count`, `beat-count`, `file-exists`, `data-field`. Operator: `eq`, `gt`, `gte`, `lt`, `lte`, `within`, `exists`, `changed`, `contains`.

Skill tidak bisa "mengarang" sukses: nilai dibaca dari project setelah eksekusi.

### Editor (`src/editor/editor.ts`)

- Menyimpan project aktif dan stack undo/redo (maksimal 100 langkah).
- Tulisan file atomik (tulis `.tmp` lalu rename).
- Project file: `*.aivs.json` dengan `schemaVersion`.

### Journal (`src/core/journal.ts`)

Satu record per eksekusi: id, skill, versi, status, durasi, revisi sebelum/sesudah, verifikasi, error. Disimpan di memori (500 terakhir) dan opsional JSONL.

### NLU (`src/nlu/`)

Lihat [nlu.md](nlu.md).

## Alur data project

```
Project
 ├─ settings (width, height, fps, aspectRatio, colorSpace)
 ├─ assets[] (uri, kind, duration)
 ├─ tracks[] (kind, locked, muted) → clips[]
 │    clip: start, duration, inPoint, speed, reversed, volume,
 │          transform (crop/rotate/flip/scale), color, effects[],
 │          transitionIn/Out, keyframes[], mask, tracking
 ├─ subtitles { language, cues[] }
 ├─ beats[] (time, strength)
 └─ appliedPresets[]
```

Semua waktu dalam detik. `duration × speed` = panjang sumber yang dipakai.

## Universal bridge (`src/bridge/`)

Bridge adalah lapisan antara Skill engine dan platform lain. Ia tidak mengasumsikan API yang sama.

```
UniversalCommand
   → AdapterRegistry (manifest, transport, auth, capabilities)
   → capability matching (configured, fitur, limit)
   → translate (URL, header, body; kunci dari env)
   → invoke (HTTP fetch atau HostHandler) + timeout + retry
   → normalize (media URI / job id / teks)
   → verify (jenis output, aset, durasi)
   → BridgeExecution + log
```

- `AdapterLoader` memuat adapter dari objek atau file JSON.
- `AuthResolver` membaca kredensial dari environment dan meredaksinya.
- `withRetry` hanya mengulang kode aman (429, 408, 5xx).
- `HostBridgeAdapter` menjalankan pekerjaan lokal (Android renderer, export).
- Preset vendor ada di `adapters/presets.ts` dan nonaktif sampai env diisi.

Detail: [bridge.md](bridge.md).

## Film studio (`src/film/`)

Dokumen film adalah state terpisah dari timeline. Pipeline menyimpan JSON per revisi:

```
idea → story → script → characters → storyboard → cinematography
     → scene-generation → voice-audio → video-assembly → final-edit
     → quality-check → export
```

- Story/script/dialogue memakai mesin aturan deterministik (seed), bukan LLM.
- Setiap shot membawa kamera beralasan, lighting, palette, prompt, dan continuity reference.
- Karakter punya trait terkunci; perubahan kostum butuh alasan dan titik mulai scene.
- Scene generation membuat `UniversalCommand` per shot dan memakai bridge.
- Quality check memeriksa dokumen, bukan piksel.

Detail: [film-production.md](film-production.md).

## Eksekusi multi-langkah

`engine.executePlan(steps)` menjalankan rencana berurutan dan berhenti pada kegagalan pertama. Status: `success`, `partial`, `failed`. Rencana dari NLU saat ini satu langkah; rencana multi-langkah bisa dikirim lewat `POST /api/plan`.

## Batasan yang disengaja

- Repo tidak merender video dan tidak membaca metadata media.
- Efek dan transisi disimpan sebagai parameter untuk renderer Android.
- AI analisis memakai provider; tidak ada model lokal.
- NLU berbasis aturan dan fuzzy matching, bukan LLM. Bisa diganti tanpa mengubah skill.
- Adapter bridge belum diuji ke vendor nyata; semua test memakai mock.
- Job asynchronous hanya dicatat; polling belum ada.
- Story dan dialog film memakai template aturan, bukan model bahasa.
