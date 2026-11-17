import {profile,integrate} from '../../../public/weather-eta-core.js';
import {runWeatherSampler} from '../../../lib/weather/run-provider.mjs';
import {validPoint} from '../../../lib/weather/pandu.mjs';

type Segment={lat:number;lon:number;course:number;dist:number;total:number;waypoint:string;end:boolean;start:{lat:number;lon:number};endPoint:{lat:number;lon:number}};
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);

export function POST(request:Request) {return simulate(request);}

export async function simulate(request:Request,referenceTime=Date.now(), context?: any, recordWeather?: (ms:number)=>void) {
  const body=await request.json().catch(()=>null) as any;
  const segments=body?.segments as Segment[]|undefined,raw=body?.profile,state=body?.state;
  const start=typeof body?.start==='string'?Date.parse(body.start):NaN;
  const offset=Number.isInteger(body?.offset)?body.offset:0,totalSegments=Number.isInteger(body?.totalSegments)?body.totalSegments:segments?.length;
  const totalDistance=finite(body?.totalDistance)?body.totalDistance:segments?.at(-1)?.total;
  if(!Array.isArray(segments)||segments.length<1||segments.length>2000||!Number.isFinite(start)||
    !Number.isInteger(totalSegments)||totalSegments<segments.length||totalSegments>2000||!Number.isFinite(totalDistance)||totalDistance<=0||
    !Number.isInteger(offset)||offset<0||offset+segments.length>totalSegments||
    (state&&(!finite(state.time)||!finite(state.nextHour)||!finite(state.covered)||state.covered<0||
      typeof state.initialEmitted!=='boolean'||state.time<start||state.nextHour<=state.time))||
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

  const provider=body?.provider??'pml';
  if(provider!=='pml'&&provider!=='open-meteo')return Response.json({message:'Sumber cuaca tidak valid.'},{status:400});
  const passagePlanNow=body?.mode==='passage-plan'?referenceTime:undefined;
  const encoder=new TextEncoder();
  const origin=new URL(request.url).origin;
  let closed=false;
  const stream=new ReadableStream<Uint8Array>({
    async start(controller){
      let lastProgress=0,from=Infinity,to=-Infinity;
      const sources=new Set<string>();
      const send=(value:unknown)=>{if(!closed)controller.enqueue(encoder.encode(JSON.stringify(value)+'\n'));};
      try{
        const aisContext=context??{chunks:new Map(),marine:new Map(),decoded:new WeakMap(),passageForecast:true,coastalWave:true};
        const sample=runWeatherSampler(provider,origin,{includePressure:false,aisContext,passagePlanNow},request.signal);
        const result=await integrate(segments,vesselProfile,start,async(segment,time)=>{
          const reading=Date.now();
          const point=await sample({lat:segment.lat,lon:segment.lon,timestamp:new Date(time).toISOString()})
            .finally(()=>recordWeather?.(Date.now()-reading));
          if(!point.complete)throw Object.assign(Error('Cuaca belum lengkap: '+point.missing.join(', ')+(point.warnings.length?' · '+point.warnings.join(' · '):'')),{code:'FORECAST_MISSING',sampleTime:time});
          const w=point.weather,provenance=[w.windSource,w.waveSource,w.currentSource];
          for(const source of provenance){if(source?.source)sources.add(source.source);if(Number.isFinite(source?.from))from=Math.min(from,source.from);if(Number.isFinite(source?.to))to=Math.max(to,source.to);}
          return {wind:w.windSpeed,windFrom:w.windDirection,wave:w.waveHeight,waveFrom:w.waveDirection,
            period:w.wavePeriod,current:w.currentSpeed,currentTo:w.currentDirection,windSource:w.windSource?.source,waveSource:w.waveSource,currentSource:w.currentSource?.source,
            slotFrom:Math.min(...provenance.map(x=>x?.from??Infinity)),slotTo:Math.max(...provenance.map(x=>x?.to??-Infinity))};
        },request.signal,(done,total)=>{
          if(done>lastProgress){send({type:'progress',done,total});lastProgress=done;}
        },{...state,total:totalDistance,progressOffset:offset,progressTotal:totalSegments});
        send({type:'done',result,metadata:{range:Number.isFinite(from)&&Number.isFinite(to)?{from,to}:null,
          fetchedAt:Date.now(),locations:result.rows.length,sources:[...sources]}});
      }catch(error){send({type:'error',message:(error as Error).message||'Simulasi cuaca gagal.'});}
      finally{closed=true;try{controller.close();}catch{}}
    },
    cancel(){closed=true;},
  });
  return new Response(stream,{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'}});
}
