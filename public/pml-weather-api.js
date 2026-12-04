const metadata = new Map(), grids = new Map();
const endpoint = '/api/weather?';
const hour = 3600000;
const pending = new Map();
const ttl = 30 * 60000;
let activeDownloads=0;
const waiting=[];
async function download(url) {
  if(activeDownloads>=3) await new Promise(resolve=>waiting.push(resolve));
  activeDownloads++;
  try {return await fetch(url,{signal:AbortSignal.timeout(90000)});}
  finally {activeDownloads--;waiting.shift()?.();}
}
const keys = ['south','north','west','east'];

export function nearestWeatherSlot(product, time) {
  if (time < product.from || time > product.to) return null;
  const slots = product.slots;
  if (!slots.length || time < slots[0] || time > slots.at(-1)) return null;
  return slots.reduce((best, value) => Math.abs(value-time)<Math.abs(best-time)?value:best, slots[0]);
}

async function request(query, signal) {
  const url = endpoint + new URLSearchParams(query);
  let job = pending.get(url);
  if (!job) {
    job = (async () => {
      const disk = await globalThis.caches?.open('pml-weather-v3').catch(()=>null);
      const saved = await disk?.match(url);
      if (saved && Date.now()-Number(saved.headers.get('X-Browser-Stored')) < ttl) {
        const headers=new Headers(saved.headers);
        if(headers.get('X-Weather-State')!=='Stale')headers.set('X-Weather-State','Cached');
        return new Response(saved.body,{headers});
      }
      const response = await download(url);
      if (!response.ok) throw Error((await response.json().catch(() => ({}))).message || 'Data cuaca tidak tersedia');
      const headers = new Headers(response.headers);
      headers.set('X-Browser-Stored',String(Date.now()));
      const stored = new Response(await response.arrayBuffer(),{headers});
      if (disk) {
        await disk.put(url,stored.clone()).catch(()=>{});
        const entries=await disk.keys();
        await Promise.all(entries.slice(0,Math.max(0,entries.length-40)).map(key=>disk.delete(key)));
      }
      return stored;
    })().finally(()=>pending.delete(url));
    pending.set(url,job);
  }
  // A moving viewport cancels its subscriber, not the reusable download.
  const response = await job;
  signal?.throwIfAborted();
  return response.clone();
}

export async function product(kind, signal, history = false) {
  const cacheKey=kind+(history?'|history':'');
  const old = metadata.get(cacheKey);
  if (old && Date.now()-old.loadedAt<ttl) return old;
  const response = await request({kind,...(history?{history:'1'}:{})}, signal);
  const result = {...await response.json(), state:response.headers.get('X-Weather-State'),loadedAt:Date.now()};
  metadata.set(cacheKey,result);
  return result;
}

export function windowBounds(bounds, block) {
  const result = {
    south:Math.max(-85,Math.floor(bounds.south/block)*block),
    north:Math.min(85,Math.ceil(bounds.north/block)*block),
    west:Math.max(-180,Math.floor(bounds.west/block)*block),
    east:Math.min(180,Math.ceil(bounds.east/block)*block),
  };
  return result;
}

export async function loadGrid(kind, at, bounds, stride, signal) {
  const query = {kind,mode:'grid',at,stride,...bounds};
  const key = [kind,at,stride,...keys.map(k=>bounds[k])].join('/');
  const old = grids.get(key) || [...grids.values()].find(row => row.kind===kind && row.at===at && row.stride<=stride &&
    row.bounds.south<=bounds.south && row.bounds.north>=bounds.north && row.bounds.west<=bounds.west && row.bounds.east>=bounds.east);
  if (old && Date.now()-old.loadedAt<ttl) return {...old,state:old.state==='Stale'?'Stale':'Cached'};
  const response = await request(query, signal);
  const grid = JSON.parse(response.headers.get('X-Weather-Grid'));
  const data = new Float32Array(await response.arrayBuffer());
  if (data.length!==grid.width*grid.height*4) throw Error('Grid cuaca tidak lengkap');
  const result = {kind,stride,bounds,grid:{...grid,data,wave:kind==='wave'},at,
    source:response.headers.get('X-Weather-Source'), state:response.headers.get('X-Weather-State'),
    run:Number(response.headers.get('X-Weather-Run'))||null,storedAt:Number(response.headers.get('X-Weather-Stored')),
    updatedAt:response.headers.get('X-Weather-Updated'),loadedAt:Date.now()};
  grids.delete(key);
  grids.set(key,result);
  while(grids.size>24)grids.delete(grids.keys().next().value);
  return result;
}

export async function sampleWeather(kind, point, time, signal) {
  let p=await product(kind,signal),at=nearestWeatherSlot(p,time);
  if(at===null&&kind==='wind'){p=await product(kind,signal,true);at=nearestWeatherSlot(p,time);}
  if(at===null) return null;
  const {lat,lon}=point;
  const bounds=windowBounds({south:lat-.01,north:lat+.01,west:lon-.01,east:lon+.01},4);
  const result=await loadGrid(kind,at,bounds,1,signal);
  const g=result.grid,x=Math.round((lon-g.lon0)/g.lonStep),y=Math.round((lat-g.lat0)/g.latStep);
  if(x<0||x>=g.width||y<0||y>=g.height)return null;
  const i=(y*g.width+x)*4,magnitude=g.data[i],u=g.data[i+1],v=g.data[i+2],period=g.data[i+3];
  if(!Number.isFinite(magnitude))return null;
  const direction=Math.hypot(u,v)>1e-8?(Math.atan2(u,-v)*180/Math.PI+(kind==='current'?360:540))%360:null;
  return {magnitude,direction,period:Number.isFinite(period)?period:null,source:result.source,state:result.state,
    ageHours:result.storedAt?(Date.now()-result.storedAt)/hour:null,at};
}
