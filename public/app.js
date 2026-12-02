'use strict';

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const SINGKAT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const PILIHAN_STATUS = [
  ['H', 'Hadir'],
  ['C', 'Cuti'],
  ['I', 'Izin'],
  ['S', 'Sakit'],
  ['LIBUR', 'Libur'],
];

const PROFIL_FIELD = ['nama', 'npp', 'divisi', 'departemen', 'kelompok', 'pemohon', 'diperiksa', 'disetujui'];
const DEFAULT_FIELD = {
  jamMasuk: 'd-masuk', jamPulang: 'd-pulang', project: 'd-project', code: 'd-code', tarifLembur: 'd-tarif', gajiPokok: 'd-gaji',
  gitRepo: 'd-git-repo', gitEmail: 'd-git-email',
};

const el = (id) => document.getElementById(id);
const esc = (teks) => String(teks == null ? '' : teks)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let state = { kunci: '', tahun: 0, bulan: 0, profil: {}, hari: [], preset: {}, rentang: { dari: 1, sampai: 31 } };
let terpilih = 0;
let timerSimpan = null;

/* ---------- utilitas ---------- */

function toast(pesan, error) {
  const t = el('toast');
  t.textContent = pesan;
  t.classList.toggle('error', Boolean(error));
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), error ? 7000 : 3800);
}

async function api(url, opsi) {
  let res;
  try {
    res = await fetch(url, opsi);
  } catch {
    throw new Error('Tidak bisa terhubung ke server absen. Jalankan start.cmd, lalu coba lagi.');
  }
  if (['/api/ambil-log', '/api/ambil-git'].includes(url) && (res.status === 404 || res.status === 405)) {
    throw new Error('Server masih memakai versi lama. Tutup server lama, jalankan start.cmd kembali, lalu refresh halaman.');
  }
  const data = await res.json().catch(() => ({ error: 'Respon server tidak valid' }));
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  if (!data || typeof data !== 'object') throw new Error('Respon server tidak valid');
  return data;
}

function kunciSekarang() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function menitDari(jam) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(jam || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function formatDurasi(menit) {
  if (menit === null || menit <= 0) return '—';
  return `${Math.floor(menit / 60)}:${String(menit % 60).padStart(2, '0')}`;
}

function totalMenit(h) {
  const a = menitDari(h.masuk);
  const b = menitDari(h.pulang);
  return a === null || b === null ? null : b - a;
}

const jumlahHariBulan = () => new Date(state.tahun, state.bulan, 0).getDate();
const didalamRentang = (h) => h.tanggal >= state.rentang.dari && h.tanggal <= state.rentang.sampai;
const hariKerja = () => state.hari.filter((h) => h.tipe === 'kerja' && didalamRentang(h));
const sudahDiisi = (h) => Boolean(String(h.kegiatan || '').trim());
const dow = (h) => new Date(state.tahun, state.bulan - 1, h.tanggal).getDay();

function adalahHariIni(h) {
  const now = new Date();
  return state.kunci === kunciSekarang() && h.tanggal === now.getDate();
}

/* ---------- penyimpanan ---------- */

function bacaProfilDariForm() {
  const profil = { ...state.profil };
  for (const f of PROFIL_FIELD) profil[f] = el(`p-${f}`).value.trim();
  for (const [kunci, id] of Object.entries(DEFAULT_FIELD)) profil[kunci] = el(id).value.trim();
  return profil;
}

function bacaRentangDariForm() {
  const maks = jumlahHariBulan();
  const batas = (nilai, fallback) => {
    const n = Number(nilai);
    return Number.isInteger(n) && n >= 1 && n <= maks ? n : fallback;
  };
  const dari = batas(el('r-dari').value, 1);
  const sampai = batas(el('r-sampai').value, maks);
  return { dari: Math.min(dari, sampai), sampai: Math.max(dari, sampai) };
}

function jadwalkanSimpan() {
  el('autosave').textContent = 'menyimpan…';
  clearTimeout(timerSimpan);
  timerSimpan = setTimeout(simpan, 800);
}

async function simpan(diam) {
  clearTimeout(timerSimpan);
  state.profil = bacaProfilDariForm();
  state.rentang = bacaRentangDariForm();
  try {
    await api('/api/simpan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kunci: state.kunci, profil: state.profil, rentang: state.rentang, hari: state.hari }),
    });
    el('autosave').textContent = `tersimpan ${new Date().toLocaleTimeString('id-ID')}`;
    return true;
  } catch (e) {
    el('autosave').textContent = 'gagal menyimpan';
    if (!diam) toast(`Gagal menyimpan draft: ${e.message}`, true);
    return false;
  }
}

