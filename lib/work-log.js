'use strict';

const fs = require('fs');
const path = require('path');

function judulTask(raw, namaFile) {
  const teks = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const meta = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(teks);
  const judul = meta && /^title:[ \t]*(.*)$/m.exec(meta[1]);
  const body = meta ? teks.slice(meta[0].length) : teks;
  const heading = /^#\s+(.+)$/m.exec(body);
  const dariMeta = judul ? judul[1].trim().replace(/^(['"])(.*)\1$/, '$2') : '';
  return (dariMeta || (heading ? heading[1].trim() : path.basename(namaFile, '.md').replace(/^\d+-/, '').replace(/-/g, ' ')))
    .replace(/\s+/g, ' ').trim();
}

/** Baca sumber Markdown langsung, tanpa menunggu build.ps1 / data.js. */
function bacaLogBulan(root, kunci) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(kunci)) throw new Error('Format bulan harus YYYY-MM');
  const entries = path.join(root, 'entries');
  const hasil = {};
  const jumlahHari = new Date(Number(kunci.slice(0, 4)), Number(kunci.slice(5)), 0).getDate();
  for (const dir of fs.readdirSync(entries, { withFileTypes: true })) {
    if (!dir.isDirectory() || !dir.name.startsWith(`${kunci}-`) || !/^\d{4}-\d{2}-\d{2}$/.test(dir.name)) continue;
    const tanggal = Number(dir.name.slice(8));
    if (tanggal < 1 || tanggal > jumlahHari) continue;
    const folder = path.join(entries, dir.name);
    const judul = fs.readdirSync(folder, { withFileTypes: true })
      .filter((f) => f.isFile() && /\.md$/i.test(f.name))
      .sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }))
      .map((f) => judulTask(fs.readFileSync(path.join(folder, f.name), 'utf8'), f.name))
      .filter(Boolean);
    const unik = [...new Set(judul)];
    if (unik.length) hasil[tanggal] = unik.join('\n');
  }
  return hasil;
}

function isiKegiatanKosong(hari, log) {
  let jumlah = 0;
  for (const h of hari) {
    if (h.tipe !== 'kerja' || h.status !== 'H' || String(h.kegiatan || '').trim() || !log[h.tanggal]) continue;
    h.kegiatan = log[h.tanggal];
    jumlah++;
  }
  return jumlah;
}

/** Tambahkan task yang belum ada, termasuk ketika isian lama memakai nomor. */
function gabungKegiatan(lama, baru) {
  const normal = (s) => s.replace(/^\s*\d+[.)]\s*/, '').trim().toLocaleLowerCase('id');
  const ada = new Set(String(lama || '').split('\n').map(normal));
  const tambahan = String(baru || '').split('\n').filter((s) => {
    const kunci = normal(s);
    if (!kunci || ada.has(kunci)) return false;
    ada.add(kunci);
    return true;
  });
  return [String(lama || '').trimEnd(), ...tambahan].filter(Boolean).join('\n');
}

module.exports = { judulTask, bacaLogBulan, isiKegiatanKosong, gabungKegiatan };
