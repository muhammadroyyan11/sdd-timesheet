'use strict';

const fs = require('fs');
const path = require('path');
const { readZip, writeZip } = require('./zip');

const TEMPLATE = path.join(__dirname, '..', 'template', 'timesheet-template.xlsx');

const BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

/**
 * Style id (index cellXfs) hasil pembacaan template asli.
 * Jangan diubah kecuali template-nya diganti.
 */
const S = {
  labelHeader: 33,
  colon: 2,
  title: 2,
  mergeFillerA: 39,
  mergeFillerB: 40,
  legend: 4,
  kerja: { no: 6, tanggal: 7, masuk: 10, pulang: 10, total: 10, status: 11, teks: 14, keg: [34, 35, 35, 36] },
  libur: { no: 15, tanggal: 16, masuk: 17, pulang: 17, total: 18, status: 18, teks: 19, keg: [48, 49, 49, 50] },
  jumlah: { kosong: 25, kanan: 26, label: 5, angka: 27, angkaAkhir: 28 },
  ttd: { judul: 37, judulIsi: 38, garis: 31, garisAkhir: 32, kiri: 30, kanan: 29, nama: 41, namaIsi: 42, namaLain: 44, sisa: 43, sisaIsi: 40 },
};

const STATUS_COLUMN = { H: 'F', C: 'G', I: 'H', S: 'I', L: 'J' };

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n/g, '&#10;');
}

/** Nomor seri tanggal Excel (basis 1899-12-30). */
function serialTanggal(year, month, day) {
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86400000);
}

/** "08:30" -> 0.354166... (pecahan hari). */
function pecahanJam(jam) {
  const cocok = /^(\d{1,2}):(\d{2})$/.exec(String(jam || '').trim());
  if (!cocok) return null;
  const h = Number(cocok[1]);
  const m = Number(cocok[2]);
  if (h > 23 || m > 59) return null;
  return (h * 3600 + m * 60) / 86400;
}

function sel(ref, style, isi) {
  if (isi === undefined || isi === null || isi === '') return `<c r="${ref}" s="${style}"/>`;
  if (typeof isi === 'number') return `<c r="${ref}" s="${style}"><v>${isi}</v></c>`;
  if (isi.formula) return `<c r="${ref}" s="${style}"><f>${esc(isi.formula)}</f></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(isi)}</t></is></c>`;
}

function baris(nomor, tinggi, sel2) {
  const h = tinggi ? ` ht="${tinggi}" customHeight="1"` : '';
  return `<row r="${nomor}" spans="1:27"${h} x14ac:dyDescent="0.35">${sel2.join('')}</row>`;
}

/** Perkiraan tinggi baris berdasar panjang teks kegiatan (lebar kolom N:Q ~ 52 karakter). */
function tinggiBaris(kegiatan, aip) {
  const baris2 = String(kegiatan || '').split('\n');
  let total = 0;
  for (const b of baris2) total += Math.max(1, Math.ceil(b.length / 52));
  const totalAip = Math.max(1, Math.ceil(String(aip || '').length / 28));
  return Math.max(30, Math.max(total, totalAip) * 15.5);
}