/* ---------- sidebar ---------- */

function isiItem(h, i) {
  const libur = h.tipe !== 'kerja';
  const ikut = didalamRentang(h);
  const akhirPekan = dow(h) === 0 || dow(h) === 6;
  const kelas = ['item'];
  if (libur) kelas.push('liburan');
  if (!ikut) kelas.push('diluar');
  if (i === terpilih) kelas.push('aktif');
  if (adalahHariIni(h)) kelas.push('hari-ini');

  let chip;
  let ringkas;
  if (libur) {
    chip = '<span class="chip libur" title="Libur">&bull;</span>';
    ringkas = h.label && h.label !== HARI[dow(h)] ? esc(h.label) : (akhirPekan ? 'akhir pekan' : 'libur');
  } else if (h.status === 'H' && !sudahDiisi(h)) {
    chip = '<span class="chip kosong" title="Kegiatan belum diisi">!</span>';
    ringkas = 'belum diisi';
  } else {
    chip = `<span class="chip ${esc(h.status || '')}">${esc(h.status || '-')}</span>`;
    ringkas = sudahDiisi(h) ? esc(String(h.kegiatan).split('\n')[0]) : 'belum diisi';
  }

  const kosong = !libur && !sudahDiisi(h);

  return `<li class="${kelas.join(' ')}" data-i="${i}">
    <span class="tgl">${String(h.tanggal).padStart(2, '0')}</span>
    <span class="isi">
      <span class="nama">${SINGKAT[dow(h)]}${adalahHariIni(h) ? ' &middot; hari ini' : ''}</span>
      <span class="ringkas${kosong ? ' kosong' : ''}">${ringkas}</span>
    </span>
    <span class="chip-grup">${h.lembur && !libur ? '<span class="chip L" title="Lembur">L</span>' : ''}${chip}</span>
  </li>`;
}

function renderDaftar() {
  el('daftar').innerHTML = state.hari.map(isiItem).join('');
}

function perbaruiItem(i) {
  const lama = el('daftar').querySelector(`li[data-i="${i}"]`);
  if (!lama) return;
  const wadah = document.createElement('ol');
  wadah.innerHTML = isiItem(state.hari[i], i);
  const baru = wadah.firstElementChild;
  if (baru) lama.replaceWith(baru);
}

function renderProgress() {
  const kerja = hariKerja();
  const isi = kerja.filter(sudahDiisi).length;
  const persen = kerja.length ? Math.round((isi / kerja.length) * 100) : 0;
  el('progress-teks').textContent = `${isi} dari ${kerja.length} hari kerja sudah ada kegiatan`;
  el('progress-bar').style.width = `${persen}%`;
  el('btn-kosong').style.display = isi < kerja.length ? '' : 'none';
}

/* ---------- editor ---------- */

function tanggalPanjang(h) {
  return `${HARI[dow(h)]}, ${String(h.tanggal).padStart(2, '0')} ${BULAN[state.bulan - 1]} ${state.tahun}`;
}

