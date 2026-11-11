const metadata = new Map(), grids = new Map();
const endpoint = '/api/weather?';
const hour = 3600000;
const keys = ['south','north','west','east'];

export function nearestWeatherSlot(product, time) {
  if (time < product.from || time > product.to) return null;
  const slots = product.slots;
  if (!slots.length || time < slots[0] || time > slots.at(-1)) return null;
  return slots.reduce((best, value) => Math.abs(value-time)<Math.abs(best-time)?value:best, slots[0]);
}

async function request(query, signal) {
  const response = await fetch(endpoint + new URLSearchParams(query), {signal});
  if (!response.ok) throw Error((await response.json().catch(() => ({}))).message || 'Data cuaca tidak tersedia');
  return response;
}

export async function product(kind, signal) {
  const old = metadata.get(kind);
  if (old && Date.now()-old.loadedAt<60000) return old;
  const response = await request({kind}, signal);
  const result = {...await response.json(), state:response.headers.get('X-Weather-State'),loadedAt:Date.now()};
  metadata.set(kind,result);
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
  const old = grids.get(key);
  if (old && Date.now()-old.loadedAt<60000) return {...old,state:old.state==='Stale'?'Stale':'Cached'};
  const response = await request(query, signal);
  const grid = JSON.parse(response.headers.get('X-Weather-Grid'));
  const data = new Float32Array(await response.arrayBuffer());
  if (data.length!==grid.width*grid.height*4) throw Error('Grid cuaca tidak lengkap');
  const result = {grid:{...grid,data,wave:kind==='wave'},at,
    source:response.headers.get('X-Weather-Source'), state:response.headers.get('X-Weather-State'),
    run:Number(response.headers.get('X-Weather-Run'))||null,storedAt:Number(response.headers.get('X-Weather-Stored')),
    updatedAt:response.headers.get('X-Weather-Updated'),loadedAt:Date.now()};
  grids.delete(key);
  grids.set(key,result);
  while(grids.size>24)grids.delete(grids.keys().next().value);
  return result;
}

export async function sampleWeather(kind, point, time, signal) {
  const p=await product(kind,signal),at=nearestWeatherSlot(p,time);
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
