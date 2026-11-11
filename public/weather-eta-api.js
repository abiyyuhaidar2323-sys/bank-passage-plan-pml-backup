import {weatherQueue} from './openmeteo-queue.js?v=1';
// Cache each successful product independently: a marine failure must not discard wind.
const memory=new Map(),pending=new Map(),cooldown=new Map();
const ttl=15*60*1000,prefix='pml-eta-product-v2:';
function limited(until){return Object.assign(Error('Open-Meteo membatasi permintaan (HTTP 429). Coba kembali setelah '+new Date(until).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB. Data yang sudah dimuat tetap disimpan.'),{code:'UPSTREAM_HTTP',status:429,retryAt:until});}
function read(key){let row=memory.get(key);try{row ||= JSON.parse(localStorage.getItem(prefix+key)||'null');}catch{}return row&&Date.now()-row.savedAt<ttl?row:null;}
function save(key,data){const row={data,savedAt:Date.now()};memory.set(key,row);while(memory.size>64)memory.delete(memory.keys().next().value);try{const entries=Object.keys(localStorage).filter(k=>k.startsWith(prefix));for(const k of entries){try{if(Date.now()-JSON.parse(localStorage.getItem(k)).savedAt>=ttl)localStorage.removeItem(k);}catch{localStorage.removeItem(k);}}if(entries.length>=64)localStorage.removeItem(entries[0]);localStorage.setItem(prefix+key,JSON.stringify(row));}catch{}return row;}
function wait(ms,signal){return new Promise((resolve,reject)=>{const stop=()=>{clearTimeout(timer);reject(new DOMException('aborted','AbortError'));},timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();});}
export async function fetchVoyageWeather(batch,signal,departure){
 if(signal?.aborted)throw new DOMException('aborted','AbortError');
 const base={latitude:batch.map(s=>s.lat.toFixed(5)).join(','),longitude:batch.map(s=>s.lon.toFixed(5)).join(','),forecast_days:'7',past_days:'1',timezone:'GMT',timeformat:'unixtime'};
 if(Number.isFinite(departure)){const earliest=new Date();earliest.setUTCMonth(earliest.getUTCMonth()-3);if(departure<earliest.getTime())throw Error('Backdate maksimal 3 bulan.');delete base.forecast_days;delete base.past_days;base.start_date=new Date(departure).toISOString().slice(0,10);base.end_date=new Date(Math.min(departure+30*86400000,Date.now()+6*86400000)).toISOString().slice(0,10);}
 async function product(url,extra){
  const key=url+'?'+new URLSearchParams({...base,...extra}),cached=read(key);if(cached)return cached;
  // A second caller waits for the first, but cancellation never poisons its cache.
  if(pending.has(key)){try{await pending.get(key);}catch{}if(signal?.aborted)throw new DOMException('aborted','AbortError');const hit=read(key);if(hit)return hit;}
  const task=(async()=>{for(let attempt=0;attempt<2;attempt++){
   const until=cooldown.get(url)||0;if(until>Date.now()){if(until-Date.now()>120000)throw limited(until);await wait(until-Date.now(),signal);}
   const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();const timeout=null;
   try{const r=await weatherQueue.request(key,{signal:controller.signal,priority:1,cost:batch.length*2,timeoutMs:25000});if(r.status===429){const header=r.headers.get('Retry-After');const seconds=header&&Number.isFinite(Number(header))?Number(header):null;const until=seconds!==null?Date.now()+Math.max(1,seconds)*1000:Math.max(Date.now()+60000,Date.parse(header)||0);cooldown.set(url,until);await r.body?.cancel();if(attempt===0&&until-Date.now()<=120000)continue;throw limited(until);}if(!r.ok)throw Object.assign(Error('Open-Meteo HTTP '+r.status),{status:r.status});const data=await r.json();if(data.error)throw Error(data.reason||'Respons cuaca tidak valid');return save(key,data);
   }finally{clearTimeout(timeout);signal?.removeEventListener('abort',stop);}
  }})();pending.set(key,task);try{return await task;}finally{if(pending.get(key)===task)pending.delete(key);}
 }
 try{
  // Sequential products avoid concurrent upstream bursts; successful products survive retries.
  const wind=await product('https://api.open-meteo.com/v1/forecast',{hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn'});
  const marine=await product('https://marine-api.open-meteo.com/v1/marine',{hourly:'wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction',cell_selection:'sea'});
  const w=Array.isArray(wind.data)?wind.data:[wind.data],m=Array.isArray(marine.data)?marine.data:[marine.data];
  if(w.length!==batch.length||m.length!==batch.length)throw Error('Respons lokasi prakiraan tidak lengkap.');
  return {fetchedAt:new Date(Math.min(wind.savedAt,marine.savedAt)).toISOString(),transport:'direct',points:batch.map((s,i)=>({lat:s.lat,lon:s.lon,wind:w[i],marine:m[i]}))};
 }catch(e){
  if(signal?.aborted||e.status===429)throw e; // Never reroute a rate limit to repeat the same upstream work.
  const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});const timer=setTimeout(stop,55000);
  try{const q=new URLSearchParams({lat:base.latitude,lon:base.longitude,...(Number.isFinite(departure)?{departure:String(Date.parse(base.start_date))}:{})}),r=await fetch('/api/weather-voyage?'+q,{signal:controller.signal}),data=await r.json();if(r.status===429||data.upstreamStatus===429)throw limited(Date.now()+(data.retryAfterSeconds||60)*1000);if(!r.ok)throw Object.assign(Error(data.message||'Koneksi prakiraan gagal.'),{code:data.code||'UPSTREAM_CONNECTION'});return {...data,transport:'proxy'};
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
 }
}
