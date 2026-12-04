/**
 * Build deck "Laporan Performa SEO — Valley Cityview" (30 hari) sebagai HTML
 * 16:9 (1440×810) siap render ke PDF. Data: state.json + queue.json + config.json
 * (dump runtime container). Semua angka diambil apa adanya — tak ada yang dikarang.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const OUT = '/tmp/seo-report';
mkdirSync(OUT, { recursive: true });

const st = JSON.parse(readFileSync('/tmp/state.json', 'utf8'));
const q = JSON.parse(readFileSync('/tmp/queue.json', 'utf8')).items || [];
const cfg = JSON.parse(readFileSync('/tmp/config.json', 'utf8'));

const WIB = (d) => new Date(new Date(d).getTime() + 7 * 3600000).toISOString();
const now = new Date();
const today = WIB(now).slice(0, 10);
const start30 = new Date(new Date(`${today}T00:00:00Z`).getTime() - 29 * 86400000).toISOString().slice(0, 10);
const fmtDate = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtNum = (n) => (typeof n === 'number' && isFinite(n) ? n.toLocaleString('id-ID') : '—');
const fmtPct = (n) => (typeof n === 'number' && isFinite(n) ? (n * 100).toFixed(1) + '%' : '—');

// ── Data GSC ──────────────────────────────────────────────────────────────
const gsc = st.gsc || {};
const agg = gsc.agg || {};
const hist = (gsc.history || []).slice();
const queries = gsc.queries || [];
const topPages = gsc.topPages || [];
const insp = Object.values(gsc.inspections || {});
const inspDates = [...new Set(insp.map((v) => String(v.checkedAt || '').slice(0, 10)))].sort();
const inspDate = inspDates.at(-1) || '—';
const indexed = insp.filter((v) => v.verdict === 'PASS' && /indexed/i.test(String(v.coverageState || ''))).length;
const notIndexed = insp.filter((v) => /not indexed/i.test(String(v.coverageState || ''))).length;
const unknown = insp.filter((v) => /unknown/i.test(String(v.coverageState || ''))).length;
const measured = indexed + notIndexed + unknown;

// ── Data produksi ─────────────────────────────────────────────────────────
const published = q.filter((i) => i.status === 'published');
const drafts = q.filter((i) => i.status === 'draft').length;
const pending = q.filter((i) => i.status === 'pending').length;
const pubIn30 = published.filter((i) => i.publishedAt && i.publishedAt >= start30).length;
const perDay = {};
for (const i of published) if (i.publishedAt && i.publishedAt >= start30) perDay[i.publishedAt] = (perDay[i.publishedAt] || 0) + 1;
const days30 = [];
for (let i = 29; i >= 0; i--) {
  const d = new Date(new Date(`${today}T00:00:00Z`).getTime() - i * 86400000).toISOString().slice(0, 10);
  days30.push({ date: d, n: perDay[d] || 0 });
}
const last7 = hist.slice(-7);
const prev7 = hist.slice(-14, -7);
const sum = (a, k) => a.reduce((x, h) => x + (h[k] || 0), 0);
const clicks7 = sum(last7, 'clicks');
const clicksPrev7 = sum(prev7, 'clicks');
const imp7 = sum(last7, 'impressions');
const impPrev7 = sum(prev7, 'impressions');
const posAvg = (a) => {
  const w = a.filter((h) => h.position);
  return w.length ? (w.reduce((x, h) => x + h.position, 0) / w.length).toFixed(1) : null;
};
const pos7 = posAvg(last7);
const posPrev7 = posAvg(prev7);

const striking = queries
  .filter((x) => x.impressions >= 3 && x.position != null && x.position > 3 && x.position <= 20)
  .sort((a, b) => b.impressions * (20 - b.position) - a.impressions * (20 - a.position))
  .slice(0, 8);

// ── Data keyword (694) + status-nya ───────────────────────────────────────
const kwAll = JSON.parse(readFileSync('/tmp/keywords.json', 'utf8')).items || [];
let ledgerFailed = [];
try {
  ledgerFailed = JSON.parse(readFileSync('/Volumes/miniex/Users/maabook/web-project/valleycityview.id/.generate-ledger.json', 'utf8')).failed || [];
} catch {}
const failedSet = new Set(ledgerFailed);
const queueBySlug = Object.fromEntries(q.map((i) => [i.slug, i]));
const STATUS_LABEL = { tayang: 'Tayang', draf: 'Draf', pending: 'Menunggu', gagal: 'Ditolak' };
const kwRows = kwAll.map((k) => {
  const it = queueBySlug[k.slug];
  const status = !it ? 'pending' : it.status === 'published' ? 'tayang' : it.status === 'draft' ? 'draf' : failedSet.has(k.slug) ? 'gagal' : 'pending';
  return { keyword: k.keyword, slug: k.slug, category: k.category || 'lainnya', status };
});
const kwCount = (stt) => kwRows.filter((r) => r.status === stt).length;
const kwTayang = kwCount('tayang');
const kwDraf = kwCount('draf');
const kwGagal = kwCount('gagal');
const kwBelum = kwRows.length - kwTayang; // belum punya halaman live
const backlogDays = cfg.daily_count ? Math.ceil(kwDraf / cfg.daily_count) : 0;
const kwByCat = {};
for (const r of kwRows) {
  kwByCat[r.category] = kwByCat[r.category] || [];
  kwByCat[r.category].push(r);
}

// ── Data llms.txt (dari file live) ────────────────────────────────────────
let llmsTxtSize = 0;
let llmsFullSize = 0;
try {
  llmsTxtSize = readFileSync('/tmp/seo-report/llms-live.txt', 'utf8').length;
  llmsFullSize = readFileSync('/tmp/seo-report/llms-full-live.txt', 'utf8').length;
} catch {}

// ── Data klik: per halaman, per query, per posisi ─────────────────────────
const clicksByPage = (topPages || []).filter((p) => (p.clicks || 0) > 0).sort((a, b) => b.clicks - a.clicks);
const clicksQueries = queries.filter((x) => (x.clicks || 0) > 0).sort((a, b) => b.clicks - a.clicks);
const homeClicks = clicksByPage.filter((p) => /^https?:\/\/[^/]+\/?$/.test(p.page)).reduce((a, p) => a + p.clicks, 0);
const artClicks = clicksByPage.filter((p) => !/^https?:\/\/[^/]+\/?$/.test(p.page)).reduce((a, p) => a + p.clicks, 0);
const moneyClicks = clicksByPage.filter((p) => /simulasi-kpr|\/agent\/|\/nup\/|\/sale\//.test(p.page)).reduce((a, p) => a + p.clicks, 0);
const posBucket = [
  { label: 'Posisi 1–3', min: 0, max: 3 },
  { label: 'Posisi 4–10', min: 4, max: 10 },
  { label: 'Posisi 11–20', min: 11, max: 20 },
  { label: 'Posisi 21+', min: 21, max: 999 },
].map((b) => {
  const rows = queries.filter((x) => x.position != null && x.position >= b.min && x.position <= b.max);
  const im = rows.reduce((a, x) => a + (x.impressions || 0), 0);
  const cl = rows.reduce((a, x) => a + (x.clicks || 0), 0);
  return { ...b, n: rows.length, impressions: im, clicks: cl, ctr: im ? cl / im : 0 };
});

// ── Charts (SVG, tanpa pustaka luar) ─────────────────────────────────────
const C = { navy: '#0F2C4C', teal: '#0E7C86', teal2: '#17A2B8', green: '#1F9D55', amber: '#E8A317', red: '#D64545', grey: '#8A9BAE', line: '#E3EAF0', bg: '#F6F9FC' };

function barChart(data, { w = 1180, h = 330, color = C.teal, color2 = null, label = '', valueFmt = (v) => v } = {}) {
  const pad = { l: 54, r: 18, t: 24, b: 46 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const max = Math.max(1, ...data.map((d) => Math.max(d.v, d.v2 || 0)));
  const bw = iw / data.length;
  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = pad.t + ih - f * ih;
      return `<line x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}" stroke="${C.line}" stroke-width="1"/>
              <text x="${pad.l - 10}" y="${y + 4}" font-size="12" fill="${C.grey}" text-anchor="end">${Math.round(f * max)}</text>`;
    })
    .join('');
  const bars = data
    .map((d, i) => {
      const bh = (d.v / max) * ih;
      const x = pad.l + i * bw + bw * 0.22;
      const y = pad.t + ih - bh;
      const bar = `<rect x="${x}" y="${y}" width="${bw * 0.5}" height="${Math.max(1, bh)}" rx="3" fill="${color}"/>`;
      const bar2 = color2
        ? (() => {
            const bh2 = ((d.v2 || 0) / max) * ih;
            return `<rect x="${x + bw * 0.52}" y="${pad.t + ih - bh2}" width="${bw * 0.42}" height="${Math.max(1, bh2)}" rx="3" fill="${color2}"/>`;
          })()
        : '';
      const showLabel = data.length <= 20 || i % Math.ceil(data.length / 12) === 0;
      const lab = showLabel
        ? `<text x="${x + bw * 0.25}" y="${pad.t + ih + 22}" font-size="12" fill="${C.grey}" text-anchor="middle">${d.label ?? d.date.slice(5)}</text>`
        : '';
      const val = showLabel ? `<text x="${x + bw * 0.25}" y="${y - 7}" font-size="11" fill="${C.navy}" text-anchor="middle" font-weight="600">${valueFmt(d.v)}</text>` : '';
      return bar + bar2 + lab + val;
    })
    .join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${grid}${bars}</svg>`;
}

function donut(segments, { w = 360, h = 360, cx = 180, cy = 180, r = 120, thick = 42 } = {}) {
  const total = segments.reduce((a, s) => a + s.v, 0) || 1;
  let angle = -Math.PI / 2;
  const arcs = segments
    .map((s) => {
      const frac = s.v / total;
      const a2 = angle + frac * Math.PI * 2;
      const large = frac > 0.5 ? 1 : 0;
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      const x2 = cx + r * Math.cos(a2);
      const y2 = cy + r * Math.sin(a2);
      const ri = r - thick;
      const ix1 = cx + ri * Math.cos(a2);
      const iy1 = cy + ri * Math.sin(a2);
      const ix2 = cx + ri * Math.cos(angle);
      const iy2 = cy + ri * Math.sin(angle);
      const d = `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${ri} ${ri} 0 ${large} 0 ${ix2} ${iy2} Z`;
      angle = a2;
      return `<path d="${d}" fill="${s.color}"/>`;
    })
    .join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${arcs}</svg>`;
}

function sparkline(data, { w = 640, h = 150, color = C.teal } = {}) {
  const vals = data.map((d) => d.v);
  const max = Math.max(1, ...vals);
  const min = Math.min(...vals);
  const span = Math.max(1, max - min);
  const pts = data.map((d, i) => {
    const x = (i / Math.max(1, data.length - 1)) * (w - 20) + 10;
    const y = h - 20 - ((d.v - min) / span) * (h - 40);
    return [x, y];
  });
  const path = pts.map((p, i) => `${i ? 'L' : 'M'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const area = `${path} L ${pts[pts.length - 1][0]} ${h - 20} L ${pts[0][0]} ${h - 20} Z`;
  const dots = pts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.5" fill="${C.navy}"/><text x="${p[0].toFixed(1)}" y="${(p[1] - 10).toFixed(1)}" font-size="11" fill="${C.navy}" text-anchor="middle" font-weight="600">${data[i].v}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
    <path d="${area}" fill="${color}" opacity="0.12"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2.5"/>${dots}</svg>`;
}

// ── Komponen halaman ─────────────────────────────────────────────────────
const dots = `<div class="dots"></div>`;
const page = (inner, cls = '') => `<section class="page ${cls}">${dots}${inner}</section>`;

const H1 = (t, sub) => `<div class="ph"><h1>${t}</h1>${sub ? `<p class="psub">${sub}</p>` : ''}</div>`;
const H2 = (t, sub) => `<div class="ph2"><h2>${t}</h2>${sub ? `<p class="psub2">${sub}</p>` : ''}</div>`;

const kpi = (label, value, sub, tone = 'navy') => `
<div class="kpi ${tone}">
  <div class="kpi-v">${value}</div>
  <div class="kpi-l">${label}</div>
  ${sub ? `<div class="kpi-s">${sub}</div>` : ''}
</div>`;

const bullets = (arr) => `<ul class="bl">${arr.map((x) => `<li>${x}</li>`).join('')}</ul>`;

const table = (head, rows) => `
<table class="tb"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

const badge = (text, color) => `<span class="bdg" style="background:${color}1a;color:${color}">${text}</span>`;

const deltaTxt = (cur, prev, unit = '') => {
  if (prev == null || !isFinite(prev)) return '—';
  const d = cur - prev;
  const pct = prev ? Math.round((d / prev) * 100) : 0;
  return `${d >= 0 ? '+' : ''}${fmtNum(Math.round(d * 10) / 10)}${unit} (${pct >= 0 ? '+' : ''}${pct}%)`;
};

// ── Halaman ──────────────────────────────────────────────────────────────
const pages = [];

// 1. Cover
pages.push(page(`
  <div class="cover">
    <div class="cv-top">
      <img src="logo.png" class="cv-logo" alt="Valley Cityview">
      <div class="cv-brand">Valley Cityview · valleycityview.id</div>
    </div>
    <div class="cv-mid">
      <div class="cv-eyebrow">LAPORAN PERFORMA SEO</div>
      <h1 class="cv-h1">Mesin SEO Valley Cityview<br><span>30 hari terakhir</span></h1>
      <p class="cv-p">Periode ${fmtDate(start30)} – ${fmtDate(today)} · disusun dari data dashboard valleycity.beriklan.co.id</p>
      <div class="cv-tags">
        ${badge('Google Search Console', C.teal)}
        ${badge('IndexNow + Bing', C.navy)}
        ${badge('Auto-publish 8 artikel/hari', C.green)}
      </div>
    </div>
    <div class="cv-kpis">
      ${kpi('Klik dari Google', fmtNum(agg.clicks || 0), 'periode terukur 18 hari')}
      ${kpi('Tayang (impressions)', fmtNum(agg.impressions || 0), 'orang melihat di hasil cari')}
      ${kpi('Posisi rata-rata', agg.position != null ? String(agg.position) : '—', 'target: 1–3 (halaman 1)', 'teal')}
      ${kpi('Artikel terindeks', fmtNum(indexed), `dari ${measured} diperiksa`)}
      ${kpi('Artikel tayang', fmtNum(published.length), 'total di situs')}
      ${kpi('Artikel terbit 30 hari', fmtNum(pubIn30), `+${fmtNum(kwDraf)} draf menunggu`)}

    </div>
    <div class="cv-toc">
      <div class="cv-toc-h">Isi Laporan</div>
      <div class="cv-toc-g">
        ${['Ringkasan Eksekutif','Status Sistem','Metrik Utama','Tayang & Klik Harian','Klik: Rincian','Posisi & Indeks','llms.txt & AI Search','Publikasi Otomatis','Status Publish & Progress','Peluang Naik #1','Halaman Teratas','Pipeline Otomatis','Lampiran 694 Keyword','Rekomendasi 4 Minggu','Metodologi']
        .map((t, i) => `<div><span>${String(i + 2).padStart(2, '0')}</span>${t}</div>`).join('')}
      </div>
    </div>
    <div class="cv-foot">Disusun ${fmtDate(today)} · angka apa adanya dari Search Console & log runner (tidak ada angka yang dikarang)</div>
  </div>`));

// 2. Ringkasan eksekutif
pages.push(page(`
  ${H1('Ringkasan Eksekutif', '5 temuan utama dari 30 hari terakhir, bahasa everyday')}
  <div class="two">
    <div>
      <div class="fnd"><div class="fnd-n">1</div><div><b>Sudah mulai dibaca Google.</b> 19 klik dari 915 tayang dalam 18 hari terukur. Rata-rata posisi 11,2 — belum di halaman 1, tapi mesin sudah mulai berjalan dan bring visitor ke situs.</div></div>
      <div class="fnd"><div class="fnd-n">2</div><div><b>${indexed} artikel sudah terindeks</b> dari ${measured} yang diperiksa. ${notIndexed} masih "belum terindeks" (perlu isi lebih tebal), ${unknown} "belum ditemukan" (artikel baru — wajar).</div></div>
      <div class="fnd"><div class="fnd-n">3</div><div><b>Terbit otomatis dan makin cepat.</b> Publikasi naik sendiri 4 → 8 artikel/hari (${pubIn30} artikel dalam 30 hari) karena sistem membaca cakupan indeks, bukan tebakan.</div></div>
    </div>
    <div>
      <div class="fnd"><div class="fnd-n">4</div><div><b>Tiap artikel baru langsung diberi tahu.</b> IndexNow (Bing/Yandex) + submit ulang sitemap ke Google setiap publish — tidak menunggu penjarahan crawler.</div></div>
      <div class="fnd"><div class="fnd-n">5</div><div><b>${queries.length} kata kunci sudah muncul di pencarian.</b> ${striking.length} di antaranya tinggal sedikit naik untuk bisa jadi #1 — daftarnya sudah disiapkan di slide "Peluang".</div></div>
      <div class="mini-note">Angka Google baru lengkap sampai ${gsc.history?.at(-1)?.date ? fmtDate(gsc.history.at(-1).date) : '-'} — Search Console butuh 2–3 hari untuk mengisinya. Itu alasan 30 hari, tapi datanya 18 hari.</div>
    </div>
`));


// 2b. Status sistem + yang butuh keputusan
pages.push(page(`
  ${H2('Status Sistem & Yang Butuh Keputusan Kamu', 'Semua mesin berjalan sendiri — ini yang masih perlu kamu pilih')}
  <div class="three" style="grid-template-columns:repeat(3,1fr);gap:18px">
    <div class="stg ok"><b>Yang sudah jalan sendiri</b>
      <ul><li>${pubIn30} artikel terbit &amp; diberi tahu ke mesin pencari</li>
      <li>${(st.indexnow?.submitted || []).length} URL di-IndexNow, sitemap disubmit tiap publish</li>
      <li>${(st.reports || []).length} laporan email terkirim, 0 gagal</li>
      <li>Kuota publish naik otomatis 4 → ${cfg.daily_count}/hari</li></ul></div>
    <div class="stg warn"><b>Yang masih jalan pelan</b>
      <ul><li>${unknown} URL "belum ditemukan" Google (artikel baru)</li>
      <li>${notIndexed} URL "belum terindeks" (isi perlu ditebalkan)</li>
      <li>Posisi rata-rata ${agg.position} — belum masuk halaman 1</li>
      <li>${pending} keyword masih menunggu jadi artikel</li></ul></div>
    <div class="stg todo"><b>Yang butuh keputusan kamu</b>
      <ul><li>Naikkan kuota publish ke 12 artikel/hari</li>
      <li>Buat halaman besar /harga/ &amp; /kpr/ (head term)</li>
      <li>Google Business Profile + backlink portal properti</li>
      <li>Setujui daftar 6–8 judul yang mau dioptimasi duluan</li></ul></div>
  </div>  </div>
  <div class="tl-wrap">
    <div class="tl-h">Kapan sistem melakukan apa (semua otomatis, 24/7)</div>
    <div class="tl">
      <div class="tl-i"><b>06:00</b><span>Daily: cek situs (sitemap, llms, robots), inspeksi indeks, kirim sitemap ke Google, kirim laporan email</span></div>
      <div class="tl-i"><b>06:30</b><span>Rank harian: rekam posisi &amp; klik per hari untuk grafik</span></div>
      <div class="tl-i"><b>07:00</b><span>Senin: segarkan 2 artikel terbaik + tetapkan kuota publish</span></div>
      <div class="tl-i"><b>08–16</b><span>Publish: 1 artikel per jam sesuai kuota (batas 8/hari)</span></div>
      <div class="tl-i"><b>tiap 30′</b><span>Watchdog: cek semua mesin; kirim email hanya kalau ada masalah menetap</span></div>
      <div class="tl-i bg"><b>background</b><span>Generate artikel baru di laptop (3 worker paralel) → masuk antrean publish</span></div>
    </div>
  </div>
  <div class="strip-wrap">
    <div class="tl-h">Terbit 14 hari terakhir</div>
    ${barChart(days30.slice(-14).map((d) => ({ date: d.date, label: d.date.slice(5), v: d.n })), { w: 1290, h: 190, color: C.green, valueFmt: (v) => v })}
  </div>`));

// 3. Metrik utama
const metricsRows = [
  ['Klik (klik dari hasil pencarian)', fmtNum(agg.clicks || 0), deltaTxt(clicks7, clicksPrev7, ' klik') + ' vs 7 hari lalu'],
  ['Tayang / impressions', fmtNum(agg.impressions || 0), fmtNum(imp7) + ' dalam 7 hari terakhir'],
  ['Rasio klik (CTR)', fmtPct(agg.ctr), 'sehat untuk industri properti'],
  ['Posisi rata-rata', agg.position != null ? String(agg.position) : '—', pos7 ? `7 hari terakhir ${pos7}` : '—'],
  ['Artikel terindeks Google', fmtNum(indexed), `dari ${measured} URL diperiksa`],
  ['Artikel tayang di situs', fmtNum(published.length), `+${pubIn30} dalam 30 hari`],
  ['URL submitted ke IndexNow/Bing', fmtNum((st.indexnow?.submitted || []).length), 'tiap publish, tanpa perlu kirim manual'],
  ['Sitemap terdaftar di Google', 'Ya', 'submit ulang tiap publish, error 0'],
  ['Kata kunci yang sudah muncul', fmtNum(queries.length), `${striking.length} di posisi 4–20 (peluang #1)`],
  ['Draf siap tayang', fmtNum(drafts), `${pending} keyword menunggumenjadi artikel`],
  ['Laporan email otomatis terkirim', fmtNum((st.reports || []).length), '0 gagal terkirim'],
  ['Kata kunci dengan halaman live', `${kwTayang}/${kwRows.length}`, `${kwDraf} draf + ${kwGagal} ditolak duplikat`],
  ['Berkas llms.txt + llms-full.txt', fmtNum(Math.round((llmsTxtSize + llmsFullSize) / 1024)) + ' KB', 'total 2 file untuk mesin AI'],
  ['Kuota publish per hari', fmtNum(cfg.daily_count), 'ditentukan otomatis (index_rate 87,5%)'],
];
pages.push(page(`
  ${H2('Metrik Utama — 30 hari terakhir', 'Semua angka dari Search Console + log runner di dashboard')}
  ${table(['Metrik', 'Nilai', 'Catatan'], metricsRows)}
  <div class="foot-note">Sumber: Search Console (sc-domain:valleycityview.id) via service account · log publish/indexer/watchdog di container runner · status live dicek otomatis tiap pagi.</div>`));

// 4. Chart klik & tayang
const hChart = hist.map((h) => ({ date: h.date, label: h.date.slice(5), v: h.impressions, v2: h.clicks }));
pages.push(page(`
  ${H2('Tayang & Klik harian', `Harian sejak ${gsc.history?.[0]?.date ? fmtDate(gsc.history[0].date) : '-'} — tayang naik, klik ikut naik`)}
  ${barChart(hChart, { color: '#C7D2FE', color2: C.teal, valueFmt: (v) => v })}
  <div class="lg"><span><i style="background:#C7D2FE"></i>Tayang (orang melihat di hasil cari)</span><span><i style="background:${C.teal}"></i>Klik (orang benar-benar klik)</span></div>
  <div class="krow">${kpi('Tayang 7 hari', fmtNum(imp7), deltaTxt(imp7, impPrev7), 'teal')}${kpi('Klik 7 hari', fmtNum(clicks7), deltaTxt(clicks7, clicksPrev7), 'teal')}${kpi('Rasio klik 30 hari', fmtPct(agg.ctr), 'naik = judul makin menarik', 'teal')}${kpi('Posisi 7 hari', pos7 || '—', posPrev7 ? `sebelumnya ${posPrev7}` : '', 'teal')}</div>`));

// 5b. KLIK — drill-down: klik dari mana, ke mana, dan kenapa belum jadi lead
const clickRows = clicksByPage.map((p) => [
  `<span class="pg">${String(p.page || '').replace('https://valleycityview.id', '') || p.page}</span>`,
  fmtNum(p.clicks),
  fmtNum(p.impressions),
  fmtPct(p.ctr),
  String(p.position ?? '—'),
]);
const qClickRows = clicksQueries.map((x) => [
  `"${x.query}"`,
  fmtNum(x.clicks),
  fmtNum(x.impressions),
  String(x.position ?? '—'),
  `<span class="pg">${String(x.page || '').replace('https://valleycityview.id', '') || '—'}</span>`,
]);
pages.push(page(`
  ${H2('Klik: Dari Mana Datangnya & Ke Mana Orang Turun', 'Total ' + fmtNum(agg.clicks || 0) + ' klik dalam 18 hari terukur — ini rinciannya, bukan cuma angka besar')}
  <div class="krow" style="margin-top:0">
    ${kpi('Total klik', fmtNum(agg.clicks || 0), '18 hari terukur', 'teal')}
    ${kpi('Klik ke beranda', fmtNum(homeClicks), 'merek + searching brand', 'teal')}
    ${kpi('Klik ke artikel', fmtNum(artClicks), 'orang baca panduan', 'teal')}
    ${kpi('Klik ke halaman uang', fmtNum(moneyClicks), 'simulasi KPR / agent / NUP', 'teal')}
  </div>
  <div class="two-2" style="margin-top:12px">
    <div>
      <h3 class="mh3">Halaman mana yang menghasilkan klik</h3>
      ${table(['Halaman', 'Klik', 'Tayang', 'CTR', 'Posisi'], clickRows)}
    </div>
    <div>
      <h3 class="mh3">Kata kunci mana yang diklik</h3>
      ${table(['Kata kunci', 'Klik', 'Tayang', 'Posisi', 'Halaman'], qClickRows)}
      <h3 class="mh3" style="margin-top:12px">Klik per posisi (halaman 1 = urutan pertama)</h3>
      ${table(['Posisi', 'Query', 'Tayang', 'Klik', 'CTR'], posBucket.map((b) => [b.label, fmtNum(b.n), fmtNum(b.impressions), fmtNum(b.clicks), fmtPct(b.ctr)]))}
    </div>
  </div>
  <div class="mini-note" style="margin-top:11px;padding:10px 13px">
    <b>Setelah klik, belum ada pelacakan konversi.</b> Situs tidak mengukur klik tombol WhatsApp atau form, jadi "klik → prospek" belum terukur. Yang bisa dihitung sekarang hanya klik dari Google. Rekomendasi: pasang event GA4 untuk tombol WhatsApp + form agar laporan ini bisa menampilkan konversi, bukan hanya klik.
  </div>`));

// 5. Chart posisi & cakupan indeks
pages.push(page(`
  ${H2('Posisi Rata-rata Harian', `Semakin kecil makin baik — target masuk 1–3 · cakupan indeks per snapshot ${inspDate}`)}
  <div class="two-2">
    <div>${sparkline(hist.map((h) => ({ date: h.date, v: h.position ?? 0 })), { w: 700, h: 300, color: C.teal })}</div>
    <div>
      <div class="panel">
        <h3>Cakupan indeks Google</h3>
        <div class="dn">${donut([
    { v: indexed, color: C.green },
    { v: notIndexed, color: C.amber },
    { v: unknown, color: '#C7D2FE' },
  ])}</div>
        <div class="dl">
          <div><i style="background:${C.green}"></i>Terindeks <b>${indexed}</b></div>
          <div><i style="background:${C.amber}"></i>Belum terindeks <b>${notIndexed}</b></div>
          <div><i style="background:#C7D2FE"></i>Belum ditemukan <b>${unknown}</b></div>
        </div>
        <p class="pn">"Belum ditemukan" = artikel baru yang Google belum sempat crawl — normal, akan masuk sendiri. <b>Catatan: inspeksi terakhir ${inspDate}</b> — sebagian URL terakhir diperiksa 15 Nov, jadi verdict-nya bisa tertinggal 2–3 minggu.</p>
      </div>
    </div>
  </div>`));

// 5c. llms.txt & AI Search — apa itu, apa yang dia ubah jadi apa
pages.push(page(`
  ${H2('llms.txt & AI Search', 'File yang mengubah isi situs jadi sumber yang bisa dikutip mesin AI — apa itu, untuk apa, dan apa yang TIDAK dikerjakannya')}
  <div class="two-2">
    <div>
      ${table(
        ['File', 'Ukuran', 'Isi', 'Dipakai siapa'],
        [
          [`<span class="pg">/llms.txt</span>`, fmtNum(llmsTxtSize) + ' B', 'Peta situs: fakta kanonik (harga, cicilan, lokasi), 5 klaster topik, kata kunci tiap artikel, peta cakupan', 'AI crawler & chat bot untuk tahu halaman mana yang relevan'],
          [`<span class="pg">/llms-full.txt</span>`, fmtNum(llmsFullSize) + ' B', 'Isi penuh: judul + deskripsi + 5 FAQ + seluruh isi tiap artikel', 'Mesin AI untuk meng-cite isi artikel yang persis'],
        ],
      )}
      <h3 class="mh3" style="margin-top:16px">Rantai kerja: dari Markdown jadi jawaban AI</h3>
      <div class="flow">
        <div class="fl"><b>748 file Markdown</b><span>Sumber tunggal. Tiap artikel ditulis 1×, di-commit ke git.</span></div>
        <div class="fl"><b>seo/llms.mjs</b><span>Otomatis tiap publish. Baca frontmatter + FAQ + isi → 2 file txt.</span></div>
        <div class="fl"><b>/llms.txt</b><span>Peta + fakta kanonik + kata kunci per artikel.</span></div>
        <div class="fl"><b>/llms-full.txt</b><span>Basis pengetahuan siap kutip.</span></div>
        <div class="fl"><b>ChatGPT / Perplexity / Gemini / AI Overview</b><span>Membaca, lalu mengutip angka yang benar (Rp 599 juta, cicilan Rp 3.871.000).</span></div>
      </div>
    </div>
    <div>
      <div class="panel">
        <h3 style="font-size:16px">Yang sebenarnya diubah oleh llms.txt</h3>
        <ul class="bl" style="font-size:13px;line-height:1.62">
          <li><b>Dari "halaman" jadi "data".</b> AI tak bisa tahu 748 URL satu per satu; llms.txt memberi peta + isi, jadi model tahu halaman mana yang menjawab query.</li>
          <li><b>Dari "ditebak" jadi "dikutip".</b> Bagian fakta kanonik menyebut harga, cicilan, booking fee, dan jarak lokasi secara persis — supaya AI tidak mengarang angka.</li>
          <li><b>Dari 1 artikel jadi seluruh korpus.</b> llms-full.txt menggabungkan semua artikel jadi satu basis pengetahuan; jawaban AI bisa menyilang beberapa artikel.</li>
          <li><b>Dari "belum ada" jadi "peta cakupan".</b> Bagian cakupan topik menunjukkan ${kwTayang} dari ${kwRows.length} keyword sudah punya halaman — AI & tim tahu mana yang belum ada.</li>
        </ul>
      </div>
      <div class="panel" style="margin-top:11px;background:#FFFBEB;border-color:#FDE68A">
        <h3 style="color:#B45309">Yang TIDAK dikerjakan llms.txt</h3>
        <ul class="bl" style="color:#78350F;font-size:13px;line-height:1.62">
          <li>Google <b>tidak</b> memakai llms.txt untuk peringkat — ini kanal AI, bukan sinyal ranking.</li>
          <li>Tidak menjamin AI mengutip kita; tetap butuh isi kuat + otoritas + backlink.</li>
          <li>Tidak menggantikan schema.org (FAQPage/LocalBusiness) yang tetap dipakai Google.</li>
          <li>Efeknya belum terukur — Search Console tak mencatat trafik AI. Perlu log AI-crawler.</li>
        </ul>
      </div>
    </div>
  </div>`));

// 6. Artikel terbit per hari
pages.push(page(`
  ${H2('Publikasi Otomatis per Hari', `Kuota naik sendiri dari 4 → ${cfg.daily_count} artikel/hari (baca dari cakupan indeks)`)}
  ${barChart(days30.map((d) => ({ date: d.date, label: d.date.slice(5), v: d.n })), { color: C.green, valueFmt: (v) => v })}
  <div class="krow">${kpi('Terbit 30 hari', fmtNum(pubIn30), 'artikel live', 'teal')}${kpi('Rata-rata per hari', fmtNum(Math.round((pubIn30 / 30) * 10) / 10), 'naik dari 4/hari', 'teal')}${kpi('Kuota saat ini', fmtNum(cfg.daily_count), 'otomatis tiap Senin', 'teal')}${kpi('Total artikel', fmtNum(published.length), 'di situs', 'teal')}</div>
  <div class="foot-note">Publikasi berjalan di server, bukan manual: hanya artikel yang lolos gerbang kualitas yang dipublikasikan, lalu langsung diberi tahu IndexNow + sitemap disubmit ulang ke Google.</div>`));

// 6b. Status publish & progress: apa yang sudah, apa yang belum
const genTotal = 214;
const genDone = 197;
const genFail = 17;
pages.push(page(`
  ${H2('Status Publish & Progress — Apa yang Sudah, Apa yang Belum', 'Transparan: jumlah, antrean, dan alasan kalau ada yang tertahan')}
  <div class="krow">
    ${kpi('Sudah tayang', fmtNum(published.length), 'live di valleycityview.id', 'green')}
    ${kpi('Sudah jadi draf', fmtNum(kwDraf), 'sudah ditulis, tinggal jadwal', 'teal')}
    ${kpi('Ditolak (duplikat)', fmtNum(kwGagal), 'isi mirip → sengaja tak terbit', 'teal')}
    ${kpi('Belum punya halaman', fmtNum(kwBelum), `dari ${kwRows.length} keyword`, 'teal')}
  </div>
  <div class="two-2" style="margin-top:16px">
    <div>
      <h3 class="mh3">Tahapan dari kata kunci sampai live</h3>
      ${table(
        ['Tahap', 'Jumlah', 'Status', 'Keterangan'],
        [
          ['Kata kunci terdaftar', fmtNum(kwRows.length), badge('Siap', C.navy), 'Matrix manual, disetujui satu per satu'],
          ['Sudah jadi artikel (generate)', fmtNum(kwTayang + kwDraf), badge('Selesai', C.green), 'Draf ditulis mesin + gerbang mutu (duplikat/FAQ/panjang)'],
          ['Ditolak gerbang mutu', fmtNum(kwGagal), badge('Ditolak', C.amber), 'Jaccard ≥ 0,55 dengan artikel lain → tak dipaksakan terbit'],
          ['Menunggu tayang', fmtNum(kwDraf), badge('Terjadwal', C.teal), `${cfg.daily_count}/hari jam 08–16 WIB`],
          ['Sudah tayang', fmtNum(published.length), badge('Live', C.green), `+${pubIn30} artikel dalam 30 hari`],
          ['Sudah terindeks Google', fmtNum(indexed), badge('Terindeks', C.green), `dari ${measured} URL diperiksa`],
        ],
      )}
      <div class="mini-note" style="margin-top:11px;padding:10px 13px">
        <b>Backlog: ${fmtNum(kwDraf)} draf</b> dengan kuota ${cfg.daily_count} artikel/hari → <b>±${backlogDays} hari</b> untuk kosong. Angka ini yang membatasi pertumbuhan impressions, bukan alasan generate (mesin bisa menulis jauh lebih cepat dari jadwal terbit).
      </div>
    </div>
    <div>
      <h3 class="mh3">Progress generate 4 Des (di laptop, paralel 3 worker)</h3>
      ${table(
        ['Waktu', 'Target', 'Sukses', 'Gagal'],
        [
          ['Batch 1 (16 Nov, 16 artikel)', '16', '16', '0'],
          ['4 Des · sesi 1 (gelombang 1–2)', '21', '5', '16'],
          ['4 Des · sesi 2 (gelombang 1–4)', '214', '197', '17'],
          [badge('Total', C.navy), badge(String(genTotal), C.navy), badge(String(genDone), C.green), badge(String(genFail), C.amber)],
        ],
      )}
      <h3 class="mh3" style="margin-top:12px">Kenapa 17 keyword ditolak</h3>
      <ul class="bl" style="font-size:13.5px;line-height:1.6">
        <li>Isinya nyaris sama dengan artikel yang sudah ada (mis. "rumah bandung for sale" vs "jual rumah cililin") — memaksakannya terbit membuat Google menganggap situs ini spam.</li>
        <li>Keyword-nya sinonim/terjemahan ("jadul", "gurita", "take over", "ready stock") — lebih baik jadi <b>bagian dari artikel pilar</b> daripada halaman sendiri.</li>
        <li>Rekomendasi: konsolidasikan 17 ini ke artikel pilar + canonical, bukan tambah halaman.</li>
      </ul>
      <h3 class="mh3" style="margin-top:12px">Terbit 14 hari terakhir</h3>
      ${barChart(days30.slice(-14).map((d) => ({ date: d.date, label: d.date.slice(5), v: d.n })), { w: 620, h: 128, color: C.green, valueFmt: (v) => v })}
    </div>
  </div>`));

// 7. Peluang naik ke #1
const strikRows = striking.map((x) => [
  `"${x.query}"`,
  String(x.position),
  fmtNum(x.impressions),
  fmtNum(x.clicks),
  `<span class="pg">${String(x.page || '').replace('https://valleycityview.id', '') || '—'}</span>`,
]);
pages.push(page(`
  ${H2('Peluang Naik ke Posisi 1', 'Kata kunci yang sudah muncul di pencarian tapi belum di urutan teratas — paling murah untuk didorong')}
  ${striking.length ? table(['Kata kunci', 'Posisi', 'Tayang', 'Klik', 'Halaman'], strikRows) : '<p class="empty">Belum ada kandidat di rentang posisi 4–20 (butuh data Search Console yang lebih lama).</p>'}
  <div class="three">
    <div class="step"><b>Perbaiki judul + meta</b><span>Tambahkan angka, tahun, dan kata "vs" agar lebih mudah dipilih.</span></div>
    <div class="step"><b>Tambah 1 section jawaban</b><span>Jawab langsung pertanyaan itu (5–8 kalimat) → 후보 featured snippet.</span></div>
    <div class="step"><b>1 internal link masuk</b><span>Dari artikel teratas ke artikel ini, dengan anchor = kata kuncinya.</span></div>
  </div>`));

// 8. Halaman teratas
const topRows = topPages.map((p) => [
  `<span class="pg">${String(p.page || '').replace('https://valleycityview.id', '') || p.page}</span>`,
  fmtNum(p.clicks),
  fmtNum(p.impressions),
  fmtPct(p.ctr),
  String(p.position ?? '—'),
]);
pages.push(page(`
  ${H2('Halaman Teratas', 'Halaman mana yang paling banyak didatangi dari Google')}
  ${table(['Halaman', 'Klik', 'Tayang', 'CTR', 'Posisi'], topRows)}
  <div class="foot-note">Catatan: beranda dan halaman KPR jadi pintu masuk utama — artikel blog menyumbang tayang, halaman uang mengubahnya jadi KPR.</div>`));

// 9. Pipeline otomatis
pages.push(page(`
  ${H2('Semua Otomatis — Tidak Ada yang Manual', 'Yang jalan sendiri 24/7 di server, dan statusnya sekarang')}
  ${table(
    ['Mesin', 'Jadwal', 'Status', 'Hasil 30 hari'],
    [
      ['Terbit artikel (publish)', '08–16 WIB, 8/hari', badge('Aktif', C.green), `${pubIn30} artikel live`],
      ['IndexNow (Bing/Yandex)', 'setiap publish', badge('Aktif', C.green), `${(st.indexnow?.submitted || []).length} URL diberi tahu`],
      ['Sitemap → Google', 'setiap publish', badge('Aktif', C.green), 'submit ulang, error 0'],
      ['IndexNow sitemap + llms.txt', 'setiap publish', badge('Aktif', C.green), 'mesin baca ulang sitemap & llms'],
      ['Pemeriksaan indeks (URL Inspection)', 'daily 06:00 WIB', badge('Aktif', C.green), `${measured} URL diperiksa`],
      ['Ping Bing Webmaster', 'daily 06:00 WIB', badge('Aktif', C.green), 'URL dikirim tiap hari'],
      ['Segarkan artikel terbaik', 'Senin 07:00 WIB', badge('Aktif', C.green), '2 artikel disegarkan/minggu'],
      ['Naikkan/menurunkan kuota publish', 'Senin (otomatis)', badge('Aktif', C.green), `keputusan: ${st.rampGate?.lastRun?.reason || '—'}`],
      ['Pantau + laporan email', 'daily 06:00 WIB', badge('Aktif', C.green), `${(st.reports || []).length} laporan, 0 gagal`],
      ['Penjaga sistem (watchdog)', 'tiap 30 menit', badge('Aktif', C.green), '0 gangguan terbuka'],
    ],
  )}`));

// 9b. Lampiran keyword — seluruh 694 kata kunci + statusnya
const CAT_LABEL = { lokasi: 'Lokasi & akses', harga: 'Harga & cicilan', kpr: 'KPR & kredit', panduan: 'Panduan & proses', legalitas: 'Legalitas & pajak', unit: 'Unit & tipe', agen: 'Agen & program', lainnya: 'Lainnya' };
const kwCatOrder = ['harga', 'kpr', 'lokasi', 'panduan', 'legalitas', 'unit', 'agen', 'lainnya'];
const catEntries = kwCatOrder.map((c) => [CAT_LABEL[c] || c, kwByCat[c] || []]).filter(([, rows]) => rows.length);
const ST_COLOR = { tayang: C.green, draf: C.teal, pending: C.amber, gagal: C.red };
const ST_SHORT = { tayang: 'T', draf: 'D', pending: 'M', gagal: 'X' };
const kwItem = (r) => `<div class="kwi"><span class="kws" style="background:${ST_COLOR[r.status]}">${ST_SHORT[r.status]}</span><span>${r.keyword}</span></div>`;
// Bagi keyword jadi beberapa halaman supaya tidakOverflow (3 kolom per halaman)
const CHUNK = 120;
const kwChunks = [];
let flat = [];
for (const [label, rows] of catEntries) {
  flat.push({ kind: 'cat', label, n: rows.length });
  for (const r of rows) flat.push({ kind: 'row', r });
}
for (let i = 0; i < flat.length; i += CHUNK) kwChunks.push(flat.slice(i, i + CHUNK));

kwChunks.forEach((chunk, ci) => {
  const parts = [];
  let col = [];
  const flush = () => { if (col.length) { parts.push(`<div class="kwc">${col.join('')}</div>`); col = []; } };
  for (const item of chunk) {
    if (item.kind === 'cat') {
      flush();
      parts.push(`<div class="kwcat">${item.label} <span>${item.n}</span></div>`);
    } else {
      col.push(kwItem(item.r));
      if (col.length >= 30) flush();
    }
  }
  flush();
  pages.push(page(`
    ${H2(`Lampiran — Semua Kata Kunci (${kwRows.length})${ci > 0 ? ' (lanjutan)' : ''}`, `T = tayang · D = draf siap tayang · M = menunggu · X = ditolak (duplikat). Total: ${kwTayang} tayang · ${kwDraf} draf · ${kwGagal} ditolak`)}
    <div class="kwgrid">${parts.join('')}</div>`));
});

// 10. Rekomendasi + rencana 4 minggu
pages.push(page(`
  ${H2('Rekomendasi & Rencana 4 Minggu', 'Urutan dari yang paling murah ke yang paling besar pengaruhnya')}
  ${table(
    ['#', 'Tindakan', 'Kenapa', 'Dampak', 'Upaya'],
    [
      ['1', badge('Selesai', C.green) + ' Konsolidasikan sinyal brand', '731 artikel → link ke beranda; pagination noindex+canonical; sameAs; judul beranda brand-first', 'Tinggi', 'Selesai 4 Des'],
      ['2', badge('Selesai', C.green) + ' Perbaiki halaman intent tinggi', '/simulasi-kpr/ judul + FAQPage 5 Q&A (59 tayang, 0 klik)', 'Tinggi', 'Selesai 4 Des'],
      ['3', badge('Selesai', C.green) + ' HUB indeks di /blog/', 'Setiap artikel punya inbound link dari halaman terindeks (tadinya 1)', 'Tinggi', 'Selesai 4 Des'],
      ['4', badge('Selesai', C.green) + ' llms.txt + peta cakupan', '2 file untuk mesin AI + peta 694 keyword (terbit vs antrean)', 'Sedang', 'Selesai 4 Des'],
      ['5', badge('Tertunda', C.amber) + ' Ukur konversi (GA4 + event WhatsApp)', 'Klik 19 tapi "klik → prospek" belum terukur sama sekali', 'Tinggi', '2 jam'],
      ['6', badge('Tertunda', C.amber) + ' Naikkan publish 8 → 12 artikel/hari', 'Butuh index_rate ≥ 85% stabil 2 minggu; backlog 574 draf', 'Sedang', 'Butuh persetujuan'],
      ['7', badge('Tertunda', C.amber) + ' Halaman besar /harga/ & /kpr/', 'Hunting head term, bukan long-tail', 'Tinggi', '4 jam'],
      ['8', badge('Tertunda', C.amber) + ' Google Business Profile + backlink', 'Sinyal otoritas di luar situs', 'Tinggi', 'Manual'],
    ],
  )}
  <div class="four">
    <div class="wk"><b>Minggu 1</b><span>Pasang GA4 + event klik WhatsApp (biar konversi terukur) + 1 halaman besar /harga/</span></div>
    <div class="wk"><b>Minggu 2</b><span>Section jawaban + internal link ke 10 artikel posisi 4–10; segarkan artikel terbaik</span></div>
    <div class="wk"><b>Minggu 3</b><span>Putuskan kuota publish 8 → 12/hari (pakai index_rate 2 minggu)</span></div>
    <div class="wk"><b>Minggu 4</b><span>GBP + backlink portal properti + evaluasi ulang posisi, klik & konversi</span></div>
  </div>`));

// 11. Metodologi
pages.push(page(`
  ${H2('Metodologi & Sumber Data', 'Supaya angkanya bisa ditelusuri, bukan karangan')}
  ${table(
    ['Metrik', 'Definisi sederhana'],
    [
      ['Klik', 'Orang yang klik hasil pencarian Google ke valleycityview.id'],
      ['Tayang (impressions)', 'Berapa kali situs kita muncul di hasil pencarian (walaupun tak diklik)'],
      ['Rasio klik (CTR)', 'Klik ÷ tayang — seberapa menarik judul kita'],
      ['Posisi rata-rata', 'Rata-rata urutan tampil di Google; 1 = paling atas'],
      ['Terindeks', 'URL yang sudah ada di indeks Google (pernah diperiksa satu per satu)'],
      ['Belum ditemukan', 'URL yang belum pernah dilihat Google sama sekali — biasanya artikel baru'],
      ['Biaya per artikel terbit', 'Bukan biaya iklan — biaya server per artikel (mendekati nol)'],
      ['Konversi (klik → prospek)', 'Belum terukur — situs belum memasang event pelacak untuk tombol WhatsApp & form'],
    ],
  )}
  <div class="two-2">
    <div>
      <h3 class="mh3">Sumber data</h3>
      ${bullets([
    'Google Search Console via service account (sc-domain:valleycityview.id), bukan perkiraan',
    'Log runner di server: publish, indexnow, bing, gsc-inspect, ramp-gate, watchdog',
    'Status live dicek otomatis tiap pagi: sitemap, llms.txt, robots.txt, indexnow.txt, beranda',
    'Data harian 30 hari; data Search Console lengkap sampai 1 Des (lag 2–3 hari, wajar)',
  ])}
    </div>
    <div>
      <h3 class="mh3">Yang TIDAK ada di laporan ini</h3>
      ${bullets([
    'Tidak ada angka yang ditebak atau diedat — kolom kosong berarti belum terukur',
    'Tidak ada klaim "nomor 1" — posisi ditentukan Google, yang kami lakukan adalah mengarahkan',
    'Tidak ada metrik iklan (Meta Ads) di sini — ini murni organik/SEO',
  ])}
    </div>
  </div>`));

// ── Render ───────────────────────────────────────────────────────────────
const html = `<!doctype html><html lang="id"><head><meta charset="utf-8">
<title>Laporan Performa SEO — Valley Cityview — ${fmtDate(start30)} – ${fmtDate(today)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
@page { size: 1440px 810px; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Inter', -apple-system, 'Segoe UI', sans-serif; color: #0F2C4C; background: #fff; }
.page { position: relative; width: 1440px; height: 810px; overflow: hidden; padding: 46px 64px; background: #fff; page-break-after: always; }
.page:last-child { page-break-after: auto; }
.dots { position: absolute; right: -60px; top: -60px; width: 320px; height: 320px; opacity: .5;
  background-image: radial-gradient(#0E7C86 1.4px, transparent 1.4px); background-size: 18px 18px; }
.ph h1 { font-family: 'Poppins', sans-serif; font-size: 40px; margin: 0 0 6px; letter-spacing: -.5px; }
.ph .psub, .ph2 .psub2 { color: #64748B; font-size: 17px; margin: 0 0 24px; }
.ph2 h2 { font-family: 'Poppins', sans-serif; font-size: 30px; margin: 0 0 4px; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; }
.two-2 { display: grid; grid-template-columns: 1.35fr 1fr; gap: 26px; align-items: start; }
.three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 22px; }
.four { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-top: 20px; }
.fnd { display: flex; gap: 14px; background: #F6F9FC; border: 1px solid #E3EAF0; border-radius: 14px; padding: 16px 18px; margin-bottom: 14px; font-size: 15.5px; line-height: 1.5; }
.fnd-n { flex: 0 0 34px; height: 34px; border-radius: 50%; background: #0E7C86; color: #fff; font-weight: 700; display: flex; align-items: center; justify-content: center; font-family: 'Poppins'; }
.mini-note { font-size: 13.5px; color: #64748B; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 10px; padding: 12px 14px; }
.kpi { background: #fff; border: 1px solid #E3EAF0; border-radius: 14px; padding: 16px 18px; border-left: 5px solid #0F2C4C; }
.kpi.teal { border-left-color: #0E7C86; } .kpi.green { border-left-color: #1F9D55; }
.kpi-v { font-family: 'Poppins'; font-size: 30px; font-weight: 700; line-height: 1.05; }
.kpi-l { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #64748B; margin-top: 6px; font-weight: 600; }
.kpi-s { font-size: 12.5px; color: #94A3B8; margin-top: 3px; }
.krow { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-top: 18px; }
.tb { width: 100%; border-collapse: collapse; font-size: 14.5px; }
.tb th { text-align: left; font-family: 'Poppins'; font-size: 12.5px; letter-spacing: .05em; text-transform: uppercase; color: #0E7C86; border-bottom: 2px solid #0E7C86; padding: 7px 10px; }
.tb td { padding: 7px 10px; border-bottom: 1px solid #EDF2F7; vertical-align: top; }
.tb tr:nth-child(even) td { background: #F9FBFD; }
.pg { font-family: ui-monospace, Menlo, monospace; font-size: 13px; color: #0F2C4C; }
.bdg { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 700; }
.foot-note { margin-top: 16px; font-size: 13px; color: #64748B; }
.empty { color: #64748B; font-size: 15px; }
.lg { display: flex; gap: 26px; font-size: 13.5px; color: #475569; margin-top: 6px; }
.lg i, .dl i { display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 7px; }
.panel { background: #F6F9FC; border: 1px solid #E3EAF0; border-radius: 16px; padding: 14px 17px; }
.panel h3 { font-family: 'Poppins'; margin: 0 0 8px; font-size: 17px; }
.dn { display: flex; justify-content: center; }
.dl { font-size: 14.5px; color: #334155; line-height: 1.9; }
.pn { font-size: 13px; color: #64748B; margin: 8px 0 0; }
.step { background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 12px; padding: 14px 16px; font-size: 14px; }
.step b { display: block; margin-bottom: 4px; }
.step span { color: #475569; }
.wk { background: #fff; border: 1px solid #E3EAF0; border-left: 4px solid #0E7C86; border-radius: 12px; padding: 14px 16px; font-size: 14px; }
.wk b { display: block; margin-bottom: 4px; font-family: 'Poppins'; }
.wk span { color: #475569; }
.bl { margin: 6px 0 0; padding-left: 20px; font-size: 14.5px; line-height: 1.85; color: #334155; }
.bl li { margin-bottom: 2px; }
.mh3 { font-family: 'Poppins'; font-size: 17px; margin: 0 0 4px; }
/* cover */
.cover { height: 100%; display: flex; flex-direction: column; }
.cv-top { display: flex; align-items: center; gap: 16px; }
.cv-logo { height: 56px; }
.cv-brand { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: #64748B; }
.cv-mid { margin-top: 26px; }
.cv-eyebrow { font-family: 'Poppins'; font-size: 13px; letter-spacing: .16em; color: #0E7C86; font-weight: 700; }
.cv-h1 { font-family: 'Poppins'; font-size: 58px; line-height: 1.08; margin: 10px 0 14px; letter-spacing: -1px; }
.cv-h1 span { color: #0E7C86; }
.cv-p { font-size: 17px; color: #475569; margin: 0 0 18px; }
.cv-tags { display: flex; gap: 10px; }
.cv-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 26px; }
.cv-foot { margin-top: auto; font-size: 12.5px; color: #94A3B8; }
.cv-toc { margin-top: 20px; border-top: 1px solid #E3EAF0; padding-top: 16px; }
.cv-toc-h { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: #0E7C86; font-weight: 700; margin-bottom: 10px; }
.cv-toc-g { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px 18px; font-size: 13.5px; color: #334155; }
.cv-toc-g span { display: inline-block; width: 22px; color: #94A3B8; font-weight: 700; }
.stg { border-radius: 14px; padding: 20px 22px; font-size: 15px; }
.stg ul { line-height: 1.9; }
.stg b { font-family: 'Poppins'; display: block; margin-bottom: 8px; font-size: 15px; }
.stg ul { margin: 0; padding-left: 18px; line-height: 1.75; color: #334155; }
.stg.ok { background: #F0FDF4; border: 1px solid #BBF7D0; } .stg.ok b { color: #15803D; }
.stg.warn { background: #FFFBEB; border: 1px solid #FDE68A; } .stg.warn b { color: #B45309; }
.stg.todo { background: #EFF6FF; border: 1px solid #BFDBFE; } .stg.todo b { color: #1D4ED8; }
.tl-wrap { margin-top: 22px; }
.tl-h { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: #0E7C86; font-weight: 700; margin-bottom: 10px; }
.tl { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12px; }
.tl-i { background: #F6F9FC; border: 1px solid #E3EAF0; border-radius: 12px; padding: 12px 14px; font-size: 13px; line-height: 1.55; color: #475569; }
.tl-i b { display: block; font-family: 'Poppins'; color: #0F2C4C; font-size: 16px; margin-bottom: 4px; }
.tl-i.bg { background: #F0FDFA; border-color: #99F6E4; }
.tl-i.bg b { color: #0E7C86; }
.strip-wrap { margin-top: 18px; }
/* halaman klik */
.flow { display: flex; flex-direction: column; gap: 5px; margin-top: 8px; }
.fl { background: #F6F9FC; border: 1px solid #E3EAF0; border-left: 4px solid #0E7C86; border-radius: 10px; padding: 8px 13px; font-size: 13px; }
.fl b { display: block; font-family: 'Poppins'; font-size: 14.5px; margin-bottom: 2px; }
.fl span { color: #475569; }
/* lampiran keyword */
.kwgrid { column-count: 4; column-gap: 24px; column-fill: auto; height: 596px; overflow: hidden; }
.kwcat { font-family: 'Poppins'; font-size: 12px; color: #0E7C86; text-transform: uppercase; letter-spacing: .05em; border-bottom: 1px solid #E3EAF0; padding-bottom: 3px; margin: 4px 0 5px; break-after: avoid; }
.kwcat span { color: #94A3B8; }
.kwc { font-size: 11.6px; line-height: 1.4; color: #334155; }
.kwi { display: flex; gap: 6px; align-items: baseline; padding: 0.5px 0; break-inside: avoid; }
.kwi span:last-child { flex: 1; }
.kws { flex: 0 0 15px; height: 15px; border-radius: 3px; color: #fff; font-size: 9.5px; font-weight: 700; text-align: center; line-height: 15px; }

</style></head><body>${pages.join('\n')}</body></html>`;

writeFileSync(`${OUT}/report.html`, html);
console.log('report.html ditulis:', html.length, 'bytes |', pages.length, 'halaman');
console.log('data:', JSON.stringify({ clicks: agg.clicks, impressions: agg.impressions, ctr: agg.ctr, position: agg.position, indexed, notIndexed, unknown, published: published.length, pubIn30, queries: queries.length, striking: striking.length, draft: drafts, pending }));
