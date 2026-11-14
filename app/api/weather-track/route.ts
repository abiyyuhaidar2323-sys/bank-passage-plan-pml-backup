type TrackPoint={timestamp:string;lat:number;lon:number;speed?:number|null;heading?:number|null};
const productCache=new Map<string,{body:any;at:number}>();
async function fetchCached(url:string){
 const hit=productCache.get(url);if(hit&&Date.now()-hit.at<3600000)return hit.body;
 const edge=(globalThis as typeof globalThis&{caches?:{default?:Cache}}).caches?.default, key='https://pml-weather-cache.invalid/track?url='+encodeURIComponent(url);
 try{const saved=await edge?.match(key);if(saved)return await saved.json();}catch{}
 const response=await fetch(url,{signal:AbortSignal.timeout(25000),headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('Open-Meteo HTTP '+response.status);
 const data=await response.json();productCache.set(url,{body:data,at:Date.now()});while(productCache.size>64)productCache.delete(productCache.keys().next().value!);
 try{await edge?.put(key,new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json','Cache-Control':'public,max-age=3600'}}));}catch{}
 return data;
}
const date=(ms:number)=>new Date(ms).toISOString().slice(0,10);
const asList=(data:any,count:number)=>Array.isArray(data)?data:(count===1?[data]:[]);
const nearest=(hourly:any,when:number,key:string)=>{
 const times=hourly?.time,values=hourly?.[key];if(!Array.isArray(times)||!Array.isArray(values))return null;
 let best=-1,gap=Infinity;for(let i=0;i<times.length;i++){const t=typeof times[i]==='number'?times[i]*1000:Date.parse(times[i]);const d=Math.abs(t-when);if(d<gap){gap=d;best=i;}}
 return best>=0&&gap<=90*60*1000&&Number.isFinite(values[best])?values[best]:null;
};
export async function POST(request:Request){
 try{
  const body=await request.json() as {points?:TrackPoint[]};const points=body.points;
  if(!Array.isArray(points)||points.length<1||points.length>120)return Response.json({message:'Pilih riwayat dengan 1–120 titik. Muat periode AIS yang lebih pendek bila perlu.'},{status:400});
  const clean=points.map(p=>({timestamp:Date.parse(p.timestamp),lat:+p.lat,lon:+p.lon,speed:p.speed??null,heading:p.heading??null}));
  if(clean.some(p=>!Number.isFinite(p.timestamp)||!Number.isFinite(p.lat)||Math.abs(p.lat)>85||!Number.isFinite(p.lon)||Math.abs(p.lon)>180))return Response.json({message:'Titik AIS atau waktunya tidak valid.'},{status:400});
  const first=Math.min(...clean.map(p=>p.timestamp)),last=Math.max(...clean.map(p=>p.timestamp));
  if(last-first>92*86400000||last>Date.now()+3600000)return Response.json({message:'Riwayat cuaca dibatasi maksimal 92 hari dan tidak dapat memakai waktu masa depan.'},{status:400});
  const start=date(first),end=date(last),out:any[]=[],warnings:string[]=[];
  for(let offset=0;offset<clean.length;offset+=8){
   const group=clean.slice(offset,offset+8),base={latitude:group.map(p=>p.lat.toFixed(4)).join(','),longitude:group.map(p=>p.lon.toFixed(4)).join(','),start_date:start,end_date:end,timezone:'GMT',timeformat:'unixtime'};
   const weatherUrl='https://historical-forecast-api.open-meteo.com/v1/forecast?'+new URLSearchParams({...base,hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn'});
   const marineUrl='https://marine-api.open-meteo.com/v1/marine?'+new URLSearchParams({...base,hourly:'wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction',velocity_unit:'kn',cell_selection:'sea'});
   const [weatherResult,marineResult]=await Promise.allSettled([fetchCached(weatherUrl),fetchCached(marineUrl)]);
   const winds=weatherResult.status==='fulfilled'?asList(weatherResult.value,group.length):[];
   const seas=marineResult.status==='fulfilled'?asList(marineResult.value,group.length):[];
   if(weatherResult.status==='rejected')warnings.push('Data angin historis sementara tidak tersedia.');
   if(marineResult.status==='rejected')warnings.push('Data gelombang/arus historis sementara tidak tersedia.');
   group.forEach((point,i)=>{
    const wind=winds[i]?.hourly,sea=seas[i]?.hourly;
    out.push({timestamp:new Date(point.timestamp).toISOString(),lat:point.lat,lon:point.lon,speed:point.speed,heading:point.heading,
     weather:{windSpeed:nearest(wind,point.timestamp,'wind_speed_10m'),windDirection:nearest(wind,point.timestamp,'wind_direction_10m'),waveHeight:nearest(sea,point.timestamp,'wave_height'),waveDirection:nearest(sea,point.timestamp,'wave_direction'),wavePeriod:nearest(sea,point.timestamp,'wave_period'),currentSpeed:nearest(sea,point.timestamp,'ocean_current_velocity'),currentDirection:nearest(sea,point.timestamp,'ocean_current_direction')}});
   });
  }
  return Response.json({source:'Open-Meteo Historical Forecast / Marine model',method:'nearest hourly model value at AIS report time and position',fetchedAt:new Date().toISOString(),range:{start,end},warnings:[...new Set(warnings)],points:out},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){console.error('weather-track',error);return Response.json({message:error instanceof Error?error.message:'Gagal mengambil cuaca historis Open-Meteo.'},{status:502,headers:{'Cache-Control':'no-store'}});}
}
