import {sampleAisWeather} from '../../../public/openmeteo-pandu.js';

export async function POST(request:Request){
 const body=await request.json().catch(()=>null);
 const points=body?.points;
 if(!Array.isArray(points)||points.length<1||points.length>8||points.some(point=>!point||typeof point!=='object'))
  return Response.json({message:'Kirim 1–8 titik AIS.'},{status:400});
 const rows=await sampleAisWeather(points,{signal:request.signal});
 return Response.json({points:rows},{headers:{'Cache-Control':'no-store'}});
}
