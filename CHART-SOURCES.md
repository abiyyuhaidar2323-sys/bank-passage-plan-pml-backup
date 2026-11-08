# PML nautical preview

This is an original nautical presentation for PML, inspired by familiar marine chart conventions. It does not include C-MAP chart content, branding, an official ENC, or certified soundings.

- Open Waters Seamap vector tiles: https://tiles.openwaters.io/seamap/{z}/{x}/{y}.pbf. Coastline, water, waterways, chart objects and names derive from OpenStreetMap. Tiles are CC BY 4.0 with Open Waters attribution; underlying OSM data are ODbL. https://openwaters.io/charts/seamap/
- GMRT GridServer: https://www.gmrt.org/services/GridServer. Model elevations are interpolated for depth zones, contours and approximate numbers. These are not chart-datum soundings and must not be used for navigation or UKC. CC BY 4.0: https://www.gmrt.org/about/terms_of_use.php
- Natural Earth populated places, marine areas and fallback land: public domain. https://www.naturalearthdata.com/about/terms-of-use/. Labels are extracted from ne_10m_populated_places_simple and ne_10m_geography_marine_polys; marine label positions are derived from the source geometry, with Indonesian names where supplied.
- Satellite remains Piksel BIG Sentinel-2 GeoMAD annual composite, 2025, 10 m; not live imagery. https://piksel.big.go.id/docs/data_products/baseline_satellite/s2_geomad_annual/

Source omissions remain omissions: no buoy colours, depths or light characteristics are manufactured to fill empty areas. Distant symbols are thinned to reduce overlap; zooming reveals more objects. A shared bounded tile cache avoids duplicate coast/object downloads. Depth grids refresh at a finer resolution when zooming in. Network failures never switch to the former relief imagery.

Decoder regression fixture: tests/fixtures/openwaters-8-208-132.pbf, Open Waters Seamap tile z8/x208/y132 downloaded 27 October 2026; the same tile/OSM attribution applies. Tests verify Karang Djamuang lighthouse position, polygon rings, malformed data and missing-source behaviour.

## Version 43 — 29 October 2026

The viewport GMRT canvas is replaced by a Leaflet GridLayer rendering Seascape vector `depare`, `contours`, and `soundings` geometries. Source: https://tiles.openwaters.io/seascape/vector.json and https://openwaters.io/charts/seascape/. Compilation CC BY 4.0; Indonesia source list includes BIG BATNAS (~180 m; attribution, no resale), global GEBCO 2026 (~450 m). Exact contributing dataset, survey date and resolution are not supplied per feature; no claim of a current survey or chart datum. Native tile zoom up to 15 does not imply finer source resolution. The rendering is restricted to an Indonesia bounding box. No C-MAP data/assets used.

A real South Kalimantan tile z10/x837/y522 is retained as a decoder regression fixture under the same attribution. Sounding values are positive depths; contour depth_m is signed elevation. Drying-area drval1 is handled independently. Labels are thinned within tiles and remain geographically anchored. Tile caches are bounded to 100, obsolete depth requests cancelled on unload, requests time out, and missing tiles stay missing without switching providers. Coast and OSM aids still use Open Waters Seamap (native zoom 12); data gaps are not filled with invented objects. Licensed chart integration can replace PMLChartProvider and its adapter when a contract and API/schema are available; current adapter is not a C-MAP integration.

Open-source model bathymetry cannot reproduce the detailed surveyed Barito channel, maintained buoy inventory, dredged depths, charted obstructions, or authoritative fairways in the user's C-MAP examples. These require licensed/current hydrographic chart data and web display rights. App subscriptions alone are not evidence of those rights.

## Version 44 — chart objects and source audit, 29 October 2026

