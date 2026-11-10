# Weather coverage repair — 10 November 2026 WIB

Changes: enclosing-cell coastal weights are renormalized using connected valid corners only (minimum support 0.25). Open-Meteo sea-cell snapping may produce sparse latitude rows; interpolation now searches bracketing rows with local longitude support instead of deleting a full horizontal band. Returned model coordinates are retained and duplicates removed. No arbitrary nearest-sea fill. Copernicus uses native grid stride 1, bounded 24-chunk concurrency-2 downloads and decoded LRU 12 chunks / 64 MB. Particles are time-based with 8-pixel render lookup, 180–1000 mobile / 2200 desktop adaptive limits and 40-point trails. The render lookup is NOT data resolution.

| Product | Source/grid and effective sampling | Maximum interpolation cell |
| --- | --- | --- |
| Copernicus Eulerian current, surface about 0.494 m | 0.08333 degrees, about 9.3 km, native stride 1, 6-hour slots | enclosing native cell, diagonal about 13.1 km at equator |
| Copernicus waves | 0.08333 degrees, about 9.3 km, native stride 1, 3-hour slots | same |
| Copernicus wind NRT | 0.125 degrees, about 13.9 km, native stride 1, hourly slots | diagonal about 19.6 km |
| Open-Meteo | requests 0.125 degrees at zoom >=10, else 0.25 degrees (13.9 / 27.8 km N–S); deduplicated returned centres, model-dependent resolution | each bracket <=1.8 request steps; diagonal upper bound about 35.4 / 70.7 km; land-disconnected corners excluded |

Before workspace recovery, actual browser API checks observed: Copernicus current load 2983 ms (2 chunks), warmed current 166 ms (4 cache hits), wave 3709 ms (6 chunks). Wave decode 38.7 ms; mobile prepare 33.4 ms, 897 particles, draw 2.3 ms. Browser rAF sampling reported 1 FPS in the cloud session: 60 FPS is NOT verified. These are individual observations, not device benchmarks. Open-Meteo Obi returned 323 points, then 138 points after zoom; sparse-row repair removed broad white bands. Remaining unsupported coastal areas stayed transparent. Wind explicitly rejected a future request and labelled latest NRT 9 Nov 06:00 WIB with age.

Automated regression suite: 75 passed after source recovery, including real-response fixtures, vectors 359/1, units/zero/null, coastal support, sparse rows, shared edges and pan during slow reload. Type check performed separately. Existing API comparison fixtures retain Obi/Makassar/Java differences; these products are not equivalent currents (Open-Meteo SMOC includes wave/tidal contributions).

Limitations: no physical iPhone/Safari or verified 60 FPS; not a complete visual sweep of all Indonesian straits or every time/provider race. Visible coastline is checked at 3-pixel intervals using available chart land tiles; offscreen connection portions are not covered by the viewport mask. Missing coastal model support remains transparent; no guarantee of all-sea coverage. Open-Meteo point collection remains bounded/sequential batches, not a native full-grid service. Measurements and screenshots from the earlier pass must not be represented as fresh production benchmarks.

## Coastal follow-up, version after 84

The user's Obi screenshot still had rectangular coastal holes. Added a visual-only coastal extension after numerical sampling: a bounded multi-source water-path search reuses valid nearby displayed samples, only inside the coastal band. Band/path limit is 1.5 request/native grid steps, additionally capped at 48 render cells (384 CSS px); 3px checks reject connections through land. Interior ocean missing regions and disconnected coasts stay blank. No new numerical source samples are stored; quantitative tooltips continue using the original sampler/native cell and hide if absent. Status explicitly labels coastal colour extension. This is a rendering estimate, not improved model resolution.

Open-Meteo interpolation now caches longitude brackets instead of filtering/allocating all rows at each displayed pixel. Mobile particle cap reduced 1000 to 650, desktop 2200 to 1500, trail length 40 to 28, mobile head highlight pass removed. Native data spacing is unchanged.

78 tests passed, adding coastal component/radius/zero/source-immutability regressions. Type check passed. Browser preview, 390x844 iframe: Open-Meteo around Obi visibly covered the previously rectangular coastal gaps, retained clean land. Recorded field preparation 44.4 ms (516 coastal display cells), 31.6 ms (760 cells), individual load observations 555/746 ms; cached/network state differs so these are not cold benchmarks. Physical Safari/iPhone FPS remains unverified.

## Zoom overview follow-up

Open-Meteo chooses a bounded earth-anchored request lattice for the viewport instead of failing above 480 samples. Wide view explicitly says Ikhtisar and shows request spacing in degrees/km; it is not local native-resolution current detail. Zoom-in returns to .125/.25-degree requests when viewport permits. Two concurrent batches (48 points each) reduce sequential network waiting while preserving location-id verification, cancellation and cache. 80 automated tests passed. Desktop preview real API: initial wide view current returned 252 source points, labelled 1 degree overview; recorded warm load 420 ms, prepare 88.5 ms. Pan/zoom retained visible colour/particles. No physical iPhone speed benchmark or full global seam test completed.
