'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { judulTask, bacaLogBulan, isiKegiatanKosong, gabungKegiatan } = require('../lib/work-log');

test('judul memakai frontmatter, heading, lalu nama file; mendukung BOM dan CRLF', () => {
  assert.equal(judulTask('\uFEFF---\r\ntitle: "Perbaikan MT199"\r\n---\r\n# Lain', '01-task.md'), 'Perbaikan MT199');
  assert.equal(judulTask('---\ntitle:\nstatus: done\n---\n# Uji integrasi\n', '02-task.md'), 'Uji integrasi');
  assert.equal(judulTask('Catatan tanpa judul', '03-build-backend.md'), 'build backend');
});

test('log dikelompokkan per tanggal, diurutkan, dan dibaca langsung dari Markdown', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'timesheet-log-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tulis = (tanggal, file, isi) => {
    const folder = path.join(root, 'entries', tanggal);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, file), isi);
  };
  tulis('2026-11-23', '10-test.md', '# Testing');
  tulis('2026-11-23', '02-fix.md', '---\ntitle: Fix bug\n---\n# Heading');
  tulis('2026-11-23', '11-test.md', '# Testing');
  tulis('2026-11-23', 'output.txt', 'Abaikan');
  tulis('2026-11-24', '01-task.md', '# Task berikutnya');
  tulis('2026-10-23', '01-task.md', '# Bulan lain');
  tulis('2026-11-31', '01-task.md', '# Tanggal tidak valid');
  assert.deepEqual(bacaLogBulan(root, '2026-11'), { 23: 'Fix bug\nTesting', 24: 'Task berikutnya' });
  tulis('2026-11-23', '02-fix.md', '# Judul terbaru');
  assert.equal(bacaLogBulan(root, '2026-11')[23], 'Judul terbaru\nTesting');
  assert.throws(() => bacaLogBulan(root, '../2026-11'));
});

test('otomatis hanya mengisi Hadir yang kosong dan tidak mengubah status atau jam', () => {
  const hari = [
    { tanggal: 20, tipe: 'kerja', status: 'H', kegiatan: 'Manual', masuk: '08:00' },
    { tanggal: 21, tipe: 'libur', status: '', kegiatan: '' },
    { tanggal: 22, tipe: 'kerja', status: 'C', kegiatan: '' },
    { tanggal: 23, tipe: 'kerja', status: 'H', kegiatan: ' ', masuk: '08:00', lembur: false },
    { tanggal: 24, tipe: 'kerja', status: 'H', kegiatan: '' },
  ];
  const log = { 20: 'Task lama', 21: 'Task Sabtu', 22: 'Task Minggu', 23: 'Fix\nTest' };
  assert.equal(isiKegiatanKosong(hari, log), 1);
  assert.equal(hari[0].kegiatan, 'Manual');
  assert.equal(hari[1].kegiatan, '');
  assert.equal(hari[2].kegiatan, '');
  assert.deepEqual(hari[3], { tanggal: 23, tipe: 'kerja', status: 'H', kegiatan: 'Fix\nTest', masuk: '08:00', lembur: false });
  assert.equal(hari[4].kegiatan, '');
  assert.equal(isiKegiatanKosong(hari, log), 0);
});

test('ambil ulang mempertahankan catatan manual dan tidak menduplikasi judul bernomor', () => {
  const lama = '1. Fix bug\n2. Catatan manual';
  const hasil = gabungKegiatan(lama, 'fix bug\nTesting\nTesting');
  assert.equal(hasil, `${lama}\nTesting`);
  assert.equal(gabungKegiatan(hasil, 'Fix bug\nTesting'), hasil);
  assert.equal(gabungKegiatan('', 'Fix bug\nTesting'), 'Fix bug\nTesting');
  assert.equal(gabungKegiatan(lama, ''), lama);
});
