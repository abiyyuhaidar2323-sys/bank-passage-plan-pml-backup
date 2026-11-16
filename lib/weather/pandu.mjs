import {env} from 'cloudflare:workers';
import {GET as marine} from '../../app/api/marine-grid/route.ts';
import {GET as ecmwf} from '../../app/api/ecmwf-wind/route.ts';
import Blosc from './blosc.mjs';
import {windGrid} from './wind.mjs';
import {coastalWaveCells,connectedWater,loadWaveLandMask} from './coastal-wave.mjs';

const HOUR = 3600000, DAY = 24 * HOUR, KNOTS = 3600 / 1852;
const ERA = 'https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3';
const codec = new Blosc();
const chunks = new Map();
const pendingChunks = new Map();
const decodedChunks = new WeakMap();
let cacheBytes = 0;

export function validPoint(point) {
  return point && typeof point.timestamp === 'string' &&
    /T.*(?:Z|[+-]\d\d:\d\d)$/.test(point.timestamp) && Number.isFinite(Date.parse(point.timestamp)) &&
    Number.isFinite(point.lat) && Math.abs(point.lat) <= 85 &&
    Number.isFinite(point.lon) && Math.abs(point.lon) <= 180;
}

function atIndex(axis, i) {return axis.values ? axis.values[i] : axis.min + i * axis.step;}
function nearest(axis, value) {
  if (!axis.values) return Math.round((value - axis.min) / axis.step);
  let best = 0;
  for (let i = 1; i < axis.values.length; i++)
    if (Math.abs(axis.values[i] - value) < Math.abs(axis.values[best] - value)) best = i;
  return best;
}
function slots(axis, time) {
  const first = atIndex(axis, 0), last = axis.values?.at(-1) ?? axis.max;
  if (time < first || time > last) throw Error('Waktu di luar cakupan model');
  const high = axis.values ? axis.values.findIndex(t => t >= time) : Math.ceil((time - first) / axis.step);
  const to = atIndex(axis, high), low = time === to ? high : high - 1, from = atIndex(axis, low);
  if (to - from > 6 * HOUR) throw Error('Jarak antar slot cuaca melebihi 6 jam');
  return {low, high, from, to, weight: to === from ? 0 : (time - from) / (to - from)};
}
function blend(a, b, weight, angle = false) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return angle ? (a + weight * ((b - a + 540) % 360 - 180) + 360) % 360 : a + weight * (b - a);
}
function vector(u, v, type, source) {
  const wind = type === 'wind', valid = Number.isFinite(u) && Number.isFinite(v);
  return {[wind ? 'u10' : 'uo']:u, [wind ? 'v10' : 'vo']:v,
    [type+'Speed']:valid ? Math.hypot(u,v)*KNOTS : null,
    [type+'Direction']:valid ? (Math.atan2(u,v)*180/Math.PI+(wind ? 180 : 0)+360)%360 : null,
    [type+'Source']:source};
}
const request = (origin, path, params) => new Request(origin + path + '?' + new URLSearchParams(params));
const callMarine = (origin, params) => marine(request(origin, '/api/marine-grid', params));
const callEcmwf = (origin, params) => ecmwf(request(origin, '/api/ecmwf-wind', params));
async function upstream(url) {return fetch(url,{signal:AbortSignal.timeout(20000)});}
async function json(response) {
  const r = await response;
  if (!r.ok) throw Error('Sumber cuaca HTTP ' + r.status);
  return r.json();
}
async function bytes(key, get, ttl, pending=pendingChunks) {
  const hit=chunks.get(key);
  if(hit && Date.now()-hit.at<ttl) return hit.data;
  if(hit){chunks.delete(key);cacheBytes-=hit.data.byteLength;}
  if(pending.has(key))return pending.get(key);
  const job=(async()=>{
    const remember=(data,at)=>{
      // One ETA segment re-samples the same pair of hourly ERA5 slabs while
      // the duration solver converges. Keep the complete 5-field pair in
      // memory so those exact-time iterations do not reread evicted R2 chunks.
      while(cacheBytes+data.byteLength>48*1024*1024&&chunks.size){const first=chunks.keys().next().value;cacheBytes-=chunks.get(first).data.byteLength;chunks.delete(first);}
      if(!chunks.has(key)){chunks.set(key,{data,at});cacheBytes+=data.byteLength;}return data;
    };
    // Cache and coalesce provider chunks, never vessel coordinates.
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    const path='pandu/v2/'+Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
    const stored=await env.BUCKET?.get(path).catch(()=>null);
    if(stored&&Date.now()-Number(stored.customMetadata?.at)<ttl)return remember(new Uint8Array(await stored.arrayBuffer()),Number(stored.customMetadata.at));
    await stored?.body.cancel();
    const response=await get();if(!response.ok)throw Error('Grid cuaca HTTP '+response.status);
    const data=new Uint8Array(await response.arrayBuffer());if(data.length<16||data.length>8000000)throw Error('Ukuran grid tidak valid');
    await env.BUCKET?.put(path,data,{customMetadata:{at:String(Date.now())}}).catch(()=>{});
    return remember(data,Date.now());
  })();
  pending.set(key,job);
  try{return await job;}finally{pending.delete(key);}
}
async function decode(raw, dtype, count, decoded=decodedChunks) {
  const cached=decoded.get(raw);if(cached)return cached;
  const Type = {'<i2':Int16Array,'<f4':Float32Array,'<f8':Float64Array,'<i8':BigInt64Array}[dtype];
  if (!Type || count*Type.BYTES_PER_ELEMENT > 17000000 ||
      new DataView(raw.buffer,raw.byteOffset).getUint32(4,true) !== count*Type.BYTES_PER_ELEMENT)
    throw Error('Format grid tidak didukung');
  const job=codec.decode(raw).then(out=>new Type(out.buffer,out.byteOffset,count));decoded.set(raw,job);
  try{return await job;}catch(error){decoded.delete(raw);throw error;}
}
async function marinePoint(origin, kind, point, time, context) {
  const loadMeta=async()=>{
  let response=await callMarine(origin,{kind});
  if(response.status===502){
    await response.body?.cancel();
    response=await callMarine(origin,{kind});
  }
  return json(response);
  };
  if(context&&!context.marine.has(kind))context.marine.set(kind,loadMeta());
  const meta=await (context?.marine.get(kind)??loadMeta());
  const daily = kind === 'current-history';
  const t = slots(meta.coords.time.coords, daily ? Math.floor(time/DAY)*DAY : time);
  if (time < Date.parse(meta.coords.time.validStartDate)) throw Error('Waktu sebelum awal cakupan model');
  const y = nearest(meta.coords.latitude.coords,point.lat), x = nearest(meta.coords.longitude.coords,point.lon);
  const decoded = new Map();
  async function value(name, ti, y, x) {
    const v = meta.variables[name];
    if (!v) return null;
    const indices = v.dimensions.map(dim => ({time:ti,latitude:y,longitude:x,
      elevation:meta.coords.elevation ? nearest(meta.coords.elevation.coords,-0.49402499198913574) : 0})[dim]);
    if (indices.some((i,j) => !Number.isInteger(i) || i<0 || i>=v.shape[j])) return null;
    const key = indices.map((i,j) => Math.floor(i/v.chunks[j])).join('.');
    const id=name+'/'+key;
    if(!decoded.has(id)){
      const raw=await bytes(meta.base+'/'+id,()=>callMarine(origin,{kind,mode:'chunk',variable:name,key}),daily?30*DAY:HOUR,context?.chunks);
      decoded.set(id,await decode(raw,v.dtype,v.chunks.reduce((a,b)=>a*b,1),context?.decoded));
    }
    const values=decoded.get(id);
    const offset = indices.reduce((a,i,j)=>a*v.chunks[j]+i%v.chunks[j],0);
    const n = values[offset];
    return Number.isFinite(n) && n!==v.fill_value && Math.abs(n)<1e20 ? n*(v.scale_factor??1)+(v.add_offset??0) : null;
  }
  const names = kind==='wind' ? ['eastward_wind','northward_wind'] : kind==='wave' ? ['VHM0','VMDR','VTM10'] : ['uo','vo'];
  async function sampleCell(row,col) {
    // The requested variables and bracketing time slices are independent.
    // Fetch them together; this changes latency only, not interpolation.
    return Promise.all(names.map(async name=>{
      const [a,b]=await Promise.all([value(name,t.low,row,col),t.low===t.high?Promise.resolve(null):value(name,t.high,row,col)]);
      return blend(a,t.low===t.high?a:b,t.weight,name==='VMDR');
    }));
  }
  const distance=(row,col)=>Math.hypot(
    (atIndex(meta.coords.latitude.coords,row)-point.lat)*60,
    (atIndex(meta.coords.longitude.coords,col)-point.lon)*60*Math.cos(point.lat*Math.PI/180));
  let row=y,col=x,values=await sampleCell(y,x);
  const usable=v=>v.slice(0,2).every(Number.isFinite);
  let coastalEstimate=null;
  if(kind==='wave'&&context?.coastalWave&&!usable(values)){
    const variable=meta.variables.VHM0;
    const axis=dim=>{
      const size=variable?.shape[variable.dimensions.indexOf(dim)]??0;
      return Array.from({length:size},(_,index)=>[index,atIndex(meta.coords[dim].coords,index)]);
    };
    const mask=await loadWaveLandMask(origin,context);
    const cells=coastalWaveCells(point,axis('latitude'),axis('longitude'));
    for(const cell of cells){
      if((cell.row===y&&cell.col===x)||!connectedWater(mask,point,cell))continue;
      const candidate=await sampleCell(cell.row,cell.col);
      if(usable(candidate)){
        ({row,col}=cell);values=candidate;coastalEstimate=cell.nm;break;
      }
    }
    if(coastalEstimate===null)throw Error('Tinggi dan arah gelombang kosong pada grid utama dan sel laut tersambung dalam 10 NM di waktu sampel');
  }else if(kind!=='wind'&&!usable(values)){
    const neighbors=[];
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      if(dx||dy) neighbors.push({row:y+dy,col:x+dx,nm:distance(y+dy,x+dx)});
    }
    for(const cell of neighbors.filter(c=>c.nm<=10).sort((a,b)=>a.nm-b.nm)){
      const candidate=await sampleCell(cell.row,cell.col);
      if(usable(candidate)){({row,col}=cell);values=candidate;break;}
    }
  }
  const source = {source:kind==='wind'?'Copernicus Marine Wind NRT':daily?'Copernicus GLORYS12 · rata-rata harian':'Copernicus Marine',
    dataset:meta.dataset,from:t.from,to:t.to,gridLat:atIndex(meta.coords.latitude.coords,row),gridLon:atIndex(meta.coords.longitude.coords,col),
    gridOffsetNm:coastalEstimate??distance(row,col),neighborCell:row!==y||col!==x,
    ...(coastalEstimate===null?{}:{estimate:'Estimasi dari grid laut terdekat'})};
  return kind==='wave' ? {waveHeight:values[0],waveDirection:values[1],wavePeriod:values[2],waveSource:source} :
    vector(values[0],values[1],kind==='wind'?'wind':'current',source);
}

