# ETA Pandu Cuaca — pandu-v1

Entry: Kapal PML → Voyage (active assignment) → ETA Pandu Cuaca. Visitors may calculate a scenario; authorized Fleet accounts may save condition/draft in the shared voyage payload. New action `weather` uses existing conditional revision/event persistence. No schema migration. No actual-speed learning, engine inputs or cargo-height inputs.

## Fixed profile and model

Length 93 m, beam 27.43 m, depth 6.10 m; raked bow. Loaded KPI 3.4 kn; ballast 4.4 kn. Default drafts 4.5 / 0.8 m, editable 0.1–6 m.

Box approximation: wetted S=LB+2(L+B)T; frontal air area B(D-T); lateral air area L(D-T).

KR2010 towing-resistance form in tonne-force: Rwater=(0.000136 F1 S + 0.014 C F2 BT) V². F1=0.8 per reference. F2=0.2 is a provisional design assumption for raked bow; exact rake geometry is not known. C=1 is our calm-reference adaptation of the cited rough-sea C=1.2. Neither adaptation is a validated PML coefficient. Wind coefficient 0.0000195 Cs CH with Cs=CH=1; signed relative wind components used with frontal/lateral air areas.

Reference virtual pull F0=(Kwater+Kair A_front)V_KPI², including vessel-induced air resistance at zero true wind. Available reference pull is constant separately per condition, and is not actual tug bollard pull. Resolve longitudinal and lateral loads via a resultant-force budget. A longitudinal wave component is added; no hull leeway/yaw response or tug/towline hydrodynamics.

Wave screening: F0_wave=(rho*g/8)*R²*B*Hs², rho=1025 kg/m³, R=0.67 (raked bow), g=9.81 m/s². This DNV expression is a zero-towing-speed approximation applied here as a screening load while underway. Multiply by max(0,cos encounter)² + 0.25 sin² encounter. The directional multiplier is our design assumption, not a DNV coefficient. Following waves do not receive an artificial propulsion bonus. Period is displayed, but not used in v1 speed; there is no claim that dynamic wave response is represented.

For each candidate STW, current components determine course-maintaining crab and along-route SOG=sqrt(STW²-current_cross²)+current_along. True wind is converted to a relative vector using SOG and crab heading. First ascending force-budget crossing is solved by bounded numerical search (0–20 kn) and bisection. Nonpositive SOG/no solution produces a blocked segment, not an arbitrary minimum speed.

## Route/time/weather

Use latest valid fleet reports locally to evaluate next segment. Reject stale, ambiguous, reverse-course or off-track/rejoin-unconfirmed voyages. Start at timestamp/location of last report; do not silently extrapolate it to now. Zero speed explicitly says the scenario assumes resumed movement.

Remaining snapshot waypoints plus report position are split into rhumb segments ≤5 NM, max 500 segments. Iterative midpoint-time integration per segment, max 12 damped updates and 1-second duration tolerance. Unconverged segment stops calculation. UTC arithmetic; WIB display once. No waiting-time model or routing around hazards.

`/api/weather-voyage` requests two Open-Meteo products, batches up to 8 exact points, forecast_days=7, timezone=GMT, Unix time. Wind requested in kn; current converted from returned unit exactly once. Current direction TO, wind/wave direction FROM. Interpolate hourly values and wrap angular interpolation through north. Missing mandatory values, invalid units and time outside returned horizon stop with partial coverage and no final ETA. Period may be null. No zero fallback for mandatory fields. Responses cache 5 minutes; browser bounded memory cache 512 points, 5-minute freshness. User cancellation or changing parameter/vessel/panel aborts or discards old results. The API request timeout is 25 seconds; backend requests may finish after browser abort.

Current implementation explicitly uses Open-Meteo independently of the displayed map weather source, identified in results. Copernicus/BMKG ETA adapters are not implemented.

## Sources and applicability

- Korean Register, Rules for the Towing Survey of Barges and Tugboats (2010), Ch3/103: https://eclass.krs.co.kr/KRRules/KRRules2011/data/DATA_OTHER/ENGLISH/rb12e000.pdf
- DNV-RP-H103 section 7.2.6, historical copy: https://armcol.org/wp-content/uploads/2024/08/3219.-DNV-Modelling-ans-Analysis-of-Marine-Operations.pdf
- Orcina relative wind/current load theory: https://www.orcina.com/webhelp/OrcaFlex/Content/html/Vesseltheory,Currentandwindloads.htm
- Open-Meteo marine units/directions/horizon: https://open-meteo.com/en/docs/marine-weather-api

