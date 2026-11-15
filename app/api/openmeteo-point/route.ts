import {sampleOpenMeteoWeather,validPoint} from '../../../lib/weather/openmeteo.mjs';

export async function POST(request:Request){
  const point=await request.json().catch(()=>null);
  if(!validPoint(point))return Response.json({message:'Waktu ISO berzona dan koordinat numerik wajib valid.'},{status:400});
  try{
    const result=await sampleOpenMeteoWeather(point,{signal:request.signal});
    return Response.json({...result,source:'Open-Meteo Weather + Marine',fetchedAt:new Date().toISOString()},{headers:{'Cache-Control':'no-store'}});
  }catch(error){return Response.json({message:(error as Error).message||'Open-Meteo gagal dimuat.'},{status:502});}
}
