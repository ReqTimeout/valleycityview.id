import { chromium } from '/Volumes/miniex/Users/maabook/.config/opencode/skills/pw-vision/scripts/node_modules/playwright-core/index.mjs';
const EXE='/Volumes/miniex/Users/maabook/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const b=await chromium.launch({executablePath:EXE,args:['--no-sandbox']});
const pg=await b.newPage({viewport:{width:1440,height:810},deviceScaleFactor:1});
await pg.goto('file:///tmp/seo-report/report.html',{waitUntil:'networkidle',timeout:60000});
await pg.waitForTimeout(2500);
await pg.pdf({ path:'/tmp/seo-report/Laporan-Performa-SEO-Valley-Cityview-30-Hari.pdf', printBackground:true, preferCSSPageSize:true });
console.log('PDF ok');

// cek overflow per halaman
const info = await pg.evaluate(() => {
  const out = [];
  document.querySelectorAll('.page').forEach((el, i) => {
    const inner = el.querySelector('.cover') || el;
    const r = inner.getBoundingClientRect();
    let maxBottom = 0, maxRight = 0;
    inner.querySelectorAll('*').forEach((c) => {
      const pos = getComputedStyle(c).position;
      if (pos === 'absolute' || pos === 'fixed') return; // dekoratif (motif titik)
      const cr = c.getBoundingClientRect();
      if (cr.height > 0 && cr.bottom > maxBottom) maxBottom = cr.bottom;
      if (cr.width > 0 && cr.right > maxRight) maxRight = cr.right;
    });
    out.push({ i: i + 1, h: Math.round(r.height), w: Math.round(r.width), bottom: Math.round(maxBottom - r.top), right: Math.round(maxRight - r.left) });
  });
  return out;
});
let bad = 0;
for (const p of info) {
  const oh = p.bottom > 810 - 40 ? ' ⚠ VERTICAL' : '';
  const ow = p.right > 1440 - 40 ? ' ⚠ HORIZONTAL' : '';
  if (oh || ow) { bad++; console.log(`  p${p.i}: bottom=${p.bottom}px right=${p.right}px${oh}${ow}`); }
}
console.log(bad ? `  ${bad} halaman perlu dicek` : '  semua 19 halaman muat (tanpa overflow)');

// png untuk halaman baru
const shots = [[6,'klik'],[8,'llms'],[10,'status-publish'],[14,'lampiran1'],[15,'lampiran2'],[17,'lampiran4']];
for (const [i, name] of shots) {
  const pages = await pg.$$('.page');
  const el = pages[i-1];
  if (el) { await el.screenshot({ path:`/tmp/seo-report/p${i}-${name}.png` }); console.log('  png p'+i+' '+name+' ok'); }
}
await b.close();
