import {env, waitUntil} from 'cloudflare:workers';
import {GET as ecmwf} from '../ecmwf-wind/route';
import {GET as copernicus} from '../marine-grid/route';
import Blosc from '../../../lib/weather/blosc.mjs';
import {cached, fromProvider, providerHealth} from '../../../lib/weather/cache.mjs';
import {marineGrid} from '../../../lib/weather/marine.mjs';
import {windGrid} from '../../../lib/weather/wind.mjs';

const hour = 3600000;
const historyWindow = 31 * 24 * hour;
const codec = new Blosc();
const products = ['wind','wave','current'];
const edge = () => (globalThis.caches as (CacheStorage & {default?: Cache}) | undefined)?.default;
const options = () => ({cache: edge(), defer: (job: Promise<unknown>) => waitUntil(job)});

function failure(result: Response) {
  const retry = result.headers.get('Retry-After');
  const retryMs = !retry ? 0 : /^\d+$/.test(retry) ? Number(retry)*1000 : Math.max(0,Date.parse(retry)-Date.now()) || 0;
  return Object.assign(Error('Provider HTTP '+result.status), {status: result.status, retryMs});
}
function required(result: Response) {
  if (!result.ok) throw failure(result);
  return result;
}
function marineRange(meta: any) {
  const dim = meta.coords.time, c = dim.coords;
  const start = c.type === 'explicit' ? c.values[0] : c.min;
  const from = Math.max(start, Date.parse(dim.validStartDate) || start);
  const to = c.type === 'explicit' ? c.values.at(-1) : c.max;
  const floor = Math.max(from,Date.now()-historyWindow);
  const first = c.type === 'explicit' ? null : start+Math.ceil((floor-start)/c.step)*c.step;
  const slots = c.type === 'explicit' ? c.values.filter((t: number) => t >= floor)
    : Array.from({length: Math.max(0,Math.floor((to-Number(first))/c.step)+1)}, (_,i) => Number(first)+i*c.step);
  return {from, to, slots};
}
function call(origin: string, path: string, params: Record<string,string>) {
  return new Request(origin + path + '?' + new URLSearchParams(params));
}
async function catalog(origin: string, kind: string, refresh = false, history = false) {
  return cached(origin+'/api/weather?v=2&meta='+kind+(history?'&history=1':''), 10*60000, 12*hour, async () => {
    if (kind === 'wind' && !history) {
      try {
        const m = await fromProvider('ecmwf-wind', async () => required(await ecmwf(call(origin,'/api/ecmwf-wind',{}))).json());
        const slots = m.steps.map((lead: number) => m.run + lead*hour);
        return Response.json({provider:'ecmwf-wind', source:'ECMWF IFS', run:m.run, from:slots[0],to:slots.at(-1),slots});
      } catch { /* Use Copernicus NRT within its actual temporal coverage. */ }
    }
    const provider='copernicus-'+kind;
    const meta = await fromProvider(provider, async () => required(await copernicus(call(origin,'/api/marine-grid',{kind}))).json());
    const range = marineRange(meta);
    return Response.json({provider,source:kind==='wind'?'Copernicus Marine Wind NRT':'Copernicus Marine',
      ...range,slots:range.slots.length?range.slots:[range.to],updatedAt:meta.fetchedAt,meta});
  }, {...options(), refresh});
}

const indonesia = {south:-12,north:8,west:94,east:142};
const snapshotKey = (kind: string) => 'pml-weather/v1/overview/'+kind;
async function scheduledSnapshot(kind: string, at: number, bounds: any, stride: number, model: any) {
  if (!env.BUCKET || stride < 4 || bounds.south < indonesia.south || bounds.north > indonesia.north ||
      bounds.west < indonesia.west || bounds.east > indonesia.east) return;
  const object = await env.BUCKET.get(snapshotKey(kind)).catch(() => null);
  if (!object) return;
  const m=object.customMetadata;
  const age=Date.now()-Number(m?.storedAt);
  if (!m?.grid || Number(m.at)!==at || m.provider!==model.provider || m.run!==String(model.run??'') ||
      !Number.isFinite(age) || age>12*hour) {
    await object.body.cancel();
    return;
  }
  return new Response(object.body,{headers:{
    'Content-Type':'application/octet-stream','Cache-Control':'private,max-age=60',
    'X-Weather-Grid':m.grid,'X-Weather-Source':m.source,'X-Weather-Valid':m.at,'X-Weather-Run':m.run,
    'X-Weather-Stored':m.storedAt,'X-Weather-Updated':m.updatedAt,
    'X-Weather-State':age>90*60000?'Stale':'Cached',
  }});
}

