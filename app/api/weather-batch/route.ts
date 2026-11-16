import {sampleWeather,validPoint} from '../../../lib/weather/pandu.mjs';

// A route batch amortizes provider metadata and grid-chunk work across nearby
// samples. Keep concurrency bounded so one long passage does not overload the
// public model providers.
export async function POST(request:Request) {
  const body=await request.json().catch(()=>null) as {points?:any[],mode?:string} | null;
  const points=body?.points;
  if(!Array.isArray(points)||points.length<1||points.length>8||points.some(p=>!validPoint(p)))
    return Response.json({message:'Kirim 1–8 titik cuaca dengan waktu ISO berzona dan koordinat valid.'},{status:400});
  const origin=new URL(request.url).origin,rows:any[]=new Array(points.length);
  const passagePlan=body?.mode==='passage-plan';
  const passage=body?.mode==='passage-simulation'||passagePlan,routeCheck=body?.mode==='route-check';
  const passagePlanNow=passagePlan?Date.now():undefined;
  const scoped=body?.mode==='ais-history'||passage||routeCheck;
  const aisContext=scoped?{chunks:new Map(),marine:new Map(),decoded:new WeakMap(),passageForecast:passage||routeCheck,coastalWave:passage}:undefined;
  let cursor=0;
  async function worker(){
    while(cursor<points.length){const i=cursor++;rows[i]=await sampleWeather(origin,points[i],{includePressure:false,aisContext,passagePlanNow});}
  }
  await Promise.all(Array.from({length:Math.min(2,points.length)},worker));
  return Response.json({source:'PML Weather · ERA5/ERA5T, ECMWF IFS, Copernicus Marine',points:rows,
    warnings:[...new Set(rows.flatMap(p=>p.warnings))]},{headers:{'Cache-Control':'no-store'}});
}