let eraMetadata,eraMetadataPending;
async function eraPoint(point,time,{includePressure=true,context}={}) {
  if(!eraMetadata||Date.now()-eraMetadata.at>HOUR){
    const load=()=>upstream(ERA+'/.zmetadata').then(json).then(data=>eraMetadata={at:Date.now(),data:data.metadata});
    if(context)await (context.era??=load());
    else {
      if(!eraMetadataPending)eraMetadataPending=load().finally(()=>{eraMetadataPending=null;});
      await eraMetadataPending;
    }
  }
  const meta=eraMetadata.data, attrs=meta['.zattrs'];
  const end=Date.parse(attrs.valid_time_stop_era5t ?? attrs.valid_time_stop)+23*HOUR;
  if(time<Date.parse(attrs.valid_time_start) || time>end) throw Error('Tanggal di luar cakupan ERA5');
  async function chunk(name,key,ttl) {
    const a=meta[name+'/.zarray'],url=ERA+'/'+name+'/'+key;
    return decode(await bytes(url,()=>upstream(url),ttl,context?.chunks),a.dtype,a.chunks.reduce((x,y)=>x*y,1),context?.decoded);
  }
  const timeAxis=await chunk('time','0',365*DAY), lat=await chunk('latitude','0',365*DAY), lon=await chunk('longitude','0',365*DAY);
  const unit=meta['time/.zattrs'].units;
  if(!unit.startsWith('hours since ')) throw Error('Satuan waktu ERA5 tidak didukung');
  const start=Date.parse(unit.slice(12).replace(' ','T')+'Z')+Number(timeAxis[0])*HOUR;
  const t=slots({min:start,max:end,step:HOUR},time), y=nearest({values:lat},point.lat), x=nearest({values:lon},(point.lon+360)%360);
  const fields={u10:'10m_u_component_of_wind',v10:'10m_v_component_of_wind',...(includePressure?{pressure:'mean_sea_level_pressure'}:{}),
    waveHeight:'significant_height_of_combined_wind_waves_and_swell',waveDirection:'mean_wave_direction',wavePeriod:'mean_wave_period'};
  const entries=Object.entries(fields);
  for(const [,name] of entries){
    const a=meta[name+'/.zarray'];
    if(a.chunks.join(',')!=='1,721,1440'||a.order!=='C') throw Error('Bentuk grid ERA5 berubah');
  }
  const pairs=await Promise.all(entries.map(async([key,name])=>{
    const read=async i=>(await chunk(name,i+'.0.0',30*DAY))[y*1440+x];
    const [low,high]=await Promise.all([read(t.low),t.low===t.high?Promise.resolve(null):read(t.high)]);
    return [key,blend(low,t.low===t.high?low:high,t.weight,key==='waveDirection')];
  }));
  const results=Object.fromEntries(pairs);
  const source={source:time<Date.parse(attrs.valid_time_stop)+DAY?'ERA5':'ERA5T sementara',
    dataset:'Google Research ARCO ERA5',from:t.from,to:t.to,gridLat:lat[y],gridLon:lon[x]};
  return {...results,...vector(results.u10,results.v10,'wind',source),waveSource:source,pressureUnit:'Pa'};
}
let ifsCatalog,ifsCatalogPending;
async function ifsRequest(origin, params) {
  const response=await callEcmwf(origin,params);
  if(response.status!==502)return response;
  await response.body?.cancel();
  return callEcmwf(origin,params);
}
async function forecastWind(origin,point,time,context) {
  if(!ifsCatalog||Date.now()-ifsCatalog.at>10*60000){
    const load=()=>ifsRequest(origin,{}).then(json).then(data=>ifsCatalog={at:Date.now(),data});
    if(context)await (context.ifs??=load());
    else {
      if(!ifsCatalogPending)ifsCatalogPending=load().finally(()=>{ifsCatalogPending=null;});
      await ifsCatalogPending;
    }
  }
  const latest=ifsCatalog.data;
  const run=time<latest.run?Math.floor((time-5*HOUR)/(12*HOUR))*12*HOUR:latest.run;
  const t=slots({values:latest.steps.map(lead=>run+lead*HOUR)},time);
  async function read(slot) {
    const lead=(slot-run)/HOUR;
    const raw=await bytes('ifs/'+run+'/'+lead,()=>ifsRequest(origin,{run:String(run),step:String(lead)}),30*DAY,context?.chunks);
    const bounds={south:Math.max(-85,Math.floor(point.lat)-1),north:Math.min(85,Math.ceil(point.lat)+1),
      west:Math.max(-180,Math.floor(point.lon)-1),east:Math.min(180,Math.ceil(point.lon)+1)};
    const g=windGrid(raw.buffer,run,lead,bounds,1);
    const x=Math.round((point.lon-g.lon0)/g.lonStep),y=Math.round((point.lat-g.lat0)/g.latStep),i=(y*g.width+x)*4;
    return {u:g.data[i+1]/KNOTS,v:-g.data[i+2]/KNOTS,lat:g.lat0+y*g.latStep,lon:g.lon0+x*g.lonStep};
  }
  const a=await read(t.from),b=t.to===t.from?a:await read(t.to);
  return vector(blend(a.u,b.u,t.weight),blend(a.v,b.v,t.weight),'wind',
    {source:'ECMWF IFS prakiraan',run,from:t.from,to:t.to,gridLat:a.lat,gridLon:a.lon});
}

