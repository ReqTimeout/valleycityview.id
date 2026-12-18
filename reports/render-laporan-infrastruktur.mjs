import { chromium } from '/Volumes/miniex/Users/maabook/.config/opencode/skills/pw-vision/scripts/node_modules/playwright-core/index.mjs';
const EXE='/Users/mac/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const b=await chromium.launch({executablePath:EXE,args:['--no-sandbox']});
const pg=await b.newPage({viewport:{width:1440,height:810},deviceScaleFactor:1});
await pg.goto('file:///tmp/photo-impra/infra.html',{waitUntil:'networkidle',timeout:60000});
await pg.waitForTimeout(2000);
await pg.pdf({ path:'/tmp/photo-impra/Laporan-Infrastruktur-Valley-Cityview.pdf', printBackground:true, preferCSSPageSize:true });
console.log('PDF ok');
const info = await pg.evaluate(() => {
  const out = [];
  document.querySelectorAll('.page').forEach((el, i) => {
    const inner = el.querySelector('.cover') || el;
    let maxBottom = 0;
    inner.querySelectorAll('*').forEach((c) => {
      const pos = getComputedStyle(c).position;
      if (pos === 'absolute' || pos === 'fixed') return;
      const cr = c.getBoundingClientRect();
      if (cr.height > 0 && cr.bottom > maxBottom) maxBottom = cr.bottom;
    });
    out.push({ i: i + 1, bottom: Math.round(maxBottom - inner.getBoundingClientRect().top) });
  });
  return out;
});
for (const p of info) if (p.bottom > 768) console.log(`  p${p.i}: bottom=${p.bottom}px ⚠`);
console.log('  halaman muat:', info.filter(p=>p.bottom<=768).length, '/', info.length);
for (const [i,name] of [[1,'cover'],[2,'ringkasan'],[3,'log1'],[7,'log5'],[12,'pasangan'],[13,'catatan']]) {
  const pages = await pg.$$('.page');
  const el = pages[i-1];
  if (el) { await el.screenshot({ path:`/tmp/photo-impra/p${i}-${name}.png` }); console.log('  png p'+i+' '+name); }
}
await b.close();
