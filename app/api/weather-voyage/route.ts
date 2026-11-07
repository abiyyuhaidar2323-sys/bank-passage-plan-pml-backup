// Bounded public forecast proxy. Same Open-Meteo products as the map layers.
export async function GET(request:Request){
 const q=new URL(request.url).searchParams,lat=(q.get('lat')||'').split(','),lon=(q.get('lon')||'').split(',');
 if(!q.has('lat')||!q.has('lon')||lat.length!==lon.length||lat.length>8||lat.some(x=>!x.trim()||!Number.isFinite(+x)||Math.abs(+x)>85)||lon.some(x=>!x.trim()||!Number.isFinite(+x)||Math.abs(+x)>180))return Response.json({message:'Maksimal 8 koordinat valid per permintaan.'},{status:400});
 const base={latitude:lat.join(','),longitude:lon.join(','),forecast_days:'7',timezone:'GMT',timeformat:'unixtime'};
 async function get(url:string,extra:Record<string,string>){const r=await fetch(url+'?'+new URLSearchParams({...base,...extra}),{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('Prakiraan belum tersedia.');const text=await r.text();if(text.length>2500000)throw Error('Respons prakiraan terlalu besar.');return JSON.parse(text);}
 try{
 const [wind,marine]=await Promise.all([get('https://api.open-meteo.com/v1/forecast',{hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn'}),get('https://marine-api.open-meteo.com/v1/marine',{hourly:'wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction',cell_selection:'sea'})]);
 const w=Array.isArray(wind)?wind:[wind],m=Array.isArray(marine)?marine:[marine];if(w.length!==lat.length||m.length!==lat.length)throw Error('Prakiraan tidak lengkap.');
 return Response.json({fetchedAt:new Date().toISOString(),source:'Open-Meteo Weather / Marine',points:lat.map((x,i)=>({lat:+x,lon:+lon[i],wind:w[i],marine:m[i]}))},{headers:{'Cache-Control':'public,max-age=300'}});
 }catch{return Response.json({message:'Prakiraan cuaca rute gagal dimuat. Coba lagi.'},{status:502});}
}