function barisHeader(profil, periode) {
  const out = [];
  const isi = [
    ['NAMA', profil.nama],
    ['NPP BNI', profil.npp],
    ['DIVISI', profil.divisi],
    ['DEPARTEMEN', profil.departemen],
    ['KELOMPOK', profil.kelompok],
    ['PERIODE ', periode],
  ];

  out.push(baris(1, 14.5, [sel('B1', S.title, 'ABSENSI MANUAL')]));

  isi.forEach(([label, nilai], i) => {
    const r = i + 2;
    const sel2 = [];
    if (r === 2 || r === 3 || r === 7) {
      sel2.push(sel(`A${r}`, S.mergeFillerA), sel(`B${r}`, S.mergeFillerB));
    }
    const angka = label === 'NPP BNI' && /^\d+$/.test(String(nilai || '').trim());
    sel2.push(
      sel(`D${r}`, S.labelHeader, label),
      sel(`E${r}`, S.colon, ':'),
      sel(`F${r}`, S.labelHeader, angka ? Number(nilai) : nilai),
    );
    out.push(baris(r, 14.5, sel2));
  });

  const legenda = { F: 'H : Hadir', G: 'C = Cuti', H: 'I=Izin', I: 'S = Sakit', J: 'L = Lembur' };
  const kol = 'ABCDEFGHIJKLMNOPQ'.split('');
  out.push(baris(9, 26, kol.map((c) => sel(`${c}9`, S.legend, legenda[c]))));

  out.push(baris(10, 14.5, [
    sel('A10', 57, 'No'), sel('B10', 53, 'Tanggal'), sel('C10', 53, 'Jam Masuk'),
    sel('D10', 53, 'Jam Pulang'), sel('E10', 53, 'Total Jam Kerja'), sel('F10', 56, 'Status Kehadiran'),
    sel('G10', 49), sel('H10', 49), sel('I10', 49), sel('J10', 50),
    sel('K10', 53, 'Project'), sel('L10', 53, 'Project Code'), sel('M10', 53, 'AIP Fitur'),
    sel('N10', 54, 'Kegiatan'), sel('O10', 40), sel('P10', 40), sel('Q10', 55),
  ]));

  out.push(baris(11, 14.5, [
    sel('A11', 58), sel('B11', 52), sel('C11', 52), sel('D11', 52), sel('E11', 52),
    sel('F11', 5, 'Hadir'), sel('G11', 5, 'Cuti'), sel('H11', 5, 'Izin'),
    sel('I11', 5, 'Sakit'), sel('J11', 5, 'Lembur'),
    sel('K11', 52), sel('L11', 52), sel('M11', 52),
    sel('N11', 42), sel('O11', 42), sel('P11', 42), sel('Q11', 52),
  ]));

  return out;
}

function barisHari(hari, nomorBaris, nomorUrut, tahun, bulan) {
  const liburan = hari.tipe !== 'kerja';
  const st = liburan ? S.libur : S.kerja;
  const r = nomorBaris;
  const sel2 = [
    sel(`A${r}`, st.no, nomorUrut),
    sel(`B${r}`, st.tanggal, serialTanggal(tahun, bulan, hari.tanggal)),
  ];

  if (liburan) {
    sel2.push(sel(`C${r}`, st.masuk), sel(`D${r}`, st.pulang), sel(`E${r}`, st.total));
    for (const c of 'FGHIJ') sel2.push(sel(`${c}${r}`, st.status));
    for (const c of 'KLM') sel2.push(sel(`${c}${r}`, st.teks));
  } else {
    const masuk = pecahanJam(hari.masuk);
    const pulang = pecahanJam(hari.pulang);
    sel2.push(
      sel(`C${r}`, st.masuk, masuk === null ? '' : masuk),
      sel(`D${r}`, st.pulang, pulang === null ? '' : pulang),
      sel(`E${r}`, st.total, { formula: `D${r}-C${r}` }),
    );

    const aktif = new Set();
    if (hari.status) aktif.add(hari.status);
    if (hari.lembur) aktif.add('L');
    for (const c of 'FGHIJ') {
      const kode = Object.keys(STATUS_COLUMN).find((k) => STATUS_COLUMN[k] === c);
      sel2.push(sel(`${c}${r}`, st.status, aktif.has(kode) ? kode : ''));
    }

    sel2.push(
      sel(`K${r}`, st.teks, hari.project || ''),
      sel(`L${r}`, st.teks, hari.code || ''),
      sel(`M${r}`, st.teks, hari.aip || ''),
    );
  }

  const label = liburan ? hari.label || HARI[new Date(tahun, bulan - 1, hari.tanggal).getDay()] : hari.kegiatan || '';
  sel2.push(
    sel(`N${r}`, st.keg[0], label),
    sel(`O${r}`, st.keg[1]),
    sel(`P${r}`, st.keg[2]),
    sel(`Q${r}`, st.keg[3]),
  );

  const tinggi = liburan ? 15.75 : tinggiBaris(hari.kegiatan, hari.aip);
  return baris(r, tinggi, sel2);
}

