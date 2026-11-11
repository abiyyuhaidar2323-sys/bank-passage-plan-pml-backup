// Public Open-Meteo data, using the same browser transport as the map weather.
// Only forecast coordinates are sent; never vessel IDs or CLS credentials.
let rateLimitedUntil=0;
const rateLimitError=()=>Object.assign(Error('Open-Meteo membatasi permintaan (HTTP 429). Coba lagi setelah sekitar satu menit.'),{code:'UPSTREAM_HTTP',status:429});
export async function fetchVoyageWeather(batch,signal,departure){
 if(signal?.aborted)throw new DOMException('aborted','AbortError');
 if(Date.now()<rateLimitedUntil)throw rateLimitError();
 const base={latitude:batch.map(s=>s.lat.toFixed(5)).join(','),longitude:batch.map(s=>s.lon.toFixed(5)).join(','),forecast_days:'7',past_days:'1',timezone:'GMT',timeformat:'unixtime'};
 if(Number.isFinite(departure)){const earliest=new Date();earliest.setUTCMonth(earliest.getUTCMonth()-3);if(departure<earliest.getTime())throw Error('Backdate maksimal 3 bulan.');delete base.forecast_days;delete base.past_days;base.start_date=new Date(departure).toISOString().slice(0,10);base.end_date=new Date(Math.min(departure+30*86400000,Date.now()+6*86400000)).toISOString().slice(0,10);}
 const controller=new AbortController(),abort=()=>controller.abort();
 if(signal?.aborted)controller.abort();else signal?.addEventListener('abort',abort,{once:true});
 const timeout=setTimeout(abort,20000);
 async function product(url,extra){const r=await fetch(url+'?'+new URLSearchParams({...base,...extra}),{signal:controller.signal});if(!r.ok)throw Error('Open-Meteo HTTP '+r.status);return r.json();}
 try{
  const [wind,marine]=await Promise.all([product('https://api.open-meteo.com/v1/forecast',{hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn'}),product('https://marine-api.open-meteo.com/v1/marine',{hourly:'wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction',cell_selection:'sea'})]);
  const w=Array.isArray(wind)?wind:[wind],m=Array.isArray(marine)?marine:[marine];
  if(w.length!==batch.length||m.length!==batch.length)throw Error('Respons lokasi prakiraan tidak lengkap.');
  return {fetchedAt:new Date().toISOString(),transport:'direct',points:batch.map((s,i)=>({lat:s.lat,lon:s.lon,wind:w[i],marine:m[i]}))};
 }catch(e){
  controller.abort();clearTimeout(timeout);
  if(signal?.aborted)throw e;
  const fallback=new AbortController(),stop=()=>fallback.abort();signal?.addEventListener('abort',stop,{once:true});const timer=setTimeout(stop,55000);
  try{
   const q=new URLSearchParams({lat:base.latitude,lon:base.longitude,...(Number.isFinite(departure)?{departure:String(Date.parse(base.start_date))}:{})}),r=await fetch('/api/weather-voyage?'+q,{signal:fallback.signal});
   const data=await r.json();if(r.status===429||data.upstreamStatus===429){rateLimitedUntil=Date.now()+60000;throw rateLimitError();}
   if(!r.ok)throw Object.assign(Error(data.message||'Koneksi prakiraan gagal. Coba hitung ulang.'),{code:data.code||'UPSTREAM_CONNECTION'});
   return {...data,transport:'proxy'};
  }catch(error){if(!signal?.aborted&&!error.code)throw Object.assign(Error('Koneksi prakiraan langsung dan server gagal. Coba hitung ulang.'),{code:'UPSTREAM_CONNECTION'});throw error;}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
 }finally{clearTimeout(timeout);controller.abort();signal?.removeEventListener('abort',abort);}
}
