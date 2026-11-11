# PML Weather Center

The existing Cloudflare Worker serves `/api/weather`. The map and the
**Cek cuaca sepanjang rute** button in Pandu Cuaca use this endpoint.
The older ETA simulation remains available independently.

- `GET /api/weather?kind=wind|wave|current` returns source and available valid times.
- Grid requests add `mode=grid&at=<epoch ms>&south=<integer>&north=<integer>&west=<integer>&east=<integer>&stride=1|2|4|8`.
  The body is Float32 little-endian with four values per cell: magnitude,
  east component, negative north component, and wave period. NaN means missing.
  For Wave, the components encode propagation direction. See response headers
  for grid geometry, source, run time, valid time, cache timestamp and state.
- `GET /api/weather?mode=health` reports observations from the current Worker isolate.
  Use Workers logs for aggregate provider failures and durations.
- ECMWF GRIB2 and Copernicus ARCO Zarr/Blosc are decoded in the Worker.
  The pipeline uses public datasets and does not need provider credentials.
  Wind metadata falls back to Copernicus NRT if ECMWF is unavailable.
  Wave and Current use the cached product or report Unavailable.
- Edge cache is keyed by provider, run, slot, bounds and stride. The
  scheduled refresh overwrites at most three R2 objects under
  `pml-weather/v1/overview/`. Those snapshots are served only for the
  matching slot/model and covered Indonesia viewport.
- A Cron Trigger `15 * * * *` calls the Worker scheduled handler. Confirm the
  hosting platform applies that trigger and exposes the existing `BUCKET`
  binding. In managed hosting that drops triggers, configure it on the
  deployed Worker before relying on scheduled refresh. Cache misses can
  load a grid on demand.
- The viewport renderer retains the existing Canvas particle pipeline.
  This deployment does not add an archival store or a WebGL renderer.
