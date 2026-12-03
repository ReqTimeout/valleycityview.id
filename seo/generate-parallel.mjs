#!/usr/bin/env node
/**
 * seo/generate-parallel.mjs — orkestrator generate artikel BERPARALEL.
 *
 * Kenapa: satu artikel = 1 panggilan LLM DeepSeek gratis ≈ 4-5 menit (antrean
 * free). 219 artikel satu-per-satu ≈ 20 jam. Dengan 3 worker paralel → ±7 jam.
 *
 * Aturan main (biar tak ada balapan):
 *   - tiap worker gets 1 slug eksplisit (--slug=) → tak ada dua worker ambil
 *     item yang sama;
 *   - worker jalan dengan --defer-queue (tak menulis queue.json) +
 *     SEO_SKIP_COMMIT=1 (tak menyentuh git) → queue & git hanya ditulis
 *     orkestrator, satu kali di akhir;
 *   - setelah semua worker selesai: `generate.mjs --merge-queue` menandai item
 *     pending→draft untuk file .md yang benar-benar ada, lalu commit+push.
 *
 * Usage:
 *   node seo/generate-parallel.mjs --workers=3 --limit=20
 *   node seo/generate-parallel.mjs --workers=3 --dry
 */
import { readFileSync, writeFileSync, existsSync, copyFileSync, renameSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT, QUEUE_PATH, BLOG_DIR } from './paths.mjs';

const argv = process.argv.slice(2);
const num = (flag, dflt) => {
  const a = argv.find((x) => x.startsWith(`--${flag}=`));
  return a ? Number(a.split('=')[1]) : dflt;
};
const WORKERS = Math.max(1, Math.min(6, num('workers', 3)));
const LIMIT = num('limit', Infinity);
const DRY = argv.includes('--dry');
const COMMIT_EVERY = Math.max(1, num('commit-every', 5)); // commit tiap N gelombang

const log = (m) => { console.log(`[par ${new Date().toISOString().slice(11, 19)}] ${m}`); };

// Ledger lokal (TIDAK di-commit): daftar slug yang sudah dicoba. Kalau proses
// mati/restart, jangan ulang slug yang sama. File .md yang sudah ada juga
// otomatis dilewati (lihat targets()).
const LEDGER_PATH = join(ROOT, '.generate-ledger.json');
// done = SUkses (tak akan dicoba lagi). failed = dicoba, gagal gerbang/LLM
// (HARUS dicoba lagi di pass berikutnya — kalau tidak, 1 slot hilang diam-diam).
function loadLedger() {
  try {
    const raw = JSON.parse(readFileSync(LEDGER_PATH, 'utf8'));
    const done = new Set(raw.done || []);
    const failed = new Set(raw.failed || []);
    // Rekonsiliasi: slug yang tercatat "done" tapi file .md-nya TIDAK ada =
    // sebGgnya gagal (versi ledger lama menandai semua yang dicoba sebagai done).
    // Pindahkan ke failed supaya dicoba lagi — jangan ada slot hilang diam-diam.
    for (const slug of [...done]) {
      if (!existsSync(join(BLOG_DIR, `${slug}.md`))) {
        done.delete(slug);
        failed.add(slug);
      }
    }
    return { done, failed };
  } catch { return { done: new Set(), failed: new Set() }; }
}
function saveLedger(l) {
  try {
    writeFileSync(LEDGER_PATH, JSON.stringify({ done: [...l.done], failed: [...l.failed] }, null, 1) + '\n');
  } catch {}
}

