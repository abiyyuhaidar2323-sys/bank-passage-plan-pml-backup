import {fetchWeatherBatch} from './weather-eta-api.js?v=15';

const BATCH_SIZE=4;
export function createForecastSampler(segments,{signal,onProgress=()=>{},baseline=4,fetcher=fetchWeatherBatch}={}){
 const byIndex=new Map(),sources=new Set(),pending=new Map();
 const indices=new Map(segments.map((s,i)=>[s,i]));
 let fetchedAt=null,from=Infinity,to=-Infinity;
 function remember(data){
  const w=data.weather,provenance=[w.windSource,w.waveSource,w.currentSource];
  for(const p of provenance){if(p?.source)sources.add(p.source);if(Number.isFinite(p?.from))from=Math.min(from,p.from);if(Number.isFinite(p?.to))to=Math.max(to,p.to);}
  fetchedAt=Date.parse(data.fetchedAt)||Date.now();
  return {wind:w.windSpeed,windFrom:w.windDirection,wave:w.waveHeight,waveFrom:w.waveDirection,
   period:w.wavePeriod,current:w.currentSpeed,currentTo:w.currentDirection,
   slotFrom:Math.min(...provenance.map(p=>p?.from??Infinity)),slotTo:Math.max(...provenance.map(p=>p?.to??-Infinity))};
 }
 async function loadBatch(index,time){
  signal?.throwIfAborted();
  const first=Math.floor(index/BATCH_SIZE)*BATCH_SIZE,last=Math.min(first+BATCH_SIZE,segments.length),key=first;
  if(pending.has(key))return pending.get(key);
  const job=(async()=>{
   const anchor=segments[index],points=segments.slice(first,last).map((segment,j)=>{
    const segmentIndex=first+j,offset=((segment.total-segment.dist/2)-(anchor.total-anchor.dist/2))/baseline*3600000;
    return {lat:segment.lat,lon:segment.lon,timestamp:new Date(time+offset).toISOString()};
   });
   onProgress(first+1,last,segments.length);
   const rows=await fetcher(points,signal);signal?.throwIfAborted();
   for(let j=0;j<rows.length;j++)byIndex.set(first+j,remember(rows[j]));
   onProgress(first+1,last,segments.length);
   return rows;
  })().finally(()=>pending.delete(key));
  pending.set(key,job);return job;
 }
 async function sample(segment,time){
  signal?.throwIfAborted();
  const index=indices.get(segment);if(index==null)throw Error('Segmen prakiraan tidak dikenali.');
  if(!byIndex.has(index))await loadBatch(index,time);
  const weather=byIndex.get(index);if(!weather)throw Error('Data prakiraan segmen tidak ditemukan.');
  return weather;
 }
 return {sample,get metadata(){return {range:Number.isFinite(from)&&Number.isFinite(to)?{from,to}:null,
  fetchedAt,locations:byIndex.size,sources:[...sources],batchSize:BATCH_SIZE};}};
}
