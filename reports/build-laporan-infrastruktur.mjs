/**
 * build-photos.mjs v2 — Deck "Laporan Infrastruktur Valley Cityview".
 *
 * Dibaca LANGSUNG dari PHOTO IMPRASTRUKTUR .xlsx (unzip di /tmp/photo-impra):
 *  - urutan foto   : anchor baris/kolom di xl/drawings/drawing1.xml
 *  - caption foto  : sel teks terdekat di KOLOM yang sama (fallback: kolom lain)
 *  - section header: baris berisi judul (col A) seperti "DOKUMENTASI KAVLING BLOK.A"
 * Tiap foto muncul TEPAT 1x. Label Sebelum/Proses/Hasil mengikuti caption asli
 * (sebelum|hasil|selesai|tampak jalan ... di cor), bukan tebakan.
 * Semua 53 foto sudah dilihat dengan tool vision; gist-nya dipakai untuk
 * narasi ringkas per blok, bukan untuk menamai ulang caption.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const SRC = '/tmp/photo-impra';
const VIEW = `${SRC}/view`;
const OUT = SRC;

const read = (p) => readFileSync(`${SRC}/${p}`, 'utf8');
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// ── 1) relasi gambar ────────────────────────────────────────────────────────
const rels = {};
for (const m of read('xl/drawings/_rels/drawing1.xml.rels').matchAll(/<Relationship[^>]*Id="(rId\d+)"[^>]*Target="([^"]+)"/g)) {
  rels[m[1]] = `xl/media/${m[2].split('/').pop()}`;
}

// ── 2) anchor gambar → (row, col) ──────────────────────────────────────────
const draw = read('xl/drawings/drawing1.xml');
const anchors = [];
for (const m of draw.matchAll(/<xdr:(?:twoCellAnchor|oneCellAnchor)[^>]*>([\s\S]*?)<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/g)) {
  const blk = m[1];
  const frm = blk.match(/<xdr:from><xdr:col>(\d+)<\/xdr:col>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/);
  const rid = blk.match(/r:embed="(rId\d+)"/);
  if (frm && rid) anchors.push({ row: +frm[2], col: +frm[1], file: rels[rid[1]] });
}

// ── 3) sel teks ───────────────────────────────────────────────────────────
const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unescape(m[1].replace(/<[^>]+>/g, '')));
const cells = [];
// Sel kosong ditulis self-closing (<c .../>): pola harus menangani kedua bentuk,
// kalau tidak [\s\S]*? menelan sel-sel berikutnya sampai </c> yang jauh.
for (const m of read('xl/worksheets/sheet1.xml').matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>(?:<v>(\d+)<\/v>)?<\/c>)/g)) {
  const [, col, row, attr, v] = m;
  if (v === undefined || !/t="s"/.test(attr)) continue;
  const colIdx = [...col].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  cells.push({ row: +row, col: colIdx, text: shared[+v].trim() });
}

// ── 4) caption per foto: kolom sama dulu, lalu kolom lain ──────────────────
const GENERIC = /^PERUMAHAN VALLEY CITY VIEW 2026$/i;
const captioned = anchors.map((a) => {
  // Caption biasanya sebaris dengan foto (merged cell) atau beberapa baris di
  // atasnya. Lebih dari 10 baris = bukan caption foto ini -> jangan dipaksakan.
  const MAXD = 10;
  const usable = cells.filter((c) => !GENERIC.test(c.text) && Math.abs(c.row - a.row) <= MAXD);
  const sameCol = usable.filter((c) => c.col === a.col).sort((x, y) => Math.abs(x.row - a.row) - Math.abs(y.row - a.row));
  const anyCol = usable.filter((c) => c.col !== a.col).sort((x, y) => Math.abs(x.row - a.row) - Math.abs(y.row - a.row));
  const pick = sameCol[0] || anyCol[0];
  return { ...a, cap: pick ? pick.text : '(tanpa caption)', capRow: pick ? pick.row : null };
});

// ── 5) urutkan semua elemen menurut baris (header section ikut menyisip) ────
const SECTION_RE = /^DOKUMENTASI|^PERUMAHAN VALLEY|^PHOTO SEBELUM|^CUT KAVLING|^TAMPAK HASIL|^DOKUMENTASI/;
const headerCells = cells.filter((c) => c.col === 0 && SECTION_RE.test(c.text) && !/^PERUMAHAN VALLEY CITY VIEW 2026$/.test(c.text));
const items = [
  ...captioned.map((a) => ({ type: 'photo', row: a.row, col: a.col, ...a })),
  ...headerCells.map((c) => ({ type: 'header', row: c.row, text: c.text })),
].sort((a, b) => a.row - b.row || a.col - b.col);

// ── 6) label kondisi dari caption (bukan tebakan) ─────────────────────────
const condOf = (cap) => {
  const t = cap.toLowerCase();
  if (/sebelum|akan dipasang|rencana/.test(t)) return 'S';
  if (/hasil|selesai|di cor/.test(t)) return 'H';
  return 'P';
};
const K = { S: { label: 'Sebelum', color: '#E8A317' }, P: { label: 'Proses', color: '#0E7C86' }, H: { label: 'Hasil', color: '#1F9D55' } };
// Urutan yang diminta: SEBELUM -> PROSES -> HASIL di tiap bagian (bukan urutan
// baris workbook). Stabil: dalam kondisi yang sama tetap urut baris asli.
const RANK = { S: 0, P: 1, H: 2 };
const ordered = [];
let grp = [];
const flushGrp = () => {
  grp.sort((a, b) => RANK[condOf(a.cap)] - RANK[condOf(b.cap)] || a.row - b.row || a.col - b.col);
  ordered.push(...grp);
  grp = [];
};
for (const it of items) {
  if (it.type === 'header') { flushGrp(); ordered.push(it); }
  else grp.push(it);
}
flushGrp();

// ── 7) statistik ──────────────────────────────────────────────────────────
const photos = items.filter((i) => i.type === 'photo');
const nS = photos.filter((p) => condOf(p.cap) === 'S').length;
const nP = photos.filter((p) => condOf(p.cap) === 'P').length;
const nH = photos.filter((p) => condOf(p.cap) === 'H').length;
const nHeaders = items.filter((i) => i.type === 'header').length;

const fileOf = (f) => {
  const base = f.split('/').pop().replace(/\.[^.]+$/, '');
  const n = +base.replace('image', '');
  return [6, 10, 13].includes(n) ? `${VIEW}/image${n}.jpg` : `${VIEW}/image${n}.jpeg`;
};

// Dimensi asli (px) tiap foto: dipakai untuk menghitung lebar di baris
// justified. Foto TIDAK dipotong (object-fit tidak dipakai) — tinggi baris
// tetap, lebar mengikuti rasio asli.
const dims = {};
for (const f of [...new Set(photos.map((p) => fileOf(p.file)))]) {
  const out = execSync(`sips -g pixelWidth -g pixelHeight "${f}"`, { encoding: 'utf8' });
  const w = +(out.match(/pixelWidth:\s*(\d+)/) || [])[1];
  const h = +(out.match(/pixelHeight:\s*(\d+)/) || [])[1];
  dims[f] = { w, h };
}


// ── 8) komponen ──────────────────────────────────────────────────────────
const page = (inner) => `<section class="page"><div class="dots"></div>${inner}</section>`;
const fig = (p, big = false) => {
  const k = condOf(p.cap);
  return `<figure class="fg ${big ? 'big' : ''}">
    <img src="file://${fileOf(p.file)}" alt="${p.cap.replace(/"/g, '&quot;')}">
    <figcaption><span class="fk" style="background:${K[k].color}">${K[k].label}</span><span>${p.cap}</span></figcaption>
  </figure>`;
};

// Status per pekerjaan utama: dikelompokkan dari header "DOKUMENTASI ..." di
// sheet, lalu dihitung foto Sebelum/Proses/Hasil di bawahnya. Semua dari
// workbook, bukan asumsi.
const MAIN = /^DOKUMENTASI/i;
const secStats = [];
let curSec = null;
for (const it of items) {
  if (it.type === 'header') {
    if (MAIN.test(it.text)) {
      curSec = { name: it.text.replace(/\s+/g, ' ').trim(), S: 0, P: 0, H: 0, n: 0 };
      secStats.push(curSec);
    }
    continue;
  }
  if (curSec) { curSec[condOf(it.cap)]++; curSec.n++; }
}
const secDone = secStats.filter((x) => x.H > 0).length;
const secProgress = secStats.length - secDone;

const pairFig = (f) => {
  const k = condOf(f.cap);
  return `<figure class="fg">
    <div class="box"><img src="file://${fileOf(f.file)}" alt="${f.cap.replace(/"/g, '&quot;')}"></div>
    <figcaption><span class="fk" style="background:${K[k].color}">${K[k].label}</span><span>${f.cap}</span></figcaption>
  </figure>`;
};

const pages = [];

// Cover
pages.push(page(`
  <div class="cover">
    <div class="cv-top"><img src="file:///tmp/photo-impra/logo.png" class="cv-logo" alt="Valley Cityview"><div class="cv-brand">Valley Cityview · valleycityview.id</div></div>
    <div class="cv-mid">
      <div class="cv-eyebrow">LAPORAN INFRASTRUKTUR</div>
      <h1 class="cv-h1">Progres Infrastruktur<br><span>Kavling, Jalan &amp; DPT</span></h1>
      <p class="cv-p">Dokumentasi foto lapangan · ${photos.length} foto · Blok A, F, E &amp; jalan utama</p>
      <div class="cv-tags"><span class="bdg">Cut &amp; Fill</span><span class="bdg">Jalan Utama</span><span class="bdg">Buis &amp; DPT</span><span class="bdg">Paving</span></div>
    </div>
    <div class="cv-kpis">
      <div class="kpi"><div class="kpi-v">${photos.length}</div><div class="kpi-l">Foto dokumentasi</div><div class="kpi-s">semua diperiksa satu per satu (vision)</div></div>
      <div class="kpi teal"><div class="kpi-v">${nP}</div><div class="kpi-l">Foto proses</div><div class="kpi-s">pekerjaan berjalan</div></div>
      <div class="kpi green"><div class="kpi-v">${nH}</div><div class="kpi-l">Foto hasil</div><div class="kpi-s">${nS} foto kondisi sebelum</div></div>
    </div>
    <div class="cv-foot">Valley Cityview · Padalarang, Cimahi</div>
  </div>`));

// Ringkasan
pages.push(page(`
  <div class="ph"><h2>Ringkasan Dokumentasi</h2><p class="psub">Apa yang didokumentasikan, dan seberapa lengkap</p></div>
  <div class="three">
    <div class="panel"><h3>Foto per kondisi</h3>
      <div class="bar"><span style="width:${(nS / photos.length) * 100}%;background:${K.S.color}"></span><span style="width:${(nP / photos.length) * 100}%;background:${K.P.color}"></span><span style="width:${(nH / photos.length) * 100}%;background:${K.H.color}"></span></div>
      <div class="lg"><span><i style="background:${K.S.color}"></i>Sebelum ${nS}</span><span><i style="background:${K.P.color}"></i>Proses ${nP}</span><span><i style="background:${K.H.color}"></i>Hasil ${nH}</span></div>
      
    </div>
    <div class="panel"><h3>Pekerjaan yang terdokumentasi</h3>
      <ul class="bl small">
        ${items.filter((i) => i.type === 'header').map((h) => `<li>${h.text.replace(/\s+/g, ' ')}</li>`).join('')}
      </ul>
    </div>
    <div class="panel"><h3>Blok kavling</h3>
      <ul class="bl small">
        <li><b>Blok A</b> — cut kavling di lahan miring</li>
        <li><b>Blok F</b> — jalan, buis, paving, DPT, kavling</li>
        <li><b>Blok E</b> — cut &amp; fill kavling</li>
        <li><b>Jalan utama</b> — cut, perkerasan, pengecoran</li>
      </ul>
    </div>
  </div>
  `));

// Photo log: grid SERAGAM 3 kolom. Setiap foto di frame ukuran sama
// (aspect-ratio tetap) dengan object-fit: contain -> foto utuh DAN rapi.
// Caption penuh di bawah tiap frame. Tanpa judul berulang per halaman.
const ROW_H = 320;        // frame 266 + caption 2 baris 32 + gap 16
const HEADER_H = 32;
const PAGE_BUDGET = 715;  // konten aman <= 726
const logPages = [];
let blocks = [], estH = 0, inRow = 0;
const flushLog = () => {
  if (!blocks.length) return;
  let carry = null;
  if (blocks.at(-1).type === 'header') carry = blocks.pop();
  if (blocks.length) logPages.push(blocks);
  blocks = []; estH = 0; inRow = 0;
  if (carry) { blocks.push(carry); estH += HEADER_H; }
};
for (const it of ordered) {
  // header SELALU memutus baris grid (grid-column: 1/-1) -> baris di bawahnya
  // mulai dari nol lagi. Tanpa ini tinggi halaman diremehkan.
  const cost = it.type === 'header' ? HEADER_H : inRow === 0 ? ROW_H : 0;
  if (estH + cost > PAGE_BUDGET && blocks.length) flushLog();
  blocks.push(it);
  if (it.type === 'header') { estH += HEADER_H; inRow = 0; }
  else { if (inRow === 0) estH += ROW_H; inRow = (inRow + 1) % 3; }
}
flushLog();

for (const pg of logPages) {
  pages.push(page(`
    <div class="grid">
      ${pg.map((b) => b.type === 'header'
        ? `<div class="sec">${b.text.replace(/\s+/g, ' ')}</div>`
        : `<figure class="fg">
            <div class="box"><img src="file://${fileOf(b.file)}" alt="${b.cap.replace(/"/g, '&quot;')}"></div>
            <figcaption><span class="fk" style="background:${K[condOf(b.cap)].color}">${K[condOf(b.cap)].label}</span><span>${b.cap}</span></figcaption>
          </figure>`).join('')}
    </div>`));
}

// Pasangan sebelum-sesudah (dari baris yang punya caption complementary)
const pairs = [];
const byRow = {};
for (const p of photos) (byRow[p.row] = byRow[p.row] || []).push(p);
for (const [row, arr] of Object.entries(byRow)) {
  if (arr.length < 2) continue;
  const ss = arr.find((x) => condOf(x.cap) === 'S');
  const hh = arr.find((x) => condOf(x.cap) === 'H');
  const pp = arr.find((x) => condOf(x.cap) === 'P');
  if (ss && (hh || pp)) pairs.push({ row: +row, a: ss, b: hh || pp });
}
if (pairs.length) {
  pages.push(page(`
    <div class="ph"><h2>Perbandingan Sebelum – Sesudah</h2><p class="psub">Kondisi awal dan hasil pekerjaan</p></div>
    <div class="pairs">
      ${pairs.slice(0, 4).map((p) => `<div class="pair">${pairFig(p.a)}${pairFig(p.b)}</div>`).join('')}
    </div>`));
}

// ── Slide biaya dari "fee, listrik, biaya promosi.xlsx" ──────────────────
// Semua angka dari /tmp/biaya/data.json (hasil parse workbook), tanpa tebakan.
const cost = JSON.parse(readFileSync('/tmp/biaya/data.json', 'utf8'));
const cRows = cost.rows;
const cTotal = cost.total;
const cCats = Object.entries(cost.byCat).sort((a, b) => b[1] - a[1]);
const cMonths = Object.entries(cost.byMonth).sort();
const rp = (n) => 'Rp ' + Math.round(n).toLocaleString('id-ID');
const rpJt = (n) => (n >= 1e9 ? (n / 1e9).toFixed(2).replace('.', ',') + ' miliar' : (n / 1e6).toFixed(1).replace('.', ',') + ' jt');
const catColor = { 'Cut & fill': '#0E7C86', 'Pembelian tanah': '#0F2C4C', 'Gaji karyawan': '#1F9D55', 'Fee & komisi agen': '#E8A317', 'Listrik & PLN': '#7C3AED', 'Infrastruktur & pemeliharaan': '#17A2B8', 'Promosi & iklan': '#D64545', 'Biaya pengurusan': '#8A9BAE', THR: '#94A3B8' };
const catOf = (k) => catColor[k] || '#94A3B8';
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const monthChart = (data, { w = 1250, h = 250 } = {}) => {
  const pad = { l: 54, r: 8, t: 20, b: 34 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const max = Math.max(...data.map((d) => d[1]));
  const bw = iw / data.length;
  const grid = [0, 0.5, 1]
    .map((f) => {
      const y = pad.t + ih - f * ih;
      return `<line x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}" stroke="#E3EAF0"/><text x="${pad.l - 8}" y="${y + 4}" font-size="11" fill="#8A9BAE" text-anchor="end">${Math.round((f * max) / 1e6)} jt</text>`;
    })
    .join('');
  const bars = data
    .map(([k, v], i) => {
      const bh = (v / max) * ih;
      const x = pad.l + i * bw + bw * 0.15;
      const y = pad.t + ih - bh;
      const [yy, mm] = k.split('-');
      return `<rect x="${x}" y="${y}" width="${bw * 0.7}" height="${Math.max(1, bh)}" rx="4" fill="#0E7C86"/>
        <text x="${x + bw * 0.35}" y="${y - 6}" font-size="10.5" fill="#0F2C4C" text-anchor="middle" font-weight="600">${(v / 1e6).toFixed(0)}</text>
        <text x="${x + bw * 0.35}" y="${pad.t + ih + 17}" font-size="10.5" fill="#8A9BAE" text-anchor="middle">${BULAN[+mm - 1]}</text>
        <text x="${x + bw * 0.35}" y="${pad.t + ih + 29}" font-size="9" fill="#B6C2D0" text-anchor="middle">${yy.slice(2)}</text>`;
    })
    .join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${grid}${bars}</svg>`;
};

const hBars = (rows, total) => rows
  .map(
    ([k, v]) => `<div class="hrow">
      <span class="hl">${k}</span>
      <div class="hb"><i style="width:${Math.max(1.5, (v / total) * 100)}%;background:${catOf(k)}"></i></div>
      <span class="hv">${rpJt(v)}</span>
      <span class="hp">${((v / total) * 100).toFixed(1)}%</span>
    </div>`,
  )
  .join('');

const themeRows = (re) => cRows.filter((r) => re.test(r.category)).sort((a, b) => b.amount - a.amount);
const theme = (label, re, note) => {
  const rows = themeRows(re);
  const tot = rows.reduce((a, r) => a + r.amount, 0);
  return `<div class="panel">
    <h3>${label}</h3>
    <div class="tbig">${rp(tot)}</div>
    <div class="tsub">${rows.length} pembayaran</div>
    <ul class="tlist">
      ${rows.slice(0, 5).map((r) => `<li><span>${r.desc.length > 46 ? r.desc.slice(0, 46) + '…' : r.desc}</span><b>${rpJt(r.amount)}</b></li>`).join('')}
    </ul>
    ${note ? `<p class="pn">${note}</p>` : ''}
  </div>`;
};

// B1. Ringkasan biaya
pages.push(page(`
  <div class="ph"><h2>Ringkasan Biaya Proyek</h2><p class="psub">Dari file “fee, listrik, biaya promosi” — ${cRows.length} transaksi, ${cMonths.length} bulan</p></div>
  <div class="krow">
    <div class="kpi"><div class="kpi-v">${rpJt(cTotal)}</div><div class="kpi-l">Total tercatat</div><div class="kpi-s">semua kategori, ${cRows.length} transaksi</div></div>
    <div class="kpi teal"><div class="kpi-v">${rpJt(cCats[0][1])}</div><div class="kpi-l">Terbesar: ${cCats[0][0]}</div><div class="kpi-s">${((cCats[0][1] / cTotal) * 100).toFixed(1)}% dari total</div></div>
    <div class="kpi green"><div class="kpi-v">${rpJt(cCats.find(([k]) => k === 'Pembelian tanah')?.[1] || 0)}</div><div class="kpi-l">Pembelian tanah</div><div class="kpi-s">akuisisi lahan (bukan beban operasional)</div></div>
  </div>
  <div class="two" style="margin-top:18px">
    <div>
      <h3 class="mh3">Biaya per kategori</h3>
      ${hBars(cCats, cTotal)}
    </div>
    <div>
      <h3 class="mh3">Yang perlu dibaca hati-hati</h3>
      <ul class="bl" style="font-size:13.5px">
        <li><b>Cut &amp; fill</b> ${rpJt(cost.byCat['Cut & fill'])} — pekerjaan tanah terbesar, sesuai dokumentasi foto lapangan (Blok A, E, F).</li>
        <li><b>Pembelian tanah</b> ${rpJt(cost.byCat['Pembelian tanah'])} ke pihak pemilik lahan — bukan biaya operasional bulanan.</li>
        <li><b>Listrik &amp; PLN</b> ${rpJt(cost.byCat['Listrik & PLN'])}: termasuk kWh 100 unit Rp 124,1 jt (prabayar) + pemasangan/SLO/tiang.</li>
        <li><b>Fee &amp; komisi agen</b> ${rpJt(cost.byCat['Fee & komisi agen'])} dari 51 pembayaran komisi/closing fee/O.R.</li>
        <li><b>Promosi &amp; iklan</b> ${rpJt(cost.byCat['Promosi & iklan'])} dari 17 pembayaran (iklan, spanduk, umbul-umbul, brosur).</li>
      </ul>
    </div>
  </div>`));

// B2. Biaya per bulan
pages.push(page(`
  <div class="ph"><h2>Biaya per Bulan</h2><p class="psub">${cMonths[0][0]} – ${cMonths.at(-1)[0]} · nilai dalam juta rupiah</p></div>
  ${monthChart(cMonths)}
  <div class="krow" style="margin-top:14px">
    <div class="kpi teal"><div class="kpi-v">${rpJt(Math.max(...cMonths.map((m) => m[1])))}</div><div class="kpi-l">Bulan tertinggi</div><div class="kpi-s">${cMonths.find((m) => m[1] === Math.max(...cMonths.map((x) => x[1])))[0]}</div></div>
    <div class="kpi"><div class="kpi-v">${rpJt(cTotal / cMonths.length)}</div><div class="kpi-l">Rata-rata per bulan</div><div class="kpi-s">${cMonths.length} bulan tercatat</div></div>
    <div class="kpi green"><div class="kpi-v">${rpJt(cMonths.filter((m) => m[0].startsWith('2026')).reduce((a, m) => a + m[1], 0))}</div><div class="kpi-l">Tahun 2026</div><div class="kpi-s">tanah + cut &amp; fill + gaji + komisi</div></div>
  </div>
  <div class="note">Puncak Des 2026 berisi pembayaran tanah Rp 195 jt dan adendum cut &amp; fill Rp 91,5 jt + termin Rp 58,3 jt. Bulan Agustus–Oktober 2025 kecil karena proyek baru mulai.</div>`));

// B3. Tiga tema file: fee, listrik, promosi
pages.push(page(`
  <div class="ph"><h2>Fee · Listrik · Promosi</h2><p class="psub">Tiga tema yang jadi nama file ini, masing-masing dengan 5 pembayaran terbesar</p></div>
  <div class="three">
    ${theme('Fee &amp; komisi agen', /Fee & komisi/, 'Komisi, closing fee, dan O.R untuk agen/mediator.')}
    ${theme('Listrik &amp; PLN', /Listrik/, 'Prabayar kWh, pemasangan baru, SLO, tiang, travo.')}
    ${theme('Promosi &amp; iklan', /Promosi/, 'Iklan, spanduk, umbul-umbul, brosur.')}
  </div>`));

// B4. 10 transaksi terbesar
const topCost = [...cRows].sort((a, b) => b.amount - a.amount).slice(0, 10);
pages.push(page(`
  <div class="ph"><h2>10 Transaksi Terbesar</h2><p class="psub">Dari ${cRows.length} transaksi · 10 teratas = ${((topCost.reduce((a, r) => a + r.amount, 0) / cTotal) * 100).toFixed(0)}% dari seluruh biaya</p></div>
  <table class="tb">
    <thead><tr><th>#</th><th>Tanggal</th><th>Uraian</th><th>Kategori</th><th style="text-align:right">Nilai</th></tr></thead>
    <tbody>
      ${topCost.map((r, i) => `<tr>
        <td>${String(i + 1).padStart(2, '0')}</td>
        <td>${r.date || '—'}</td>
        <td>${r.desc}</td>
        <td><span class="fk" style="background:${catOf(r.category)}">${r.category}</span></td>
        <td style="text-align:right;font-weight:600">${rp(r.amount)}</td>
      </tr>`).join('')}
    </tbody>
  </table>`));

// Penutup: status pekerjaan proyek (bukan cara deck dibuat)
pages.push(page(`
  <div class="ph"><h2>Status Pekerjaan Infrastruktur</h2><p class="psub">Apa yang sudah terlihat hasilnya dan apa yang masih berjalan, dari dokumentasi foto lapangan</p></div>
  <div class="krow">
    <div class="kpi"><div class="kpi-v">${secStats.length}</div><div class="kpi-l">Pekerjaan terdokumentasi</div><div class="kpi-s">Blok A, F, E &amp; jalan utama</div></div>
    <div class="kpi teal"><div class="kpi-v">${photos.length}</div><div class="kpi-l">Foto lapangan</div><div class="kpi-s">${nS} sebelum · ${nP} proses · ${nH} hasil</div></div>
    <div class="kpi green"><div class="kpi-v">${secDone}</div><div class="kpi-l">Pekerjaan ada foto hasil</div><div class="kpi-s">${secProgress} masih berjalan</div></div>
  </div>
  <table class="tb">
    <thead><tr><th>#</th><th>Pekerjaan</th><th>Foto</th><th>Sebelum</th><th>Proses</th><th>Hasil</th><th>Status</th></tr></thead>
    <tbody>
      ${secStats.map((x, i) => `<tr>
        <td>${String(i + 1).padStart(2, '0')}</td>
        <td><b>${x.name.replace(/^DOKUMENTASI\s*/i, '')}</b></td>
        <td>${x.n}</td><td>${x.S}</td><td>${x.P}</td><td>${x.H}</td>
        <td>${x.H > 0 ? '<span class="bdg ok">Ada foto hasil</span>' : '<span class="bdg prog">Masih proses</span>'}</td>
      </tr>`).join('')}
    </tbody>
  </table>
  <div class="note">${(() => {
    const nm = (x) => `<b>${x.name.replace(/^DOKUMENTASI\s*/i, '').replace(/\s+/, ' ').toLowerCase()}</b>`;
    const done = secStats.filter((x) => x.H > 0);
    const prog = secStats.filter((x) => x.H === 0);
    return `Sudah ada foto hasil: ${done.map(nm).join(', ')}. Masih tahap proses: ${prog.map(nm).join(', ')}. Status dibaca dari caption foto di workbook (kata “sebelum”, “hasil”, “selesai”) — bukan penilaian teknis kelayakan.`;
  })()}</div>`));

