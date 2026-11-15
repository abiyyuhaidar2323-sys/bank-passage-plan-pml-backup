import {createOpenMeteoSampler,validPoint} from '../../../lib/weather/openmeteo.mjs';

export async function POST(request:Request){
  const body=await request.json().catch(()=>null) as {points?:any[]}|null,points=body?.points;
  if(!Array.isArray(points)||points.length<1||points.length>8||points.some(point=>!validPoint(point)))
    return Response.json({message:'Kirim 1–8 titik Open-Meteo dengan waktu dan koordinat valid.'},{status:400});
  try{
    const times=points.map(point=>Date.parse(point.timestamp));
    const sampler=await createOpenMeteoSampler(points,{from:Math.min(...times)-3600000,to:Math.max(...times)+3600000,signal:request.signal});
    const rows=await Promise.all(points.map((point,i)=>sampler.sample(point,times[i])));
    return Response.json({source:'Open-Meteo Weather + Marine',points:rows,warnings:[]},{headers:{'Cache-Control':'no-store'}});
  }catch(error){return Response.json({message:(error as Error).message||'Open-Meteo gagal dimuat.'},{status:502});}
}
