# Weather grid and animation audit — 9 November 2026

## Findings

The prior Open-Meteo visual sampling interval was 2.8125 degrees (~312 km north/south), irrespective of model resolution. Samples were attached to requested coordinates rather than returned model cell centres. The old interpolation filled missing nodes using nearby water samples. Direction convention for currents was already correct (towards) and km/h-to-knot conversion was essentially correct.

Changes use actual returned cell coordinates, validate multi-location order and exact UTC time, read units from the response, sample at 0.5/0.25/0.125 degrees according to zoom (finer at zoom 10/12), and do not fill missing cells. Interpolation rejects connections crossing the loaded land mask. Open-Meteo batches are 48 locations, sequential, cached, cancellable; at most 480 locations per view. Wider views explicitly request zooming in rather than implying fine coastal detail. Provider HTTP 429 was observed during browser QA; the status surfaces this and does not substitute data.

Copernicus now uses the official STAC catalogue's timeChunked Zarr assets, read in a Web Worker with Blosc decoding. Only required chunks at the selected time and surface depth are downloaded. Current: uo/vo; Wind: eastward_wind/northward_wind; Wave: VHM0/VMDR/VTM10. Packed int16 scale factors, offsets, and fill values are applied before interpretation. At Obi, current/wind/wave require 2/2/3 chunks, not hundreds of point requests. The decoded LRU retains four chunks. Worker output is capped around 50,000 visual samples; the actual displayed spacing is disclosed. Native data are used at detail scales. The chunk proxy validates products, variable names, chunk indices, upstream host, encoding, timeout, and byte size. No credentials are required for these public assets.

Both providers use the same renderer, palette, intensity scales, opacity, particle trails, and adaptive particle count. Currents/winds use vectors; wave directions are converted from source direction to propagation direction. Wave animation is visual direction only, not physical phase/group velocity. A separate particle-pause control does not change forecast time. Forecast playback waits for the previous field to load. Closing the panel keeps the field active. Tooltips on Copernicus read sampled source cells, disclose their coordinates and valid slot, and do not use the older WMTS point cache.

## Real comparison

All values below refer to 9 November 2026, 00:00 UTC / 07:00 WIB. The requested positions are Obi (-1.604,126.988), Makassar Strait (-3,118), and Java Sea (-5,112).

| Area | Open-Meteo returned grid | Open-Meteo knots / towards | Copernicus returned grid | Copernicus knots / towards |
|---|---|---|---|---|
| Obi | -1.625,126.95836 | 0.972 / 135° | -1.583333,127.000017 | 0.504 / 123.93° |
| Makassar | -2.958336,117.95836 | 1.404 / 168° | -3,118.000017 | 0.480 / 154.47° |
| Java Sea | -4.958336,111.95836 | 0.432 / 153° | -5,112.000017 | 0.327 / 131.96° |

Open-Meteo documents SMOC total current including Eulerian, wave and tide contributions. The selected Copernicus product provides Eulerian surface velocities at ~0.494 m depth. Grid centres, product composition and forecast update/caching differ; this comparison cannot isolate the contribution of each difference. Numbers were not forced to agree. STAC/Zarr was newer than WMTS metadata during the test: Wind coverage ended 7 November 23:00 UTC / 8 November 06:00 WIB. UI coverage now comes from the same Zarr dataset as animation, avoiding mixing updates across services.

Responses and comparison values are retained in tests/fixtures/openmeteo-current-audit.json and copernicus-current-audit.json. Real compressed chunks were decoded during QA and checked for current, wind, wave height/direction/period.

## Validation and limits

72 automated tests passed, including 4 added tests for real Open-Meteo coordinate/unit/time handling, strict missing-cell/land barriers, 359°/1° vector interpolation, zero, missing wave direction, packed-int16 scale/offset/fill decoding, wave propagation and time bounds. TypeScript checks passed. Existing panning, route, fleet, voyage, import and ETA tests passed.

Chromium desktop and 390×844 viewport: current, wave and wind fields loaded; panel closing/reopening preserves the layer; mobile pan and rapid Wave/Wind/Current switching completed; particle pause is separate from time playback. Browser current used 2 chunks at ~9.3 km display spacing; broad mobile overview used 4 chunks and ~18.5 km spacing. Physical iPhone/Safari testing is not available. The coastline mask uses the existing chart data: small features below its resolution can remain unresolved; this is not a claim of navigation-grade coastal currents. Open-Meteo's provider quota prevented completing a fresh full-area field after HTTP 429; real three-point numerical responses were independently verified. No claim of equality with a Windy screenshot lacking matching product/time is made.

Sources:
- https://open-meteo.com/en/docs/marine-weather-api
- https://help.marine.copernicus.eu/en/articles/9582991-how-to-access-download-copernicus-marine-data-using-julia
- https://help.marine.copernicus.eu/en/articles/5046685-direction-conventions-of-currents-wave-and-wind-in-copernicus-marine-products
- https://stac.marine.copernicus.eu/metadata/catalog.stac.json

Vendor: numcodecs.js 0.3.2 (MIT), vendored decoder and license under public/vendor/numcodecs. The Web Worker compiles the decoder in the browser, not in the Cloudflare request runtime.
