'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const helpers = source.slice(source.indexOf('function menitDari('), source.indexOf('const jumlahHariBulan'));
const summary = source.slice(source.indexOf('function ringkasanJamBulan('), source.indexOf('function renderJamBulan('));
const { ringkasanJamBulan, formatJamBulan } = vm.runInNewContext(
  `${helpers}\n${summary}\n({ ringkasanJamBulan, formatJamBulan });`,
);
const hadir = (tanggal, perubahan = {}) => ({ tanggal, tipe: 'kerja', status: 'H', masuk: '08:00', pulang: '17:00', ...perubahan });

test('target November 2026 adalah 21 hari Senin–Jumat × 9 jam', () => {
  const hasil = ringkasanJamBulan(2026, 11, [], new Date(2026, 10, 24));
  assert.equal(hasil.hariTarget, 21);
  assert.equal(hasil.target, 189 * 60);
  assert.equal(hasil.menit, 0);
  assert.equal(formatJamBulan(hasil.menit), '0 jam');
});

test('total hanya Hadir sampai hari ini, tanpa akhir pekan, absen, atau jam invalid', () => {
  const hari = [hadir(2), hadir(3, { pulang: '18:30' }), hadir(4, { status: 'C' }),
    hadir(5, { tipe: 'libur' }), hadir(6, { masuk: '' }), hadir(7), hadir(8),
    hadir(9, { pulang: '07:00' }), hadir(24), hadir(25)];
  const hasil = ringkasanJamBulan(2026, 11, hari, new Date(2026, 10, 24));
  assert.equal(hasil.menit, (9 + 10.5 + 9) * 60);
  assert.equal(hasil.sisa, hasil.target - hasil.menit);
  assert.equal(formatJamBulan(hasil.menit), '28 jam 30 menit');
  assert.equal(hasil.rincian.length, 30);
  assert.equal(hasil.rincian.reduce((total, h) => total + h.menit, 0), hasil.menit);
  assert.equal(hasil.rincian.reduce((total, h) => total + h.target, 0), hasil.target);
  assert.equal(hasil.rincian[2].menit, 630);
  assert.equal(hasil.rincian[6].target, 0);
  assert.match(hasil.rincian[6].keterangan, /Akhir pekan/);
  assert.match(hasil.rincian[24].keterangan, /mendatang/);
  assert.match(hasil.rincian[5].keterangan, /belum lengkap/);
  assert.match(hasil.rincian[8].keterangan, /setelah jam masuk/);
});

test('bulan lampau dihitung penuh, bulan mendatang nol dan tahun kabisat sesuai kalender', () => {
  const sekarang = new Date(2026, 10, 24);
  assert.equal(ringkasanJamBulan(2026, 10, [hadir(30)], sekarang).menit, 540);
  assert.equal(ringkasanJamBulan(2026, 12, [hadir(1)], sekarang).menit, 0);
  assert.equal(ringkasanJamBulan(2024, 2, [], sekarang).hariTarget, 21);
});
