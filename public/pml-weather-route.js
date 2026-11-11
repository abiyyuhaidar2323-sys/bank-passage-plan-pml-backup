import {sampleWeather} from './pml-weather-api.js?v=1';
import {splitRoute} from './weather-eta-core.js?v=5';

const kinds=['wind','wave','current'];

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
  for(const row of samples){
    signal.throwIfAborted();
    const eta=start+row.distance/speed*3600000;
    const data=await Promise.allSettled(kinds.map(kind=>sampleWeather(kind,row,eta,signal)));
    signal.throwIfAborted();
    output.push({...row,eta,data:data.map(result=>result.status==='fulfilled'?result.value:null)});
    onProgress?.(output.length,samples.length);
  }
  return output;
}
