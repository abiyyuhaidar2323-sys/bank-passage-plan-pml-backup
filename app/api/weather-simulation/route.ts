import {profile,integrate} from '../../../public/weather-eta-core.js';
import {sampleWeather,validPoint} from '../../../lib/weather/pandu.mjs';

type Segment={lat:number;lon:number;course:number;dist:number;total:number;waypoint:string;end:boolean;start:{lat:number;lon:number};endPoint:{lat:number;lon:number}};
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);

export async function POST(request:Request) {
  const body=await request.json().catch(()=>null) as any;
  const segments=body?.segments as Segment[]|undefined,raw=body?.profile;
  const start=typeof body?.start==='string'?Date.parse(body.start):NaN;
  if(!Array.isArray(segments)||segments.length<1||segments.length>2000||!Number.isFinite(start)||
    !raw||typeof raw.condition!=='string'||!finite(raw.baseline)||typeof raw.vessel!=='string'||typeof raw.method!=='string')
    return Response.json({message:'Rute, profil kapal, atau waktu keberangkatan tidak valid.'},{status:400});
  const stamp=new Date(start).toISOString();
  const goodPosition=(p:any)=>p&&validPoint({lat:p.lat,lon:p.lon,timestamp:stamp});
  if(segments.some(s=>!s||!goodPosition(s)||!goodPosition(s.start)||!goodPosition(s.endPoint)||
    !finite(s.course)||!finite(s.dist)||s.dist<=0||!finite(s.total)||typeof s.waypoint!=='string'||typeof s.end!=='boolean'))
    return Response.json({message:'Ada geometri segmen passage plan yang tidak lengkap.'},{status:400});
  let vesselProfile;
  try{vesselProfile=profile(raw.condition,raw.baseline,raw.vessel,raw.method);}
  catch(error){return Response.json({message:(error as Error).message},{status:400});}

  const encoder=new TextEncoder(),origin=new URL(request.url).origin;
  const indexBySegment=new Map(segments.map((segment,index)=>[segment,index])),prefetched=new Set<number>();
  const stream=new ReadableStream<Uint8Array>({
    async start(controller){
      let closed=false,lastProgress=0,from=Infinity,to=-Infinity;
      const sources=new Set<string>();
      const send=(value:unknown)=>{if(!closed)controller.enqueue(encoder.encode(JSON.stringify(value)+'\n'));};
      try{
        const result=await integrate(segments,vesselProfile,start,async(segment,time)=>{
          // Warm the next spatial/time slab while this segment converges.
          // The ETA is only a prefetch hint; integration still samples the
          // exact converged timestamp before publishing any result.
          const index=indexBySegment.get(segment),next=index===undefined?undefined:segments[index+1];
          if(next&&!prefetched.has(index!)){
            prefetched.add(index!);
            const midpoint=time+(segment.dist+next.dist)/(2*vesselProfile.baseline)*3600000;
            void sampleWeather(origin,{lat:next.lat,lon:next.lon,timestamp:new Date(midpoint).toISOString()},{includePressure:false}).catch(()=>{});
          }
          const point=await sampleWeather(origin,{lat:segment.lat,lon:segment.lon,timestamp:new Date(time).toISOString()},{includePressure:false});
          if(!point.complete)throw Object.assign(Error('Cuaca belum lengkap: '+point.missing.join(', ')+'. '+point.warnings.join(' ')),{code:'FORECAST_MISSING'});
          const w=point.weather,provenance=[w.windSource,w.waveSource,w.currentSource];
          for(const source of provenance){if(source?.source)sources.add(source.source);if(Number.isFinite(source?.from))from=Math.min(from,source.from);if(Number.isFinite(source?.to))to=Math.max(to,source.to);}
          return {wind:w.windSpeed,windFrom:w.windDirection,wave:w.waveHeight,waveFrom:w.waveDirection,
            period:w.wavePeriod,current:w.currentSpeed,currentTo:w.currentDirection,
            slotFrom:Math.min(...provenance.map(x=>x?.from??Infinity)),slotTo:Math.max(...provenance.map(x=>x?.to??-Infinity))};
        },request.signal,(done,total)=>{
          if(done-lastProgress>=4||done===total){send({type:'progress',done,total});lastProgress=done;}
        });
        send({type:'done',result,metadata:{range:Number.isFinite(from)&&Number.isFinite(to)?{from,to}:null,
          fetchedAt:Date.now(),locations:result.rows.length,sources:[...sources]}});
      }catch(error){send({type:'error',message:(error as Error).message||'Simulasi cuaca gagal.'});}
      finally{closed=true;try{controller.close();}catch{}}
    },
    cancel(){closed=true;},
  });
  return new Response(stream,{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'}});
}
