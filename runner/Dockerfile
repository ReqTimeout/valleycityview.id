# syntax=docker/dockerfile:1
# valleycity-seo-runner — dashboard + runner SEO 24/7 untuk valleycityview.id (#18–20).
#
# Prinsip (mengikuti pola sbdental app/runner/Dockerfile):
#  - Runtime ZERO npm dependency: semua skrip runner/ + seo/ pakai built-in Node.
#    Satu-satunya paket yang di-vendor adalah `yaml` (pure-JS, zero-dep) supaya
#    llms.mjs regen llms.txt benar dan article-lint menjaga gerbang YAML penuh
#    (tanpa itu llms.txt kosong + lint turun ke fallback regex yang buta quote).
#  - Node 24: generate.mjs meng-import prompts.ts lewat type-stripping native
#    (>= 23.6). Jangan pakai Node 22 + flag --experimental-strip-types diam-diam.
#  - CMD = idle, BUKAN pipeline. Coolify menganggap application = service; kalau
#    CMD exit, container restart-loop. Pipeline dipicu Scheduled Task via
#    `docker exec` (daily/tick/weekly/watchdog/rank). idle.mjs juga menghidupkan
#    server dashboard (node:http) yang menyajikan /healthz + 10 halaman.
#  - Publish di container = publish-git.mjs (flip+commit+push, build di Cloudflare
#    Pages). publish.mjs MENOLAK build in-container (insiden OOM 6 Okt). Working
#    tree git disiapkan entrypoint.sh saat startup bila GITHUB_TOKEN ada.
#  - State di named volume Coolify /app/data. BUKAN instruksi VOLUME — itu bikin
#    anonymous volume baru tiap deploy → state hilang (jebakan #15). Persistensi
#    dari baris `local_persistent_volumes` (DB Coolify): mount_path=/app/data.
FROM node:24-slim

LABEL org.opencontainers.image.title="valleycity-seo-runner" \
      org.opencontainers.image.description="Dashboard + runner SEO valleycityview.id (daily/tick/weekly/watchdog/rank); publish via git -> Cloudflare Pages"

WORKDIR /app

ENV NODE_ENV=production \
    TZ=Asia/Jakarta \
    PORT=8080 \
    SEO_STATE_PATH=/app/data/state.json \
    SEO_CONFIG_PATH=/app/data/config.json \
    SEO_QUEUE_PATH=/app/data/queue.json \
    SEO_RUNS_PATH=/app/data/runs.json \
    SEO_RANK_PATH=/app/data/rank.json \
    SEO_AUDIT_PATH=/app/data/audit-log.json \
    SEO_KEYWORDS_PATH=/app/data/keywords.json

# curl: healthcheck Coolify DI DALAM container (node:24-slim tak punya curl).
# git: publish-git pull/push. ca-certificates: fetch HTTPS (GSC/CF/Resend).
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates git \
 && rm -rf /var/lib/apt/lists/*

# opencode CLI = jalur generate artikel TANPA kunci API berbayar (model gratis
# opencode/*). 3 Des 2026: Qwen/DashScope mati (401) dan CLI tak ada di image →
# generate berhenti total. CLI wajib ada di image (bukan di-install manual di
# container) supaya deploy baru tidak kehilangan kemampuan generate.
# --allow-scripts dipakai bila npm versi lama tak kenal flag itu.
RUN npm i -g opencode-ai --no-audit --no-fund --allow-scripts=opencode-ai \
 || npm i -g opencode-ai --no-audit --no-fund \
 && opencode --version

# Hanya source yang dipakai runtime. JANGAN `COPY . .` — repo punya accountscf.md
# + backup WP yang tidak boleh masuk image (lihat .dockerignore).
COPY runner ./runner
COPY seo ./seo
COPY dashboard/lib ./dashboard/lib
COPY audit ./audit
# Seluruh site/ (node_modules, dist, .astro dibuang oleh .dockerignore):
# publish-git kini BUILD + DEPLOY Cloudflare Pages dari dalam container tiap
# artikel terbit — proyek valleycity direct upload (tanpa integrasi Git), jadi
# git push saja TIDAK menerbitkan halaman (insiden 16 Nov 2026: 2 artikel
# terbit tak pernah live). functions/ (booking API + middleware) ikut ter-copy —
# wrangler mengunggahnya dari cwd saat `pages deploy dist`.
COPY site ./site
# npm install, BUKAN npm ci: lock ini lolos npm 11.6 (macOS) tapi DITOLAK npm
# 11.19 linux (EUSAGE @emnapi/core@1.11.1 missing) — terverifikasi 1:1 di
# node:24-slim: npm ci gagal, npm install sukses (astro + wrangler terpasang).
# --include=dev WAJIB: image set ENV NODE_ENV=production, tanpa ini npm
# melewatkan devDependencies (wrangler) dan test .bin/wrangler gagal.
RUN cd site && npm install --no-audit --no-fund --include=dev

RUN mkdir -p /app/data \
 && chmod +x /app/runner/entrypoint.sh \
 && git config --global --add safe.directory /app \
 && test -f /app/site/node_modules/.bin/astro \
 && test -f /app/site/node_modules/.bin/wrangler \
 && test -f /app/site/src/content.config.ts

# JANGAN pakai `VOLUME ["/app/data"]` (jebakan #15: anonymous volume tiap deploy).
# Coolify mount named volume ke /app/data via local_persistent_volumes.
# Seed volume saat deploy pertama: salin seo/{state,config,queue,keywords}.json
# ke /app/data (lihat runner/README.md "State di container").

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/app/runner/entrypoint.sh"]
CMD ["node", "runner/idle.mjs"]
