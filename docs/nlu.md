# Pemahaman bahasa alami

Tujuan: pengguna bisa memberi perintah santai dalam bahasa Indonesia, Inggris, atau campuran, dan sistem memilih skill yang tepat atau bertanya bila benar-benar tidak jelas.

## Tahapan

1. **Normalisasi** (`src/nlu/normalize.ts`)
   - huruf kecil, buang tanda baca (kecuali angka, `%`, `:`),
   - perluas singkatan: `vdo→video`, `subs→subtitle`, `dikit→sedikit`, `gak→tidak`, `tambahin→tambahkan`, `naikin→naikkan`, `udah→sudah`, `bikin→buat`,
   - perbaiki typo umum: `brigthness→brightness`, `transtion→transition`, `sinematik→cinematic`, `slomo→slowmo`,
   - fuzzy matching edit distance untuk kata tak dikenal (`brigthness`, `transision`).

2. **Ekstraksi entitas** (`src/nlu/entities.ts`)
   - angka, detik, menit, persen, pengali (`x`), angka kata (`setengah`, `dua`),
   - skala: sedikit / sedang / banyak,
   - arah: naik/turun,
   - posisi: atas/bawah/kiri/kanan/tengah,
   - sumbu: vertikal/horizontal,
   - preset warna, nama efek, bahasa, platform,
   - penanda kehati-hatian: "jangan terlalu terang" → `gentle` (membatasi nilai),
   - "lebih halus" → `smoother` (memperpanjang transisi dari konteks),
   - path file (`/...`, `content://...`, `file://...`).

3. **Pencocokan intent** (`src/nlu/lexicon.ts`)
   - 60+ aturan, tiap aturan: frasa ID+EN, `skillId`, target clip, cara membangun parameter.
   - Skor = jumlah kata frasa × 3 + 1, sehingga frasa panjang menang.
   - Confidence dari skor; dua kandidat berdekatan → confidence turun.

4. **Resolver** (`src/nlu/resolver.ts`)
   - Memilih target clip: pilihan aktif → konteks percakapan → satu-satunya clip.
   - Bila >1 clip dan perintah butuh satu clip → **klarifikasi**, bukan menebak.
   - Memvalidasi parameter lewat engine (tanpa cek izin) sebelum menjalankan.
   - Menghasilkan **ActionPlan** (goal, steps, rationale).

5. **Konteks percakapan** (`src/nlu/context.ts`)
   - Menyimpan turn terakhir (perintah, skill, parameter, status).
   - "bagian ini" memakai pilihan/klip terakhir.
   - "lebih halus" memakai durasi transisi sebelumnya (`lastParam('duration') + 0.4`).
   - "Undo perubahan terakhir" langsung memakai riwayat editor.

## Contoh yang diuji

| Perintah | Intent | Skill | Catatan |
| --- | --- | --- | --- |
| Bikin video ini lebih cinematic. | cinematic | `video.cinematic_edit` | grade + grain + vignette + 24 fps |
| Potong bagian awal sedikit. | trim_start | `video.trim` | "sedikit" → 0.5 s |
| Kasih efek slowmo di bagian ini. | slow_motion | `video.slow_motion` | speed 0.5, pitch dijaga |
| Bikin transisinya lebih halus. | transition_smoother | `video.transition` | durasi naik dari konteks |
| Naikin brightness tapi jangan terlalu terang. | brightness | `video.brightness` | limit 0.35 |
| Ikuti beat musiknya. | beat_sync | `audio.beat_sync` | butuh beat terdeteksi |
| Tambahin subtitle otomatis. | subtitle_auto | `subtitle.automatic` | butuh transcript/provider |
| Buat seperti video TikTok. | tiktok | `social.tiktok` | 9:16 + safe area + caption |
| Undo perubahan terakhir. | undo | `system.undo` | langsung ke history editor |
| Simpan project ini. | save | `system.save_project` | tulis `*.aivs.json` |

Varian lain yang diuji: `bikin brigthness lebih tinggi`, `trim the start by 2 seconds`, `make it cinematic`, `subs otomatis`, `potong dikit di awal`.

## Klarifikasi

Klarifikasi muncul ketika:

- target clip ambigu (`Klip mana yang dimaksud?` + nama clip),
- perintah butuh data yang tidak ada: sampel audio (`audio.beat_detect`), transcript/provider (`subtitle.automatic`), path project (`system.load_project`), uri voice-over,
- parameter tidak valid setelah dibangun.

Perintah tak dikenal → status `unknown` + saran dari pencarian registry. Tidak ada aksi yang dijalankan.

## Mengganti NLU dengan LLM

NLU terpisah dari skill. Host boleh mengganti `resolveCommand` dengan pemanggilan model bahasa, asalkan hasilnya `{skillId, params}` lalu tetap divalidasi engine. Semua jaminan keamanan tetap berlaku.

## Batasan

- Ini parser berbasis aturan, bukan pemahaman semantik penuh. Kalimat sangat bebas bisa masuk `clarify`/`unknown`.
- Tidak ada multi-intent dalam satu kalimat ("potong dan tambah transisi"). Kirim dua perintah atau gunakan `POST /api/plan`.
- Tidak ada negasi kompleks selain "jangan terlalu ...".
