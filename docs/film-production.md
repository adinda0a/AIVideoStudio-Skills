# AI Film Production Studio

Modul ini mengubah satu ide menjadi dokumen produksi film: cerita, script, karakter, storyboard, rencana sinematografi, rencana audio, dan rencana ekspor. Semuanya berupa data nyata yang bisa diperiksa dan direvisi. Modul ini **tidak merender video** dan tidak mengklaim klip sudah ada.

## Status jujur

| Bagian | Status |
| --- | --- |
| Story engine, script writer, revise dialog | Berfungsi dan diuji (berbasis aturan, deterministik) |
| Storyboard 13 field per shot | Berfungsi dan diuji |
| Cinematography engine (shot, movement, lensa, lighting, palette) | Berfungsi dan diuji |
| Character consistency + perubahan kostum dengan alasan | Berfungsi dan diuji |
| Animation plan + lip sync viseme lokal | Berfungsi dan diuji |
| Voice casting, timing dialog, music/ambience/mix plan | Berfungsi dan diuji |
| Tokusatsu design system | Berfungsi dan diuji |
| Scene generation lewat provider | Kode nyata; **butuh adapter configured** |
| Render/assembly video | **Tidak ada di repo ini**; tugas host Android |
| Kualitas visual hasil render | Tidak diperiksa; app harus menonton hasilnya |

## Struktur

```
src/film/
  types.ts          semua tipe dokumen film
  styles.ts         13 preset gaya produksi
  random.ts         RNG deterministik (mulberry32)
  story.ts          ide → genre → 3 babak → karakter
  script.ts         beat → scene → action + dialogue + revisi
  storyboard.ts     script → shot lengkap + prompt
  cinematography.ts shot size/movement/lens/light/palette + alasan
  characters.ts     desain terkunci, validasi perubahan, cek konsistensi
  animation.ts      gerakan, ekspresi, lip sync, continuity
  audio.ts          voice casting, timing, music, ambience, mix
  voice.ts          adapter TTS/STT nyata + lip sync lokal
  tokusatsu.ts      hero, armor, transformasi, monster, battle
  sceneGen.ts       shot → UniversalCommand → bridge → record
  quality.ts        pemeriksaan nyata sebelum finalisasi
  pipeline.ts       stage machine + penyimpanan JSON
```

## Pipeline

```
IDEA → STORY → SCRIPT → CHARACTERS → STORYBOARD → CINEMATOGRAPHY
     → SCENE GENERATION → VOICE AND AUDIO → VIDEO ASSEMBLY
     → FINAL EDITING → QUALITY CHECK → EXPORT
```

- Setiap stage menyimpan project ke `<baseDir>/films/<id>.json` sebelum kembali.
- `advance(id)` menjalankan satu stage. `runTo(id, stage)` menjalankan sampai target.
- `pause(id)` menghentikan pipeline; `resume(id)` melanjutkan.
- Stage yang butuh bukti tidak bisa dilewati diam-diam:
  - `voice-audio` menolak jika belum semua shot punya klip (kecuali `force` + alasan).
  - `video-assembly` dan `final-edit` menolak jika belum semua shot punya klip.
  - `quality-check` menolak jika ada error (kecuali `force` + alasan).
- `export` menolak jika ada error kualitas (kecuali `force` + alasan).

Stage `video-assembly` hanya menyiapkan tahap; renderer host yang menggabungkan klip. Ini dicatat di history.

## Story engine

`generateStory({ idea, genre?, styleId?, seed? })`

- Genre dideteksi dari kata kunci Indonesia/Inggris: tokusatsu, anime, cinematic anime, superhero, sci-fi, fantasy, horror, action, adventure, animation 2D/3D, drama.
- Struktur 8 beat dalam 3 babak: opening image, inciting incident, refusal, first test, midpoint reversal, all is lost, final confrontation, resolution.
- Menghasilkan title, logline, premise, theme, tone, 3 karakter (protagonis, antagonis, pendukung).
- Deterministik: ide + seed sama → hasil sama. Tidak memakai LLM.
- Semua nama, kostum, dan desain orisinal. Tidak menyalin karakter berhak cipta.

## Script dan dialog

`writeScript({ story, characters, durationMinutes })`

