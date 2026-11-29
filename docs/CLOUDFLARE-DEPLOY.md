# Deploy ke Cloudflare Workers (Gratis)

Repo ini sudah siap di-deploy ke **Cloudflare Workers** secara otomatis melalui GitHub Actions ([`.github/workflows/deploy-cloudflare.yml`](../.github/workflows/deploy-cloudflare.yml)) menggunakan [`scripts/deploy-cloudflare.mjs`](../scripts/deploy-cloudflare.mjs).

Script deploy akan otomatis:
1. Build aplikasi (`vinext build`).
2. Mencari / membuat database **Cloudflare D1** (`bank-passage-plan-pml-db`).
3. Menjalankan seluruh migrasi SQL di folder `drizzle/` secara aman (idempotent).
4. Mengecek **Cloudflare R2** — jika R2 aktif di akun Cloudflare, otomatis membuat & menghubungkan bucket `bank-passage-plan-pml-bucket`; jika R2 belum diaktifkan (akun gratis tanpa kartu kredit), deploy tetap sukses tanpa error.
5. Deploy Worker `bank-passage-plan-pml` beserta 21 API routes, static assets, dan Cron Triggers (`--keep-vars` agar secret yang diset di Dashboard Cloudflare tidak terhapus).

## Langkah Deploy (Cukup Lewat Browser / HP)

### 1. Ambil Account ID & API Token di Cloudflare
1. Buka [dash.cloudflare.com](https://dash.cloudflare.com) (daftar gratis jika belum punya).
2. Di menu kiri pilih **Workers & Pages** → salin **Account ID** (ada di panel kanan / bagian bawah).
3. Buka [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens) → klik **Create Token** → pilih **Create Custom Token** dengan izin:
   - **Account → Workers Scripts → Edit**
   - **Account → D1 → Edit**
   - **Account → Account Settings → Read**
   - *(Opsional, jika R2 aktif)* **Account → Workers R2 Storage → Edit**
4. Klik **Continue to summary** → **Create Token** → salin tokennya.

### 2. Masukkan Secrets ke GitHub
1. Buka repo GitHub ini → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
2. Tambahkan 2 secret:
   - `CLOUDFLARE_API_TOKEN` = token dari langkah 1
   - `CLOUDFLARE_ACCOUNT_ID` = Account ID dari langkah 1

### 3. Jalankan Deploy
1. Buka tab **Actions** di repo GitHub ini → pilih workflow **Deploy to Cloudflare Workers** → klik **Run workflow**.
2. Setelah selesai (±1–2 menit), link publik live (`https://bank-passage-plan-pml.<subdomain>.workers.dev`) akan langsung muncul di bagian **Summary** workflow!
3. Selanjutnya, setiap ada push ke branch `main`, web akan otomatis ter-update.

## Opsional: Secret Eksternal & Custom Domain
Jika ingin mengaktifkan data live CLS VMS, AISStream, atau menyamakan origin cron cache, tambahkan Environment Variables / Secrets langsung di **Cloudflare Dashboard → Workers & Pages → `bank-passage-plan-pml` → Settings → Variables and Secrets**:
- `SITE_ORIGIN` (contoh: `https://bank-passage-plan-pml.<subdomain>.workers.dev`)
- `CLS_VMS_USER`, `CLS_VMS_PASSWORD`, `CLS_VMS_VESSELS`
- `AISSTREAM_API_KEY`
- `PML_FLEET_USERS`, `PML_VOYAGE_ADMIN_EMAIL`, `PML_FLEET_MAPPING`, `PML_FLEET_MAX_HOURS`, `PML_FLEET_BATCH_SIZE`
