'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { buatWorkbook, BULAN, HARI } = require('./lib/xlsx');
const { estimasiBulan, UANG_MAKAN } = require('./lib/gaji');
const { bacaLogBulan, isiKegiatanKosong, gabungKegiatan } = require('./lib/work-log');
const { bacaCommitRepositori } = require('./lib/work-git');

const laporanLembur = require('./lib/lembur-report');
const PORT = Number(process.env.PORT || 4321);
const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const MONTHS = path.join(DATA, 'months');
const OUTPUT_ROOT = path.resolve(ROOT, '..');
const LOG_ROOT = path.resolve(ROOT, '..', '..', 'log');

const TARIF_LEMBUR = 225000;

const PROFIL_DEFAULT = {
  nama: 'Muhammad Royyan Zamzami',
  npp: '902470',
  divisi: 'ADV',
  departemen: 'ITG',
  kelompok: 'ITG2',
  pemohon: 'Muhammad Royyan Zamzami',
  diperiksa: 'Rizky dellireza',
  disetujui: 'Markus Adrian Karjadi',
  jamMasuk: '08:00',
  jamPulang: '17:00',
  project: 'Crosspay',
  code: 'CR260162',
  tarifLembur: TARIF_LEMBUR,
  gajiPokok: 0,
  gitRepo: '',
  gitEmail: '',
};

const PRESET_DEFAULT = { project: [], code: [], aip: [], kegiatan: [] };

fs.mkdirSync(MONTHS, { recursive: true });

function bacaJson(file, fallback) {
  try {
    return { ...fallback, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    return { ...fallback };
  }
}

function tulisJson(file, isi) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(isi, null, 2), 'utf8');
}

const fileProfil = () => path.join(DATA, 'profile.json');
const filePreset = () => path.join(DATA, 'presets.json');
const fileBulan = (kunci) => path.join(MONTHS, `${kunci}.json`);

function validKunci(kunci) {
  return /^\d{4}-\d{2}$/.test(String(kunci || ''));
}

/** Buat kerangka 1 bulan: weekend otomatis abu-abu, hari kerja pakai jam default. */
function kerangkaBulan(tahun, bulan, profil) {
  const jumlahHari = new Date(tahun, bulan, 0).getDate();
  const hari = [];
  for (let d = 1; d <= jumlahHari; d++) {
    const dow = new Date(tahun, bulan - 1, d).getDay();
    const weekend = dow === 0 || dow === 6;
    hari.push({
      tanggal: d,
      namaHari: HARI[dow],
      tipe: weekend ? 'libur' : 'kerja',
      label: weekend ? HARI[dow] : '',
      status: weekend ? '' : 'H',
      lembur: false,
      masuk: weekend ? '' : profil.jamMasuk,
      pulang: weekend ? '' : profil.jamPulang,
      project: weekend ? '' : profil.project,
      code: weekend ? '' : profil.code,
      aip: '',
      kegiatan: '',
    });
  }
  return hari;
}

function gabungKerangka(tahun, bulan, profil, tersimpan) {
  const dasar = kerangkaBulan(tahun, bulan, profil);
  if (!tersimpan || !Array.isArray(tersimpan.hari)) return dasar;
  const peta = new Map(tersimpan.hari.map((h) => [h.tanggal, h]));
  return dasar.map((h) => {
    const lama = peta.get(h.tanggal);
    return lama ? { ...h, ...lama, namaHari: h.namaHari } : h;
  });
}

function normalkanRentang(tahun, bulan, rentang) {
  const jumlahHari = new Date(tahun, bulan, 0).getDate();
  const batas = (nilai, fallback) => {
    const n = Number(nilai);
    return Number.isInteger(n) && n >= 1 && n <= jumlahHari ? n : fallback;
  };
  const dari = batas(rentang && rentang.dari, 1);
  const sampai = batas(rentang && rentang.sampai, jumlahHari);
  return { dari: Math.min(dari, sampai), sampai: Math.max(dari, sampai) };
}

function normalkanProfil(isi) {
  const profil = { ...PROFIL_DEFAULT, ...isi };
  const tarif = Number(String(profil.tarifLembur).replace(/[^\d]/g, ''));
  profil.tarifLembur = Number.isFinite(tarif) && tarif > 0 ? tarif : TARIF_LEMBUR;
  const pokok = Number(profil.gajiPokok);
  profil.gajiPokok = Number.isFinite(pokok) && pokok >= 0 ? Math.round(pokok) : 0;
  return profil;
}