export function isPmlForecastDay(time, now) {
  const wibOffset = 7 * HOUR;
  return Math.floor((time + wibOffset) / DAY) >= Math.floor((now + wibOffset) / DAY);
}

export async function sampleWeather(origin,point,{includePressure=true,aisContext,passagePlanNow}={}) {
  const time=Date.parse(point.timestamp), warnings=[];
  const weather={windSpeed:null,windDirection:null,waveHeight:null,waveDirection:null,wavePeriod:null,currentSpeed:null,currentDirection:null};
  const passagePlan = Number.isFinite(passagePlanNow);
  const planForecast = passagePlan && isPmlForecastDay(time, passagePlanNow);
  let eraWarning;
  if(passagePlan ? !planForecast : time<Date.now()-5*DAY) {
    try {Object.assign(weather,await eraPoint(point,time,{includePressure,context:aisContext}));}
    catch(error){eraWarning='ERA5: '+error.message;}
  }
  const wind=async()=>{
    if(Number.isFinite(weather.windSpeed)&&Number.isFinite(weather.windDirection))return;
    if(aisContext){
      if(planForecast||(aisContext.passageForecast&&time>=Date.now())){
        try{
          const candidate=await forecastWind(origin,point,time,aisContext);
          if(!Number.isFinite(candidate.windSpeed)||!Number.isFinite(candidate.windDirection))throw Error('sel grid angin kosong');
          Object.assign(weather,candidate,{windSource:{...candidate.windSource,source:'Prakiraan ECMWF IFS'}});
        }catch(error){
          if(!planForecast)throw error;
          try {
            const candidate=await marinePoint(origin,'wind',point,time,aisContext);
            if(!Number.isFinite(candidate.windSpeed)||!Number.isFinite(candidate.windDirection))throw Error('sel grid angin kosong');
            Object.assign(weather,candidate);
          }catch(fallbackError){
            throw Error('Prakiraan ECMWF IFS: '+error.message+' · Copernicus Marine: '+fallbackError.message);
          }
        }
        return;
      }
      let marineReason;
      try{
        const candidate=await marinePoint(origin,'wind',point,time,aisContext);
        if(Number.isFinite(candidate.windSpeed)&&Number.isFinite(candidate.windDirection)){
          Object.assign(weather,candidate);
          return;
        }
        marineReason='sel grid angin kosong';
      }catch(error){marineReason=error.message;}
      try{
        const candidate=await forecastWind(origin,point,time,aisContext);
        if(!Number.isFinite(candidate.windSpeed)||!Number.isFinite(candidate.windDirection))
          throw Error('sel grid angin kosong');
        Object.assign(weather,candidate);
        weather.windSource={...candidate.windSource,source:'Prakiraan ECMWF IFS'};
      }catch(error){
        throw Error('Copernicus Marine: '+marineReason+' · Prakiraan ECMWF IFS: '+error.message);
      }
      return;
    }
    if(time<Date.now()){
      try{
        Object.assign(weather,await marinePoint(origin,'wind',point,time));
        if(Number.isFinite(weather.windSpeed))return;
      }catch{/* Recent IFS run may cover this slot. */}
    }
    Object.assign(weather,await forecastWind(origin,point,time));
  };
  const wave=async()=>{
    if(!Number.isFinite(weather.waveHeight)||!Number.isFinite(weather.waveDirection))
      Object.assign(weather,await marinePoint(origin,'wave',point,time,aisContext));
  };
  const current=async()=>{
    const kind=!planForecast&&time<Date.UTC(2022,5,1)?'current-history':'current';
    Object.assign(weather,await marinePoint(origin,kind,point,time,aisContext));
  };
  await Promise.all([['Angin',wind],['Gelombang',wave],['Arus',current]].map(async ([label,load])=>{
    try{await load();}catch(error){warnings.push(label+': '+error.message);}
  }));
  const missing=['windSpeed','windDirection','waveHeight','waveDirection','currentSpeed','currentDirection'].filter(k=>!Number.isFinite(weather[k]));
  if(eraWarning&&(!passagePlan||missing.some(key=>key.startsWith('wind')||key.startsWith('wave'))))warnings.unshift(eraWarning);
  return {...point,weather,warnings,missing,complete:missing.length===0};
}
