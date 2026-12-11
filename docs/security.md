# Keamanan dan verifikasi

## 1. Validasi sebelum eksekusi

Engine memeriksa, berurutan:

1. skill terdaftar dan versinya cocok,
2. parameter wajib, tipe, rentang, enum, dan kunci tak dikenal,
3. dependensi skill dan kapabilitas host,
4. izin (permission),
5. persetujuan (approval) untuk aksi berisiko.

Kegagalan mengembalikan `ExecutionRecord` dengan `status: rejected` dan kode error yang jelas. Tidak ada perubahan project.

## 2. Izin

| Izin | Default | Dipakai untuk |
| --- | --- | --- |
| `project:read` | ya | semua skill |
| `timeline:write` | ya | trim, efek, warna, resize |
| `audio:write` | ya | volume, fade, noise reduction, beat |
| `subtitle:write` | ya | subtitle, animasi teks |
| `media:read` | ya | import subtitle, sampel audio |
| `media:write` | ya | aset baru (AI, voice over) |
| `project:save` | ya | simpan project |
| `project:delete` | **tidak** | hapus project (selalu butuh approval) |
| `ai:network` | **tidak** | panggilan provider AI |
| `ai:generate` | **tidak** | generate/remove/enhance media |

Aplikasi Android memetakan izin ini ke persetujuan pengguna dan ke izin sistem (media, internet).

## 3. Persetujuan pengguna

Aksi yang membutuhkan `approved: true`:

- skill dengan `requiresApproval: true` (mis. `video.clip_delete`, `system.load_project`),
- skill dengan izin `project:delete`.

Tanpa approval, hasilnya `APPROVAL_REQUIRED` (HTTP 202). UI harus menampilkan konfirmasi, lalu mengirim ulang dengan `approved: true`.

## 4. Tidak ada penghapusan file pengguna

- Hapus clip hanya menghapus entri timeline; file media tidak disentuh.
- Simpan project menulis file JSON baru secara atomik (`.tmp` lalu rename). Nama sama akan ditimpa project file itu sendiri.
- Tidak ada operasi yang menghapus file media atau folder.

## 5. Verifikasi hasil

Setiap skill menyatakan kondisi yang harus benar. Engine membacanya dari project **setelah** commit:

- jumlah clip/subtitle/beat,
- nilai properti clip atau project (dengan toleransi),
- keberadaan efek dalam array,
- revisi project naik (perubahan nyata),
- path file hasil simpan.

Jika satu verifikasi gagal:

1. project dikembalikan ke snapshot sebelum eksekusi (`rollback`),
2. status `failed`, kode `VERIFICATION_FAILED`,
3. detail verifikasi yang gagal dicatat.

## 6. Undo/redo dan edit manual

- Setiap commit menyimpan snapshot project sebelumnya.
- Maksimal 100 langkah (dapat diatur dengan `historyLimit`).
- Edit manual memakai jalur yang sama: ubah draft → verifikasi → commit.
- Perubahan manual tidak hilang karena AI gagal; rollback hanya membatalkan commit yang gagal.

## 7. Journal

Setiap eksekusi dicatat: waktu, durasi, skill+versi, parameter efektif, revisi sebelum/sesudah, status, verifikasi, dan error. Bisa ditulis ke `journal.jsonl` dan dibaca lewat `GET /api/journal`.

## 8. Jaringan dan provider AI

- AI tidak pernah dipanggil tanpa provider terdaftar dan izin `ai:network`.
- Tanpa provider: `PROVIDER_UNAVAILABLE`, bukan hasil palsu.
- HTTP provider punya timeout (default 60 detik) dan mengirim hanya data yang diperlukan.
- API key dibaca dari environment (`AIVS_AI_API_KEY`), tidak disimpan di project atau file repo.

## 9. Prinsip yang dijaga di test

Test membuktikan:

- parameter salah ditolak,
- izin kurang ditolak,
- approval wajib untuk hapus clip,
- verifikasi gagal → rollback,
- perintah tak dikenal tidak mengubah project,
- provider tanpa kunci tidak menghasilkan media.
