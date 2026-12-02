# sdd-timesheet

Aplikasi web lokal untuk mengelola absensi dan kegiatan kerja, mengekspor timesheet Excel, serta membuat formulir lembur harian dan rekap bulanan PDF melalui Microsoft Word.

Deskripsi proyek dan kondisi fitur terbaru tersedia di [PROJECT.md](PROJECT.md). Panduan lama di bawah masih memuat bagian dashboard yang sudah dihapus dari web.

## Timesheet Helper

Pengisi timesheet "Absensi Manual SDD" biar gak usah ngetik satu-satu per bulan.
Isi satu hari per layar, klik **Generate Excel**, file `.xlsx` langsung jadi
dengan format persis seperti file aslinya (logo SDD, border, warna, formula
Jumlah, blok tanda tangan, print landscape scale 59).

## Cara pakai

Klik dua kali **`start.cmd`**. Browser kebuka otomatis di <http://localhost:4321>.
Kalau mau manual:

```
cd C:\Royyan\absen\timesheet-app
node server.js
```

Tutup dengan `Ctrl+C` di jendela terminalnya. Tidak perlu `npm install`.

## Tampilan

- **Kiri** — daftar tanggal sebulan. Tiap baris menampilkan status dan sepotong
  kegiatan, jadi kelihatan mana yang sudah dan belum diisi. Di atasnya ada
  bar progres dan tombol *Loncat ke hari yang belum diisi*.
- **Kanan** — form satu hari: status, jam, project, dan kotak **Kegiatan** besar.
- **Pengaturan** (tombol kanan atas) — data diri, penanda tangan, nilai default,
  periode yang dilaporkan, tarif lembur, dan ringkasan bulan.
- **Dashboard** (tombol kanan atas) — tab Tabungan Lembur, Estimasi Gaji, dan Jam Kerja.

Saat dibuka, aplikasi langsung lompat ke tanggal hari ini.

Tab **Jam Kerja** di modal **Dashboard** menampilkan total jam Hadir
sampai hari ini untuk bulan yang dipilih, target sebulan, dan sisa target.
Target adalah jumlah Senin–Jumat × 9 jam (08.00–17.00), tanpa potongan
istirahat. Sabtu dan Minggu tidak masuk total maupun target. Total mengikuti
selisih jam masuk–pulang, termasuk kelebihan jam di hari kerja; tanggal
mendatang tidak dihitung meskipun sudah berisi jam default. Perhitungan ini
mencakup seluruh bulan, termasuk tanggal di luar periode laporan.
Tabel rincian harian menampilkan status, jam masuk–pulang, jam yang dihitung,
target harian, dan alasan tanggal tertentu tidak masuk total. Total tabel
sesuai dengan kartu ringkasan di atasnya.
Tab ini juga menampilkan progres target bulanan, grafik jam per tanggal,
rata-rata per hari tercatat, dan selisih terhadap target sampai hari ini.
Gunakan filter **Semua**, **Senin–Jumat**, atau **Tercatat** untuk melihat
rincian yang dibutuhkan; total bulan tetap mencakup seluruh tanggal.

## Alur kerja

1. Pilih **Bulan** di kanan atas. Semua tanggal ke-generate otomatis:
   Sabtu/Minggu jadi Libur, hari kerja jadi **Hadir** dengan jam default,
   Project, dan Project Code.
2. Ketik **Kegiatan** hari itu, lalu `Ctrl`+`Enter` untuk lanjut ke hari berikutnya.
3. Ulangi. Kalau kegiatannya mirip hari sebelumnya, pakai tombol
   **⇩ Salin dari hari kerja sebelumnya** lalu tinggal diedit.
4. Klik **Generate Excel** kalau sudah.

Draft tersimpan otomatis, jadi bisa dicicil tiap hari.

### Kegiatan otomatis dari log

Saat membuka atau memuat ulang bulan, hari **Hadir** yang kegiatannya masih
kosong diisi dari `C:\Royyan\1. BNI\log\entries\YYYY-MM-DD\*.md`.
Judul setiap task menjadi satu baris kegiatan, sesuai urutan nama file.
Judul diambil dari `title` pada frontmatter, lalu heading `#`, lalu nama file.
Sumber dibaca langsung, jadi tidak perlu menjalankan `build.ps1` log.
Hasilnya disimpan otomatis sebagai draft dan ikut saat Generate Excel.

Kegiatan yang sudah terisi tetap dipertahankan. Untuk mengambil task baru
setelah mengedit log, klik **Ambil dari log tanggal ini** pada hari tersebut.
Tombol ini menambahkan judul yang belum ada tanpa menghapus catatan manual.
Hari Libur, Cuti, Izin, dan Sakit tidak diisi otomatis. Untuk log akhir pekan,
ubah status tanggalnya menjadi **Hadir**, lalu klik tombol ambil log.
Status kehadiran, jam, dan centang lembur tetap ditentukan sendiri.

Folder log dicari relatif terhadap folder aplikasi: `../../log`.
Jika log tidak bisa dibaca, draft tetap dapat dibuka dan pesan kesalahan ditampilkan.

### Kegiatan dari commit Git

Di **Pengaturan → Sumber task Git**, isi path lengkap repository lokal
(satu folder per baris) dan filter author berupa nama/username atau email.
Nama/username dicari dalam nama atau email author tanpa membedakan huruf
besar/kecil; email lengkap dicocokkan persis. Kosongkan untuk semua author.
Pilih tanggal, lalu klik **Ambil dari Git tanggal ini** di editor kegiatan.
Judul commit dari seluruh repository digabung ke kegiatan tanpa menghapus
catatan manual atau menggandakan task yang sama.

