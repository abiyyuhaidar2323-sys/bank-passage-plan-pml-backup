import {fetchPointWeather} from './weather-eta-api.js?v=9';

export function createForecastSampler(segments,{signal,onProgress=()=>{},fetcher=fetchPointWeather}={}){
 const cache=new Map(),sources=new Set();
 const indices=new Map(segments.map((s,i)=>[s,i]));
 let fetchedAt=null,from=Infinity,to=-Infinity;
 async function sample(segment,time){
  signal?.throwIfAborted();
  const key=[segment.lat,segment.lon,time].join('|');
  let data=cache.get(key);
  if(!data){
   onProgress((indices.get(segment)??0)+1,segments.length);
   data=await fetcher(segment,time,signal);
   cache.set(key,data);
   fetchedAt=Date.parse(data.fetchedAt);
  }
  const w=data.weather, provenance=[w.windSource,w.waveSource,w.currentSource];
  const slotFrom=Math.min(...provenance.map(p=>p.from)),slotTo=Math.max(...provenance.map(p=>p.to));
  for(const p of provenance)sources.add(p.source);
  from=Math.min(from,slotFrom);
  to=Math.max(to,slotTo);
  return {wind:w.windSpeed,windFrom:w.windDirection,wave:w.waveHeight,waveFrom:w.waveDirection,
   period:w.wavePeriod,current:w.currentSpeed,currentTo:w.currentDirection,slotFrom,slotTo};
 }
 return {sample,get metadata(){return {range:cache.size?{from,to}:null,fetchedAt,locations:cache.size,sources:[...sources]};}};
}
