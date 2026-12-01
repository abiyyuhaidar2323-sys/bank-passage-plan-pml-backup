# Backup produksi Bank Passage Plan PML

Snapshot 1 Desember 2026 sekitar 10.22 WIB. Source website produksi v236 berasal dari commit Sites `9ad3eb866924f37a53d6a437dc679ae9a206baff`.

| Isi | Jumlah |
| --- | ---: |
| Rute Bank Bersama aktif | 62 |
| Rute Bank Bersama diarsipkan | 8 |
| Waypoint dalam snapshot | 979 |
| Lokasi aktif | 160 |
| Lokasi dengan poligon zona | 159 |
| Lampiran foto yang dirujuk rute | 5 |

`routes-api.json` dan `zones-api.json` adalah respons endpoint produksi. Rute memuat nomor revisi dan waktu pembaruan. Lokasi memuat pin dan poligon sesuai data yang tersedia. Foto disimpan dengan nama object key asli. Snapshot ini mencakup keadaan rute dan zona yang dikembalikan API. Riwayat versi rute, zona yang sudah dihapus, penugasan voyage, data AIS, dan kredensial runtime memerlukan ekspor atau konfigurasi tersendiri.

## Pulihkan ke Cloudflare D1 dan R2 milik tim IT

1. Gunakan checkout `main` untuk source produksi. Buat lingkungan staging dengan Worker, D1, dan R2 milik tim IT. Gunakan konfigurasi Wrangler staging dengan binding `DB` ke D1, binding `BUCKET` ke R2, dan direktori migrasi `drizzle`.
2. Jalankan migrasi aplikasi sebelum impor. Script impor menambahkan rute yang belum ada dan memperbarui rute yang lebih lama. Lokasi aktif dengan ID yang sama akan diisi dengan data dari snapshot. Gunakan database staging yang baru dimigrasi untuk menguji pemulihan.
3. Jalankan perintah berikut dari root repo. Ganti nama database, bucket, dan path konfigurasi dengan nilai staging.

```sh
npx wrangler d1 migrations apply NAMA_D1_STAGING --remote --config PATH_WRANGLER_STAGING
python3 data/production/2026-12-01/restore-sql.py > /tmp/pml-restore.sql
npx wrangler d1 execute NAMA_D1_STAGING --remote --config PATH_WRANGLER_STAGING --file /tmp/pml-restore.sql
for file in data/production/2026-12-01/photos/*; do
  case "$file" in
    *.jpg) type=image/jpeg ;;
    *.png) type=image/png ;;
    *.webp) type=image/webp ;;
    *) continue ;;
  esac
  npx wrangler r2 object put "NAMA_BUCKET_STAGING/$(basename "$file")" --remote --content-type "$type" --file "$file" || break
done
```

4. Cek `/api/shared-routes` dan `/api/location-zones` dari Worker staging. Cocokkan jumlah rute, waypoint, dan lokasi dengan tabel di atas. Pada peta, buka sebuah zona dan foto rute. Pasang kredensial provider seperti CLS atau AISStream melalui konfigurasi secret Worker milik tim IT.
