import {sampleWeather,validPoint} from '../../../lib/weather/pandu.mjs';

export async function POST(request:Request) {
  const point = await request.json().catch(()=>null);
  if (!validPoint(point)) return Response.json({message:'Waktu ISO berzona dan koordinat numerik wajib valid.'},{status:400});
  const result=await sampleWeather(new URL(request.url).origin,point);
  return Response.json({...result,fetchedAt:new Date().toISOString()},{headers:{'Cache-Control':'no-store'}});
}
