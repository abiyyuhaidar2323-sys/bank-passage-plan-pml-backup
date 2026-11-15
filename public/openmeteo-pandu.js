const HOUR=3600000,DAY=24*HOUR,cache=new Map(),pending=new Map();
const day=t=>new Date(t).toISOString().slice(0,10);
const numeric=value=>value===null||value===undefined||value===''?null:Number.isFinite(Number(value))?Number(value):null;
const angle=(a,b,w)=>(a+w*((b-a+540)%360-180)+360)%360;
function unit(value,source,target){if(!Number.isFinite(value))return null;const name=String(source||'').toLowerCase();if(target==='kn'){if(name.includes('km/h'))return value/1.852;if(name.includes('m/s'))return value*1.943844492;if(name.includes('mph'))return value*.868976242;}return value;}
function rows(data,count){const list=Array.isArray(data)?data:[data];if(list.length!==count)throw Error('Open-Meteo mengembalikan jumlah lokasi yang tidak lengkap.');return list;}
async function json(url,signal,ttl,sharePending=true){
 const key=String(url),hit=cache.get(key);if(hit&&hit.until>Date.now())return hit.data;if(sharePending&&pending.has(key))return pending.get(key);
 const job=(async()=>{const response=await fetch(url,{signal,headers:{Accept:'application/json'}}),data=await response.json().catch(()=>null);
  if(!response.ok){const error=Error('Open-Meteo HTTP '+response.status+(data?.reason?' · '+data.reason:''));error.status=response.status;throw error;}
  cache.set(key,{data,until:Date.now()+(ttl??(key.includes('models=')?24*HOUR:10*60000))});return data;})();
 if(!sharePending)return job;
 pending.set(key,job);try{return await job;}finally{pending.delete(key);}
}
function at(row,time,names){
 const times=row?.hourly?.time;if(!Array.isArray(times)||!times.length)return null;const target=time/1000;let high=times.findIndex(v=>Number(v)>=target);if(high<0)high=times.length-1;let low=high;if(Number(times[high])>target&&high>0)low=high-1;
 const from=Number(times[low])*1000,to=Number(times[high])*1000;if(!Number.isFinite(from)||!Number.isFinite(to)||time<from-HOUR||time>to+HOUR)return null;const w=to===from?0:(time-from)/(to-from),values={};
 for(const [name,config] of Object.entries(names)){const list=row.hourly?.[name],a=numeric(list?.[low]),b=numeric(list?.[high]);values[name]=!Number.isFinite(a)||!Number.isFinite(b)?null:unit(config.angle?angle(a,b,w):a+(b-a)*w,row.hourly_units?.[name],config.target);}
 return {values,from,to};
}
const source=(name,row,slot)=>({source:name,from:slot.from,to:slot.to,gridLat:row.latitude,gridLon:row.longitude});
function currentAt(row,time,extend){const names={ocean_current_velocity:{target:'kn'},ocean_current_direction:{angle:true}},direct=at(row,time,names);if(Number.isFinite(direct?.values?.ocean_current_velocity)&&Number.isFinite(direct?.values?.ocean_current_direction))return direct;if(!extend)return direct;
 const times=row?.hourly?.time||[],speed=row?.hourly?.ocean_current_velocity||[],direction=row?.hourly?.ocean_current_direction||[];let last=-1;for(let i=0;i<times.length;i++)if(Number.isFinite(numeric(speed[i]))&&Number.isFinite(numeric(direction[i])))last=i;if(last<1)return direct;const lastTime=Number(times[last])*1000;if(!Number.isFinite(lastTime)||time<=lastTime)return direct;const cycle=25*HOUR,delta=time-lastTime,shifted=lastTime-((cycle-(delta%cycle))%cycle),slot=at(row,shifted,names);return slot?{...slot,extrapolated:true,requestedTime:time}:direct;}
