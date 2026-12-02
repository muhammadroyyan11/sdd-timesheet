'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { readZip, writeZip } = require('./zip');
const { BULAN, HARI } = require('./xlsx');
const xml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function paragraph(p, text) {
  let first = true;
  return p.replace(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/g, () => {
    const value = first ? xml(text).replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">') : '';
    first = false;
    return `<w:t xml:space="preserve">${value}</w:t>`;
  });
}
function taskText(text) {
  return String(text || '').split(/\r?\n/).map(s => s.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim()).filter(Boolean).join(', ');
}
function alignedParagraph(p, text) {
  const split = text.indexOf(' : ');
  if (split < 0) return paragraph(p, text);
  const label = text.slice(0, split), value = text.slice(split + 3);
  const cell = (text, width) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/><w:vAlign w:val="top"/></w:tcPr><w:p><w:pPr><w:spacing w:after="100" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${xml(text).replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">')}</w:t></w:r></w:p></w:tc>`;
  // Fixed cells keep wrapped and explicit new lines at exactly the value column.
  return `<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(side => `<w:${side} w:val="nil"/>`).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="2100"/><w:gridCol w:w="180"/><w:gridCol w:w="7320"/></w:tblGrid><w:tr>${cell(label,2100)}${cell(':',180)}${cell(value,7320)}</w:tr></w:tbl><w:p><w:pPr><w:spacing w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>`;
}
function patch(body, values) {
  let i = 0;
  return body.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, p => {
    const value = values[i++];
    return value === undefined ? p : String(value).includes(' : ') ? alignedParagraph(p, String(value)) : paragraph(p, value);
  });
}
function prepare(body) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(body.kunci || '') || !Array.isArray(body.hari)) throw new Error('Bulan atau data hari tidak valid');
  const [year, month] = body.kunci.split('-').map(Number);
  const max = new Date(year, month, 0).getDate();
  const start = body.mulai || '18:00';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)) throw new Error('Jam mulai lembur tidak valid');
  const from = Number(body.rentang?.dari ?? 1), to = Number(body.rentang?.sampai ?? max);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > max || from > to) throw new Error('Periode laporan tidak valid');
  const seen = new Set();
  const days = body.hari.filter(h => h.lembur === true && h.tipe === 'kerja' && h.status === 'H' && h.tanggal >= from && h.tanggal <= to).map(h => {
    if (!Number.isInteger(h.tanggal) || seen.has(h.tanggal)) throw new Error('Tanggal lembur tidak valid atau ganda');
    seen.add(h.tanggal);
    const dow = new Date(year, month - 1, h.tanggal).getDay();
    const mulai = dow === 0 || dow === 6 ? h.masuk : start;
    if (![mulai, h.pulang].every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || ''))) throw new Error(`Jam tanggal ${h.tanggal} belum valid`);
    if (h.pulang <= mulai) throw new Error(`Jam pulang tanggal ${h.tanggal} harus setelah jam mulai lembur (lewat tengah malam belum didukung)`);
    if (!String(h.kegiatan || '').trim()) throw new Error(`Kegiatan tanggal ${h.tanggal} belum diisi`);
    return { ...h, kegiatan: taskText(h.kegiatan), mulai, date: `${h.tanggal} ${BULAN[month - 1]} ${year}`, day: HARI[dow] };
  }).sort((a,b) => a.tanggal - b.tanggal);
  if (!days.length) throw new Error('Tidak ada hari hadir bercentang Lembur dalam periode ini');
  if (!String(body.profil?.nama || '').trim()) throw new Error('Nama pegawai belum diisi');
  return { days, profil: body.profil, periode: `${BULAN[month - 1]} ${year}` };
}
function documents(root, body) {
  const {days, profil:p, periode} = prepare(body);
  const build = (file, transform) => {
    const entries = readZip(fs.readFileSync(path.join(root, file)));
    const e = entries.find(e => e.name === 'word/document.xml');
    e.data = Buffer.from(transform(e.data.toString('utf8')));
    return writeZip(entries);
  };
  const harian = build('Form Lembur.docx', source => {
    const match = /<w:body>([\s\S]*)<\/w:body>/.exec(source);
    const section = match[1].match(/<w:sectPr[\s\S]*?<\/w:sectPr>\s*$/)?.[0] || '';
    const content = match[1].slice(0, match[1].length - section.length);
    const pages = days.map((h, index) => {
      let page = patch(content, {
      8: `Hari / Tanggal : ${h.day}, ${h.date}`, 9: `Jam Lembur : ${h.mulai} s/d ${h.pulang}`,
      10: `Nama Karyawan : ${p.nama}`, 11: `Department : ${p.departemen || ''}`,
      12: `Uraian Tugas : ${h.kegiatan}`, 13: `Note : ${String(body.catatan || '').trim() || `Lembur dilaksanakan pukul ${h.mulai} s/d ${h.pulang} untuk menyelesaikan tugas project${h.project ? ` ${h.project}` : ''}.`}`, 25:p.nama,
      33: String(body.asisten || 'Stephanus Wijaya Nata Kusuma'), 40:p.diperiksa || '',
      });
      // Keep each form's table together; pageBreakBefore avoids trailing blank pages.
      page = page.replace(/<w:br w:type="page"\s*\/>/g, '').replace(/<w:trPr>/g, '<w:trPr><w:cantSplit/>');
      if (index) page = page.replace(/(<w:p(?:\s[^>]*)?>)(<w:pPr(?:\s[^>]*)?>)?/, (all, tag, properties) => properties ? `${tag}${properties}<w:pageBreakBefore/>` : `${tag}<w:pPr><w:pageBreakBefore/></w:pPr>`);
      return page;
    }).join('');
    return source.replace(match[0], `<w:body>${pages}${section}</w:body>`);
  });
  const rekapTemplate = fs.existsSync(path.join(root, 'Form Rekap Lembur.docx')) ? 'Form Rekap Lembur.docx' : 'Form Rekap Lembur Oktober - Muhammad Royyan Zamzami.docx';
  const rekap = build(rekapTemplate, source => {
    source = patch(source, {40:`Jakarta, ${new Date().toLocaleDateString('id-ID', {day:'numeric',month:'long',year:'numeric'})}`,47:p.nama,54:p.diperiksa || '',61:p.disetujui || ''});
    const bodyMatch = /<w:body>([\s\S]*)<\/w:body>/.exec(source);
    const blocks = [...bodyMatch[1].matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:tbl>[\s\S]*?<\/w:tbl>|<w:sectPr[\s\S]*?<\/w:sectPr>/g)].map(m => m[0]);
    if (blocks.length < 28 || !blocks[12].startsWith('<w:tbl>')) throw new Error('Struktur blok template rekap berubah');
    const dateBlocks = days.map(h => {
      const weekend = ['Sabtu', 'Minggu'].includes(h.day);
      let optionIndex = 0;
      const labels = ['Reguler (Hari Kerja)', 'Hari Sabtu/Minggu (Libur Normal)', 'Hari Cuti Bersama', 'Hari Raya'];
      const choices = blocks[12].replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, cell => {
        if (!/<w:t(?:\s[^>]*)?>/.test(cell)) return cell;
        const index = optionIndex++;
        if (index >= labels.length) throw new Error('Jumlah pilihan jenis lembur template berubah');
        const selected = index === (weekend ? 1 : 0);
        return `<w:p><w:pPr><w:spacing w:before="60" w:after="60" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol"/><w:sz w:val="20"/></w:rPr><w:t>${selected ? '☑' : '☐'} </w:t></w:r><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/></w:rPr><w:t>${xml(labels[index])}</w:t></w:r></w:p>`;
      });
      const line = (text) => `<w:p><w:pPr><w:keepNext/><w:spacing w:after="60" w:line="240" w:lineRule="auto"/><w:ind w:left="700"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
      const table = choices.replace(/<w:tr(\s[^>]*)?>/g, '$&<w:trPr><w:cantSplit/></w:trPr>');
      return line(`Hari/tanggal : ${h.day}, ${h.date}`) + line('Jenis lembur (pilih salah satu) :') + table + '<w:p><w:pPr><w:spacing w:after="100" w:line="40" w:lineRule="exact"/></w:pPr></w:p>';
    }).join('');
    const identity = [['Nama Pegawai', p.nama], ['NPP', p.npp || ''], ['Staff ID', p.staffId || 'K-2742']].map(([label, value]) => alignedParagraph('<w:p></w:p>', `${label} : ${value}`)).join('');
    const head = blocks.slice(0, 6).join('') + identity + blocks[9];
    const tasks = days.map(h => paragraph(blocks[17], `${h.date} – ${h.kegiatan}`)).join('');
    const tail = blocks.slice(18).join('');
    let result = source.replace(bodyMatch[0], `<w:body>${head}${dateBlocks}${blocks.slice(14,17).join('')}${tasks}${tail}</w:body>`);
    // Template has two heading rows followed by one five-column detail row.
    let replaced = false;
    result = result.replace(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g, row => {
      if (replaced || !row.includes('26') || !row.includes('Oktober')) return row;
      replaced = true;
      return days.map(h => {
        let n = 0;
        const values = [h.date,h.mulai,h.mulai,'22:30',h.pulang];
        return row.replace(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g, cell => {
          const text = values[n++];
          let used = false;
          return cell.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, p => {
            const out = paragraph(p, used ? '' : text); used = true; return out;
          });
        });
      }).join('');
    });
    if (!replaced) throw new Error('Struktur tabel template rekap berubah');
    return result;
  });
  return {harian, rekap, jumlah:days.length};
}
let busy = false;
async function generate(root, body) {
  if (busy) throw new Error('Generate PDF lain masih berjalan. Coba lagi setelah selesai.');
  const docs = documents(root, body);
  const id = require('crypto').randomUUID();
  const folder = path.join(root, 'reports', id);
  fs.mkdirSync(folder, {recursive:true});
  fs.writeFileSync(path.join(folder,'harian.docx'),docs.harian);
  fs.writeFileSync(path.join(folder,'rekap.docx'),docs.rekap);
  busy = true;
  try {
    await new Promise((resolve,reject) => execFile('powershell.exe', ['-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',path.join(root,'lib','lembur-pdf.ps1'),'-Folder',folder], {timeout:180000, windowsHide:true}, (error,stdout,stderr) => {
      if (!error) return resolve();
      const logFile = path.join(folder, 'conversion.log');
      const lastStage = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).pop() : 'PowerShell belum mencatat tahap konversi';
      const reason = error.killed ? 'Batas waktu 3 menit terlewati; Microsoft Word tidak merespons.' : String(stderr || error.message).trim();
      reject(new Error(`Konversi PDF gagal: ${reason} Tahap terakhir: ${lastStage}. Buka Microsoft Word secara manual, selesaikan dialog aktivasi/pemulihan jika ada, lalu coba lagi. DOCX hasil tetap tersedia di ${folder}`));
    }));
    for (const name of ['harian','rekap']) if (!fs.readFileSync(path.join(folder,`${name}.pdf`)).subarray(0,5).equals(Buffer.from('%PDF-'))) throw new Error('Hasil PDF tidak valid');
    return {id,jumlah:docs.jumlah};
  } finally { busy = false; }
}
module.exports = {prepare, documents, generate};
