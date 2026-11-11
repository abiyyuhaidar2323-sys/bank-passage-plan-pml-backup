import {fetchVoyageWeather} from './weather-eta-api.js?v=3';
import {weatherAt} from './weather-eta-core.js?v=5';
const cache=new Map(),key=p=>p.lat.toFixed(5)+','+p.lon.toFixed(5);
export function forecastRange(point){
 const products=[point.wind,point.marine];
 const ranges=products.map(p=>p?.hourly?.time).map(t=>Array.isArray(t)&&t.length?{from:t[0]*1000,to:t.at(-1)*1000}:null);
 if(ranges.some(r=>!r))throw Error('Slot prakiraan tidak tersedia.');
 return {from:Math.max(...ranges.map(r=>r.from)),to:Math.min(...ranges.map(r=>r.to))};
}
export function createForecastSampler(segments,{signal,onProgress=()=>{},fetcher=fetchVoyageWeather,departure}={}){
 const singles=new Map(),responses=new Map(),indices=new Map(segments.map((s,i)=>[s,i])),byKey=new Map(segments.map((s,i)=>[key(s),i]));let range=null,fetchedAt=null,locations=0,recoveredSamples=0;
 const abort=()=>{if(signal?.aborted)throw new DOMException('Dibatalkan','AbortError');};
 async function point(segment){
  abort();const i=indices.get(segment)??byKey.get(key(segment));if(i==null)throw Error('Segmen prakiraan tidak dikenali.');const first=Math.floor(i/8)*8;
  if(singles.has(i))return singles.get(i);
  if(!responses.has(first)){
   const batch=segments.slice(first,first+8),keys=batch.map(p=>key(p)+'|'+(departure??'forecast'));
   if(!keys.every(k=>cache.has(k)&&Date.now()-cache.get(k).cachedAt<300000)){
    onProgress(i+1,segments.length);let data;
    try{data=await fetcher(batch,signal,departure);}catch(error){
     abort();if(batch.length===1||/429/.test(error.message))throw error;
     const single=await fetcher([segment],signal,departure);abort();
     if(single.points?.length!==1)throw error;
     const sample=single.points[0],r=forecastRange(sample);singles.set(i,sample);locations++;range=range?{from:Math.max(range.from,r.from),to:Math.min(range.to,r.to)}:r;fetchedAt=Date.parse(single.fetchedAt)||fetchedAt;return sample;
    }abort();
    if(data.points?.length!==batch.length)throw Error('Respons lokasi prakiraan tidak lengkap.');
    data.points.forEach((p,j)=>cache.set(keys[j],{...p,cachedAt:Date.now(),fetchedAt:data.fetchedAt}));while(cache.size>512)cache.delete(cache.keys().next().value);
   }
   const points=keys.map(k=>cache.get(k));
   for(const p of points){let r;try{r=forecastRange(p);}catch{continue;}range=range?{from:Math.max(range.from,r.from),to:Math.min(range.to,r.to)}:r;const time=Date.parse(p.fetchedAt);if(Number.isFinite(time))fetchedAt=fetchedAt==null?time:Math.min(fetchedAt,time);locations++;}
   responses.set(first,points);
  }
  return responses.get(first)[i-first];
 }
 return {point,async sample(segment,time){const w=weatherAt(await point(segment),time);if(w.gapInterpolated)recoveredSamples++;return w;},get metadata(){return {range,fetchedAt,locations,recoveredSamples};}};
}