// ── 9) HTML ────────────────────────────────────────────────────────────────
const html = `<!doctype html><html lang="id"><head><meta charset="utf-8">
<title>Laporan Infrastruktur — Valley Cityview</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
@page { size: 1440px 810px; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Inter', -apple-system, 'Segoe UI', sans-serif; color: #0F2C4C; background: #fff; }
.page { position: relative; width: 1440px; height: 810px; overflow: hidden; padding: 42px 64px; background: #fff; page-break-after: always; }
.page:last-child { page-break-after: auto; }
.dots { position: absolute; right: -60px; top: -60px; width: 320px; height: 320px; opacity: .5;
  background-image: radial-gradient(#0E7C86 1.4px, transparent 1.4px); background-size: 18px 18px; }
.ph h2 { font-family: 'Poppins', sans-serif; font-size: 30px; margin: 0 0 4px; }
.psub { color: #64748B; font-size: 16px; margin: 0 0 14px; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px 18px; align-items: start; }
.sec { grid-column: 1 / -1; font-family: 'Poppins'; font-size: 13px; font-weight: 700; color: #0E7C86; text-transform: uppercase; letter-spacing: .06em; border-bottom: 1px solid #E3EAF0; padding: 2px 0 6px; margin: 0; }
.fg { margin: 0; }
.box { aspect-ratio: 16 / 10; background: #F1F5F9; border: 1px solid #E3EAF0; border-radius: 10px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.box img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
.fg figcaption { font-size: 11.5px; color: #334155; margin-top: 6px; line-height: 1.35; display: flex; gap: 6px; align-items: baseline; }
.fk { flex: 0 0 auto; color: #fff; font-size: 9.5px; font-weight: 700; padding: 2px 6px; border-radius: 999px; text-transform: uppercase; letter-spacing: .04em; }
.pairs { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; }
.pair { background: #F6F9FC; border: 1px solid #E3EAF0; border-radius: 14px; padding: 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pair { align-items: start; }
.pair-row { grid-column: 1 / -1; font-size: 11.5px; color: #94A3B8; }
.three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
.panel { background: #F6F9FC; border: 1px solid #E3EAF0; border-radius: 16px; padding: 16px 18px; }
.panel h3 { font-family: 'Poppins'; margin: 0 0 10px; font-size: 16px; }
.bar { display: flex; height: 14px; border-radius: 999px; overflow: hidden; background: #E3EAF0; }
.bar span { display: block; height: 100%; }
.lg { display: flex; gap: 14px; font-size: 13px; color: #475569; margin-top: 9px; flex-wrap: wrap; }
.lg i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 5px; }
.pn { font-size: 12.5px; color: #64748B; margin: 8px 0 0; }
.bl.small { font-size: 13px; line-height: 1.6; }
/* cover */
.cover { height: 100%; display: flex; flex-direction: column; }
.cv-top { display: flex; align-items: center; gap: 16px; }
.cv-logo { height: 56px; }
.cv-brand { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: #64748B; }
.cv-mid { margin-top: 30px; }
.cv-eyebrow { font-family: 'Poppins'; font-size: 13px; letter-spacing: .16em; color: #0E7C86; font-weight: 700; }
.cv-h1 { font-family: 'Poppins'; font-size: 54px; line-height: 1.08; margin: 10px 0 14px; letter-spacing: -1px; }
.cv-h1 span { color: #0E7C86; }
.cv-p { font-size: 17px; color: #475569; margin: 0 0 16px; }
.cv-tags { display: flex; gap: 10px; }
.bdg { display: inline-block; padding: 5px 13px; border-radius: 999px; font-size: 13px; font-weight: 600; background: #E6F4F5; color: #0E7C86; }
.cv-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 30px; }
.kpi { background: #fff; border: 1px solid #E3EAF0; border-radius: 14px; padding: 16px 18px; border-left: 5px solid #0F2C4C; }
.kpi.teal { border-left-color: #0E7C86; } .kpi.green { border-left-color: #1F9D55; }
.kpi-v { font-family: 'Poppins'; font-size: 30px; font-weight: 700; line-height: 1.05; }
.kpi-l { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #64748B; margin-top: 6px; font-weight: 600; }
.kpi-s { font-size: 12.5px; color: #94A3B8; margin-top: 3px; }
.cv-foot { margin-top: auto; font-size: 12.5px; color: #94A3B8; }
.tb { width: 100%; border-collapse: collapse; font-size: 13.5px; margin-top: 16px; }
.tb th { text-align: left; font-family: 'Poppins'; font-size: 11.5px; letter-spacing: .05em; text-transform: uppercase; color: #0E7C86; border-bottom: 2px solid #0E7C86; padding: 6px 10px; }
.tb td { padding: 6px 10px; border-bottom: 1px solid #EDF2F7; vertical-align: top; }
.tb tr:nth-child(even) td { background: #F9FBFD; }
.bdg.ok { background: #DCFCE7; color: #15803D; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; }
.bdg.prog { background: #FEF3C7; color: #B45309; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; }
.krow { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 18px; }
.hrow { display: grid; grid-template-columns: 220px 1fr 90px 52px; gap: 10px; align-items: center; font-size: 12.5px; padding: 4px 0; }
.hl { color: #334155; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hb { background: #EEF2F6; border-radius: 999px; height: 12px; overflow: hidden; }
.hb i { display: block; height: 100%; border-radius: 999px; }
.hv { text-align: right; font-weight: 600; color: #0F2C4C; }
.hp { text-align: right; color: #8A9BAE; }
.tbig { font-family: 'Poppins'; font-size: 26px; font-weight: 700; color: #0F2C4C; }
.tsub { font-size: 12px; color: #8A9BAE; text-transform: uppercase; letter-spacing: .04em; margin-bottom: 8px; }
.tlist { list-style: none; margin: 0; padding: 0; font-size: 12px; }
.tlist li { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; border-bottom: 1px solid #E9EEF4; }
.tlist li span { color: #475569; }
.tlist li b { color: #0F2C4C; white-space: nowrap; }
.note { margin-top: 14px; font-size: 13px; color: #64748B; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 10px; padding: 11px 14px; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; }
.mh3 { font-family: 'Poppins'; font-size: 17px; margin: 0 0 6px; }
.bl { margin: 6px 0 0; padding-left: 20px; font-size: 14px; line-height: 1.75; color: #334155; }
.pg { font-family: ui-monospace, Menlo, monospace; font-size: 13px; }
</style></head><body>${pages.join('\n')}</body></html>`;

writeFileSync(`${OUT}/infra.html`, html);
console.log(`infra.html: ${html.length} bytes · ${pages.length} halaman · ${photos.length} foto (S${nS}/P${nP}/H${nH}) · ${nHeaders} header · ${pairs.length} pasangan`);