The OSM vector layer now supplies clickable geographic lines and areas (including fairway, recommended/navigation track, TSS, restrictions, anchorage, offshore infrastructure and harbour structures **only where those feature classes exist**). Polygon exteriors/holes remain separate; artificial tile clipping edges are not drawn as chart boundaries. No automatic buoy connections or waypoint buffers are generated. Independently persisted toggles separate aids, anchorage, areas and aid labels; source references are never generated from sequence or colour.

Snapshot audit is reproducible with `node scripts/chart-coverage.mjs`. Its output `public/chart-coverage.json` records bounds, zoom, fetch time, failed tiles and feature classes. Counts include the complete covering tiles, are deduplicated by source feature ID, and are NOT an official inventory or a claim about all of Indonesia:

| Area checked | Tiles z12 | Available in snapshot | Not found in this snapshot |
| --- | --- | --- | --- |
| Taboneo–Barito–Banjarmasin, 114.30–114.70 E / 3.90–3.25 S | 54, zero failures | Harbour points, shoreline structures, restricted polygons, landmarks | Buoys, beacons/lighthouses, buoy references, anchorage polygons, authoritative fairway/track |
| Gresik/APBS approaches, 112.55–112.85 E / 7.20–6.85 S | 20, zero failures | 2 major lights, 6 minor lights, 4 beacons, 2 submarine cables, platform, restrictions, harbour/shoreline features | Buoys and buoy references, anchorage polygons, authoritative fairway/track |

Open Waters provides CC BY 4.0 tile display permission with attribution and underlying OSM ODbL requirements: https://openwaters.io/charts/seamap/. It explicitly warns data are crowd-sourced, unreviewed, potentially missing/outdated/wrong. Tile geometry uses Web Mercator, decoded to WGS84 geographic coordinates; per-feature survey datum, coordinate accuracy, survey date and update date are not guaranteed. The pipeline may normalize attributes; no claim that these are C-MAP attributes or authority-verified source records. Fetch/build time is NOT survey/update time.

Official-source leads (not imported as verified geometry):
- Pushidrosal PLI/ENC ordering and catalogue: https://www.pushidrosal.id/layanan/pli . Request current Barito and Surabaya/Gresik ENC coverage, update service, and explicit website display/redistribution rights. Public base/update download availability alone does not demonstrate web redistribution permission.
- KP 455/2016 APBS alur/routing/anchorage listing: https://hubud.kemenhub.go.id/regulasi/cari/2261 . Listing labels it berlaku. This audit has not verified annex geometry, datum, subsequent amendments, or permission to redistribute a derived online dataset; no coordinates were guessed from the listing.
- Barito concession operator lead: https://hubla.dephub.go.id/home/post/read/12656/perjanjian-konsesi-pengelolaan-alur-pelayaran-ambang-sungai-barito-ditandatangani . Request updated channel geometry, harbour anchorage limits and SBNP inventory through KSOP Banjarmasin/Ambapers, with datum, revision and display permission. For APBS request equivalent data through local KSOP/Disnav/channel operator. No requests have been sent on the user's behalf.
- C-MAP: obtain an integration contract/API with Indonesia web rendering and caching rights before adding a chart adapter. No C-MAP tiles, datasets or proprietary symbols were extracted. A consumer app subscription is not being treated as integration permission.

Internal GeoJSON: import is browser-local, replaces only the previous internal chart overlay and does not write Bank Route, Sheets or access settings. Each feature requires type, source, source_date, permission, verification and WGS84 datum; bounds are limited to the Indonesian region. It accepts points, lines and polygons, requires closed polygon rings, rejects malformed geometry, invalid dates, >2,000 objects, >100,000 vertices or >3 MB files. A provenance declaration is supplied by the importer, not independently certified. Internal features have a distinct style and popup label. No populated synthetic examples are shipped.

Performance: viewport requests capped at 36 tiles/3 workers, obsolete object requests abort on movement, shared requests remain alive only while another consumer needs them, cache bounded to 100 entries, 18s timeout; at most 400 line/area objects and 600 candidate symbols rendered per view. Source gaps retain the selected basemap and show incomplete coverage. Actual mobile hardware performance is not inferred from desktop tests.

