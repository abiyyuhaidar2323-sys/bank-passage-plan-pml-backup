# Copernicus correction — 9 November 2026

The published v81 overlay queried a 5.625-degree lattice (~625 km north/south), interpolated vectors across it, and discarded the native WMTS layer. This suppressed local patterns. Wind was disabled. All products were rounded to six-hour slots.

Changes: native solidAndVector WMTS tiles for current and wind; native wave height tiles; direct grid-point readouts; explicit current surface depth 0.494 m; m/s to knots; component IDs for east/north velocity and wind-from versus current-to direction; per-product metadata time steps; unavailable-time messages and explicit latest-available button; hourly WIB input; zero distinct from missing. Native arrows are fixed, not particle animation; play advances model slots. Open-Meteo animation remains separate. No global resampling of the sparse point API is used for rendering.

Actual upstream checks at -1.604,126.988:
- Current at 2026-11-09 00:00 UTC (07:00 WIB): grid -1.583333,127.000017; u=0.18225986, v=-0.18305838 m/s; 0.50213 knots toward 135.125 degrees.
- Wind latest available 2026-11-06 23:00 UTC (7 Nov 06:00 WIB): grid -1.5625,126.9375; east=-2.8900001, north=0.6800000 m/s; 5.77112 knots from 103.2405 degrees.
- Actual JSON responses and native legend palettes retained in tests/fixtures/copernicus.json.
- Wind is near-real-time analysis, not a forward forecast. Metadata end must not be treated as current time.

Validation: baseline 63 tests passed; five new Copernicus tests passed using real responses (units, direction, zero/null, component order, time steps, coverage, palette). TypeScript and JavaScript syntax checks passed. Browser QA: desktop current and Wind rendering, 24/24 desktop Wind tiles, 390×844 mobile fullscreen 10/10 Wind tiles, close panel preserves layer; performed in Chromium; physical iPhone Safari not tested. Windy screenshot lacks selected time/product, so exact equality against Windy is not verified. Ocean currents and tidal-current products must not be compared as equivalent. This patch changes weather visualization and readouts, not the ETA model.

References:
- https://help.marine.copernicus.eu/en/articles/6478168-how-to-use-the-copernicus-marine-web-map-tile-service-wmts
- https://data.marine.copernicus.eu/product/WIND_GLO_PHY_L4_NRT_012_004/services
