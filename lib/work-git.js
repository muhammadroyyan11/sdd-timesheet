'use strict';

const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const jalankan = promisify(execFile);

async function git(root, args) {
  try {
    const { stdout } = await jalankan('git', ['-c', `safe.directory=${path.resolve(root).replace(/\\/g, '/')}`, '-C', root, ...args], {
      encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Git belum tersedia. Install Git lalu jalankan ulang server.');
    throw new Error('Tidak bisa membaca repository Git. Periksa path folder dan pastikan repository bisa dibuka dengan Git.');
  }
}

async function bacaCommitTanggal(root, tanggal, email = '') {
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(tanggal)
      || new Date(`${tanggal}T00:00:00Z`).toISOString().slice(0, 10) !== tanggal) {
    throw new Error('Tanggal commit tidak valid');
  }
  root = String(root || '').trim();
  if (!root) throw new Error('Isi folder repository Git di Pengaturan → Sumber task Git terlebih dahulu.');
  if (!path.isAbsolute(root)) throw new Error('Folder repository Git harus menggunakan path lengkap.');
  await git(root, ['rev-parse', '--git-dir']);
  // -z memisahkan tiap commit; NUL di dalam format memisahkan kolom.
  // Semua ref lokal, tanpa merge. Tanggal author dikonversi ke WIB.
  const output = await git(root, ['log', '--all', '--no-merges', '-z', '--format=%aI%x00%ae%x00%an%x00%s']);
  const kolom = output.split('\0');
  const zona = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
  const filterAuthor = String(email || '').trim().toLowerCase();
  const task = [];
  for (let i = 0; i + 3 < kolom.length; i += 4) {
    const waktu = new Date(kolom[i]);
    if (Number.isNaN(waktu.getTime())) continue;
    const bagian = Object.fromEntries(zona.formatToParts(waktu).map(({ type, value }) => [type, value]));
    const hari = `${bagian.year}-${bagian.month}-${bagian.day}`;
    const emailAuthor = kolom[i + 1].toLowerCase();
    const namaAuthor = kolom[i + 2].toLowerCase();
    const cocok = !filterAuthor || (filterAuthor.includes('@')
      ? emailAuthor === filterAuthor
      : namaAuthor.includes(filterAuthor) || emailAuthor.includes(filterAuthor));
    if (hari !== tanggal || !cocok) continue;
    const judul = kolom[i + 3].trim();
    if (judul) task.push({ waktu: waktu.getTime(), judul });
  }
  return [...new Set(task.sort((a, b) => a.waktu - b.waktu).map((item) => item.judul))].join('\n');
}

async function bacaCommitRepositori(roots, tanggal, email = '') {
  const daftar = [...new Set(String(roots || '').split(/\r?\n/).map((root) => root.trim()).filter(Boolean))];
  if (!daftar.length) throw new Error('Isi folder repository Git di Pengaturan → Sumber task Git terlebih dahulu.');
  const hasil = await Promise.all(daftar.map(async (root) => {
    try { return await bacaCommitTanggal(root, tanggal, email); }
    catch (error) { throw new Error(`${root}: ${error.message}`); }
  }));
  return [...new Set(hasil.flatMap((isi) => isi.split('\n')).filter(Boolean))].join('\n');
}

module.exports = { bacaCommitTanggal, bacaCommitRepositori };
