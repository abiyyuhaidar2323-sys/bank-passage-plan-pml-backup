// Bounded public forecast proxy. Same Open-Meteo products as the map layers.
export async function GET(request:Request){
 const q=new URL(request.url).searchParams,lat=(q.get('lat')||'').split(','),lon=(q.get('lon')||'').split(',');
 if(!q.has('lat')||!q.has('lon')||lat.length!==lon.length||lat.length>8||lat.some(x=>!x.trim()||!Number.isFinite(+x)||Math.abs(+x)>85)||lon.some(x=>!x.trim()||!Number.isFinite(+x)||Math.abs(+x)>180))return Response.json({message:'Maksimal 8 koordinat valid per permintaan.'},{status:400});
 const base={latitude:lat.join(','),longitude:lon.join(','),forecast_days:'7',past_days:'1',timezone:'GMT',timeformat:'unixtime'};
 async function get(url:string,extra:Record<string,string>){
  const product=url.includes('marine-api')?'marine':'wind';
  for(let attempt=0;attempt<2;attempt++){
   try{
    // Avoid implicit redirects and preserve upstream HTTP error diagnostics.
    const r=await fetch(url+'?'+new URLSearchParams({...base,...extra}),{signal:AbortSignal.timeout(25000),redirect:'manual',headers:{Accept:'application/json'}});
    if(!r.ok){const error=Object.assign(new Error('HTTP '+r.status),{code:'UPSTREAM_HTTP',product,status:r.status});if(attempt===0&&r.status>=500){await r.body?.cancel();continue;}throw error;}
    const body=await r.text();if(body.length>2500000)throw Object.assign(Error('Response size'),{code:'UPSTREAM_SIZE',product});
    try{return JSON.parse(body);}catch{throw Object.assign(Error('Invalid JSON'),{code:'UPSTREAM_FORMAT',product});}
   }catch(error){if(attempt===0&&(error instanceof TypeError||(error as Error).name==='TimeoutError'))continue;throw Object.assign(error as Error,{product});}
  }
 }

 try{
 const [wind,marine]=await Promise.all([get('https://api.open-meteo.com/v1/forecast',{hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn'}),get('https://marine-api.open-meteo.com/v1/marine',{hourly:'wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction',cell_selection:'sea'})]);
 const w=Array.isArray(wind)?wind:[wind],m=Array.isArray(marine)?marine:[marine];if(w.length!==lat.length||m.length!==lat.length)throw Error('Prakiraan tidak lengkap.');
 return Response.json({fetchedAt:new Date().toISOString(),source:'Open-Meteo Weather / Marine',points:lat.map((x,i)=>({lat:+x,lon:+lon[i],wind:w[i],marine:m[i]}))},{headers:{'Cache-Control':'public,max-age=300'}});
 }catch(error){
  const e=error as Error&{code?:string;product?:string;status?:number};
  const code=e.code||(e.name==='TimeoutError'?'UPSTREAM_TIMEOUT':'UPSTREAM_CONNECTION');
  console.error('weather-voyage',JSON.stringify({code,product:e.product,status:e.status,detail:e.message}));
  return Response.json({code,product:e.product,upstreamStatus:e.status,message:'Gagal mengambil prakiraan '+(e.product==='marine'?'arus/gelombang':'angin')+' ('+code+(e.status?' '+e.status:'')+'). Coba hitung ulang.'},{status:502,headers:{'Cache-Control':'no-store'}});
 }

}
