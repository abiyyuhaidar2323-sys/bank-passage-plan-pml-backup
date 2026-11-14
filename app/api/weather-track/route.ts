import {sampleWeather,validPoint} from '../../../lib/weather/pandu.mjs';

export async function POST(request:Request) {
  const body = await request.json().catch(()=>null) as {points?:any[]} | null;
  const points=body?.points;
  if(!Array.isArray(points)||points.length<1||points.length>4||
    points.some(p=>!validPoint(p)||Date.parse(p.timestamp)>Date.now()+3600000))
    return Response.json({message:'Kirim 1–4 titik AIS dengan waktu dan koordinat yang valid.'},{status:400});
  const origin=new URL(request.url).origin;
  const rows=[];
  for(const point of points)rows.push(await sampleWeather(origin,point));
  return Response.json({source:'PML Weather · ERA5, ECMWF IFS dan Copernicus Marine',points:rows,
    warnings:[...new Set(rows.flatMap(p=>p.warnings))]},{headers:{'Cache-Control':'no-store'}});
}
