'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Jalankan helper browser dengan respons jaringan terkontrol.
const source = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const helper = source.slice(source.indexOf('async function api('), source.indexOf('function kunciSekarang('));
function client(fetch) {
  return vm.runInNewContext(`${helper}\napi;`, { fetch });
}

test('koneksi terputus tetap menampilkan petunjuk saat error browser tidak punya pesan', async () => {
  const api = client(async () => { throw new Error(''); });
  await assert.rejects(api('/api/ambil-log'), /Tidak bisa terhubung.*start.cmd/);
});

test('endpoint log pada server lama memberi petunjuk restart', async () => {
  for (const status of [404, 405]) {
    const api = client(async () => ({ status, ok: false }));
    await assert.rejects(api('/api/ambil-log'), /Server masih memakai versi lama/);
  }
});

test('pesan server diteruskan, respons invalid dijelaskan, dan respons valid diterima', async () => {
  await assert.rejects(client(async () => ({ ok: false, status: 500, json: async () => ({ error: 'Folder log tidak ditemukan' }) }))('/api/ambil-log'), /Folder log tidak ditemukan/);
  await assert.rejects(client(async () => ({ ok: true, status: 200, json: async () => null }))('/api/ambil-log'), /Respon server tidak valid/);
  const data = { ditemukan: true, kegiatan: 'Testing' };
  assert.equal(await client(async () => ({ ok: true, status: 200, json: async () => data }))('/api/ambil-log'), data);
});
