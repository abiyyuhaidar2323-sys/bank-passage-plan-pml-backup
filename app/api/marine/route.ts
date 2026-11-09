const endpoint='https://wmts.marine.copernicus.eu/teroWmts/';
const datasets={wind:'WIND_GLO_PHY_L4_NRT_012_004/cmems_obs-wind_glo_phy_nrt_l4_0.125deg_PT1H_202207',current:'GLOBAL_ANALYSISFORECAST_PHY_001_024/cmems_mod_glo_phy-cur_anfc_0.083deg_PT6H-i_202406',wave:'GLOBAL_ANALYSISFORECAST_WAV_001_027/cmems_mod_glo_wav_anfc_0.083deg_PT3H-i_202411'};
const metaCache=new Map<string,{body:string,at:number}>();
async function metadata(dataset:string){const old=metaCache.get(dataset);if(old&&Date.now()-old.at<1800000)return old.body;const r=await fetch(endpoint+dataset+'?SERVICE=WMTS&VERSION=1.0.0&REQUEST=GetCapabilities',{signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error('Metadata unavailable');const body=await r.text();if(body.length>1000000)throw Error('Metadata too large');metaCache.set(dataset,{body,at:Date.now()});return body;}
export async function GET(request:Request){
 const q=new URL(request.url).searchParams,kind=q.get('kind');if(kind!=='current'&&kind!=='wave'&&kind!=='wind')return Response.json({error:'Layer tidak tersedia'},{status:400});
 const dataset=datasets[kind],variable=kind==='wind'?'wind':kind==='current'?'sea_water_velocity':q.get('direction')==='1'?'VMDR':'VHM0';
 try{
  const params=new URLSearchParams({SERVICE:'WMTS',VERSION:'1.0.0'});let url;
  if(q.get('mode')==='meta'){params.set('REQUEST','GetCapabilities');url=endpoint+dataset+'?'+params;}
  else{
   const lat=Number(q.get('lat')),lon=Number(q.get('lon')),time=q.get('time')||'';
   if(!q.get('lat')?.trim()||!q.get('lon')?.trim()||!Number.isFinite(lat)||Math.abs(lat)>85||!Number.isFinite(lon)||Math.abs(lon)>180||!/^\d{4}-\d{2}-\d{2}T\d{2}:00:00\.000Z$/.test(time))return Response.json({error:'Koordinat/waktu tidak valid'},{status:400});
   if(!Number.isFinite(Date.parse(time)))return Response.json({error:'Waktu tidak valid'},{status:400});
   const meta=await metadata(dataset),dimension=meta.match(/<(?:[\w-]+:)?Dimension>\s*<(?:[\w-]+:)?Identifier>time<\/(?:[\w-]+:)?Identifier>[\s\S]*?<\/(?:[\w-]+:)?Dimension>/)?.[0],range=dimension?.match(/<(?:[\w-]+:)?Value>([^<]+)<\//)?.[1]?.split('/');
   if(!range||range.length!==3)throw Error('Time metadata missing');const m=/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(range[2]),step=m?((Number(m[1])||0)*3600+(Number(m[2])||0)*60+(Number(m[3])||0))*1000:0,start=Date.parse(range[0]),end=Date.parse(range[1]),at=Date.parse(time);
   if(!step||!Number.isFinite(start)||!Number.isFinite(end))throw Error('Time metadata invalid');if(at<start||at>end||(at-start)%step!==0)return Response.json({error:'Waktu di luar slot tersedia',start:range[0],end:range[1]},{status:422});
   const z=10,scale=256*2**z,x=(lon+180)/360*scale,y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*scale;
   Object.entries({REQUEST:'GetFeatureInfo',LAYER:dataset+'/'+variable,TILEMATRIXSET:'EPSG:3857',TILEMATRIX:String(z),TILECOL:String(Math.floor(x/256)),TILEROW:String(Math.floor(y/256)),I:String(Math.floor(x%256)),J:String(Math.floor(y%256)),INFOFORMAT:'application/json',TIME:time}).forEach(([k,v])=>params.set(k,v));if(kind==='current')params.set('ELEVATION','-0.49402499198913574');url=endpoint+'?'+params;
  }
  const response=await fetch(url,{signal:AbortSignal.timeout(18000)});if(!response.ok)throw Error();
  const body=await response.text();if(body.length>1000000)throw Error();
  if(q.get('mode')==='meta')return new Response(body,{headers:{'Content-Type':'application/xml','Cache-Control':'public,max-age=1800'}});
  const data=JSON.parse(body),p=data.features?.[0]?.properties;
  return Response.json({...p,value:typeof p?.value==='number'?p.value:null,units:p?.units||'',u:p?.component1Value??null,v:p?.component2Value??null,time:q.get('time'),datasetId:dataset},{headers:{'Cache-Control':'public,max-age=300'}});
 }catch{return Response.json({error:'Copernicus belum menyediakan respons untuk waktu/lokasi ini.'},{status:502});}
}