- Satu beat → satu scene dengan heading, action, dialogue, transition, durasi.
- Dialog mengikuti kepribadian, situasi, dan emosi: karakter `guarded` bicara pendek, `impulsive` bisa memotong, `loyal` tegas.
- Setiap baris punya `emotion`, `subtext`, `pace`, dan kadang `parenthetical`.
- `reviseDialogueLine(line, instruction)` mendukung: lebih pendek/panjang, lebih lembut, lebih tegas, lebih sedih, lebih lucu, lebih formal. Instruksi tak dikenal ditambahkan sebagai catatan, tidak diabaikan.
- `checkScriptContinuity()` menemukan line id duplikat, speaker tak dikenal, action kosong, speaker yang tidak ada di action, dan transisi lokasi yang hilang.

## Storyboard

Setiap shot berisi 13 field yang diminta:

| Field | Isi |
| --- | --- |
| Shot ID | `shot-s1-1` |
| Scene ID | `scene-1` |
| Character | `characterIds` + prompt block |
| Environment | lokasi + waktu |
| Camera Angle | `camera.angle` |
| Camera Movement | `camera.movement` |
| Shot Duration | `durationSeconds` |
| Lighting | `lighting` (key, fill, backlight, temperature, mood) |
| Action | `action` |
| Dialogue | `dialogue[]` |
| Sound | `sound[]` (ambience, effect, music, silence) |
| Visual Prompt | `visualPrompt` |
| Continuity Reference | `continuityReference` (shot sebelumnya atau scene) |

Jumlah shot per scene mengikuti durasi (default 4, batas 3–8). Jumlah durasi shot selalu sama dengan durasi scene.

## Sinematografi

Shot size: extreme wide, wide, full, medium, close-up, extreme close-up, over the shoulder, point of view.

Movement: static, pan, tilt, dolly in/out, tracking, orbit, crane, handheld, steadicam, zoom, push in, pull out.

Lensa: 14, 18, 24, 35, 50, 85, 100, 135 mm. Depth of field diturunkan dari shot size dan lensa.

Movement dipilih dari action dulu (chase → tracking/steadicam/handheld; fight → handheld/orbit/push-in; loss → dolly-out/static), lalu gaya film. Setiap movement punya `movementReason` yang terhubung ke adegan. Tidak ada gerakan acak.

Lighting dan palette mengikuti preset gaya dan waktu cerita. `buildCinematographyPlan()` menghasilkan coverage per shot dan aturan kontinuitas.

## Karakter dan kontinuitas

Data karakter: id, nama, peran, kepribadian, motivasi, arc, wajah, rambut, kostum, warna, bentuk tubuh, ciri khas, voice profile, reference images, locked traits, allowed changes.

Aturan:

- `face` dan `bodyType` terkunci. Perubahan wajah ditolak.
- Perubahan kostum/rambut butuh alasan cerita minimal 8 karakter dan harus cocok dengan perubahan yang diizinkan (battle damage, cuaca, hujan, luka, upacara, seragam, penyamaran).
- `changeCostume(..., fromSceneId)` menerapkan perubahan mulai scene tertentu; scene sebelumnya tetap memakai look lama.
- `consistencyIssues()` menandai karakter tanpa reference image, tanpa voice, shot dengan karakter tak dikenal, dan shot tanpa continuity reference.
- Reference image milik karakter dipakai sebagai `imageUri` saat scene generation.

## Animation

- Mode 2D/3D mengikuti preset.
- Gerakan dari action: sprint, strike, walk, turn, fall, idle.
- Ekspresi dari emosi dialog.
- Lip sync dihitung lokal dari teks: setiap huruf dipetakan ke viseme (`AA`, `E`, `I`, `O`, `U`, `MBP`, `FV`, `WQ`, `L`, `R`, `TD`, `SS`, `KG`, `REST`).
- `checkMotionContinuity()` menandai screen direction flip dan POV tanpa setup.

## Audio

- Voice casting dari peran dan voice profile; setiap karakter yang bicara punya voice.
- Dialogue timing dihitung dari teks dan pace; ditandai `estimated: true`.
- Music, ambience, effects, dan mix LUFS.
- `timingIssues()` menemukan dialog yang melewati shot atau tumpang tindih.
- `generateVoiceLine()` dan `transcribeMedia()` memanggil adapter TTS/STT nyata lewat bridge. Tanpa adapter → gagal dengan kode yang jelas.

