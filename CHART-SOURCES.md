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
