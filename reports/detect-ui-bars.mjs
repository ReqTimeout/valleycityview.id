import { chromium } from '/Users/mac/.config/opencode/skills/pw-vision/scripts/node_modules/playwright-core/index.mjs';
import { readdirSync } from 'node:fs';

const EXE = '/Users/mac/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const DIR = '/tmp/photo-impra/view';
const files = readdirSync(DIR).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));

const b = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox', '--allow-file-access-from-files'] });
const pg = await b.newPage();
await pg.goto('file:///tmp/photo-impra/view/', { waitUntil: 'domcontentloaded' }).catch(() => null);
const out = await pg.evaluate(async (files) => {
  const res = {};
  for (const f of files) {
    const img = new Image();
    img.src = 'file:///tmp/photo-impra/view/' + f;
    await img.decode().catch(() => null);
    if (!img.naturalWidth) { res[f] = null; continue; }
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
    // baris dianggap "bar" bila >= 85% piksel sangat gelap (bar hitam UI aplikasi)
    // Bar UI aplikasi: baris yang rata-rata GELAP (bukan harus hitam 100%).
    // Status bar HP punya ikon/teks terang di atas latar gelap -> rata-rata
    // tetap rendah. Ambang 70 cukup aman untuk foto siang (biasanya > 120).
    const isDark = (y) => {
      let sum = 0, n = 0;
      for (let x = 0; x < width; x += 2) {
        const i = (y * width + x) * 4;
        sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        n++;
      }
      return sum / n < 70;
    };
    let top = 0;
    while (top < height / 2 && isDark(top)) top++;
    let bot = 0;
    while (bot < height / 2 && isDark(height - 1 - bot)) bot++;
    res[f] = { w: width, h: height, topBar: top, botBar: bot };
  }
  return res;
}, files);

console.log(JSON.stringify(out, null, 1));
for (const [f, r] of Object.entries(out)) {
  if (!r) continue;
  if (r.topBar > 10 || r.botBar > 10) {
    console.log(`  ${f}: ${r.w}x${r.h}  bar atas ${r.topBar}px, bar bawah ${r.botBar}px`);
  }
}
await b.close();
