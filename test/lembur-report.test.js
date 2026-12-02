'use strict';
const assert = require('assert');
const {prepare, documents} = require('../lib/lembur-report');
const {readZip} = require('../lib/zip');
const path = require('path');
const body = { kunci:'2026-11', profil:{nama:'Test & Pegawai',npp:'123',departemen:'ITG',diperiksa:'Leader',disetujui:'Head'}, hari:[
  {tanggal:10,tipe:'kerja',status:'H',lembur:true,masuk:'08:00',pulang:'22:30',kegiatan:'Fix <bug>\nTesting'},
  {tanggal:21,tipe:'kerja',status:'H',lembur:true,masuk:'09:00',pulang:'17:00',kegiatan:'Support'},
  {tanggal:22,tipe:'libur',status:'',lembur:true},
]};
assert.deepStrictEqual(prepare(body).days.map(h=>h.mulai), ['18:00','09:00']);
assert.strictEqual(prepare({...body,rentang:{dari:11,sampai:30}}).days.length,1);
assert.throws(()=>prepare({...body,mulai:'25:00'}));
assert.throws(()=>prepare({...body,hari:[]}));
const docs = documents(path.resolve(__dirname,'..'),body);
for(const type of ['harian','rekap']) {
  const xml = readZip(docs[type]).find(e=>e.name==='word/document.xml').data.toString();
  assert(xml.includes('Test &amp; Pegawai'));
  assert(xml.includes('Fix &lt;bug&gt;'));
  assert(!xml.includes('26 Oktober'));
  assert(xml.includes('22:30'));
}
assert.strictEqual(docs.jumlah,2);
assert.strictEqual(prepare({...body,hari:[{...body.hari[0],kegiatan:'1. Fix bug\n2) Testing\n- Support'}]}).days[0].kegiatan, 'Fix bug, Testing, Support');
const dailyXml = readZip(docs.harian).find(e=>e.name==='word/document.xml').data.toString();
assert(dailyXml.includes('<w:gridCol w:w="2100"/>'));
assert(dailyXml.includes('Lembur dilaksanakan pukul'));
assert(dailyXml.includes('Fix &lt;bug&gt;, Testing'));
const multilineXml = readZip(documents(path.resolve(__dirname,'..'), {...body,catatan:'Baris pertama\nBaris kedua'}).harian).find(e=>e.name==='word/document.xml').data.toString();
assert(multilineXml.includes('Baris pertama</w:t><w:br/><w:t xml:space="preserve">Baris kedua'));
assert(multilineXml.includes('<w:tblLayout w:type="fixed"/>'));
const recapXml = readZip(docs.rekap).find(e=>e.name==='word/document.xml').data.toString();
assert.strictEqual((recapXml.match(/Hari\/tanggal :/g)||[]).length, 2);
assert.strictEqual((recapXml.match(/☑ /g)||[]).length, 2);
assert.strictEqual((recapXml.match(/☐ /g)||[]).length, 6);
for (const table of recapXml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) || []) {
  if (table.includes('Libur Normal')) assert(!table.includes('<w:numPr>'));
}
assert(recapXml.includes('Staff ID'));
assert(recapXml.includes('Hari Sabtu/Minggu (Libur Normal)'));
assert(recapXml.includes('Leader'));
assert(recapXml.includes('Head'));
console.log('lembur-report: PASS');