Tanggal menggunakan **author date dalam WIB (Asia/Jakarta)**, bukan tanggal
push. Semua branch/ref yang sudah tersedia secara lokal dibaca; merge commit
dilewati. Tidak ada fetch/pull otomatis. Jam kerja dan status tidak berubah.
Setelah pembaruan aplikasi, jalankan ulang server melalui `start.cmd`, lalu
refresh halaman agar endpoint Git dan pengaturan terbaru dimuat.

### Pintasan keyboard

| Tombol | Fungsi |
| --- | --- |
| `Alt` + `↓` / `↑` | Pindah hari |
| `Ctrl` + `Enter` | Simpan lalu lanjut ke hari berikutnya |
| `Ctrl` + `S` | Simpan draft |
| `Esc` | Tutup panel Pengaturan |

### Kasus khusus

| Situasi | Caranya |
| --- | --- |
| Lembur | Centang **Lembur** dan ubah **Jam pulang**. Kolom "Lembur" di Excel terisi `L`, Total Jam Kerja ikut menyesuaikan |
| Cuti / Izin / Sakit | Klik tombol statusnya. Jam otomatis dikosongkan, Total Jam Kerja jadi `0:00` |
| Libur nasional / cuti bersama | Klik status **Libur**, lalu pilih atau ketik keterangannya |
| Bulan pertama masuk kerja | **Pengaturan → Periode yang dilaporkan**, isi dari/sampai tanggal |
| Ganti jam semua hari sekaligus | **Pengaturan → Terapkan jam ke semua hari kerja** |

## Dashboard Tabungan Lembur

Klik **Tabungan Lembur** di kanan atas. Isinya dihitung dari draft yang sudah ada:
setiap hari yang dicentang **Lembur** dihitung **Rp225.000** (satu kali per hari,
bukan per jam). Yang ditampilkan:

- Total tabungan sampai sekarang, nominal bulan berjalan, rata-rata per bulan,
  dan bulan dengan lembur terbanyak.
- Grafik batang nominal per bulan.
- Tabel rincian per bulan plus kolom tabungan kumulatif.
- Daftar tanggal lembur lengkap dengan jam, durasi, dan kegiatannya.

Hanya tanggal di dalam **periode yang dilaporkan** yang ikut dihitung. Tarifnya
bisa diubah di **Pengaturan → Tabungan lembur** (tersimpan di `data/profile.json`
sebagai `tarifLembur`). Draft disimpan dulu otomatis sebelum angkanya dihitung,
jadi centang lembur yang baru saja diubah langsung ikut terhitung.

## Estimasi gaji

Di panel **Tabungan Lembur**, pilih tab **Estimasi Gaji**. Isi **Pengaturan →
Estimasi gaji → Gaji pokok per bulan** terlebih dahulu. Rumusnya:

**Gaji pokok + (jumlah hari Hadir × Rp40.000) + upah lembur.**

Tab ini menampilkan kartu komponen bulan yang dipilih, grafik bulanan, rekap
bulanan dengan total kumulatif, serta rincian setiap tanggal (status, jam,
kegiatan, uang makan, lembur, dan total harian). Gaji pokok ditambahkan pada
total bulanan, bukan dibagi ke setiap hari.

Uang makan hanya untuk status **Hadir**, termasuk akhir pekan yang diubah
menjadi Hadir. Cuti, izin, sakit, libur, dan tanggal di luar periode laporan
tidak mendapat uang makan. Hari mendatang berstatus Hadir ikut sebagai
proyeksi karena status hari kerja diisi otomatis oleh aplikasi.

Estimasi belum memperhitungkan pajak, BPJS, potongan lain, maupun prorata
gaji pokok untuk periode parsial. Gaji pokok dihitung penuh sekali per bulan
draft yang tercatat. Gaji pokok dan tarif lembur terbaru berlaku untuk semua
bulan. Jika gaji pokok belum diisi, aplikasi menampilkan pemberitahuan dan
hanya menjumlahkan uang makan serta lembur.

Periksa perhitungan dengan `node --test`.

## Hasilnya ke mana

```
C:\Royyan\absen\<Nama Bulan> <Tahun>\Timesheet_ Absen Manual SDD - <Nama>.xlsx
```

Folder dibuat otomatis dan Windows Explorer langsung terbuka di sana. Kalau
filenya sudah ada, versi lama disalin dulu jadi `...backup-<tanggal>.xlsx`.
Kalau file tujuan sedang dibuka di Excel, aplikasi menolak dan mengingatkan
untuk menutupnya dulu.

## Isi folder

| Path | Keterangan |
| --- | --- |
| `start.cmd` | Jalankan ini |
| `server.js` | Server lokal + API |
| `lib/xlsx.js` | Menyusun sheet dari template |
| `lib/zip.js` | Baca/tulis zip (format xlsx) tanpa dependency |
| `public/` | Tampilan web |
| `template/timesheet-template.xlsx` | Salinan file asli, dipakai sebagai cetakan format |
| `data/profile.json` | Data diri + nilai default |
| `data/presets.json` | Riwayat Project / Code / AIP Fitur untuk autocomplete |
| `data/months/YYYY-MM.json` | Draft per bulan |

## Catatan

- Draft **Oktober 2026** sudah terisi sebagai contoh; hasilnya identik dengan
  file yang sudah kamu kirim.
- Kolom **Jam Pulang** sekarang tampil `17:00` (di file lama formatnya
  `17:00:00`, beda sendiri dari Jam Masuk). Mau balik ke format lama? Ubah
  `S.kerja.pulang` di `lib/xlsx.js` dari `10` jadi `9`.
- Tinggi baris Excel dihitung otomatis dari panjang teks Kegiatan.
- Kalau format timesheet dari kantor berubah, ganti
  `template/timesheet-template.xlsx` dengan file baru lalu sesuaikan nomor
  style di `lib/xlsx.js`.
