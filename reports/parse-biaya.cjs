#!/usr/bin/env node
/**
 * parse-biaya.cjs — baca "fee, listrik, biaya promosi.xlsx" (sudah di-unzip di
 * /tmp/biaya) → /tmp/biaya/data.json.
 *
 * Kolom sheet1: A=tanggal (serial Excel), B=no. voucher, D=uraian,
 * E=kategori akun (atau kode angka), G=nilai (IDR).
 * Kategori dinormalkan untuk presentasi; uraian ASLI tetap disimpan.
 */
const { readFileSync, writeFileSync } = require('node:fs');

const DIR = '/tmp/biaya';
const xml = (p) => readFileSync(`${DIR}/${p}`, 'utf8');

const unescape = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const shared = [...xml('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
  unescape(m[1].replace(/<[^>]+>/g, '')),
);

const rows = [];
const sheet = xml('xl/worksheets/sheet1.xml');
const byRow = {};
for (const m of sheet.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>(?:<v>([^<]*)<\/v>)?(?:<is>([\s\S]*?)<\/is>)?<\/c>)/g)) {
  const [, col, row, attr, v, inline] = m;
  if (v === undefined && inline === undefined) continue;
  const text = /t="s"/.test(attr) && v !== undefined ? shared[+v] : inline !== undefined ? unescape(inline.replace(/<[^>]+>/g, '')) : v;
  (byRow[+row] = byRow[+row] || {})[col] = text;
}

const excelDate = (n) => new Date(Date.UTC(1899, 11, 30) + Number(n) * 86400000).toISOString().slice(0, 10);

// kategorisasi untuk presentasi (uraian asli tetap ada)
function normalize(desc, e) {
  const d = String(desc || '').toLowerCase();
  const cat = String(e || '').toUpperCase();
  if (/tanah ke|bagi hasil hasil tanah/.test(d)) return 'Pembelian tanah';
  if (/kwh/.test(d)) return 'Listrik & PLN';
  if (/pln|listrik|slo|travo|tiang/.test(d)) return 'Listrik & PLN';
  if (cat.includes('PENYAMBUNGAN - PLN')) return 'Listrik & PLN';
  if (cat.includes('PERSEDIAAN TANAH')) return 'Cut & fill';
  if (cat.includes('PEMELIHARAAN PERUMAHAN')) return 'Infrastruktur & pemeliharaan';
  if (cat.includes('PEMASARAN, PROMOSI')) return 'Promosi & iklan';
  if (cat.includes('BEBAN GAJI')) {
    if (/thr/.test(d)) return 'THR';
    if (/gaji karyawan|gaji Karyawan/.test(d)) return 'Gaji karyawan';
    if (/komisi|closing fee|o\.r|reward/.test(d)) return 'Fee & komisi agen';
    return 'Gaji (lain)';
  }
  if (cat.includes('ATAS PENGURUSAN')) return 'Biaya pengurusan';
  if (cat.includes('PEMINDAHBUKUAN')) return 'Listrik & PLN';
  // baris tanpa kategori akun: klasifikasikan dari uraian (kirmir, taman,
  // paving, pengecoran, DPT, pohon = pekerjaan infrastruktur)
  if (!cat && /kirmir|taman|paving|pengecoran|dpt|pohon|jalan/.test(d)) return 'Infrastruktur & pemeliharaan';
  return 'Lain-lain';
}

for (const r of Object.keys(byRow).map(Number).sort((a, b) => a - b)) {
  const c = byRow[r];
  const amount = Number(String(c.G || '').replace(/[^0-9.-]/g, ''));
  if (!isFinite(amount) || !amount) continue;
  const desc = String(c.D || '').replace(/\s+/g, ' ').trim();
  rows.push({
    row: r,
    date: /^\d+(\.\d+)?$/.test(String(c.A || '')) ? excelDate(c.A) : null,
    voucher: c.B || '',
    desc,
    account: c.E || '',
    amount,
    category: normalize(desc, c.E),
  });
}

const total = rows.reduce((a, r) => a + r.amount, 0);
const byCat = {};
for (const r of rows) byCat[r.category] = (byCat[r.category] || 0) + r.amount;
const byMonth = {};
for (const r of rows) if (r.date) byMonth[r.date.slice(0, 7)] = (byMonth[r.date.slice(0, 7)] || 0) + r.amount;

writeFileSync(
  `${DIR}/data.json`,
  JSON.stringify({ generatedAt: new Date().toISOString(), source: 'fee, listrik, biaya promosi.xlsx', rows, total, byCat, byMonth }, null, 1) + '\n',
);
console.log(`  ${rows.length} transaksi · total Rp ${total.toLocaleString('id-ID')}`);
for (const [k, v] of Object.entries(byCat).sort((a, b) => b[1] - a[1])) {
  console.log(`   ${k.padEnd(30)} Rp ${v.toLocaleString('id-ID')}`);
}
console.log('  bulan:', Object.entries(byMonth).sort().map(([k, v]) => `${k}=${(v / 1e6).toFixed(1)}jt`).join(' '));