## Tokusatsu

`buildTokusatsuDesign({ heroName, motif, monsterName?, giant? })` menghasilkan:

- hero + armor (material, fungsi, warna),
- 5 langkah transformasi dengan kamera, efek, dan durasi,
- monster dengan asal, serangan, kelemahan, skala,
- 5 beat pertarungan raksasa,
- daftar practical effect dan sound design.

Semua desain generik dan orisinal.

## Scene generation

`generateScenes(film, bridge, options)`

1. Setiap shot menjadi `UniversalCommand`:
   - `image-to-video` bila ada reference image, selain itu `text-to-video`,
   - prompt = visual prompt + karakter + kamera + lighting,
   - `negativePrompt`, durasi, aspect ratio, resolusi,
   - `camera` berisi shot size, movement, lensa, angle, dan alasan.
2. Bridge memilih adapter yang mampu dan configured.
3. Hasil dicatat per shot: `generated`, `pending`, `failed`, atau `skipped`.
4. Hanya adapter yang mengembalikan URI atau job id yang dicatat sebagai berhasil.
5. `regenerateScene()` hanya mengulang satu scene; scene lain tidak berubah dan revisi scene naik.

## Quality check

`reviewFilm()` memeriksa:

- story/script/scene/shot ada,
- durasi shot = durasi scene,
- movement punya alasan,
- dialog muat di shot,
- continuity reference ada,
- karakter konsisten dan punya reference,
- script continuity,
- screen direction,
- audio plan ada dan timing valid,
- shot yang belum punya klip.

Error memblokir finalisasi; warning meminta review; info mengingatkan bahwa app harus menonton hasil render.

## Persistence

- `FilmProjectStore` menyimpan `<rootDir>/<id>.json`.
- `FilmStudio` menyimpan setiap perubahan stage.
- Project yang sama bisa dibuka lagi dengan instance baru.
- Tidak ada file pengguna yang dihapus.

## API

| Metode | Path | Fungsi |
| --- | --- | --- |
| GET | `/api/film` | Daftar project film |
| POST | `/api/film` | Buat project dari ide |
| GET | `/api/film/{id}` | Dokumen film |
| POST | `/api/film/{id}/advance` | Jalankan stage berikutnya |
| POST | `/api/film/{id}/run-to` | Jalankan sampai stage target |
| POST | `/api/film/{id}/pause` / `resume` | Hentikan / lanjutkan |
| POST | `/api/film/{id}/save` | Simpan |
| GET | `/api/film/{id}/quality` | Jalankan quality review |
| POST | `/api/film/{id}/generate-scenes` | Generate klip lewat bridge |
| POST | `/api/film/{id}/regenerate-scene` | Ulangi satu scene |
| POST | `/api/film/{id}/revise-dialogue` | Revisi satu dialog |
| POST | `/api/film/{id}/camera` | Ganti angle/movement/lensa |
| POST | `/api/film/{id}/costume` | Ganti kostum dengan alasan |
| POST | `/api/film/{id}/duration` | Ubah durasi total |
| POST | `/api/film/{id}/export` | Rencana ekspor |
| POST | `/api/film/{id}/continuity` | Cek kontinuitas script |

Contoh:

```bash
curl -s -X POST localhost:3000/api/film \
  -H 'content-type: application/json' \
  -d '{"idea":"Seorang pahlawan muda melindungi kota dari monster raksasa.","durationMinutes":2}'
```

## Skill

| Skill | Fungsi |
| --- | --- |
| `film.production_plan` | Ide → rencana pra-produksi lengkap + artifact JSON |
| `film.camera_plan` | Pilihan kamera + alasan |
| `film.revise_dialogue` | Revisi satu dialog |
| `film.tokusatsu_design` | Desain tokusatsu orisinal |
| `film.continuity_check` | Cek kontinuitas script |
| `film.animation_plan` | Gerakan, ekspresi, lip sync |

## Batasan

- Story/script/dialogue memakai mesin aturan, bukan LLM. Hasilnya konsisten, tetapi tidak sehalus penulis manusia.
- Scene generation butuh provider nyata; repo ini tidak menyertakan kunci.
- Render video, subtitle burn-in, dan mix audio nyata dilakukan host.
- Quality check memeriksa dokumen, bukan gambar hasil render.
- Belum ada polling job asynchronous.