function ringkasanGaji() {
  const profil = normalkanProfil(bacaJson(fileProfil(), PROFIL_DEFAULT));
  const bulan = fs.readdirSync(MONTHS)
    .filter((f) => f.endsWith('.json') && validKunci(path.basename(f, '.json')))
    .map((f) => {
      const kunci = path.basename(f, '.json');
      const [tahun, bln] = kunci.split('-').map(Number);
      const isi = bacaJson(path.join(MONTHS, f), {});
      const rentang = normalkanRentang(tahun, bln, isi.rentang);
      return {
        kunci, tahun, bulan: bln, periode: `${BULAN[bln - 1]} ${tahun}`, rentang,
        ...estimasiBulan(isi.hari, rentang, profil),
      };
    }).sort((a, b) => a.kunci.localeCompare(b.kunci));
  return {
    gajiPokok: profil.gajiPokok, tarifLembur: profil.tarifLembur, uangMakanPerHari: UANG_MAKAN,
    total: bulan.reduce((n, b) => n + b.nominal, 0), bulan,
  };
}

/** Satu hari bercentang "Lembur" = satu kali upah lembur. */
function ringkasanLembur() {
  const tarif = normalkanProfil(bacaJson(fileProfil(), PROFIL_DEFAULT)).tarifLembur;

  let berkas = [];
  try {
    berkas = fs.readdirSync(MONTHS);
  } catch {
    berkas = [];
  }

  const bulan = berkas
    .filter((f) => f.endsWith('.json') && validKunci(path.basename(f, '.json')))
    .map((f) => {
      const kunci = path.basename(f, '.json');
      const [tahun, bln] = kunci.split('-').map(Number);
      const isi = bacaJson(path.join(MONTHS, f), {});
      const rentang = normalkanRentang(tahun, bln, isi.rentang);
      const hari = (Array.isArray(isi.hari) ? isi.hari : [])
        .filter((h) => h.lembur && h.tipe === 'kerja' && h.tanggal >= rentang.dari && h.tanggal <= rentang.sampai)
        .sort((a, b) => a.tanggal - b.tanggal)
        .map((h) => ({
          tanggal: h.tanggal,
          namaHari: h.namaHari || HARI[new Date(tahun, bln - 1, h.tanggal).getDay()],
          masuk: h.masuk || '',
          pulang: h.pulang || '',
          kegiatan: String(h.kegiatan || '').split('\n').map((b) => b.trim()).filter(Boolean)[0] || '',
        }));

      return {
        kunci,
        tahun,
        bulan: bln,
        periode: `${BULAN[bln - 1]} ${tahun}`,
        jumlah: hari.length,
        nominal: hari.length * tarif,
        hari,
      };
    })
    .sort((a, b) => a.kunci.localeCompare(b.kunci));

  const jumlah = bulan.reduce((n, b) => n + b.jumlah, 0);
  return { tarif, jumlah, total: jumlah * tarif, bulan };
}

function kumpulkanPreset(preset, hari) {
  const tambah = (daftar, nilai) => {
    const teks = String(nilai || '').trim();
    if (!teks) return daftar;
    const sisa = daftar.filter((x) => x !== teks);
    sisa.unshift(teks);
    return sisa.slice(0, 50);
  };
  for (const h of hari) {
    preset.project = tambah(preset.project, h.project);
    preset.code = tambah(preset.code, h.code);
    preset.aip = tambah(preset.aip, h.aip);
    preset.kegiatan = tambah(preset.kegiatan, h.kegiatan);
  }
  return preset;
}

/** Excel menaruh file kunci "~$<nama>" selama workbook dibuka. */
function sedangDibuka(target) {
  const kunci = path.join(path.dirname(target), `~$${path.basename(target)}`);
  return fs.existsSync(kunci);
}

