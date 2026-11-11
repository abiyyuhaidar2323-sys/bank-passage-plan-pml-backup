import init, {open} from './vendor/fieldglass/fieldglass_wasm.js';

let decoder, current;
const knots = 3600 / 1852;
const step = 0.25;

function component(handle, i, run, lead) {
  const meta = handle.message(i);
  const grid = meta.grid.affine;
  if (meta.abbreviation !== ['UGRD', 'VGRD'][i] || String(meta.level) !== '10' ||
      Date.parse(meta.referenceTime) !== run || meta.forecastHours !== lead ||
      grid?.x0 !== 180 || grid.y0 !== 90 || grid.dx !== step || grid.dy !== -step ||
      meta.grid.ni !== 1440 || meta.grid.nj !== 721) throw Error('Grid ECMWF tidak cocok');
  const field = handle.decode(i, {dtype: 'f32'});
  try { return field.values().slice(); }
  finally { field.free(); }
}

self.onmessage = async ({data: {id, run, lead, bounds}}) => {
  try {
    const key = run + '/' + lead;
    if (current?.key !== key) {
      const response = await fetch('/api/ecmwf-wind?' + new URLSearchParams({run, step: lead}));
      if (!response.ok) throw Error('Slot angin ECMWF belum dapat dimuat.');
      decoder ??= init().catch(error => { decoder = null; throw error; });
      await decoder;
      const handle = open(new Uint8Array(await response.arrayBuffer()));
      try { current = {key, u: component(handle, 0, run, lead), v: component(handle, 1, run, lead)}; }
      finally { handle.free(); }
    }
    const x0 = Math.floor(bounds.west / step) - 1;
    const y0 = Math.max(-360, Math.floor(bounds.south / step) - 1);
    const width = Math.ceil(bounds.east / step) + 2 - x0;
    const height = Math.min(360, Math.ceil(bounds.north / step) + 1) + 1 - y0;
    if (width < 1 || height < 1 || width * height > 750000) throw Error('Perbesar peta untuk menampilkan angin ECMWF.');
    const data = new Float32Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const col = (((x0 + x - 720) % 1440) + 1440) % 1440;
        const i = (360 - y0 - y) * 1440 + col;
        const u = current.u[i] * knots, v = current.v[i] * knots;
        data.set([Math.hypot(u, v), u, -v, NaN], (y * width + x) * 4);
      }
    }
    self.postMessage({id, grid: {lat0: y0 * step, lon0: x0 * step, latStep: step, lonStep: step, width, height, data}}, [data.buffer]);
  } catch (error) {
    self.postMessage({id, error: error.message});
  }
};
