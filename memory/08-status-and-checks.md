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
- Laporan PDF 30 hari (21 halaman, 16:9 1440×810 pt):
  `reports/2026-12-04-Laporan-Performa-SEO-Valley-Cityview-30-Hari.pdf`
  (1,37 MB). **Generator ikut disimpan di repo**: `reports/build-laporan.mjs` +
  `reports/render-laporan.mjs` → bisa di-regenerate kapan saja.
- Cara regenerate:
  ```sh
  # 1) tarik data runtime dari container
  NC=$(cat /tmp/vcv-c.txt)
  for f in state queue config runs keywords; do
    ssh ubuntu@167.114.184.98 "sudo docker exec $NC cat /app/data/$f.json" > /tmp/$f.json
  done
  # 2) salin file live llms (untuk ukuran di laporan)
  curl -s https://valleycityview.id/llms.txt -o /tmp/seo-report/llms-live.txt
  curl -s https://valleycityview.id/llms-full.txt -o /tmp/seo-report/llms-full-live.txt
  # 3) build + render (Chromium print-to-PDF, cek overflow per halaman)
  node /tmp/seo-report/build.mjs && node /tmp/seo-report/render3.mjs
  ```
- Isi 21 halaman: cover, ringkasan eksekutif, status sistem, metrik utama,
  tayang & klik harian, **klik (drill-down per halaman/query/posisi)**,
  posisi & cakupan indeks, **llms.txt & AI Search (apa itu + apa yang
  diubah)**, publikasi otomatis, **status publish & progress (tayang/draf/
  ditolak + backlog)**, peluang #1, halaman teratas, pipeline otomatis,
  **lampiran 694 keyword (6 halaman, badge T/D/M/X)**, rekomendasi, metodologi.
- **Model tidak bisa baca PDF** — setelah render, Always cek PNG per halaman
  (p*.png) + cek overflow (isi < tinggi halaman - padding bawah).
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

## 7. Pelajaran token Coolify (4 Des 2026)
- `PersonalAccessToken` butuh `tokenable_type = 'App\Models\User'` (id user
  nyata, di sini id=0 = beriklan.agency@gmail.com). Kalau diisi
  `App\Models\Team` → API balas `{"message":"Unauthenticated."}` (middleware
  ApiAbility memanggil `$request->user()` → null).
- `abilities` JSON string: `["read","write","delete","deploy","root"]`.
  `root` melompati cek ability; `coversWholeTeam` tetap harus true.
- Mint lewat `php artisan tinker --execute="require '/tmp/mint.php';"` (file
  di-copy ke container) — quoting langsung lewat ssh rusak.
- **Ecabut token setelah dipakai** (`PersonalAccessToken::find(id)->delete()`).
- Endpoint `POST /api/v1/deploy` sempat balas 500 → jalur yang lebih andal:
  deploy manual dari container (`git pull` → `npm --prefix site run build` →
  `wrangler pages deploy dist --project-name valleycity --branch main`).
  Situs live = **Cloudflare Pages** (bukan nginx di VPS).

## 8. Lever metrik SEO (audit 4 Des 2026, angka GSC 14 Nov–1 Des)
Baseline: 19 klik / 915 tayang / CTR 2,08% / pos 11,2 · 124 query (48 di
halaman 1) · 154 tayang · 100/694 keyword punya halaman.

| Lever | Bukti | Yang dikerjakan 4 Des |
|---|---|---|
| **CTR** (paling cepat) | 330 tayang di 6 halaman high-impression dengan ~0 klik | judul brand-first di beranda, FAQPage + judul intent di /simulasi-kpr/, meta cleaner |
| **Brand** | query "valley city view" pos 3 (113 tayang, 4 klik); SERP direbut ~10 URL lain | pagination noindex+canonical, `sameAs` (FB/IG/TikTok), 731 artikel → link ke beranda |
| **Indexasi** | 83 URL "Discovered - currently not indexed" (inspeksi 15 Nov); artikel di /blog/10 cuma 1 inbound link | HUB di /blog/ (158+ link), `noindex,follow` (bukan nofollow) supaya equity tetap mengalir, canonical untuk artikel kembar (BPHTB 2025→2026) |
| **Volume** | 731 draft, kuota 8/hari ramp-gate → 91 hari mengosongkan backlog | kuota SENGAJA dikunci 8 (keputusan user: 1 produk/1 alamat → artikel kembar lebih merusak). Naikkan hanya kalau index_rate ≥ 85% stabil |
| **Di luarOtomatisasi** | GBP, backlink, WhatsApp, speed | manual — lihat laporan |

Penting: 100/694 keyword punya halaman. Sisa keyword banyak yang sinonim
("for sale", "jadul", "ready stock", "take over") → 17 slug ditolak gate
duplikat (Jaccard ≥ 0,55). Itu CORRECT: jangan dipaksa terbit.

## 9. Laporan dari file Excel berisi foto (PHOTO IMPRASTRUKTUR, 4 Des 2026)
- Deliverable: `reports/2026-12-04-Laporan-Infrastruktur-Valley-Cityview.pdf`
  (13 halaman, format deck yang sama) · generator:
  `reports/build-laporan-infrastruktur.mjs` + `render-laporan-infrastruktur.mjs`.
- Cara baca .xlsx yang berisi foto: `unzip` → gambar di `xl/media/`,
  urutan gambar dari anchor `xl/drawings/drawing1.xml` (baris/kolom),
  caption dari sel teks terdekat **di kolom yang sama** (maks ±10 baris),
  judul bagian dari kolom A.
- Jebakan regex sel: sel kosong ditulis self-closing `<c .../>`; pola
  `<c[^>]*>(.*?)</c>` akan menelan sel berikutnya. Pakai
  `/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>(?:<v>(\d+)<\/v>)?<\/c>)/g`.
- .jfif harus di-copy jadi .jpg sebelum dipakai tool vision.
- VLM (minimax-plan_understand_image) berguna untuk gist (objek/kondisi)
  tapi keluarannya kadang bercampur token asing / terpotong → **caption
  tetap dari workbook asli**, VLM hanya verifikasi visual. Jangan menamai
  ulang foto dari VLM.
- Browser Playwright ada di `/Users/mac/Library/Caches/ms-playwright/...`
  (path `/Volumes/miniex/...` bisa permission denied).

## 10. Foto dari HP/screenshot: buang frame UI aplikasi (4 Des 2026)
- Foto dari xlsx bisa berupa screenshot aplikasi (TikTok/IG): rasio sangat
  tinggi (h/w ~2,2) + bar hitam atas/bawah. Deteksi objektif: render gambar
  di Chromium (Playwright) -> canvas -> rata-rata luminansi per baris;
  baris gelap kontigu di atas/bawah = bar UI.
- Crop presisi dengan `sips` (tanpa ImageMagick/ffmpeg):
  `sips --cropOffset <top> 0 -c <tinggiBaru> <lebar> file --out file`
- JANGAN pakai ambang terlalu sensitif tanpa batas: area foto yang memang
  gelap (tebing, aspal) ikut terdeteksi. Batasi maks 60px atas / 40px bawah,
  dan hanya untuk file yang memang screenshot (rasio ekstrem).
- Watermark yang menempel di foto (tanggal kamera, teks aplikasi) BUKAN bar UI
  -> tidak dipotong (itu bagian dari foto aslinya).
- `/tmp` bisa dibersihkan OS kapan saja: workspace laporan (foto, html) harus
  bisa dibangun ulang dari repo (`reports/build-*.mjs`) + file sumber.