function renderEditor() {
  const h = state.hari[terpilih];
  if (!h) return;

  const libur = h.tipe !== 'kerja';
  const ikut = didalamRentang(h);
  const statusAktif = libur ? 'LIBUR' : (h.status || '');
  const urut = state.hari.filter((x, i) => i <= terpilih && didalamRentang(x)).length;
  const total = totalMenit(h);

  const tombolStatus = PILIHAN_STATUS
    .map(([v, label]) => `<button type="button" data-status="${v}" class="${v === statusAktif ? 'aktif' : ''}">${label}</button>`)
    .join('');

  const bagianKerja = `
    <div class="blok baris-jam">
      <label class="field"><span>Jam masuk</span><input type="time" data-k="masuk" value="${esc(h.masuk)}"></label>
      <span class="pemisah">&ndash;</span>
      <label class="field"><span>Jam pulang</span><input type="time" data-k="pulang" value="${esc(h.pulang)}"></label>
      <div class="field">
        <span>Total jam kerja</span>
        <div class="total-kotak${total !== null && total > 540 ? ' lebih' : ''}" id="total">${formatDurasi(total)}</div>
      </div>
      <label class="cek"><input type="checkbox" data-k="lembur"${h.lembur ? ' checked' : ''}> Lembur</label>
    </div>

    <div class="blok grid3">
      <label class="field"><span>Project</span><input data-k="project" list="list-project" value="${esc(h.project)}"></label>
      <label class="field"><span>Project Code</span><input data-k="code" list="list-code" value="${esc(h.code)}"></label>
      <label class="field"><span>AIP Fitur</span><input data-k="aip" list="list-aip" value="${esc(h.aip)}"></label>
    </div>

    <div class="blok">
      <label class="judul" for="kegiatan">Kegiatan <span class="hint">&mdash; satu kegiatan per baris</span></label>
      <textarea id="kegiatan" data-k="kegiatan" placeholder="1. Fix bug report QA Data Param Country&#10;2. Testing setelah perbaikan">${esc(h.kegiatan)}</textarea>
      <div class="tombol-baris">
        <button type="button" data-aksi="log">Ambil dari log tanggal ini</button>
        <button type="button" data-aksi="git">Ambil dari Git tanggal ini</button>
        <button type="button" data-aksi="salin">&#8615; Salin dari hari kerja sebelumnya</button>
        <button type="button" data-aksi="nomor">Tambah nomor urut</button>
      </div>
    </div>`;

  const bagianLibur = `
    <div class="blok">
      <label class="judul" for="label">Keterangan</label>
      <input id="label" data-k="label" value="${esc(h.label || HARI[dow(h)])}" placeholder="Sabtu / Minggu / Libur Nasional">
      <div class="tombol-baris">
        <button type="button" data-aksi="label" data-nilai="Sabtu">Sabtu</button>
        <button type="button" data-aksi="label" data-nilai="Minggu">Minggu</button>
        <button type="button" data-aksi="label" data-nilai="Libur Nasional">Libur Nasional</button>
        <button type="button" data-aksi="label" data-nilai="Cuti Bersama">Cuti Bersama</button>
      </div>
    </div>`;

  el('editor').innerHTML = `<div class="editor-inner">
    <div class="editor-head">
      <div>
        <div class="tgl-besar">${tanggalPanjang(h)}</div>
        <div class="tgl-sub">${ikut ? `Baris ke-${urut} di timesheet` : 'Di luar periode yang dilaporkan'}</div>
      </div>
      <div class="nav">
        <button type="button" data-nav="-1" title="Hari sebelumnya (Alt + panah atas)">&uarr;</button>
        <button type="button" data-nav="1" title="Hari berikutnya (Alt + panah bawah)">&darr;</button>
      </div>
    </div>

    ${ikut ? '' : '<div class="blok"><div class="catatan diluar">Tanggal ini di luar periode <b>' + state.rentang.dari + '&ndash;' + state.rentang.sampai + '</b>, jadi tidak ikut masuk ke Excel. Ubah lewat <b>Pengaturan</b>.</div></div>'}

    <div class="blok">
      <span class="judul">Status kehadiran</span>
      <div class="segment">${tombolStatus}</div>
    </div>

    ${libur ? bagianLibur : bagianKerja}

    ${!libur && statusAktif !== 'H' ? '<div class="blok"><div class="catatan">Status <b>' + esc(PILIHAN_STATUS.find((p) => p[0] === statusAktif)?.[1] || '-') + '</b>: jam boleh dikosongkan, Total Jam Kerja otomatis jadi 0:00.</div></div>' : ''}

    <div class="pintasan">
      <kbd>Alt</kbd>+<kbd>&darr;</kbd> / <kbd>&uarr;</kbd> pindah hari &middot;
      <kbd>Ctrl</kbd>+<kbd>Enter</kbd> simpan &amp; lanjut hari berikutnya &middot;
      <kbd>Ctrl</kbd>+<kbd>S</kbd> simpan
    </div>
  </div>`;

  const ta = el('kegiatan');
  if (ta) autoTinggi(ta);
}

