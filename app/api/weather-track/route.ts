import {createOpenMeteoSampler,validPoint} from '../../../lib/weather/openmeteo.mjs';

export async function POST(request:Request) {
  const body = await request.json().catch(()=>null) as {points?:any[]} | null;
  const points=body?.points;
  if(!Array.isArray(points)||points.length<1||points.length>4||
    points.some(p=>!validPoint(p)||Date.parse(p.timestamp)>Date.now()+3600000))
    return Response.json({message:'Kirim 1–4 titik AIS dengan waktu dan koordinat yang valid.'},{status:400});
  try{
    const times=points.map(point=>Date.parse(point.timestamp));
    const sampler=await createOpenMeteoSampler(points,{from:Math.min(...times)-3600000,to:Math.max(...times)+3600000,signal:request.signal});
    const rows=await Promise.all(points.map((point,i)=>sampler.sample(point,times[i])));
    return Response.json({source:'Open-Meteo Weather + Marine',points:rows,warnings:[]},{headers:{'Cache-Control':'no-store'}});
  }catch(error){return Response.json({message:(error as Error).message||'Open-Meteo historis gagal dimuat.'},{status:502});}
}
