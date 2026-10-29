const endpoint='https://wmts.marine.copernicus.eu/teroWmts/';
const datasets={current:'GLOBAL_ANALYSISFORECAST_PHY_001_024/cmems_mod_glo_phy-cur_anfc_0.083deg_PT6H-i_202406',wave:'GLOBAL_ANALYSISFORECAST_WAV_001_027/cmems_mod_glo_wav_anfc_0.083deg_PT3H-i_202411'};
export async function GET(request:Request){
 const q=new URL(request.url).searchParams,kind=q.get('kind');if(kind!=='current'&&kind!=='wave')return Response.json({error:'Layer tidak tersedia'},{status:400});
 const dataset=datasets[kind],variable=kind==='current'?'sea_water_velocity':q.get('direction')==='1'?'VMDR':'VHM0';
 try{
  const params=new URLSearchParams({SERVICE:'WMTS',VERSION:'1.0.0'});let url;
  if(q.get('mode')==='meta'){params.set('REQUEST','GetCapabilities');url=endpoint+dataset+'?'+params;}
  else{
   const lat=Number(q.get('lat')),lon=Number(q.get('lon')),time=q.get('time')||'';
   if(!q.has('lat')||!q.has('lon')||!Number.isFinite(lat)||Math.abs(lat)>85||!Number.isFinite(lon)||Math.abs(lon)>180||!/^\d{4}-\d{2}-\d{2}T\d{2}:00:00\.000Z$/.test(time))return Response.json({error:'Koordinat/waktu tidak valid'},{status:400});
   const z=8,scale=256*2**z,x=(lon+180)/360*scale,y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*scale;
   Object.entries({REQUEST:'GetFeatureInfo',LAYER:dataset+'/'+variable,TILEMATRIXSET:'EPSG:3857',TILEMATRIX:String(z),TILECOL:String(Math.floor(x/256)),TILEROW:String(Math.floor(y/256)),I:String(Math.floor(x%256)),J:String(Math.floor(y%256)),INFOFORMAT:'application/json',TIME:time}).forEach(([k,v])=>params.set(k,v));url=endpoint+'?'+params;
  }
  const response=await fetch(url,{signal:AbortSignal.timeout(18000)});if(!response.ok)throw Error();
  const body=await response.text();if(body.length>1000000)throw Error();
  if(q.get('mode')==='meta')return new Response(body,{headers:{'Content-Type':'application/xml','Cache-Control':'public,max-age=1800'}});
  const data=JSON.parse(body),p=data.features?.[0]?.properties;
  return Response.json({value:typeof p?.value==='number'?p.value:null,units:p?.units||'',u:p?.component1Value??null,v:p?.component2Value??null},{headers:{'Cache-Control':'public,max-age=300'}});
 }catch{return Response.json({error:'Copernicus belum menyediakan respons untuk waktu/lokasi ini.'},{status:502});}
}