This is an experimental scenario ETA anchored to a company KPI, not validation against observed PML voyages, an approved towage calculation, or a navigational safety assessment. Cargo windage, current shear with draught, tug/towline resistance, shallow/confined water, steering dynamics, machinery, discretionary speed reduction, waiting and dynamic period response are outside v1.

## Verification

- Full suite: 45 tests pass, including 8 weather tests for API bounds/failures, geometry, KPI recovery, vector currents, loaded/ballast response, angle wrap, zero/missing, unit conversion, forecast horizon, cumulative ETA, cancellation, and real-response integration. Shared DB suite also verifies saved weather profile, invalid draft rejection and existing revision/auth behavior.
- A real Open-Meteo forecast fixture at 5°S,112°E captured 7 November 2026 is included. Example short eastbound 0.05° leg at 12:00 UTC: loaded KPI ETA 12:52:44 UTC; modeled ETA 12:50:56 UTC; effective speed ~3.521 kn. This is a model calculation with real forecast, not a real observed voyage result.
- Browser QA: production UI module in local fixture with explicitly simulated position, real captured forecasts. Loaded and ballast calculations, invalidating results on condition change, and readable tables at 390px iframe viewport verified. Desktop fixture also verified. No physical iPhone/native-fullscreen test. No live CLS voyage created.
- Direct provider requests succeeded; end-to-end preview proxy request from executor could not connect to the managed preview's localhost. Proxy contract tested with real provider fixtures and mocked fetch. Production proxy response remains to be observed.
- Temporary QA assets removed from public before build; fixture harness retained in tests/fixtures for local reproduction only.

## Perbaikan 8 November 2026 — pandu-v2-hourly

Log produksi mengonfirmasi `/api/weather-voyage` mengembalikan 502 sebelum
segmen pertama; pesan lama menyamakan kegagalan transport dengan kekurangan
horizon prakiraan. Request produk yang sama langsung ke Open-Meteo berhasil.
Jalur utama kini sama dengan overlay peta: browser meminta produk publik langsung,
server menjadi cadangan. Server memakai redirect manual, retry terbatas untuk
5xx/network/timeout, dan kode kegagalan terstruktur. Penyebab transport server
secara lebih spesifik belum terverifikasi; jangan menyebut API cuaca tidak punya data.

Dua produk diminta hourly, 7 hari prakiraan dan 1 hari sebelumnya untuk laporan
terakhir di sekitar pergantian tanggal. Metadata satuan dipertahankan. Cache lokasi
5 menit dan pembatalan tetap berlaku. Tidak ada identitas kapal/kredensial CLS
pada permintaan Open-Meteo.

Integrasi membagi rute rhumb menjadi segmen maksimal 2 NM dan langkah waktu
maksimal satu jam dari timestamp posisi. Durasi langkah diiterasi dengan cuaca
midpoint temporal; jika melintasi waypoint, langkah dipecah mengikuti belokan.
Cakupan data dicek sampai ujung langkah. Timeline berisi posisi awal, setiap jam
berikutnya, dan posisi tiba; setiap baris mempunyai posisi proyeksi, SOG, sisa NM,
angin/arus/gelombang pada jam itu, serta koordinat titik prakiraan. Prakiraan spasial
memakai titik tengah segmen (hingga 1 NM sepanjang rute dari posisi proyeksi),
bukan mengklaim grid model beresolusi lebih tinggi.

Validasi: browser mendapatkan 192 slot pada dua koordinat sekitar Sulawesi;
UI lebar 390px menyelesaikan skenario 6 NM Laut Jawa menggunakan request langsung
nyata, posisi simulasi. Simulasi 130,5 NM menguji deret per jam dengan fixture
prakiraan nyata di satu lokasi (bukan validasi cuaca spasial sepanjang rute).
Tes memeriksa belokan, waktu tidak melompat, tiba akhir, perubahan cuaca,
cakupan endpoint, pembatalan, fallback transport dan kegagalan kedua jalur.
Belum diverifikasi pada perangkat iPhone fisik atau seluruh voyage produksi.
Model laju tetap eksperimental, belum tervalidasi terhadap pelayaran aktual PML.

## Rincian beban bersama dan arus — 8 November 2026

