# 08 — Status & Cara Cek Otomasi (3 Des 2026)

> Untuk agent berikutnya: **semuanya jalan di background**. Tugasmu bukan
> menjalankan ulang, tapi **memeriksa** apakah masih hidup. Basis "normal" ada
> di bawah — kalau angkanya beda jauh, ada yang rusak.

## 1. Yang jalan di background sekarang

| Job | Tempat | Cara cek | Status saat ditulis (3 Des 2026, ~15:40 WIB) |
|---|---|---|---|
| **Generate artikel (Lokal/Mac)** | background di laptop | `pgrep -f generate-parallel` + `tail -f /tmp/vcv-gen.log` | JALAN · 3 worker · 214 target · ±22 artikel/jam |
| Publish artikel | container Coolify (app `xkyc6wt6lh5avl5tvtghortw`) | dashboard `/runs` atau `runs.json` | JALAN · 8 artikel/hari (08–16 WIB) |
| IndexNow + sitemap ping | container, tiap publish | `state.indexnow.last` + `state.gsc.lastRun` | JALAN · 154 URL |
| Daily report email | container, 06:00 WIB | `state.reports` | JALAN · 36 laporan · 0 gagal |
| Watchdog | container, tiap 30 mnt | `runs.json` kind `watchdog` | JALAN · "0 alert" |

## 2. Cek cepat (5 perintah, read-only)
```sh
# 1) generate lokal masih hidup?
pgrep -fl "generate-parallel" || echo "MATI — restart: cd repo && SEO_BACKLOG_MAX=700 nohup node seo/generate-parallel.mjs --workers=3 --limit=215 --commit-every=5 > /tmp/vcv-gen.log 2>&1 &"
tail -3 /tmp/vcv-gen.log

# 2) container & 5 task Coolify
NC=$(ssh ubuntu@167.114.184.98 "sudo docker ps --format '{{.Names}}' | grep '^xkyc6wt6lh5avl5tvtghortw-' | head -1")
ssh ubuntu@167.114.184.98 "sudo docker exec $NC node -e \"const r=require('/app/data/runs.json').runs.slice(0,5);r.forEach(x=>console.log(x.at,x.kind,x.steps?.[0]?.note||''))\""

# 3) draft lokal vs antrean
cd /Volumes/miniex/Users/maabook/web-project/valleycityview.id
ls site/src/collections/blog/*.md | wc -l
node -e "const q=require('./seo/queue.json').items;const c={};q.forEach(i=>c[i.status]=(c[i.status]||0)+1);console.log(c)"

# 4) live site
curl -s -o /dev/null -w '%{http_code}\n' https://valleycityview.id/sitemap-index.xml
curl -s https://valleycityview.id/llms.txt | grep -c '^### '   # = 5 klaster
curl -s https://valleycityview.id/blog/perumahan-dekat-tol-baros/ | grep -c FAQPage  # = 1

# 5) dashboard login (email allow-list wajib)
#    beriklan.agency@gmail.com / admin / UdSmRCGVXr5drdmHj0o7oA2O
```

## 3. Angka "NORMAL" (baseline 3 Des 2026)
- Artikel tayang **154** · draft **377** · pending **217** (queue total 748)
- Artikel terbit 30 hari terakhir: **100** · 4/hari → 8/hari (ramp 30 Nov: index_rate 87,5%)
- GSC 30 hari: **19 klik**, **915 tayang**, CTR **2,1%**, posisi **11,2**; data harian 18 hari (14 Nov–1 Des)
- Indeks: **68 indexed** / 26 not indexed / 52 unknown (146 URL diperiksa)
- **124 query** tercatat · **8** di posisi 4–20 (peluang #1)
- IndexNow submitted **154** · sitemap GSC terdaftar, error 0 · laporan email **36**, 0 gagal
- Task Coolify (app id 4): 5 task `enabled`, **0 consecutive_failures**

## 4. False alarm yang WAKTU-NYA normal
- **Data GSC selalu 2–3 hari tertinggal** → "0 klik hari ini" itu lag, bukan rusak.
- `SEO_BACKLOG_MAX` (default **16**!) mengunci generate — di lokal WAJIB
  `SEO_BACKLOG_MAX=700`, di container nilainya 768.
- GSC "URL is unknown to Google" untuk artikel baru = normal (Google belum crawl).
- **Jangan**\u2014 generate selalu jalan di background: `runs.json` entri terbaru ada di index **0**: `runs.json` entry = array, entri
  terbaru di index **0** (disisip di depan), bukan `runs[runs.length-1]`.
- `seo/queue.json` **tidak boleh di-commit dari laptop** → rebase bentrok dengan
  publish container pernah menulis conflict marker (`<<<<<<<`) ke JSON itu →
  semua worker berikutnya mati instan (JSON parse error). Orkestrator sekarang
  commit HANYA `site/src/collections/blog`.

## 5. Artefak laporan
- Laporan PDF 30 hari (12 halaman, 16:9 1440×810 pt): `reports/` di repo
  (untracked). Generator: `/tmp/seo-report/build.mjs` + `render.mjs`
  (Chromium print-to-PDF). Sumber data: dump `state.json`/`queue.json`/`config.json`
  dari container.
- Format acuan: PDF "Marketing Report - Valley Cityview - Meta Ads (5 Nov – 3 Des 2026)"
  (file ada di root repo, untracked) — deck Canva: cover + KPI + tabel + chart +
  temuan + rekomendasi + metodologi.

## 6. Kalau ada yang rusak — urutan periksa
1. `pgrep generate-parallel` & `/tmp/vcv-gen.log` → generate lokal mati?
2. `runs.json` head → tick/watchdog jalan? (exit != 0?)
3. `state.indexnow.last` & `state.gsc.lastRun` → ping & inspeksi jalan?
4. `curl` sitemap/llms/blog → situs live?
5. Env Coolify: `POST /applications/{uuid}/envs` = **selalu bikin duplikat** → hapus
   via `DELETE .../envs/{env_uuid}`; body **tanpa** `type`/`is_build_time`.
6. Deploy Coolify = `POST /api/v1/deploy` body `{"uuid":"xkyc6wt6lh5avl5tvtghortw"}`
   → poll `GET /api/v1/deployments/{uuid}` (`status`: in_progress→finished).
   **Deploy mematikan proses background di container** (generate lokal aman —
   ia di laptop).
