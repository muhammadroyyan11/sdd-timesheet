# sdd-timesheet

Aplikasi web lokal untuk mengelola timesheet Absensi Manual SDD serta membuat laporan lembur harian dan rekap bulanan.

## Fitur

- Editor kehadiran per tanggal: Hadir, Cuti, Izin, Sakit, dan Libur.
- Pengaturan jam masuk/pulang, project, kode project, kegiatan, dan lembur.
- Penyimpanan draft bulanan otomatis dalam JSON.
- Impor kegiatan dari judul task Markdown dan commit repository Git lokal.
- Ekspor Excel menggunakan template timesheet, termasuk format dan tanda tangan.
- Pembuatan formulir lembur harian: satu formulir per tanggal dalam satu PDF.
- Rekap lembur bulanan dengan jenis lembur, kegiatan, estimasi dan realisasi jam, serta tanda tangan.
- Preview dan unduh PDF. Konversi DOCX ke PDF menggunakan Microsoft Word.

Dashboard tabungan, estimasi gaji, dan jam kerja telah dihapus dari tampilan web.

## Teknologi

Node.js, JavaScript browser, HTML, CSS, PowerShell, serta Microsoft Word COM Automation. Tidak memerlukan `npm install`.

## Persyaratan

- Node.js modern dengan dukungan `fetch` bawaan.
- Windows dan Microsoft Word desktop untuk ekspor laporan PDF.
- Git bila menggunakan impor kegiatan dari commit lokal.

## Menjalankan

Klik `start.cmd`, atau jalankan:

```powershell
node server.js
```

Buka http://localhost:4321. Hentikan server dengan `Ctrl+C` sebelum menjalankannya kembali agar port tidak bentrok.

## Alur penggunaan

1. Pilih bulan dan isi profil melalui Pengaturan.
2. Lengkapi status, jam kerja, project, dan kegiatan tiap tanggal.
3. Ambil kegiatan dari log atau Git bila diperlukan.
4. Generate Excel untuk laporan absensi.
5. Centang tanggal lembur, lalu buka Laporan Lembur untuk generate dan preview PDF harian serta rekap.

Task laporan lembur dipisahkan koma tanpa numbering. Jam mulai hari kerja default 18:00 dan dapat diatur; akhir pekan memakai jam masuk tercatat. Estimasi selesai rekap adalah 22:30, sedangkan realisasi memakai jam pulang. Lembur melewati tengah malam belum didukung.

## Struktur

| Path | Isi |
| --- | --- |
| `server.js` | Server HTTP dan API lokal |
| `public/` | Antarmuka web |
| `lib/` | Pengolahan Excel, DOCX/PDF, log, dan Git |
| `data/` | Profil, preset, dan draft bulanan lokal |
| `template/` | Template Excel |
| `test/` | Pemeriksaan otomatis |
| `reports/` | Hasil laporan DOCX/PDF |
| `backups/` | Backup lokal |

## Pengujian

```powershell
node test/lembur-report.test.js
node --test
```

## Data dan privasi

Aplikasi berjalan lokal. Profil, catatan kerja, repository sumber, dan laporan dapat berisi informasi pribadi atau internal perusahaan. Jangan publikasikan data tersebut tanpa izin. Backup data lokal sebelum melakukan perubahan besar.