function barisJumlah(r, awal, akhir) {
  const j = S.jumlah;
  const sel2 = [
    sel(`A${r}`, j.kosong), sel(`B${r}`, j.kosong), sel(`C${r}`, j.kosong), sel(`D${r}`, j.kanan),
    sel(`E${r}`, j.label, 'Jumlah'),
    sel(`F${r}`, j.angka, { formula: `COUNTIF(F${awal}:F${akhir},"H")` }),
    sel(`G${r}`, j.angka, { formula: `COUNTIF(G${awal}:G${akhir},"C")` }),
    sel(`H${r}`, j.angka, { formula: `COUNTIF(H${awal}:H${akhir},"I")` }),
    sel(`I${r}`, j.angkaAkhir, { formula: `COUNTIF(I${awal}:I${akhir},"S")` }),
  ];
  for (const c of 'JKLMNOPQ') sel2.push(sel(`${c}${r}`, j.kosong));
  return baris(r, 15.75, sel2);
}

function barisTandaTangan(baseline, profil) {
  const t = S.ttd;
  const out = [];
  const rJudul = baseline + 3;
  const rNama = baseline + 9;

  out.push(baris(baseline + 1, 15.75, []));
  out.push(baris(baseline + 2, 15.75, []));

  out.push(baris(rJudul, 15.75, [
    sel(`C${rJudul}`, t.judul, 'Pemohon'), sel(`D${rJudul}`, t.judulIsi), sel(`E${rJudul}`, t.judulIsi),
    sel(`F${rJudul}`, t.judulIsi), sel(`G${rJudul}`, t.judulIsi),
    sel(`H${rJudul}`, t.judul, 'Diperiksa,'), sel(`I${rJudul}`, t.judulIsi), sel(`J${rJudul}`, t.judulIsi),
    sel(`K${rJudul}`, t.judulIsi),
    sel(`L${rJudul}`, t.judul, 'Disetujui,'), sel(`M${rJudul}`, t.judulIsi),
    sel(`N${rJudul}`, 39), sel(`O${rJudul}`, 40), sel(`P${rJudul}`, 40),
  ]));

  for (let i = 4; i <= 8; i++) {
    const r = baseline + i;
    const sel2 = [sel(`B${r}`, t.kanan)];
    if (i === 8) {
      for (const c of 'CDEF') sel2.push(sel(`${c}${r}`, t.garis, c === 'C' ? '         ' : ''));
      sel2.push(sel(`G${r}`, t.garisAkhir));
    } else {
      sel2.push(sel(`G${r}`, t.kanan));
    }
    sel2.push(sel(`H${r}`, t.kiri), sel(`K${r}`, t.kanan), sel(`L${r}`, t.kiri), sel(`M${r}`, t.kanan));
    sel2.sort((a, b) => a.match(/r="([A-Z]+)/)[1].localeCompare(b.match(/r="([A-Z]+)/)[1]));
    out.push(baris(r, 15.75, sel2));
  }

  out.push(baris(rNama, 15.75, [
    sel(`B${rNama}`, t.kanan),
    sel(`C${rNama}`, t.nama, `Nama : ${profil.pemohon || profil.nama}`),
    sel(`D${rNama}`, t.namaIsi), sel(`E${rNama}`, t.namaIsi), sel(`F${rNama}`, t.namaIsi), sel(`G${rNama}`, t.namaIsi),
    sel(`H${rNama}`, t.namaLain, `Nama : ${profil.diperiksa || ''}`),
    sel(`I${rNama}`, t.judulIsi), sel(`J${rNama}`, t.judulIsi), sel(`K${rNama}`, t.judulIsi),
    sel(`L${rNama}`, t.namaLain, `Nama : ${profil.disetujui || ''}`),
    sel(`M${rNama}`, t.judulIsi),
    sel(`N${rNama}`, t.sisa), sel(`O${rNama}`, t.sisaIsi), sel(`P${rNama}`, t.sisaIsi),
  ]));

  return { rows: out, rJudul, rNama };
}

