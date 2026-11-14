type TrackPoint={timestamp:string;lat:number;lon:number;speed?:number|null;heading?:number|null;rpm?:Array<number|null>};
type TimedPoint=Omit<TrackPoint,'timestamp'>&{timestamp:number};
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
function hasWind(hourly:any,when:number){return nearest(hourly,when,'wind_speed_10m')!==null;}
async function windHistory(base:Record<string,string>,group:TimedPoint[],first:number){
 const query={...base,hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn',cell_selection:'sea'};
 const urls=[
  ['historical-forecast','https://historical-forecast-api.open-meteo.com/v1/forecast?'+new URLSearchParams(query)],
  ['historical-weather','https://archive-api.open-meteo.com/v1/archive?'+new URLSearchParams(query)],
  ['recent-forecast-archive','https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:base.latitude,longitude:base.longitude,timezone:'GMT',timeformat:'unixtime',hourly:query.hourly,wind_speed_unit:'kn',cell_selection:'sea',past_days:String(Math.min(92,Math.max(1,Math.ceil((Date.now()-first)/86400000)+1))),forecast_days:'1'})]
 ];
 let lastError:unknown=null;const result:any[]=Array(group.length).fill(null);
 for(const [source,url] of urls){
  let values:any[];try{values=asList(await fetchCached(url),group.length);}catch(error){lastError=error;continue;}
  group.forEach((point,i)=>{if(result[i]||!values[i]?.hourly)return;if(hasWind(values[i].hourly,point.timestamp))result[i]={...values[i],_source:source};});
  if(result.every(Boolean))break;
 }
 if(result.every(Boolean))return result;
 if(result.some(Boolean))return result;
 if(lastError)throw lastError;
 return result;
}
export async function POST(request:Request){
 try{
  const body=await request.json() as {points?:TrackPoint[]};const points=body.points;
  if(!Array.isArray(points)||points.length<1||points.length>120)return Response.json({message:'Pilih riwayat dengan 1–120 titik. Muat periode AIS yang lebih pendek bila perlu.'},{status:400});
  const clean=points.map(p=>({timestamp:Date.parse(p.timestamp),lat:+p.lat,lon:+p.lon,speed:p.speed??null,heading:p.heading??null,rpm:Array.isArray(p.rpm)?p.rpm.slice(0,3).map(x=>Number.isFinite(x)?x:null):[]}));
  if(clean.some(p=>!Number.isFinite(p.timestamp)||!Number.isFinite(p.lat)||Math.abs(p.lat)>85||!Number.isFinite(p.lon)||Math.abs(p.lon)>180))return Response.json({message:'Titik AIS atau waktunya tidak valid.'},{status:400});
  const first=Math.min(...clean.map(p=>p.timestamp)),last=Math.max(...clean.map(p=>p.timestamp));
  if(last-first>92*86400000||last>Date.now()+3600000)return Response.json({message:'Riwayat cuaca dibatasi maksimal 92 hari dan tidak dapat memakai waktu masa depan.'},{status:400});
  const start=date(first),end=date(last),out:any[]=[],warnings:string[]=[];
  for(let offset=0;offset<clean.length;offset+=8){
   const group=clean.slice(offset,offset+8),base={latitude:group.map(p=>p.lat.toFixed(4)).join(','),longitude:group.map(p=>p.lon.toFixed(4)).join(','),start_date:start,end_date:end,timezone:'GMT',timeformat:'unixtime'};
   const marineUrl='https://marine-api.open-meteo.com/v1/marine?'+new URLSearchParams({...base,hourly:'wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction',velocity_unit:'kn',cell_selection:'sea'});
   const [weatherResult,marineResult]=await Promise.allSettled([windHistory(base,group,first),fetchCached(marineUrl)]);
   const winds=weatherResult.status==='fulfilled'?weatherResult.value:[];
   const seas=marineResult.status==='fulfilled'?asList(marineResult.value,group.length):[];
   if(weatherResult.status==='rejected')warnings.push('Data angin historis sementara tidak tersedia.');
   else if(winds.some(w=>!w))warnings.push('Sebagian titik tidak memiliki data angin pada jam laporan AIS.');
   if(marineResult.status==='rejected')warnings.push('Data gelombang/arus historis sementara tidak tersedia.');
   group.forEach((point,i)=>{
    const wind=winds[i]?.hourly,sea=seas[i]?.hourly;
    out.push({timestamp:new Date(point.timestamp).toISOString(),lat:point.lat,lon:point.lon,speed:point.speed,heading:point.heading,rpm:point.rpm,
     weather:{windSpeed:nearest(wind,point.timestamp,'wind_speed_10m'),windDirection:nearest(wind,point.timestamp,'wind_direction_10m'),windSource:winds[i]?._source||null,waveHeight:nearest(sea,point.timestamp,'wave_height'),waveDirection:nearest(sea,point.timestamp,'wave_direction'),wavePeriod:nearest(sea,point.timestamp,'wave_period'),currentSpeed:nearest(sea,point.timestamp,'ocean_current_velocity'),currentDirection:nearest(sea,point.timestamp,'ocean_current_direction')}});
   });
  }
  return Response.json({source:'Open-Meteo · historical forecast/reanalysis fallback + Marine model',method:'nearest hourly model value at AIS report time and position',fetchedAt:new Date().toISOString(),range:{start,end},warnings:[...new Set(warnings)],points:out},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){console.error('weather-track',error);return Response.json({message:error instanceof Error?error.message:'Gagal mengambil cuaca historis Open-Meteo.'},{status:502,headers:{'Cache-Control':'no-store'}});}
}