function namaFileOutput(profil) {
  const nama = String(profil.nama || 'Timesheet').replace(/[\\/:*?"<>|]/g, '-');
  return `Timesheet_ Absen Manual SDD - ${nama}.xlsx`;
}

function kirimJson(res, kode, isi) {
  const body = Buffer.from(JSON.stringify(isi), 'utf8');
  res.writeHead(kode, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length });
  res.end(body);
}

function bacaBody(req) {
  return new Promise((resolve, reject) => {
    const potongan = [];
    let ukuran = 0;
    req.on('data', (c) => {
      ukuran += c.length;
      if (ukuran > 5 * 1024 * 1024) {
        reject(new Error('Body terlalu besar'));
        req.destroy();
        return;
      }
      potongan.push(c);
    });
    req.on('end', () => {
      try {
        resolve(potongan.length ? JSON.parse(Buffer.concat(potongan).toString('utf8')) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

function sajikanStatis(res, urlPath) {
  const relatif = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const target = path.join(ROOT, 'public', relatif);
  if (!target.startsWith(path.join(ROOT, 'public'))) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(target, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  try {
    if (req.method === 'POST' && url.pathname === '/api/lembur-report') {
      const body = await bacaBody(req);
      try {
        if (!validKunci(body.kunci) || !Array.isArray(body.hari)) throw new Error('Bulan atau data hari tidak valid');
        const log = bacaLogBulan(LOG_ROOT, body.kunci);
        let dariLog = 0;
        body.hari = body.hari.map(h => {
          if (h.lembur !== true || h.tipe !== 'kerja' || h.status !== 'H' || h.tanggal < (body.rentang?.dari ?? 1) || h.tanggal > (body.rentang?.sampai ?? 31) || !log[h.tanggal]) return h;
          dariLog++;
          return { ...h, kegiatan: log[h.tanggal] };
        });
        return kirimJson(res, 200, { ...await laporanLembur.generate(ROOT, body), dariLog });
      }
      catch (err) { return kirimJson(res, 400, { error: err.message }); }
    }
    const pdf = /^\/api\/lembur-report\/([a-f0-9-]{36})\/(harian|rekap)\.pdf$/.exec(url.pathname);
    if (req.method === 'GET' && pdf) {
      const file = path.join(ROOT, 'reports', pdf[1], `${pdf[2]}.pdf`);
      if (!fs.existsSync(file)) return kirimJson(res, 404, { error: 'PDF tidak ditemukan' });
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `${url.searchParams.has('download') ? 'attachment' : 'inline'}; filename="Lembur-${pdf[2]}.pdf"`, 'Cache-Control': 'no-store' });
      return fs.createReadStream(file).pipe(res);
    }

    if (req.method === 'GET' && url.pathname === '/api/bulan') {
      const kunci = url.searchParams.get('kunci');
      if (!validKunci(kunci)) return kirimJson(res, 400, { error: 'Format bulan harus YYYY-MM' });

      const [tahun, bulan] = kunci.split('-').map(Number);
      const profil = normalkanProfil(bacaJson(fileProfil(), PROFIL_DEFAULT));
      const preset = bacaJson(filePreset(), PRESET_DEFAULT);
      const tersimpan = fs.existsSync(fileBulan(kunci)) ? bacaJson(fileBulan(kunci), {}) : null;
      const hari = gabungKerangka(tahun, bulan, profil, tersimpan);
      let logTerisi = 0;
      let logError = '';
      try {
        logTerisi = isiKegiatanKosong(hari, bacaLogBulan(LOG_ROOT, kunci));
      } catch (err) {
        logError = `Log kegiatan belum bisa dibaca: ${err.message}`;
      }

      return kirimJson(res, 200, {
        kunci,
        tahun,
        bulan,
        periode: `${BULAN[bulan - 1]} ${tahun}`,
        profil,
        preset,
        hari,
        logTerisi,
        logError,
        rentang: normalkanRentang(tahun, bulan, tersimpan && tersimpan.rentang),
        tersimpan: Boolean(tersimpan),
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/ambil-log') {
      const body = await bacaBody(req);
      if (!validKunci(body.kunci)) return kirimJson(res, 400, { error: 'Format bulan harus YYYY-MM' });
      const log = bacaLogBulan(LOG_ROOT, body.kunci);
      const kegiatan = log[body.tanggal] || '';
      return kirimJson(res, 200, {
        ditemukan: Boolean(kegiatan),
        kegiatan: gabungKegiatan(body.kegiatan, kegiatan),
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/ambil-git') {
      const body = await bacaBody(req);
      const kunci = String(body.kunci || '');
      const tanggal = Number(body.tanggal);
      const [tahun, bulan] = kunci.split('-').map(Number);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(kunci) || !Number.isInteger(tanggal)
          || tanggal < 1 || tanggal > new Date(tahun, bulan, 0).getDate()) {
        return kirimJson(res, 400, { error: 'Tanggal tidak valid' });
      }
      const profil = normalkanProfil(bacaJson(fileProfil(), PROFIL_DEFAULT));
      const kegiatan = await bacaCommitRepositori(body.gitRepo ?? profil.gitRepo,
        `${kunci}-${String(tanggal).padStart(2, '0')}`, body.gitEmail ?? profil.gitEmail);
      return kirimJson(res, 200, {
        ditemukan: Boolean(kegiatan),
        kegiatan: gabungKegiatan(body.kegiatan, kegiatan),
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/lembur') {
      return kirimJson(res, 200, ringkasanLembur());
    }

    if (req.method === 'GET' && url.pathname === '/api/gaji') {
      return kirimJson(res, 200, ringkasanGaji());
    }

    if (req.method === 'POST' && url.pathname === '/api/simpan') {
      const body = await bacaBody(req);
      if (!validKunci(body.kunci)) return kirimJson(res, 400, { error: 'Format bulan harus YYYY-MM' });

      const [th, bl] = body.kunci.split('-').map(Number);
      tulisJson(fileProfil(), normalkanProfil(body.profil));
      tulisJson(fileBulan(body.kunci), {
        kunci: body.kunci,
        rentang: normalkanRentang(th, bl, body.rentang),
        hari: body.hari || [],
      });
      tulisJson(filePreset(), kumpulkanPreset(bacaJson(filePreset(), PRESET_DEFAULT), body.hari || []));

      return kirimJson(res, 200, { ok: true, waktu: new Date().toISOString() });
    }

    if (req.method === 'POST' && url.pathname === '/api/generate') {
      const body = await bacaBody(req);
      if (!validKunci(body.kunci)) return kirimJson(res, 400, { error: 'Format bulan harus YYYY-MM' });

      const [tahun, bulan] = body.kunci.split('-').map(Number);
      const profil = normalkanProfil(body.profil);
      const hari = body.hari || [];
      const rentang = normalkanRentang(tahun, bulan, body.rentang);

      tulisJson(fileProfil(), profil);
      tulisJson(fileBulan(body.kunci), { kunci: body.kunci, rentang, hari });
      tulisJson(filePreset(), kumpulkanPreset(bacaJson(filePreset(), PRESET_DEFAULT), hari));

      const dipakai = hari.filter((h) => h.tanggal >= rentang.dari && h.tanggal <= rentang.sampai);
      if (!dipakai.length) return kirimJson(res, 400, { error: 'Rentang tanggal tidak berisi hari apa pun' });

      const buffer = buatWorkbook({ profil, tahun, bulan, hari: dipakai });
      const folder = path.join(OUTPUT_ROOT, `${BULAN[bulan - 1]} ${tahun}`);
      fs.mkdirSync(folder, { recursive: true });
      const target = path.join(folder, namaFileOutput(profil));

      if (sedangDibuka(target)) {
        return kirimJson(res, 409, {
          error: 'File Excel-nya sedang dibuka. Tutup dulu di Excel, lalu klik Generate lagi.',
        });
      }

      let backup = null;
      if (fs.existsSync(target)) {
        const stempel = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        backup = target.replace(/\.xlsx$/, `.backup-${stempel}.xlsx`);
        fs.copyFileSync(target, backup);
      }

      try {
        fs.writeFileSync(target, buffer);
      } catch (err) {
        if (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES') {
          return kirimJson(res, 409, {
            error: 'File Excel-nya sedang dipakai program lain (biasanya Excel masih membukanya). Tutup dulu lalu coba lagi.',
          });
        }
        throw err;
      }

      return kirimJson(res, 200, { ok: true, file: target, folder, backup });
    }

    if (req.method === 'POST' && url.pathname === '/api/buka-folder') {
      const body = await bacaBody(req);
      const target = path.resolve(String(body.path || OUTPUT_ROOT));
      if (!target.startsWith(OUTPUT_ROOT)) return kirimJson(res, 403, { error: 'Path di luar folder absen' });
      require('child_process').spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
      return kirimJson(res, 200, { ok: true });
    }

    if (req.method === 'GET') return sajikanStatis(res, url.pathname);

    res.writeHead(405).end('Method not allowed');
  } catch (err) {
    kirimJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('');
  console.log('  Timesheet Helper siap dipakai');
  console.log(`  Buka di browser : http://localhost:${PORT}`);
  console.log(`  Output Excel    : ${OUTPUT_ROOT}\\<Bulan Tahun>\\`);
  console.log('');
  console.log('  Tekan Ctrl+C untuk berhenti.');
  console.log('');
});
