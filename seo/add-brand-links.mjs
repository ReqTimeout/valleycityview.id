#!/usr/bin/env node
/**
 * seo/add-brand-links.mjs — suntik 1 link beranda (anchor brand) ke SETIAP artikel.
 *
 * Kenapa: audit 3 Des 2026 — 0 dari 748 artikel menunjuk ke beranda. Equity
 * dari 156 artikel tayang terkubur di dalam artikel, sementara query brand
 * "valley city view" direbut ~10 URL lain (halaman paginasi, /privacy/,
 * /simulasi-kpr/). Satu link beranda per artikel + anchor nama brand
 * mengalirkan sinyal entitas ke money page.
 *
 * Aturan:
 *  - Artikel published  → `updated` dinaikkan (konten benar-benar berubah)
 *  - Artikel draft      → `updated` TIDAK diubah (belum tayang)
 *  - Stub redirect (redirectTo) → dilewati
 *  - Idempoten: kalau sudah ada link beranda, file tidak disentuh
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const BLOG_DIR = 'site/src/collections/blog';
const BRAND_ITEM = '- [Valley Cityview Padalarang — tipe 45/72 dari Rp 599 juta](/#unit)';
const TODAY = new Date().toISOString().slice(0, 10);

const files = readdirSync(BLOG_DIR).filter((f) => f.endsWith('.md'));
let touched = 0;
let published = 0;
let draft = 0;
let skipped = 0;

for (const f of files) {
  const p = join(BLOG_DIR, f);
  let txt = readFileSync(p, 'utf8');

  // Stub redirect: jangan sentuh.
  if (/^redirectTo:/m.test(txt)) {
    skipped++;
    continue;
  }

  // Sudah punya link beranda? (markdown link ke "/" atau "/#...")
  const hasHome = /\]\(\/(?:#|\)|"|\s)/.test(txt);
  const isPublished = /^status:\s*publish\s*$/m.test(txt);

  let changed = false;

  if (!hasHome) {
    if (/^## Baca juga\s*$/m.test(txt)) {
      // Sisipkan sebagai item pertama list "Baca juga".
      txt = txt.replace(/^(## Baca juga\s*\n\n)/m, `$1${BRAND_ITEM}\n`);
    } else {
      // Tambah section "Baca juga" di akhir (sebelum blok CTA kalau ada).
      txt = txt.replace(/\s*$/, `\n\n## Baca juga\n\n${BRAND_ITEM}\n`);
    }
    changed = true;
  }

  if (changed && isPublished) {
    // `updated` hanya naik bila konten berubah (aturan main).
    if (/^updated:/m.test(txt)) {
      txt = txt.replace(/^updated:\s*"?([^"\n]*)"?\s*$/m, `updated: "${TODAY}"`);
    } else {
      txt = txt.replace(/^(date:\s*"?([^"\n]*)"?\s*)$/m, `$1\nupdated: "${TODAY}"`);
    }
    published++;
  } else if (changed) {
    draft++;
  }

  if (changed) {
    writeFileSync(p, txt);
    touched++;
  }
}

console.log(`  file diperiksa : ${files.length}`);
console.log(`  disuntik        : ${touched} (published ${published}, draft ${draft})`);
console.log(`  dilewati (stub) : ${skipped}`);
console.log(`  sudah punya link: ${files.length - touched - skipped}`);