function readQueue() {
  try { return JSON.parse(readFileSync(QUEUE_PATH, 'utf8')); } catch { return { items: [] }; }
}
function writeQueue(q) {
  const tmp = `${QUEUE_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(q, null, 2) + '\n');
  renameSync(tmp, QUEUE_PATH);
}

// Target: item pending yang file .md-nya belum ada (butuh ditulis dari nol).
let LEDGER = loadLedger();
function targets() {
  const q = readQueue();
  return (q.items || [])
    .filter((i) => i.status === 'pending')
    .filter((i) => !existsSync(join(BLOG_DIR, `${i.slug}.md`)))
    .filter((i) => !LEDGER.done.has(i.slug))
    .map((i) => i.slug);
}

function runWorker(slug) {
  return new Promise((resolve) => {
    const started = Date.now();
    const p = spawn(process.execPath, ['seo/generate.mjs', `--slug=${slug}`, '--defer-queue'], {
      cwd: ROOT,
      env: { ...process.env, SEO_SKIP_COMMIT: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d.toString()));
    p.stderr.on('data', (d) => (err += d.toString()));
    p.on('error', (e) => resolve({ slug, ok: false, note: e.message }));
    p.on('close', (code) => {
      const secs = ((Date.now() - started) / 1000).toFixed(0);
      const tail = out.trim().split('\n').slice(-3).join(' / ').slice(0, 220);
      resolve({ slug, ok: code === 0, code, note: tail, secs, err: err.slice(0, 200) });
    });
  });
}

async function main() {
  let slugs = targets();
  if (DRY) {
    log(`dry-run: ${slugs.length} target, ${WORKERS} worker. Contoh: ${slugs.slice(0, 5).join(', ')}`);
    return 0;
  }
  log(`mulai: ${slugs.length} artikel, ${WORKERS} worker paralel`);
  let done = 0;
  let okCount = 0;
  // Pass 1: semua target. Pass 2: ulangi yang GAGAL (format/LLM, bukan
  // artikel) — maksimal 2x percobaan per slug.
  const MAX_PASS = 2;
  for (let pass = 1; pass <= MAX_PASS; pass++) {
  if (!slugs.length) break;
  log(`pass ${pass}: ${slugs.length} target`);
  while (slugs.length && done < LIMIT) {
    const wave = slugs.slice(0, WORKERS);
    slugs = slugs.slice(WORKERS);
    const results = await Promise.all(wave.map((s) => runWorker(s)));
    for (const r of results) {
      done++;
      if (r.ok) { LEDGER.done.add(r.slug); LEDGER.failed.delete(r.slug); okCount++; }
      else LEDGER.failed.add(r.slug);
      saveLedger(LEDGER);
      log(`${r.ok ? 'OK  ' : 'GAGAL'} ${r.slug} (${r.secs || '?'}s) ${r.note}${r.err ? ' | ERR: ' + r.err.slice(0, 160) : ''}`);
    }
    // Tulis ulang queue (merge) tiap gelombang: kalau container mati di tengah,
    // artikel yang SUDAH jadi tidak jadi "hantu" (file ada, status pending).
    log(`wave selesai: total ${done}, sukses ${okCount}`);
    // Commit berkala: kalau proses terputus, hasil yang sudah jadi tidak hilang.
    if (done % (COMMIT_EVERY * WORKERS) === 0) {
      // PENTING: commit HANYA file .md. seo/queue.json TIDAK boleh di-commit
      // dari sini — file itu milik publish container (volume), dan rebase
      // bentrok sempat menulis conflict marker ke dalam JSON-nya → seluruh
      // worker berikutnya gagal (JSON parse error). Kalau rebase bentrok:
      // ABORT (jangan sisakan marker), lalu coba lagi.
      const g0 = spawnSync('sh', ['-c', `
        cd ${ROOT} &&
        git add -- site/src/collections/blog &&
        if git diff --cached --quiet; then echo 'tak ada perubahan';
        else
          git commit -q -m "chore(generate): ${okCount} draf (paralel)" &&
          (git pull --rebase --autostash -q || (git rebase --abort -q || true; git pull --rebase --autostash -q || true)) &&
          (git push -q origin HEAD:main || (git pull --rebase --autostash -q || (git rebase --abort -q || true)) && git push -q origin HEAD:main)
        fi`], { stdio: 'pipe', encoding: 'utf8' });
      log(`commit: ${(g0.stdout || g0.stderr || '').trim().slice(0, 120)}`);
    }
  }
  // Pass berikutnya HANYA mengulang yang GAGAL — dijalankan setelah while
  // selesai (INI yang benar; sebelumnya blok ini nyasar di dalam while sampai
  // target yang belum dicoba ikut terbuang).
  if (pass < MAX_PASS) {
    const retry = [...LEDGER.failed].filter((slug) => !LEDGER.done.has(slug));
    if (retry.length) log(`pass ${pass} selesai · ${retry.length} slug dicoba lagi di pass berikutnya`);
    slugs = retry;
  }
  }
  log(`semua pass selesai: ${done} percobaan, ${okCount} sukses, ${LEDGER.failed.size} masih gagal`);
  // Commit + push sekali (worker tidak boleh sentuh git). TIDAK ada merge-queue
  // di sini: status antrean milik publish container (volume). Yang perlu sinkron
  // cuma FILE .md — publish-git.mergeQueueFromDisk() menandainya 'draft' saat
  // publish, jadi artikel lokal tetap ikut tayang sesuai jadwal.
  log('commit/push final');
  const g = spawnSync('sh', ['-c', `
    cd ${ROOT} &&
    git add -- site/src/collections/blog &&
    if git diff --cached --quiet; then echo 'tidak ada perubahan (tak ada draft baru)';
    else
      git commit -q -m "chore(generate): draft paralel (${okCount} artikel)" &&
      (git pull --rebase --autostash -q || (git rebase --abort -q || true; git pull --rebase --autostash -q || true)) &&
      (git push -q origin HEAD:main || (git pull --rebase --autostash -q || (git rebase --abort -q || true)) && git push -q origin HEAD:main)
    fi`], { stdio: 'pipe', encoding: 'utf8' });
  log((g.stdout || '').trim() || (g.stderr || '').trim().slice(0, 200));
  log(`selesai: ${done} diproses, ${okCount} sukses`);
  return 0;
}

main().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