function bangunSheet(data) {
  const { profil, tahun, bulan, hari } = data;
  const periode = `${BULAN[bulan - 1]} ${tahun}`;

  const rows = barisHeader(profil, periode);
  const barisAwal = 12;
  let r = barisAwal;
  hari.forEach((h, i) => {
    rows.push(barisHari(h, r, i + 1, tahun, bulan));
    r++;
  });
  const barisAkhir = r - 1;
  const rJumlah = r;
  rows.push(barisJumlah(rJumlah, barisAwal, barisAkhir));

  const ttd = barisTandaTangan(rJumlah, profil);
  rows.push(...ttd.rows);

  const merges = [
    'A2:B2', 'A3:B3', 'A7:B7',
    'A10:A11', 'B10:B11', 'C10:C11', 'D10:D11', 'E10:E11', 'F10:J10',
    'K10:K11', 'L10:L11', 'M10:M11', 'N10:Q11',
  ];
  for (let i = barisAwal; i <= barisAkhir; i++) merges.push(`N${i}:Q${i}`);
  for (const rr of [ttd.rJudul, ttd.rNama]) {
    merges.push(`C${rr}:G${rr}`, `H${rr}:K${rr}`, `L${rr}:M${rr}`, `N${rr}:P${rr}`);
  }

  const lastRow = ttd.rNama + 1;
  return {
    sheetData: rows.join(''),
    mergeCells: `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`,
    dimension: `A1:AA${lastRow}`,
  };
}

/** Bangun buffer .xlsx dari template + data timesheet. */
function buatWorkbook(data) {
  const entries = readZip(fs.readFileSync(TEMPLATE))
    .filter((e) => e.name !== 'xl/calcChain.xml');

  const { sheetData, mergeCells, dimension } = bangunSheet(data);
  const namaSheet = BULAN[data.bulan - 1];

  for (const entry of entries) {
    let teks = null;

    if (entry.name === 'xl/worksheets/sheet1.xml') {
      teks = entry.data.toString('utf8')
        .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="${dimension}"/>`)
        .replace(/<sheetData>[\s\S]*?<\/sheetData>/, `<sheetData>${sheetData}</sheetData>`)
        .replace(/<mergeCells[\s\S]*?<\/mergeCells>/, mergeCells);
    } else if (entry.name === 'xl/workbook.xml') {
      teks = entry.data.toString('utf8').replace(/(<sheet name=")[^"]*(")/, `$1${esc(namaSheet)}$2`);
    } else if (entry.name === 'xl/_rels/workbook.xml.rels') {
      teks = entry.data.toString('utf8').replace(/<Relationship[^>]*calcChain\.xml"\/>/, '');
    } else if (entry.name === '[Content_Types].xml') {
      teks = entry.data.toString('utf8').replace(/<Override[^>]*calcChain\.xml"[^>]*\/>/, '');
    } else if (entry.name === 'docProps/app.xml') {
      teks = entry.data.toString('utf8').replace(/<vt:lpstr>[^<]*<\/vt:lpstr>/, `<vt:lpstr>${esc(namaSheet)}</vt:lpstr>`);
    }

    if (teks !== null) entry.data = Buffer.from(teks, 'utf8');
  }

  return writeZip(entries);
}

module.exports = { buatWorkbook, serialTanggal, pecahanJam, BULAN, HARI };
