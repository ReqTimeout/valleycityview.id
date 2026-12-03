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

function readQueue() {
  try { return JSON.parse(readFileSync(QUEUE_PATH, 'utf8')); } catch { return { items: [] }; }
}
function writeQueue(q) {
  const tmp = `${QUEUE_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(q, null, 2) + '\n');
  renameSync(tmp, QUEUE_PATH);
}

// Target: item pending yang file .md-nya belum ada (butuh ditulis dari nol).
function targets() {
  const q = readQueue();
  return (q.items || [])
    .filter((i) => i.status === 'pending')
    .filter((i) => !existsSync(join(BLOG_DIR, `${i.slug}.md`)))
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
  while (slugs.length && done < LIMIT) {
    const wave = slugs.slice(0, WORKERS);
    slugs = slugs.slice(WORKERS);
    const results = await Promise.all(wave.map((s) => runWorker(s)));
    for (const r of results) {
      done++;
      if (r.ok) okCount++;
      log(`${r.ok ? 'OK  ' : 'GAGAL'} ${r.slug} (${r.secs || '?'}s) ${r.note}`);
    }
    // Tulis ulang queue (merge) tiap gelombang: kalau container mati di tengah,
    // artikel yang SUDAH jadi tidak jadi "hantu" (file ada, status pending).
    const m = spawnSync(process.execPath, ['seo/generate.mjs', '--merge-queue'], { cwd: ROOT, stdio: 'pipe', encoding: 'utf8' });
    const mTail = (m.stdout || '').trim().split('\n').slice(-1)[0] || '';
    log(`wave selesai: total ${done}, sukses ${okCount} · ${mTail}`);
    // Commit berkala: kalau proses terputus, hasil yang sudah jadi tidak hilang.
    if (done % (COMMIT_EVERY * WORKERS) === 0) {
      const g0 = spawnSync('sh', ['-c', `
        cd ${ROOT} &&
        git add -- site/src/collections/blog seo/queue.json &&
        if git diff --cached --quiet; then echo 'tak ada perubahan';
        else
          git commit -q -m "chore(generate): ${okCount} draf (paralel)" &&
          (git pull --rebase --autostash -q || true) &&
          (git push -q origin HEAD:main || (git pull --rebase --autostash -q && git push -q origin HEAD:main))
        fi`], { stdio: 'pipe', encoding: 'utf8' });
      log(`commit: ${(g0.stdout || g0.stderr || '').trim().slice(0, 120)}`);
    }
  }

  // Commit + push sekali (worker tidak boleh sentuh git).
  log('merge-queue final + commit/push');
  const c = spawnSync(process.execPath, ['seo/generate.mjs', '--merge-queue'], { cwd: ROOT, stdio: 'pipe', encoding: 'utf8' });
  log((c.stdout || '').trim().split('\n').slice(-1)[0] || '');
  const g = spawnSync('sh', ['-c', `
    cd ${ROOT} &&
    git add -- site/src/collections/blog seo/queue.json &&
    if git diff --cached --quiet; then echo 'tidak ada perubahan (tak ada draft baru)';
    else
      git commit -q -m "chore(generate): draft paralel (${okCount} artikel)" &&
      (git pull --rebase --autostash -q || true) &&
      (git push -q origin HEAD:main || (git pull --rebase --autostash -q && git push -q origin HEAD:main))
    fi`], { stdio: 'pipe', encoding: 'utf8' });
  log((g.stdout || '').trim() || (g.stderr || '').trim().slice(0, 200));
  log(`selesai: ${done} diproses, ${okCount} sukses`);
  return 0;
}

main().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