Validation: 25 Node tests passed (coordinate parsing, GPX-related route functions, route persistence, Sheets bridge mocks, weather fields/drag, MVT decoding, GeoJSON validation, tile cancellation). TypeScript check passed. Browser QA used desktop and a 390 px iframe viewport; these are not tests on physical iOS/Android hardware. Route selection, detail zoom, repeated zoom, drag, layer toggles and source popup were exercised. Found and fixed source popups closing when their marker layer refreshed after auto-pan; popups are now independent and constrained to the available map height. No production Sheets writes or role changes were made. Preview read-sync worked; Google-hosted write bridge is not end-to-end verified here.

## Satelit Alur Barito — user supplied, 8 November 2026

- Input: `ALUR BANJAR BARITO.mbtiles`, 257,466,368 bytes, supplied by owner via Google Drive. Source SHA256 `bdbff443868e2224a204413bf9ad3edd0c70a658c6dbd04060efd9cd441d1423`.
- Metadata: name `BANJAR MASIN BARUTO`, description `Created by SAS.Planet`, JPG, TMS, zoom10–18; west114.2578125 south−3.86425462 east115.3125 north−0.35156029. Empty source attribution; imagery/survey date and original provider unknown.
- 16,651 original JPEG payloads extracted unchanged once using `scripts/extract-barito.py`; filename y = 2^z−1−TMS_y. Publish under `public/barito-v1/` as static assets; no original SQLite download or per-request database parsing. Assets total244,336,549bytes, manifest252,566bytes. Versioned cache immutable1year. Missing tiles skipped using manifest; vector base remains below imagery.
- Visual samples show satellite imagery with chart symbols/depth labels baked into the raster. These are pixels, not queryable objects or verified depth observations. Do not attribute them to BMKG, BIG, Pushidrosal, OpenStreetMap or another provider without evidence. The existing community map overlays retain their own attribution.
- UI: same layer selector, status/legend `Citra offline Barito · tanggal citra belum diketahui`. Pane260 below vectors400, seamarks450, markers600, tooltip650, popup700. Original chart is not updated by this deployment.
- Test: all output bytes/count checked against extraction digest; sourceTMS→XYZ correspondence; missing tiles; late async switches; desktop/fullscreen coordinate search and loaded images around Banjarmasin and estuary. Visual matching is not a geodetic survey or chart accuracy certification.

- Mobile QA:390px iframe, normal/fullscreen switching and tile loads; existing coordinate search opens a marker/popup above imagery at −3.30,114.59. All16,651 output tiles independently compared byte-for-byte with original SQLite payloads using flipped TMS row. Background Sheets refresh preserves Barito viewport for the same route. Physical iPhone and survey-level positional accuracy are not verified.
- Hosting package optimization: existing photo OCR uses OEM1(LSTM). Keep both SIMD and non-SIMD embedded-WASM JavaScript engines; remove duplicate standalone WASM payloads and unused legacy engine bundles. Both retained engines recognized `BARITO 12345` in browser QA. This keeps original Barito imagery unchanged while fitting the hosting artifact limit.


### Final delivery: range-readable packs (barito-v2)
The deployment limit also counts archive framing for thousands of individual files.
Final output keeps every original JPEG byte in 30 immutable packs of <=8MiB,
with an XYZ index [pack,offset,length]. The browser requests only that tile byte
range and checks Content-Range/length before rendering. Hosts returning200 instead
of206 use a bounded <=8MiB pack fallback; retain at most two full packs in memory,
with four concurrent reads maximum. Tile unload aborts requests and revokes object
URLs. No server handler reads SQLite or the full chart. Earlier references to
individual published JPG files describe the initial extraction, not final delivery.
All16,651 packed payloads compared byte-for-byte against the original SQLite file.
