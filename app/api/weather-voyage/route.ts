const productCache=new Map<string,{body:string;at:number}>();
const inflight=new Map<string,Promise<string>>();
const blocked=new Map<string,number>();
async function cachedProduct(url:string,fetchProduct:()=>Promise<string>){
 const hit=productCache.get(url);if(hit&&Date.now()-hit.at<900000)return JSON.parse(hit.body);
 const edge=(globalThis as typeof globalThis & {caches?:{default?:Cache}}).caches?.default;
 const cacheKey='https://pml-weather-cache.invalid/product?url='+encodeURIComponent(url);
 try{const saved=await edge?.match(cacheKey);if(saved)return await saved.json();}catch{}
 if(inflight.has(url))return JSON.parse(await inflight.get(url)!);
 const task=(async()=>{const body=await fetchProduct();productCache.set(url,{body,at:Date.now()});while(productCache.size>32)productCache.delete(productCache.keys().next().value!);try{await edge?.put(cacheKey,new Response(body,{headers:{'Content-Type':'application/json','Cache-Control':'public,max-age=900'}}));}catch{}return body;})();
 inflight.set(url,task);try{return JSON.parse(await task);}finally{inflight.delete(url);}
}
// Bounded public forecast proxy. Same Open-Meteo products as the map layers.
export async function GET(request:Request){
 const q=new URL(request.url).searchParams,lat=(q.get('lat')||'').split(','),lon=(q.get('lon')||'').split(',');
 if(!q.has('lat')||!q.has('lon')||lat.length!==lon.length||lat.length>8||lat.some(x=>!x.trim()||!Number.isFinite(+x)||Math.abs(+x)>85)||lon.some(x=>!x.trim()||!Number.isFinite(+x)||Math.abs(+x)>180))return Response.json({message:'Maksimal 8 koordinat valid per permintaan.'},{status:400});
 const departure=Number(q.get('departure'));
 const base:Record<string,string>={latitude:lat.join(','),longitude:lon.join(','),forecast_days:'7',past_days:'1',timezone:'GMT',timeformat:'unixtime'};
 if(q.has('departure')){const earliest=new Date();earliest.setUTCMonth(earliest.getUTCMonth()-3);if(!Number.isFinite(departure)||departure<earliest.getTime()||departure>Date.now()+7*86400000)return Response.json({message:'Waktu di luar batas 3 bulan lalu sampai prakiraan tersedia.'},{status:400});delete base.forecast_days;delete base.past_days;base.start_date=new Date(departure).toISOString().slice(0,10);base.end_date=new Date(Math.min(departure+30*86400000,Date.now()+6*86400000)).toISOString().slice(0,10);}
 async function get(url:string,extra:Record<string,string>){
  const product=url.includes('marine-api')?'marine':'wind';
  const fullUrl=url+'?'+new URLSearchParams({...base,...extra});
  return cachedProduct(fullUrl,async()=>{
  const until=blocked.get(url)||0;if(until>Date.now())throw Object.assign(Error('HTTP 429'),{code:'UPSTREAM_HTTP',product,status:429,retryAfterSeconds:Math.ceil((until-Date.now())/1000)});
  for(let attempt=0;attempt<2;attempt++){
   try{
    // Avoid implicit redirects and preserve upstream HTTP error diagnostics.
    const r=await fetch(fullUrl,{signal:AbortSignal.timeout(25000),redirect:'manual',headers:{Accept:'application/json'}});
    if(r.status===429){const value=r.headers.get('Retry-After'),seconds=value&&Number.isFinite(Number(value))?Math.max(1,Number(value)):Math.max(60,Math.ceil(((Date.parse(value||'')||0)-Date.now())/1000));blocked.set(url,Date.now()+seconds*1000);await r.body?.cancel();throw Object.assign(Error('HTTP 429'),{code:'UPSTREAM_HTTP',product,status:429,retryAfterSeconds:seconds});}
    if(!r.ok){const error=Object.assign(new Error('HTTP '+r.status),{code:'UPSTREAM_HTTP',product,status:r.status});if(attempt===0&&r.status>=500){await r.body?.cancel();continue;}throw error;}
    const body=await r.text();if(body.length>2500000)throw Object.assign(Error('Response size'),{code:'UPSTREAM_SIZE',product});
    try{JSON.parse(body);return body;}catch{throw Object.assign(Error('Invalid JSON'),{code:'UPSTREAM_FORMAT',product});}
   }catch(error){if(attempt===0&&(error instanceof TypeError||(error as Error).name==='TimeoutError'))continue;throw Object.assign(error as Error,{product});}
  }
  throw Error('Prakiraan tidak tersedia');
  });
 }

 try{
 const [wind,marine]=await Promise.all([get('https://api.open-meteo.com/v1/forecast',{hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn'}),get('https://marine-api.open-meteo.com/v1/marine',{hourly:'wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction',cell_selection:'sea'})]);
 const w=Array.isArray(wind)?wind:[wind],m=Array.isArray(marine)?marine:[marine];if(w.length!==lat.length||m.length!==lat.length)throw Error('Prakiraan tidak lengkap.');
 return Response.json({fetchedAt:new Date().toISOString(),source:'Open-Meteo Weather / Marine',points:lat.map((x,i)=>({lat:+x,lon:+lon[i],wind:w[i],marine:m[i]}))},{headers:{'Cache-Control':'public,max-age=300'}});
 }catch(error){
  const e=error as Error&{code?:string;product?:string;status?:number;retryAfterSeconds?:number};
  const code=e.code||(e.name==='TimeoutError'?'UPSTREAM_TIMEOUT':'UPSTREAM_CONNECTION');
  console.error('weather-voyage',JSON.stringify({code,product:e.product,status:e.status,detail:e.message}));
  return Response.json({code,product:e.product,upstreamStatus:e.status,retryAfterSeconds:e.retryAfterSeconds,message:'Gagal mengambil prakiraan '+(e.product==='marine'?'arus/gelombang':'angin')+' ('+code+(e.status?' '+e.status:'')+'). Coba hitung ulang.'},{status:e.status===429?429:502,headers:{'Cache-Control':'no-store',...(e.status===429?{'Retry-After':String(e.retryAfterSeconds||60)}:{})}});
 }

}
