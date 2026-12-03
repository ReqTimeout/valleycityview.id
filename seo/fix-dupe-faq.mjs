#!/usr/bin/env node
/**
 * seo/fix-dupe-faq.mjs — bersihkan section FAQ dobel di artikel.
 *
 * Konteks: jalur single (1 panggilan LLM) meminta model menulis section FAQ,
 * lalu assembleMdx MENAMBAHKAN FAQ resmi dari pasangan yang diekstrak -> satu
 * artikel punya "## FAQ" dua kali (10 pasang tanya-jawab). Perbaikan di
 * generate.mjs sudahStrip body sebelum assemble, tapi artikel yang terlanjur
 * ditulis sebelum fix itu perlu dibersihkan tanpa memanggil LLM lagi.
 *
 * Aturan: simpan section FAQ TERAKHIR (hasil assembleMdx — letaknya sebelum
 * "## Baca juga"), hapus section FAQ sebelumnya. Isi FAQ tidak diubah.
 *
 * Usage: node seo/fix-dupe-faq.mjs [--dry]
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, BLOG_DIR } from './paths.mjs';

const DRY = process.argv.includes('--dry');
const files = readdirSync(BLOG_DIR).filter((f) => f.endsWith('.md'));
let fixed = 0;
const changed = [];

for (const f of files) {
  const p = join(BLOG_DIR, f);
  const raw = readFileSync(p, 'utf8');
  const heads = [...raw.matchAll(/^##\s*(?:FAQ|Pertanyaan[^\n]*)\s*$/gm)];
  if (heads.length < 2) continue;
  // Hapus semua section FAQ KECUALI yang terakhir.
  let out = raw;
  for (let i = 0; i < heads.length - 1; i++) {
    const start = heads[i].index;
    // akhir section = heading ## berikutnya (kalau ada), atau section FAQ berikutnya
    const nextHead = out.slice(start + 1).search(/^##\s|\*\*[^*\n]+\?\*\*/m);
    // lebih aman: potong dari heading ini sampai heading "## " berikutnya
    const after = out.slice(start);
    const m = after.match(/^##\s*(?:FAQ|Pertanyaan[^\n]*)\s*\n[\s\S]*?(?=^##\s)/m);
    if (!m) {
      // FAQ terakhir-tapi-satu tanpa heading berikutnya: potong sampai FAQ berikutnya
      const m2 = after.match(/^##\s*(?:FAQ|Pertanyaan[^\n]*)\s*\n[\s\S]*?(?=^##\s*(?:FAQ|Pertanyaan))/m);
      if (!m2) continue;
      out = out.slice(0, start) + out.slice(start + m2[0].length);
      continue;
    }
    out = out.slice(0, start) + out.slice(start + m[0].length);
  }
  // rapikan blank line berlebih
  out = out.replace(/\n{3,}/g, '\n\n');
  const after2 = [...out.matchAll(/^##\s*(?:FAQ|Pertanyaan[^\n]*)\s*$/gm)].length;
  if (after2 === 1 && out !== raw) {
    fixed++;
    changed.push(f);
    if (!DRY) writeFileSync(p, out);
  }
}

console.log(`fix-dupe-faq: ${fixed} file diperbaiki${DRY ? ' (dry-run)' : ''}`);
for (const c of changed.slice(0, 20)) console.log('  -', c);
