import {initSync, open} from '../../public/vendor/fieldglass/fieldglass_wasm.js';
import module from '../../public/vendor/fieldglass/fieldglass_wasm_bg.wasm?module';
let initialized;
let decodedSlot;
const knots = 3600/1852, step = 0.25;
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


export function windGrid(bytes,run,lead,bounds,stride){
 if(!initialized){initSync({module});initialized=true;}
 let current=decodedSlot?.run===run&&decodedSlot?.lead===lead?decodedSlot:null;
 if(!current){
  const handle=open(new Uint8Array(bytes));
  try {current={run,lead,u:component(handle,0,run,lead),v:component(handle,1,run,lead)};}
  finally{handle.free();}
  // One decoded slot (~8 MB), shared across viewport crops; bounded for Workers.
  decodedSlot=current;
 }
    const x0 = Math.floor(bounds.west / step) - 1;
    const y0 = Math.max(-360, Math.floor(bounds.south / step) - 1);
    const width = Math.floor((Math.ceil(bounds.east / step) + 1 - x0)/stride)+1;
    const height = Math.floor((Math.min(360, Math.ceil(bounds.north / step) + 1) - y0)/stride)+1;
    if (width < 1 || height < 1 || width * height > 750000) throw Error('Perbesar peta untuk menampilkan angin ECMWF.');
    const data = new Float32Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const col = (((x0 + x * stride - 720) % 1440) + 1440) % 1440;
        const i = (360 - y0 - y * stride) * 1440 + col;
        const u = current.u[i] * knots, v = current.v[i] * knots;
        data.set([Math.hypot(u, v), u, -v, NaN], (y * width + x) * 4);
      }
    }

 return {lat0:y0*step,lon0:x0*step,latStep:step*stride,lonStep:step*stride,width,height,data};
}