async function grid(origin: string, kind: string, at: number, bounds: any, stride: number, refresh = false) {
  let metaResponse=await catalog(origin,kind);
  let meta=await metaResponse.json();
  if ((at<meta.from || at>meta.to || !meta.slots.includes(at)) && kind==='wind') {
    metaResponse=await catalog(origin,kind,false,true);
    meta=await metaResponse.json();
  }
  if (at<meta.from || at>meta.to || !meta.slots.includes(at)) {
    throw Object.assign(Error('Waktu di luar slot produk'),{status:404});
  }
  if (!refresh) {
    const snapshot=await scheduledSnapshot(kind,at,bounds,stride,meta);
    if(snapshot) return snapshot;
  }
  const key=origin+'/api/weather?grid='+[meta.provider,meta.run??'',at,bounds.south,bounds.north,bounds.west,bounds.east,stride].join(',');
  const packed=await cached(key, 30*60000, 12*hour, async () => {
    const grid = await fromProvider(meta.provider, async () => {
      if (meta.provider==='ecmwf-wind') {
        const lead=(at-meta.run)/hour;
        const response=required(await ecmwf(call(origin,'/api/ecmwf-wind',{run:String(meta.run),step:String(lead)})));
        return windGrid(await response.arrayBuffer(),meta.run,lead,bounds,stride);
      }
      return marineGrid(meta.meta,kind,new Date(at).toISOString(),bounds,stride,async (variable:string,key:string) => {
        const query={kind,mode:'chunk',variable,key};
        const chunk=await cached(origin+'/api/weather?chunk='+[kind,meta.updatedAt,variable,key].join(','),30*60000,2*hour,
          async()=>required(await copernicus(call(origin,'/api/marine-grid',query))),options()).catch(error=>{
            if(error.status===404)return null;
            throw error;
          });
        if(!chunk)return null;
        const raw=new Uint8Array(await chunk.arrayBuffer()),v=meta.meta.variables[variable];
        const length=v.chunks.reduce((a:number,b:number)=>a*b,1)*(v.dtype==='<i2'?2:4);
        if(raw.length<16||length>17000000||new DataView(raw.buffer).getUint32(4,true)!==length)throw Error('Ukuran chunk tidak valid');
        const data=await codec.decode(raw);
        return v.dtype==='<i2'?new Int16Array(data.buffer,data.byteOffset,data.byteLength/2):new Float32Array(data.buffer,data.byteOffset,data.byteLength/4);
      });
    });
    const {data,...dimensions}=grid;
    return new Response(data.buffer,{headers:{'Content-Type':'application/octet-stream',
      'X-Weather-Grid':JSON.stringify(dimensions),'X-Weather-Source':meta.source,
      'X-Weather-Valid':String(at),'X-Weather-Run':String(meta.run??''),
      'X-Weather-Updated':meta.updatedAt??''}});
  }, {...options(),refresh});
  if(metaResponse.headers.get('X-Weather-State')!=='Stale')return packed;
  const headers=new Headers(packed.headers);headers.set('X-Weather-State','Stale');
  return new Response(packed.body,{headers});
}

export async function GET(request: Request) {
  const url=new URL(request.url),q=url.searchParams,kind=q.get('kind')||'';
  if(q.get('mode')==='health')return Response.json(Object.fromEntries(
    ['ecmwf-wind','copernicus-wind','copernicus-wave','copernicus-current'].map(p=>[p,providerHealth(p)])),
    {headers:{'Cache-Control':'no-store'}});
  if(!products.includes(kind))return Response.json({state:'Unavailable',message:'Parameter tidak valid'},{status:400});
  try {
    if(q.get('mode')!=='grid'){
      const response=await catalog(url.origin,kind,false,q.get('history')==='1');
      const {meta: _internal,...data}=await response.json();
      return Response.json(data,{headers:response.headers});
    }
    const at=Number(q.get('at')),stride=Number(q.get('stride')||1);
    const keys=['south','north','west','east'];
    const b=Object.fromEntries(keys.map(k=>[k,Number(q.get(k))]));
    if(!q.has('at')||!Number.isSafeInteger(at)||![1,2,4,8].includes(stride)||
      keys.some(k=>!q.has(k)||!Number.isInteger(b[k]))||b.south < -85||b.north>85||b.west < -180||b.east>180||
      b.north<=b.south||b.east<=b.west||b.north-b.south>60||b.east-b.west>90){
      return Response.json({state:'Unavailable',message:'Area atau waktu tidak valid'},{status:400});
    }
    return await grid(url.origin,kind,at,b,stride);
  } catch (error) {
    const e=error as {status?:number};
    return Response.json({state:'Unavailable',message:'Data '+kind+' tidak tersedia untuk waktu atau area ini'},
      {status:e.status===404?404:503,headers:{'Cache-Control':'no-store'}});
  }
}

export async function warmWeather(origin: string) {
  return Promise.allSettled(products.map(async kind=>{
    const m=await (await catalog(origin,kind,true)).json();
    const at=m.slots.find((t:number)=>t>=Date.now())??m.slots.at(-1);
    const response=await grid(origin,kind,at,indonesia,4,true);
    if (env.BUCKET && response.headers.get('X-Weather-State')!=='Stale') {
      const header=(name: string)=>response.headers.get('X-Weather-'+name)||'';
      await env.BUCKET.put(snapshotKey(kind),response.body,{
        customMetadata:{provider:m.provider,grid:header('Grid'),source:header('Source'),
          at:header('Valid'),run:header('Run'),storedAt:header('Stored'),updatedAt:header('Updated')},
      });
    } else await response.body?.cancel();
  }));
}