export async function createOpenMeteoSampler(points,{from,to,signal}={}){
 if(!Array.isArray(points)||!points.length)throw Error('Titik Open-Meteo tidak tersedia.');
 const start=Number.isFinite(from)?from:Math.min(...points.map(p=>Date.parse(p.timestamp))),end=Number.isFinite(to)?to:Math.max(...points.map(p=>Date.parse(p.timestamp)));
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)throw Error('Rentang waktu Open-Meteo tidak valid.');
 const historical=end<Date.now()-4*DAY,lat=points.map(p=>Number(p.lat).toFixed(5)).join(','),lon=points.map(p=>Number(p.lon).toFixed(5)).join(',');
 const common={latitude:lat,longitude:lon,start_date:day(start-HOUR),end_date:day(end+HOUR),timeformat:'unixtime',timezone:'GMT'};
 const wind=new URL(historical?'https://archive-api.open-meteo.com/v1/archive':'https://api.open-meteo.com/v1/forecast');
 Object.entries({...common,hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn',...(historical?{models:'era5'}:{})}).forEach(([k,v])=>wind.searchParams.set(k,v));
 const ensemble=historical?null:new URL('https://ensemble-api.open-meteo.com/v1/ensemble');
 if(ensemble)Object.entries({...common,hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn',models:'gfs_seamless'}).forEach(([k,v])=>ensemble.searchParams.set(k,v));
 const marine=new URL('https://marine-api.open-meteo.com/v1/marine');
 Object.entries({...common,hourly:'wave_height,wave_direction,wave_period',wind_speed_unit:'kn',cell_selection:'sea',models:historical?'era5_ocean':'ncep_gfswave025'}).forEach(([k,v])=>marine.searchParams.set(k,v));
 const current=new URL('https://marine-api.open-meteo.com/v1/marine');
 const currentRange=historical?common:{...common,start_date:day(Date.now()-HOUR)};
 Object.entries({...currentRange,hourly:'ocean_current_velocity,ocean_current_direction',wind_speed_unit:'kn',cell_selection:'sea',models:'meteofrance_currents'}).forEach(([k,v])=>current.searchParams.set(k,v));
 let windFallback=false;const windJob=json(wind,signal).catch(error=>{if(!ensemble)throw error;windFallback=true;return json(ensemble,signal);});
 const [windData,marineData,currentData]=await Promise.all([windJob,json(marine,signal),json(current,signal)]);
 const winds=rows(windData,points.length),marines=rows(marineData,points.length),currents=rows(currentData,points.length),index=new Map(points.map((p,i)=>[p,i]));
 return {metadata:{range:{from:start,to:end},fetchedAt:Date.now(),locations:points.length,sources:historical?['Open-Meteo · ERA5','Open-Meteo Marine · ERA5-Ocean','Open-Meteo Marine · MeteoFrance Currents']:[windFallback?'Open-Meteo · GFS Ensemble':'Open-Meteo Forecast','Open-Meteo Marine · GFS Wave','Open-Meteo Marine · MeteoFrance Currents']},async sample(point,time){
  signal?.throwIfAborted?.();const i=index.get(point);if(i==null)throw Error('Titik Open-Meteo tidak dikenali.');
  const windSlot=at(winds[i],time,{wind_speed_10m:{target:'kn'},wind_direction_10m:{angle:true}}),waveSlot=at(marines[i],time,{wave_height:{},wave_direction:{angle:true},wave_period:{}}),currentSlot=currentAt(currents[i],time,!historical);
  if(!windSlot||!waveSlot||!currentSlot)throw Error('Slot waktu Open-Meteo tidak tersedia.');const w=windSlot.values,m={...waveSlot.values,...currentSlot.values};
  if(Number.isFinite(m.wave_height)&&m.wave_height<.01&&!Number.isFinite(m.wave_direction))m.wave_direction=0;if(Number.isFinite(m.ocean_current_velocity)&&m.ocean_current_velocity<.01&&!Number.isFinite(m.ocean_current_direction))m.ocean_current_direction=0;
  const weather={windSpeed:w.wind_speed_10m,windDirection:w.wind_direction_10m,waveHeight:m.wave_height,waveDirection:m.wave_direction,wavePeriod:m.wave_period,currentSpeed:m.ocean_current_velocity,currentDirection:m.ocean_current_direction,
   windSource:source(historical?'Open-Meteo · ERA5':windFallback?'Open-Meteo · GFS Ensemble':'Open-Meteo Forecast',winds[i],windSlot),waveSource:source(historical?'Open-Meteo Marine · ERA5-Ocean':'Open-Meteo Marine · GFS Wave',marines[i],waveSlot),currentSource:source(currentSlot.extrapolated?'Open-Meteo Marine · MeteoFrance Currents · estimasi pola 25 jam':'Open-Meteo Marine · MeteoFrance Currents',currents[i],currentSlot)};
  const missing=['windSpeed','windDirection','waveHeight','waveDirection','currentSpeed','currentDirection'].filter(k=>!Number.isFinite(weather[k])),warnings=currentSlot.extrapolated?['Arus melewati horizon forecast Open-Meteo; pola 25 jam terakhir diulang dan ditandai sebagai estimasi.']:[];return {...point,timestamp:new Date(time).toISOString(),weather,missing,warnings,complete:!missing.length};
 }};
}

async function proxy(path,points,signal){const response=await fetch(path,{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({points})}),data=await response.json();if(!response.ok)throw Error(data.message||'Fallback server Open-Meteo gagal.');return data.points;}

// Dedicated route simulation sampler, shared by the browser and its server fallback.
export function createSimulationSampler(points,{from,to,signal,now=Date.now(),sharePending=true}){
 const utcDay=time=>Math.floor(time/DAY)*DAY;
 const today=utcDay(now),archiveThrough=today-6*DAY,first=utcDay(from-HOUR),last=utcDay(to+HOUR);
 if(!points.length||!Number.isFinite(first)||!Number.isFinite(last)||from>to)
  throw Error('Rentang waktu UTC simulasi tidak valid.');
 const latitude=points.map(p=>p.lat.toFixed(5)).join(',');
 const longitude=points.map(p=>p.lon.toFixed(5)).join(',');
 const index=new Map(points.map((p,i)=>[p,i])),requests=new Map();
 const marine='https://marine-api.open-meteo.com/v1/marine';
 const forecast='https://api.open-meteo.com/v1/forecast';
 const archive='https://archive-api.open-meteo.com/v1/archive';
 const wind={wind_speed_10m:{target:'kn'},wind_direction_10m:{angle:true}};
 const wave={wave_height:{},wave_direction:{angle:true},wave_period:{}};
 const current={ocean_current_velocity:{target:'kn'},ocean_current_direction:{angle:true}};
 async function read(point,time,label,fields,endpoint,model,start,end){
  if(start>end||utcDay(time)<start||utcDay(time)>end)
   throw Error(label+' di luar cakupan model.');
  const url=new URL(endpoint);
  url.search=new URLSearchParams({
   latitude,longitude,start_date:day(start),end_date:day(end),timeformat:'unixtime',
   timezone:'GMT',hourly:Object.keys(fields).join(','),wind_speed_unit:'kn',
   ...(model?{models:model}:{}),...(endpoint===marine?{cell_selection:'sea'}:{})
  }).toString();
  const key=String(url);
  try{
   if(!requests.has(key)){
    const timeout=AbortSignal.timeout(15000);
    const requestSignal=signal?AbortSignal.any([signal,timeout]):timeout;
    requests.set(key,json(url,requestSignal,10*60000,sharePending).then(data=>rows(data,points.length)));
   }
   const row=(await requests.get(key))[index.get(point)];
   const slot=at(row,time,fields);
   if(!slot)throw Error('slot waktu tidak tersedia');
   return {...slot,provenance:source('Open-Meteo · '+(model||'Weather Forecast'),row,slot)};
  }catch(error){
   signal?.throwIfAborted?.();
   throw Error(label+' ('+(model||'Weather Forecast')+'): '+error.message);
  }
 }
 return {
  metadata:{range:{from,to},fetchedAt:now,locations:points.length,sources:['Open-Meteo Weather + Marine']},
  async sample(point,time){
   const archived=utcDay(time)<=archiveThrough;
   const start=archived?first:Math.max(first,archiveThrough+DAY);
   const end=archived?Math.min(last,archiveThrough):Math.min(last,today+15*DAY);
   const results=await Promise.allSettled([
    read(point,time,'Angin',wind,archived?archive:forecast,archived?'era5':null,start,end),
    read(point,time,'Gelombang',wave,marine,archived?'era5_ocean':'ncep_gfswave025',start,end),
    read(point,time,'Arus',current,marine,'meteofrance_currents',Math.max(first,Date.UTC(2022,0,1)),Math.min(last,today+9*DAY))
   ]);
   signal?.throwIfAborted?.();
   const labels=['Angin','Gelombang','Arus'];
   const required=[['wind_speed_10m','wind_direction_10m'],['wave_height','wave_direction'],['ocean_current_velocity','ocean_current_direction']];
   const missing=results.flatMap((result,i)=>result.status==='rejected'?[result.reason.message]:
    required[i].some(key=>!Number.isFinite(result.value.values[key]))?[labels[i]+' tidak tersedia']:[]);
   const [w,g,c]=results.map(result=>result.status==='fulfilled'?result.value:null);
   return {complete:!missing.length,missing,weather:{
    windSpeed:w?.values.wind_speed_10m??null,windDirection:w?.values.wind_direction_10m??null,
    waveHeight:g?.values.wave_height??null,waveDirection:g?.values.wave_direction??null,wavePeriod:g?.values.wave_period??null,
    currentSpeed:c?.values.ocean_current_velocity??null,currentDirection:c?.values.ocean_current_direction??null,
    windSource:w?.provenance,currentSource:c?.provenance,waveSource:g?.provenance
   }};
  }
 };
}
export async function openMeteoBatch(points,signal){
 try{const times=points.map(p=>Date.parse(p.timestamp)),sampler=await createOpenMeteoSampler(points,{from:Math.min(...times)-HOUR,to:Math.max(...times)+HOUR,signal});return await Promise.all(points.map((p,i)=>sampler.sample(p,times[i])));}
 catch(error){if(signal?.aborted)throw error;try{
   // API route intentionally limits POSTs to 8 locations. A browser-side
   // forecast batch can be larger, so split the fallback instead of sending
   // an invalid oversized body (HTTP 400).
   const results=[];for(let offset=0;offset<points.length;offset+=8)results.push(...await proxy('/api/openmeteo-batch',points.slice(offset,offset+8),signal));return results;
  }catch(serverError){throw Error('Browser Open-Meteo: '+error.message+' · Server Open-Meteo: '+serverError.message);}}
}
export async function openMeteoPoint(point,time,signal){return (await openMeteoBatch([{...point,timestamp:new Date(time).toISOString()}],signal))[0];}

export async function sampleAisWeather(points,{signal,now=Date.now()}={}){
 const valid=points.filter(point=>Number.isFinite(Date.parse(point.timestamp))&&
  Number.isFinite(point.lat)&&Math.abs(point.lat)<=85&&Number.isFinite(point.lon)&&Math.abs(point.lon)<=180);
 if(!valid.length)return points.map(invalidAisWeather);
 const times=valid.map(point=>Date.parse(point.timestamp));
 const sampler=createSimulationSampler(valid,{
  from:Math.min(...times),to:Math.max(...times),now,signal,sharePending:false
 });
 const accepted=new Set(valid);
 return Promise.all(points.map(async point=>accepted.has(point)?
  {...point,...await sampler.sample(point,Date.parse(point.timestamp))}:invalidAisWeather(point)));
}

function invalidAisWeather(point){
 return {...point,complete:false,weather:{},missing:['Waktu atau koordinat AIS tidak valid']};
}

export async function fetchAisWeather(points){
 const direct=await sampleAisWeather(points);
 const retry=direct.filter(row=>!row.complete&&row.missing.some(reason=>/HTTP |fetch|network|load failed|abort|timeout/i.test(reason)));
 if(!retry.length)return direct;
 try{
  const fallback=await proxy('/api/openmeteo-ais',retry.map(({weather,missing,complete,...point})=>point));
  const recovered=new Map(fallback.filter(row=>row.complete).map(row=>[row.trackIndex,row]));
  return direct.map(row=>recovered.get(row.trackIndex)??row);
 }catch{return direct;}
}