function autoTinggi(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${Math.max(230, ta.scrollHeight + 4)}px`;
}

function pilih(i, fokus) {
  if (i < 0 || i >= state.hari.length) return;
  terpilih = i;
  renderDaftar();
  renderEditor();
  const item = el('daftar').querySelector('li.aktif');
  if (item) item.scrollIntoView({ block: 'nearest' });
  if (fokus) {
    const target = el('kegiatan') || el('label');
    if (target) {
      target.focus();
      if (target.setSelectionRange) target.setSelectionRange(target.value.length, target.value.length);
    }
  }
}

function geser(arah, fokus) {
  const i = terpilih + arah;
  if (i < 0 || i >= state.hari.length) return;
  pilih(i, fokus);
}

function keHariKosong() {
  const mulai = terpilih + 1;
  const urutan = [...state.hari.keys()].slice(mulai).concat([...state.hari.keys()].slice(0, mulai));
  const target = urutan.find((i) => {
    const h = state.hari[i];
    return h.tipe === 'kerja' && didalamRentang(h) && !sudahDiisi(h);
  });
  if (target === undefined) {
    toast('Semua hari kerja sudah ada kegiatannya.');
    return;
  }
  pilih(target, true);
}

/* ---------- ringkasan ---------- */

function ringkasanJamBulan(tahun, bulan, hari, sekarang = new Date()) {
  const jumlahHari = new Date(tahun, bulan, 0).getDate();
  const batasHariIni = new Date(sekarang.getFullYear(), sekarang.getMonth(), sekarang.getDate());
  let hariTarget = 0;
  let menit = 0;
  const rincian = [];
  for (let tanggal = 1; tanggal <= jumlahHari; tanggal++) {
    const tanggalKerja = new Date(tahun, bulan - 1, tanggal);
    const hariPekan = tanggalKerja.getDay();
    const akhirPekan = hariPekan === 0 || hariPekan === 6;
    const mendatang = tanggalKerja > batasHariIni;
    const targetHarian = akhirPekan ? 0 : 9 * 60;
    if (!akhirPekan) hariTarget++;
    const h = hari.find((item) => item.tanggal === tanggal);
    const durasi = h ? totalMenit(h) : null;
    let dihitung = 0;
    let keterangan;
    if (akhirPekan) keterangan = 'Akhir pekan, tidak dihitung';
    else if (mendatang) keterangan = 'Tanggal mendatang, belum dihitung';
    else if (!h) keterangan = 'Belum ada data';
    else if (h.tipe !== 'kerja' || h.status !== 'H') keterangan = 'Bukan Hadir, tidak dihitung';
    else if (durasi === null) keterangan = 'Jam belum lengkap';
    else if (durasi <= 0) keterangan = 'Jam pulang harus setelah jam masuk';
    else {
      dihitung = durasi;
      keterangan = 'Dihitung';
    }
    menit += dihitung;
    rincian.push({ tanggal, hariPekan, masuk: h?.masuk || '', pulang: h?.pulang || '',
      status: h ? (h.tipe === 'kerja' ? h.status : 'LIBUR') : (akhirPekan ? 'LIBUR' : ''),
      target: targetHarian, menit: dihitung, keterangan, akhirPekan, mendatang,
      hariIni: tanggalKerja.getTime() === batasHariIni.getTime() });
  }
  const target = hariTarget * 9 * 60;
  return { menit, target, hariTarget, sisa: Math.max(0, target - menit), rincian };
}

function formatJamBulan(menit) {
  const jam = Math.floor(menit / 60);
  const sisa = menit % 60;
  return `${jam} jam${sisa ? ` ${sisa} menit` : ''}`;
}

function renderRingkasan() {
  const hitung = { H: 0, C: 0, I: 0, S: 0, L: 0 };
  let menit = 0;
  let kosong = 0;

  for (const h of hariKerja()) {
    if (h.status && hitung[h.status] !== undefined) hitung[h.status]++;
    if (h.lembur) hitung.L++;
    const t = totalMenit(h);
    if (t !== null && t > 0) menit += t;
    if (h.status === 'H' && !sudahDiisi(h)) kosong++;
  }

  const kartu = (label, nilai, alert) =>
    `<div class="kartu${alert ? ' alert' : ''}"><b>${nilai}</b><span>${label}</span></div>`;

  el('ringkasan').innerHTML = [
    kartu('Hadir', hitung.H),
    kartu('Cuti', hitung.C),
    kartu('Izin', hitung.I),
    kartu('Sakit', hitung.S),
    kartu('Lembur', hitung.L),
    kartu('Total jam', formatDurasi(menit)),
    kartu('Belum diisi', kosong, kosong > 0),
  ].join('');
}

function perbaruiSemua() {
  renderProgress();
  renderRingkasan();
}

/* ---------- event ---------- */

el('daftar').addEventListener('click', (ev) => {
  const li = ev.target.closest('li[data-i]');
  if (li) pilih(Number(li.dataset.i), true);
});

el('editor').addEventListener('input', (ev) => {
  const target = ev.target;
  const kunci = target.dataset.k;
  if (!kunci) return;

  const h = state.hari[terpilih];
  h[kunci] = target.type === 'checkbox' ? target.checked : target.value;

  if (kunci === 'kegiatan') autoTinggi(target);
  if (kunci === 'masuk' || kunci === 'pulang') {
    const t = totalMenit(h);
    const kotak = el('total');
    if (kotak) {
      kotak.textContent = formatDurasi(t);
      kotak.classList.toggle('lebih', t !== null && t > 540);
    }
  }

  perbaruiItem(terpilih);
  perbaruiSemua();
  jadwalkanSimpan();
});

el('editor').addEventListener('click', async (ev) => {
  const h = state.hari[terpilih];

  const tombolLog = ev.target.closest('button[data-aksi="log"], button[data-aksi="git"]');
  if (tombolLog) {
    const dariGit = tombolLog.dataset.aksi === 'git';
    const sumber = dariGit ? 'Git' : 'log';
    const kunci = state.kunci;
    const sebelum = h.kegiatan;
    tombolLog.disabled = true;
    try {
      const hasil = await api(dariGit ? '/api/ambil-git' : '/api/ambil-log', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kunci, tanggal: h.tanggal, kegiatan: sebelum,
          ...(dariGit ? { gitRepo: el('d-git-repo').value.trim(), gitEmail: el('d-git-email').value.trim() } : {}),
        }),
      });
      if (state.kunci !== kunci || !state.hari.includes(h)) return;
      if (h.kegiatan !== sebelum) return toast(`Kegiatan sedang diedit. Klik Ambil dari ${sumber} lagi.`);
      if (!hasil.ditemukan) return toast(`Belum ada ${dariGit ? 'commit Git' : 'log'} untuk tanggal ${h.tanggal}${dariGit ? ' sesuai filter author (WIB)' : ''}.`);
      if (hasil.kegiatan === sebelum) return toast(`Semua kegiatan dari ${sumber} sudah ada.`);
      h.kegiatan = hasil.kegiatan;
      renderDaftar();
      renderEditor();
      perbaruiSemua();
      jadwalkanSimpan();
      toast(`Kegiatan dari ${sumber} tanggal ${h.tanggal} ditambahkan.`);
    } catch (e) {
      toast(`Gagal mengambil ${sumber}: ${e.message}`, true);
    } finally {
      tombolLog.disabled = false;
    }
    return;
  }

  const nav = ev.target.closest('button[data-nav]');
  if (nav) return geser(Number(nav.dataset.nav), true);

  const status = ev.target.closest('button[data-status]');
  if (status) {
    const nilai = status.dataset.status;
    if (nilai === 'LIBUR') {
      h.tipe = 'libur';
      if (!h.label) h.label = HARI[dow(h)];
    } else {
      const dariLibur = h.tipe !== 'kerja';
      h.tipe = 'kerja';
      h.status = nilai;
      if (dariLibur) {
        h.masuk = h.masuk || state.profil.jamMasuk || '';
        h.pulang = h.pulang || state.profil.jamPulang || '';
        h.project = h.project || state.profil.project || '';
        h.code = h.code || state.profil.code || '';
      }
      if (nilai !== 'H') {
        h.masuk = '';
        h.pulang = '';
        h.lembur = false;
      } else if (!h.masuk && !h.pulang) {
        h.masuk = state.profil.jamMasuk || '';
        h.pulang = state.profil.jamPulang || '';
      }
    }
    renderEditor();
    perbaruiItem(terpilih);
    perbaruiSemua();
    jadwalkanSimpan();
    return;
  }

  const label = ev.target.closest('button[data-aksi="label"]');
  if (label) {
    h.label = label.dataset.nilai;
    renderEditor();
    perbaruiItem(terpilih);
    jadwalkanSimpan();
    return;
  }

  if (ev.target.closest('button[data-aksi="salin"]')) {
    let j = terpilih - 1;
    while (j >= 0 && state.hari[j].tipe !== 'kerja') j--;
    if (j < 0) return toast('Belum ada hari kerja sebelumnya di bulan ini.');
    const dari = state.hari[j];
    Object.assign(h, {
      status: dari.status, masuk: dari.masuk, pulang: dari.pulang, lembur: dari.lembur,
      project: dari.project, code: dari.code, aip: dari.aip, kegiatan: dari.kegiatan,
    });
    renderEditor();
    perbaruiItem(terpilih);
    perbaruiSemua();
    jadwalkanSimpan();
    toast(`Disalin dari tanggal ${String(dari.tanggal).padStart(2, '0')}.`);
    el('kegiatan')?.focus();
    return;
  }

  if (ev.target.closest('button[data-aksi="nomor"]')) {
    const baris = String(h.kegiatan || '')
      .split('\n')
      .map((b) => b.replace(/^\s*\d+[.)]\s*/, '').trim())
      .filter(Boolean);
    if (!baris.length) return toast('Tulis dulu kegiatannya, satu per baris.');
    h.kegiatan = baris.map((b, n) => `${n + 1}. ${b}`).join('\n');
    renderEditor();
    perbaruiItem(terpilih);
    jadwalkanSimpan();
    el('kegiatan')?.focus();
  }
});

/* ---------- drawer ---------- */

function bukaDrawer(buka) {
  el('drawer').classList.toggle('show', buka);
  el('drawer-bg').classList.toggle('show', buka);
  el('drawer').setAttribute('aria-hidden', String(!buka));
  if (buka) renderRingkasan();
}

el('btn-pengaturan').addEventListener('click', () => bukaDrawer(true));
el('btn-tutup-drawer').addEventListener('click', () => bukaDrawer(false));
el('drawer-bg').addEventListener('click', () => bukaDrawer(false));

for (const f of PROFIL_FIELD) el(`p-${f}`).addEventListener('input', jadwalkanSimpan);
for (const id of Object.values(DEFAULT_FIELD)) el(id).addEventListener('input', jadwalkanSimpan);

for (const id of ['r-dari', 'r-sampai']) {
  el(id).addEventListener('change', () => {
    state.rentang = bacaRentangDariForm();
    el('r-dari').value = state.rentang.dari;
    el('r-sampai').value = state.rentang.sampai;
    renderDaftar();
    renderEditor();
    perbaruiSemua();
    jadwalkanSimpan();
  });
}

el('btn-isi-jam').addEventListener('click', () => {
  const masuk = el('d-masuk').value;
  const pulang = el('d-pulang').value;
  let n = 0;
  for (const h of hariKerja()) {
    if (h.status !== 'H') continue;
    h.masuk = masuk;
    h.pulang = pulang;
    n++;
  }
  renderDaftar();
  renderEditor();
  perbaruiSemua();
  jadwalkanSimpan();
  toast(`Jam diterapkan ke ${n} hari hadir.`);
});

el('btn-isi-project').addEventListener('click', () => {
  const project = el('d-project').value.trim();
  const code = el('d-code').value.trim();
  let n = 0;
  for (const h of hariKerja()) {
    h.project = project;
    h.code = code;
    n++;
  }
  renderDaftar();
  renderEditor();
  jadwalkanSimpan();
  toast(`Project & code diterapkan ke ${n} hari kerja.`);
});

el('btn-reset').addEventListener('click', async () => {
  if (!confirm('Kosongkan semua isian bulan ini dan kembali ke kerangka awal?')) return;
  try {
    await api('/api/simpan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kunci: state.kunci, profil: bacaProfilDariForm(), hari: [] }),
    });
    await muat(state.kunci);
    bukaDrawer(false);
    toast('Bulan ini sudah direset.');
  } catch (e) {
    toast(e.message, true);
  }
});

el('btn-kosong').addEventListener('click', () => keHariKosong());

el('bulan').addEventListener('change', async (ev) => {
  const kunci = ev.target.value;
  if (!/^\d{4}-\d{2}$/.test(kunci)) return;
  await simpan(true);
  muat(kunci).catch((e) => toast(e.message, true));
});

el('btn-generate').addEventListener('click', async () => {
  const tombol = el('btn-generate');
  const kosong = hariKerja().filter((h) => h.status === 'H' && !sudahDiisi(h));
  if (kosong.length) {
    const daftar = kosong.slice(0, 8).map((h) => String(h.tanggal).padStart(2, '0')).join(', ');
    const lanjut = confirm(
      `Masih ada ${kosong.length} hari hadir tanpa kegiatan (tanggal ${daftar}${kosong.length > 8 ? ', …' : ''}).\n\nTetap buat Excel-nya?`,
    );
    if (!lanjut) return pilih(state.hari.indexOf(kosong[0]), true);
  }

  tombol.disabled = true;
  tombol.textContent = 'Membuat…';
  try {
    state.profil = bacaProfilDariForm();
    state.rentang = bacaRentangDariForm();
    const hasil = await api('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kunci: state.kunci, profil: state.profil, rentang: state.rentang, hari: state.hari }),
    });
    el('autosave').textContent = `tersimpan ${new Date().toLocaleTimeString('id-ID')}`;
    toast(`Excel dibuat:\n${hasil.file}${hasil.backup ? '\n\nFile lama sudah dibackup.' : ''}`);
    await api('/api/buka-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: hasil.folder }),
    }).catch(() => {});
  } catch (e) {
    toast(`Gagal generate: ${e.message}`, true);
  } finally {
    tombol.disabled = false;
    tombol.textContent = 'Generate Excel';
  }
});

window.addEventListener('keydown', (ev) => {
  const ctrl = ev.ctrlKey || ev.metaKey;

  if (ctrl && ev.key.toLowerCase() === 's') {
    ev.preventDefault();
    simpan().then((ok) => ok && toast('Draft tersimpan.'));
    return;
  }
  if (ctrl && ev.key === 'Enter') {
    ev.preventDefault();
    simpan(true);
    geser(1, true);
    return;
  }
  if (ev.altKey && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
    ev.preventDefault();
    geser(ev.key === 'ArrowDown' ? 1 : -1, true);
    return;
  }
  if (ev.key === 'Escape') {
    bukaDrawer(false);
  }
});

/* ---------- muat ---------- */

function isiDatalist(id, nilai) {
  el(id).innerHTML = (nilai || []).map((v) => `<option value="${esc(v)}">`).join('');
}

async function muat(kunci) {
  const data = await api(`/api/bulan?kunci=${encodeURIComponent(kunci)}`);
  state = {
    kunci: data.kunci, tahun: data.tahun, bulan: data.bulan,
    profil: data.profil, hari: data.hari, preset: data.preset, rentang: data.rentang,
  };

  const maks = jumlahHariBulan();
  el('periode').textContent = data.periode;
  el('bulan').value = data.kunci;
  el('r-dari').max = maks;
  el('r-sampai').max = maks;
  el('r-dari').value = data.rentang.dari;
  el('r-sampai').value = data.rentang.sampai;

  for (const f of PROFIL_FIELD) el(`p-${f}`).value = data.profil[f] || '';
  for (const [k, id] of Object.entries(DEFAULT_FIELD)) el(id).value = data.profil[k] || '';

  isiDatalist('list-project', data.preset.project);
  isiDatalist('list-code', data.preset.code);
  isiDatalist('list-aip', data.preset.aip);

  el('autosave').textContent = data.tersimpan ? 'draft dimuat' : 'bulan baru';

  const hariIni = new Date();
  const sekarang = state.kunci === kunciSekarang()
    ? state.hari.findIndex((h) => h.tanggal === hariIni.getDate())
    : -1;
  const kosongPertama = state.hari.findIndex((h) => h.tipe === 'kerja' && didalamRentang(h) && !sudahDiisi(h));
  terpilih = Math.max(0, sekarang >= 0 ? sekarang : (kosongPertama >= 0 ? kosongPertama : 0));

  renderDaftar();
  renderEditor();
  perbaruiSemua();
  if (data.logTerisi) {
    jadwalkanSimpan();
    toast(`Kegiatan ${data.logTerisi} hari terisi otomatis dari log.`);
  }
  if (data.logError) toast(data.logError, true);
}

el('btn-report-lembur').addEventListener('click', () => el('report-lembur').showModal());
let reportId = '';
el('report-jenis').addEventListener('change', () => {
  if (reportId) el('report-frame').src = `/api/lembur-report/${reportId}/${el('report-jenis').value}.pdf`;
});
el('report-generate').addEventListener('click', async () => {
  const button = el('report-generate');
  button.disabled = true;
  el('report-result').hidden = true;
  el('report-loading').hidden = false;
  el('report-lembur').setAttribute('aria-busy', 'true');
  el('report-status').textContent = 'Mengambil task dari log setiap tanggal lembur dan membuat PDF…';
  const started = Date.now();
  el('report-elapsed').textContent = '0 detik';
  const loadingTimer = setInterval(() => {
    el('report-elapsed').textContent = `${Math.floor((Date.now() - started) / 1000)} detik`;
  }, 1000);
  try {
    const result = await api('/api/lembur-report', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kunci:state.kunci, hari:state.hari, profil:bacaProfilDariForm(), rentang:bacaRentangDariForm(), mulai:el('report-mulai').value, asisten:el('report-asisten').value, catatan:el('report-catatan').value }),
    });
    reportId = result.id;
    for (const jenis of ['harian','rekap']) el(`report-download-${jenis}`).href = `/api/lembur-report/${reportId}/${jenis}.pdf?download=1`;
    el('report-jenis').value = 'harian';
    el('report-frame').src = `/api/lembur-report/${reportId}/harian.pdf`;
    el('report-result').hidden = false;
    el('report-status').textContent = `${result.jumlah} formulir harian digabung dalam satu PDF. Task ${result.dariLog || 0} tanggal diambil dari log. Rekap tersedia terpisah. Periksa seluruh halaman sebelum dikirim.`;
  } catch(e) { el('report-status').textContent = e.message; }
  finally {
    clearInterval(loadingTimer);
    el('report-loading').hidden = true;
    el('report-lembur').setAttribute('aria-busy', 'false');
    button.disabled = false;
  }
});

muat(kunciSekarang()).catch((e) => toast(e.message, true));