Struktur perhitungan yang disepakati sudah ada dalam pandu-v2-hourly: resultan
beban air + angin memanjang + gelombang dan angin samping diseimbangkan terhadap
gaya acuan, dengan arus sepanjang/silang lintasan. Perubahan ini menambahkan
penjelasan hasil tanpa mengubah koefisien fisik atau mengganti model gelombang.
Periode gelombang tetap ditampilkan tetapi belum mengubah laju.

Setiap jam membawa course segmen. `speedBreakdown` mengembalikan KPI, STW hasil
solver bersama, koreksi arus samping sqrt(STW²-cross²)-STW, arus sepanjang lintasan,
SOG, dan perubahan dalam knot/persen. Jumlah ketiga delta tepat sama dengan
SOG-KPI. STW juga terpengaruh tidak langsung oleh arus melalui angin relatif;
label UI menjelaskan keterkaitan ini. Jangan mengklaim delta STW hanya akibat
angin/gelombang yang sepenuhnya independen dari arus.

Skenario pembanding wind-only, wave-only, dan joint-no-current dihitung dengan
solver yang sama pada profil/jam/course yang sama. Hasil bukan pembagian bobot
atau kontribusi kausal aditif, tidak dijumlah/dikalikan untuk menghitung ETA.
Skenario yang tidak mempunyai solusi menampilkan Tidak tersedia. UI rincian
collapsed per jam serta di posisi awal, dengan anggaran gaya model opsional.

Tes: rekonstruksi SOG, loaded/ballast, arus empat arah, resultan gaya, kasus nol,
progres tidak mungkin, course pada timeline, serta regresi seluruh pengujian.
Tidak mengklaim tambahan akurasi terhadap pelayaran aktual.

## Simulasi Passage Plan — 8 November 2026

Tombol ETA Pandu Cuaca di pengaturan keberangkatan serta Alat peta membuka
simulasi publik tanpa CLS/voyage/login. Snapshot menyalin waypoint yang tampil
termasuk draft; perubahan rute atau parameter membatalkan dan menandai hasil lama.
Mode ini tidak menulis bank rute, voyage, maupun progres. Muat ulang rute aktif
mengambil snapshot baru. Modeless, dapat diminimalkan/ditutup di dalam mapwrap.

Kedua mode memakai createForecastSampler bersama (cache 5 menit, batch 8 lokasi,
AbortSignal) dan integrate/segmentSpeed yang sama. Koefisien tidak berubah. Batas
pemecahan rute dinaikkan dari 500 ke 2000 segmen supaya rute panjang bank dapat
memulai perhitungan; cakupan prakiraan tetap membatasi hasil akhir secara ketat.

Pemeriksaan waktu menginterpolasi posisi dalam langkah integrasi rhumb, termasuk
belokan, bukan memilih WP terdekat. Speed cuaca sesaat ditampilkan terpisah dari
rata-rata langkah. Sebelum berangkat/selepas tiba tidak mengarang cuaca. Marker
ungu SIMULASI tidak berkaitan dengan kapal aktual dan dibersihkan saat close.

QA browser anonim, API nyata Open-Meteo: R27 Sagea–Weda 13,2 NM, loaded 4,5 m,
berangkat 8 Nov 2026 21:58 WIB: KPI 9 Nov 01:50, cuaca 01:51; arah terbalik
ballast 0,8 m: KPI/cuaca 00:57. Angka ini contoh prakiraan saat pengujian, bukan
validasi akurasi pelayaran. WP awal TG.ULI, berangkat 15 Nov 05:30 menghasilkan
parsial 1,8/12,0 NM, ETA akhir tidak tersedia karena horizon 06:00 WIB. Inspector
23:30 mengarah ke TG.ULI mengikuti posisi rute; sebelum berangkat, setelah tiba,
dan setelah batas parsial menampilkan status berbeda. Input tahun 2020 ditolak
dengan cakupan respons yang sebenarnya. Perubahan rute R27 ke R23 menginvalidasi.

Viewport desktop dan iframe 390×844: panel tidak melebar horizontal, scroll,
minimize/expand/close, marker, serta layar penuh diperiksa. Marker hilang sesudah
event close. iPhone/Safari fisik belum diuji. Draft snapshot dan kesetaraan voyage
diuji unit tanpa mengubah voyage produksi. Belum menguji seluruh rute armada
dengan prakiraan langsung; data kosong dan nol, abort, WIB, belokan/dateline,
horizon, dan kesetaraan integrator dicakup pengujian otomatis. Historis terpisah
belum didukung: hanya slot lampau yang benar-benar tersedia dalam respons model.
