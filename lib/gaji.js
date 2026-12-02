'use strict';

const UANG_MAKAN = 40000;

function estimasiBulan(daftar, rentang, profil) {
  const hari = (Array.isArray(daftar) ? daftar : [])
    .filter((h) => h.tanggal >= rentang.dari && h.tanggal <= rentang.sampai)
    .sort((a, b) => a.tanggal - b.tanggal)
    .map((h) => {
      const hadir = h.tipe === 'kerja' && h.status === 'H';
      // Ikuti aturan tabungan lembur: satu centang di hari kerja = satu upah.
      const uangLembur = h.tipe === 'kerja' && h.lembur ? profil.tarifLembur : 0;
      const uangMakan = hadir ? UANG_MAKAN : 0;
      return { ...h, hadir, uangMakan, uangLembur, nominal: uangMakan + uangLembur };
    });
  const jumlahHadir = hari.filter((h) => h.hadir).length;
  const jumlahLembur = hari.filter((h) => h.tipe === 'kerja' && h.lembur).length;
  const uangMakan = jumlahHadir * UANG_MAKAN;
  const uangLembur = jumlahLembur * profil.tarifLembur;
  return {
    gajiPokok: profil.gajiPokok, jumlahHadir, jumlahLembur, uangMakan, uangLembur,
    nominal: profil.gajiPokok + uangMakan + uangLembur, hari,
  };
}

module.exports = { estimasiBulan, UANG_MAKAN };
