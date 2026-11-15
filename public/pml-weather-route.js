import {fetchWeatherBatch} from './weather-eta-api.js?v=20';
import {splitRoute} from './weather-eta-core.js?v=6';

export async function routeWeather(points, {start,speed,interval,signal,onProgress}) {
  if (!Number.isFinite(start)||!Number.isFinite(speed)||speed<=0||
      !Number.isFinite(interval)||interval<1) throw Error('Isi kecepatan, keberangkatan dan interval yang valid.');
  const legs=splitRoute(points,interval);
  const samples=[{...points[0],distance:0},...legs.map(leg=>({
    ...leg.endPoint,distance:leg.total,
    name:leg.end?leg.waypoint:'Menuju '+leg.waypoint,
  }))];
  if(samples.length>120)throw Error('Maksimal 120 titik. Perbesar interval sampling.');
  const output=[];
  for(let offset=0;offset<samples.length;offset+=8){
    signal.throwIfAborted();
    const batch=samples.slice(offset,offset+8).map(row=>{
      const eta=start+row.distance/speed*3600000;
      return {...row,eta,timestamp:new Date(eta).toISOString()};
    });
    let results;
    try{
      results=await fetchWeatherBatch(batch.map(({lat,lon,timestamp})=>({lat,lon,timestamp})),signal,{allowPartial:true});
    }catch(error){
      signal.throwIfAborted();
      results=batch.map(()=>({weather:{},warnings:[error.message]}));
    }
    signal.throwIfAborted();
    results.forEach((result,index)=>{
      const row=batch[index],w=result.weather,source=x=>x?.source||'PML Weather';
      const data=[
        [w.windSpeed,w.windDirection,null,w.windSource],
        [w.waveHeight,w.waveDirection,w.wavePeriod,w.waveSource],
        [w.currentSpeed,w.currentDirection,null,w.currentSource],
      ].map(([magnitude,direction,period,provenance])=>
        Number.isFinite(magnitude)&&Number.isFinite(direction)?{magnitude,direction,period:period??null,
          source:source(provenance),state:row.eta>=Date.now()||/prakiraan/i.test(source(provenance))?'Prakiraan':'Riwayat',
          ageHours:null,at:row.eta}:null);
      output.push({...row,data,issues:result.warnings??[]});onProgress?.(output.length,samples.length);
    });
  }
  return output;
}

// ETA Pandu Cuaca uses the same PML Weather API as the map and route check.
// Its provider catalogs expose the real valid-time window, including recent
// backdated model slots; no synthetic historical weather is created.
export function createPmlForecastSampler(segments,{signal,onProgress=()=>{}}={}) {
  const kinds=['wind','wave','current'], cache=new Map(), products=new Map();
  let fetchedAt=null, locations=0, coverage=null;
  async function catalog(kind,history=false) {
    const key=kind+(history?'|history':'');
    if(!products.has(key)) products.set(key,(async()=>{
      const response=await fetch('/api/weather?kind='+kind+(history?'&history=1':''),{signal});
      const data=await response.json();
      if(!response.ok||!Array.isArray(data.slots)||!data.slots.length)
        throw Error(data.message||'Cakupan '+kind+' PML Weather API tidak tersedia.');
      return data;
    })());
    return products.get(key);
  }
  const indices=new Map(segments.map((s,i)=>[s,i]));
  async function point(segment) {
    if(signal?.aborted)throw new DOMException('Dibatalkan','AbortError');
    const i=indices.get(segment);if(i==null)throw Error('Segmen prakiraan tidak dikenali.');
    const [wind,windHistory,wave,current]=await Promise.all([catalog('wind'),catalog('wind',true),catalog('wave'),catalog('current')]);
    const range={from:Math.max(windHistory.from,wave.from,current.from),to:Math.min(wind.to,wave.to,current.to)};
    if(!Number.isFinite(range.from)||!Number.isFinite(range.to)||range.from>range.to)
      throw Error('Rentang waktu Wind, Wave, dan Current pada API PML tidak saling tersedia.');
    locations++;
    coverage=coverage?{from:Math.max(coverage.from,range.from),to:Math.min(coverage.to,range.to)}:range;
    onProgress(i+1,segments.length);
    return {segment,range};
  }
  async function sample(segment,time) {
    if(signal?.aborted)throw new DOMException('Dibatalkan','AbortError');
    const id=[segment.lat.toFixed(4),segment.lon.toFixed(4),Math.round(time/3600000)].join('|');
    if(cache.has(id))return cache.get(id);
    const meta=await point(segment);
    if(time<meta.range.from||time>meta.range.to)
      throw Object.assign(Error('Waktu '+new Date(time).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB di luar cakupan PML Weather API ('+new Date(meta.range.from).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' – '+new Date(meta.range.to).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB). API PML menyediakan data model terbaru, bukan arsip cuaca lama.'),{code:'FORECAST_HORIZON'});
    const data=await Promise.all(kinds.map(kind=>sampleWeather(kind,segment,time,signal)));
    if(data.some(x=>!x))throw Object.assign(Error('Wind, Wave, atau Current belum tersedia pada waktu ini di API PML.'),{code:'FORECAST_MISSING'});
    const [wind,wave,current]=data;
    const result={wind:wind.magnitude,windFrom:wind.direction??0,current:current.magnitude,currentTo:current.direction??0,
      wave:wave.magnitude,waveFrom:wave.direction??0,period:wave.period,gapInterpolated:false,
      slotFrom:Math.min(...data.map(x=>x.at)),slotTo:Math.max(...data.map(x=>x.at))};
    cache.set(id,result);fetchedAt=Date.now();return result;
  }
  return {point, sample, get metadata(){return {range:coverage,fetchedAt,locations,recoveredSamples:0};}};
}
