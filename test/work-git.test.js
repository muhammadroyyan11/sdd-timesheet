'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { bacaCommitTanggal, bacaCommitRepositori } = require('../lib/work-git');
const { gabungKegiatan } = require('../lib/work-log');

function repository(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'timesheet-git-'));
  t.after(() => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    fs.rmSync(root, { recursive: true, force: true });
  });
  const git = (...args) => execFileSync('git', ['-c', `safe.directory=${root.replace(/\\/g, '/')}`, '-C', root, ...args], { encoding: 'utf8', windowsHide: true });
  git('init', '-q', '-b', 'main');
  const commit = (judul, waktu, email = 'me@example.com', nama = 'Tester') => execFileSync('git', ['-C', root, '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '--no-verify', '-m', judul], {
    windowsHide: true, env: { ...process.env, GIT_AUTHOR_NAME: nama, GIT_COMMITTER_NAME: 'Tester', GIT_AUTHOR_EMAIL: email,
      GIT_COMMITTER_EMAIL: email, GIT_AUTHOR_DATE: waktu, GIT_COMMITTER_DATE: waktu },
  });
  return { root, git, commit };
}

test('commit per tanggal WIB, semua branch, filter email persis, tanpa duplikasi', async (t) => {
  const { root, git, commit } = repository(t);
  commit('Hari sebelumnya', '2026-11-23T16:59:59Z');
  commit('Perbaikan validasi', '2026-11-23T17:00:00Z');
  commit('Task rekan', '2026-11-24T02:00:00Z', 'other@example.com');
  git('checkout', '-q', '-b', 'fitur');
  commit('Pengujian integrasi', '2026-11-24T05:00:00Z');
  commit('Perbaikan validasi', '2026-11-24T06:00:00Z');
  commit('Hari berikutnya', '2026-11-24T17:00:00Z');
  git('checkout', '-q', 'main');
  const hasil = await bacaCommitTanggal(root, '2026-11-24', 'ME@example.com');
  assert.equal(hasil, 'Perbaikan validasi\nPengujian integrasi');
  assert.match(await bacaCommitTanggal(root, '2026-11-24'), /Task rekan/);
  assert.equal(await bacaCommitTanggal(root, '2026-11-25', 'other@example.com'), '');
  assert.equal(gabungKegiatan('1. Perbaikan validasi\nCatatan manual', hasil), '1. Perbaikan validasi\nCatatan manual\nPengujian integrasi');
});

test('gabungkan beberapa repository, deduplikasi lintas repo, dan repo kosong', async (t) => {
  const a = repository(t);
  const b = repository(t);
  assert.equal(await bacaCommitTanggal(a.root, '2026-11-24'), '');
  a.commit('Task bersama', '2026-11-24T01:00:00Z');
  b.commit('Task bersama', '2026-11-24T01:00:00Z');
  b.commit('Task frontend', '2026-11-24T02:00:00Z');
  assert.equal(await bacaCommitRepositori(`${a.root}\n${b.root}\n${a.root}`, '2026-11-24'), 'Task bersama\nTask frontend');
  await assert.rejects(bacaCommitRepositori(`${a.root}\n${path.join(a.root, 'missing')}`, '2026-11-24'), /Tidak bisa membaca/);
});

test('filter username cocok pada nama maupun email author tanpa membedakan kapital', async (t) => {
  const { root, commit } = repository(t);
  commit('Task nama', '2026-11-24T01:00:00Z', 'me@example.com', 'MuhammadRoyyan11');
  commit('Task email', '2026-11-24T02:00:00Z', 'muhammadroyyan11@example.com');
  commit('Task orang lain', '2026-11-24T03:00:00Z', 'other@example.com');
  assert.equal(await bacaCommitTanggal(root, '2026-11-24', 'muhammadroyyan11'), 'Task nama\nTask email');
  assert.equal(await bacaCommitTanggal(root, '2026-11-24', 'MUHAMMADROYYAN11@example.com'), 'Task email');
});

test('path kosong, relatif dan tanggal tidak valid ditolak', async () => {
  await assert.rejects(bacaCommitTanggal('', '2026-11-24'), /Pengaturan/);
  await assert.rejects(bacaCommitTanggal('relative', '2026-11-24'), /path lengkap/);
  await assert.rejects(bacaCommitTanggal('', '2026-11-31'), /tidak valid/);
  await assert.rejects(bacaCommitRepositori('', '2026-11-24'), /Pengaturan/);
});
