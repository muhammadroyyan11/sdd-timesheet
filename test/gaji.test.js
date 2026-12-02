'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { estimasiBulan } = require('../lib/gaji');

const profil = { gajiPokok: 5000000, tarifLembur: 215000 };
const rentang = { dari: 1, sampai: 30 };

test('uang makan untuk hadir, termasuk kerja akhir pekan, dan lembur satu kali per hari', () => {
  const hasil = estimasiBulan([
    { tanggal: 2, tipe: 'kerja', status: 'H', lembur: false },
    { tanggal: 7, tipe: 'kerja', status: 'H', lembur: true, namaHari: 'Sabtu' },
    ...['C', 'I', 'S'].map((status, i) => ({ tanggal: 9 + i, tipe: 'kerja', status })),
    { tanggal: 8, tipe: 'libur', status: 'H', lembur: true },
  ], rentang, profil);
  assert.equal(hasil.jumlahHadir, 2);
  assert.equal(hasil.uangMakan, 80000);
  assert.equal(hasil.jumlahLembur, 1);
  assert.equal(hasil.nominal, 5295000);
  assert.equal(hasil.hari.find((h) => h.tanggal === 7).nominal, 255000);
  assert.equal(hasil.hari.find((h) => h.tanggal === 8).nominal, 0);
});

test('batas periode inklusif; gaji pokok tidak diprorata', () => {
  const hasil = estimasiBulan([1, 10, 20, 30].map((tanggal) => ({
    tanggal, tipe: 'kerja', status: 'H', lembur: true,
  })), { dari: 10, sampai: 20 }, profil);
  assert.deepEqual(hasil.hari.map((h) => h.tanggal), [10, 20]);
  assert.equal(hasil.nominal, 5510000);
  assert.equal(hasil.hari.reduce((total, h) => total + h.nominal, 0) + hasil.gajiPokok, hasil.nominal);
});

test('gaji pokok belum diisi dan draft kosong tetap bisa dihitung', () => {
  assert.equal(estimasiBulan(undefined, rentang, { ...profil, gajiPokok: 0 }).nominal, 0);
  const hasil = estimasiBulan([{ tanggal: 2, tipe: 'kerja', status: 'H' }], rentang, { ...profil, gajiPokok: 0 });
  assert.equal(hasil.nominal, 40000);
});

test('centang lembur mengikuti aturan dashboard tabungan lembur yang sudah ada', () => {
  const hasil = estimasiBulan([{ tanggal: 2, tipe: 'kerja', status: 'S', lembur: true }], rentang, profil);
  assert.equal(hasil.uangMakan, 0);
  assert.equal(hasil.uangLembur, 215000);
});
