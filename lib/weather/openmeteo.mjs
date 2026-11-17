const HOUR=3600000,DAY=24*HOUR;
const cache=new Map(),pending=new Map();

export function validPoint(point){
  return point&&typeof point.timestamp==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(point.timestamp)&&
    Number.isFinite(Date.parse(point.timestamp))&&Number.isFinite(point.lat)&&Math.abs(point.lat)<=85&&
    Number.isFinite(point.lon)&&Math.abs(point.lon)<=180;
}

const day=t=>new Date(t).toISOString().slice(0,10);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function cleanCache(){
  const now=Date.now();
  for(const [key,value] of cache)if(value.until<=now)cache.delete(key);
  while(cache.size>192)cache.delete(cache.keys().next().value);
}
async function requestJson(url,signal,ttl,inFlight=pending){
  cleanCache();
  const hit=cache.get(url);if(hit&&hit.until>Date.now())return hit.data;
  if(inFlight.has(url))return inFlight.get(url);
  const job=(async()=>{
    let last;
    for(let attempt=0;attempt<3;attempt++){
      signal?.throwIfAborted?.();
      try{
        const timeout=AbortSignal.timeout(15000),combined=signal?AbortSignal.any([signal,timeout]):timeout;
        const response=await fetch(url,{signal:combined,headers:{Accept:'application/json'}});
        if(response.ok){const data=await response.json();cache.set(url,{data,until:Date.now()+ttl});return data;}
        const message=await response.json().catch(()=>null);
        last=Error('Open-Meteo HTTP '+response.status+(message?.reason?' · '+message.reason:''));
        if(![429,500,502,503,504].includes(response.status))throw last;
      }catch(error){
        if(signal?.aborted)throw error;
        last=error;
      }
      if(attempt<2)await pause(attempt?500:150);
    }
    throw last||Error('Open-Meteo tidak merespons.');
  })();
  inFlight.set(url,job);try{return await job;}finally{inFlight.delete(url);}
}
function seriesList(data,count){
  const rows=Array.isArray(data)?data:[data];
  if(rows.length!==count)throw Error('Open-Meteo mengembalikan jumlah lokasi yang tidak lengkap.');
  return rows;
}
function unit(value,source,target){
  if(!Number.isFinite(value))return null;
  const name=String(source||'').toLowerCase();
  if(target==='kn'){
    if(name.includes('km/h'))return value/1.852;
    if(name.includes('m/s'))return value*1.943844492;
    if(name.includes('mph'))return value*.868976242;
  }
  return value;
}
function angle(a,b,w){return (a+w*((b-a+540)%360-180)+360)%360;}
const numeric=value=>value===null||value===undefined||value===''?null:Number.isFinite(Number(value))?Number(value):null;
function sample(row,time,names,strict=false){
  const times=row?.hourly?.time;
  if(!Array.isArray(times)||!times.length)return null;
  const target=time/1000;
  if(strict&&(target<Number(times[0])||target>Number(times.at(-1))))return null;
  let high=times.findIndex(value=>Number(value)>=target);
  if(high<0)high=times.length-1;
  let low=high;
  if(Number(times[high])>target&&high>0)low=high-1;
  const from=Number(times[low])*1000,to=Number(times[high])*1000;
  if(!Number.isFinite(from)||!Number.isFinite(to)||target*1000<from-HOUR||target*1000>to+HOUR)return null;
  const weight=to===from?0:(time-from)/(to-from),values={};
  for(const [name,{angle:direction=false,target:targetUnit=null}] of Object.entries(names)){
    const valuesAt=row.hourly?.[name],a=numeric(valuesAt?.[low]),b=numeric(valuesAt?.[high]);
    if(!Number.isFinite(a)||!Number.isFinite(b)){values[name]=null;continue;}
    const blended=direction?angle(a,b,weight):a+(b-a)*weight;
    values[name]=unit(blended,row.hourly_units?.[name],targetUnit);
  }
  return {values,from,to};
}
function source(name,row,slot){return {source:name,from:slot.from,to:slot.to,gridLat:row.latitude,gridLon:row.longitude};}
function currentSample(row,time,extend){
  const names={ocean_current_velocity:{target:'kn'},ocean_current_direction:{angle:true}},direct=sample(row,time,names);
  if(Number.isFinite(direct?.values?.ocean_current_velocity)&&Number.isFinite(direct?.values?.ocean_current_direction))return direct;
  if(!extend)return direct;
  const times=row?.hourly?.time||[],speed=row?.hourly?.ocean_current_velocity||[],direction=row?.hourly?.ocean_current_direction||[];
  let last=-1;for(let i=0;i<times.length;i++)if(Number.isFinite(numeric(speed[i]))&&Number.isFinite(numeric(direction[i])))last=i;
  if(last<1)return direct;
  const lastTime=Number(times[last])*1000;if(!Number.isFinite(lastTime)||time<=lastTime)return direct;
  const cycle=25*HOUR,delta=time-lastTime,shifted=lastTime-((cycle-(delta%cycle))%cycle),slot=sample(row,shifted,names);
  return slot?{...slot,extrapolated:true,requestedTime:time}:direct;
}

export async function createOpenMeteoSampler(points,{from,to,signal,strict=false,inFlight}={}){
  if(!Array.isArray(points)||!points.length||points.some(point=>!Number.isFinite(point.lat)||!Number.isFinite(point.lon)))
    throw Error('Koordinat Pandu Cuaca tidak valid.');
  const start=Number.isFinite(from)?from:Math.min(...points.map(point=>Date.parse(point.timestamp)));
  const end=Number.isFinite(to)?to:Math.max(...points.map(point=>Date.parse(point.timestamp)));
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)throw Error('Rentang waktu Pandu Cuaca tidak valid.');
  const historical=end<Date.now()-4*DAY;
  const lat=points.map(p=>Number(p.lat).toFixed(5)).join(','),lon=points.map(p=>Number(p.lon).toFixed(5)).join(',');
  const range={start_date:day(start-HOUR),end_date:day(end+HOUR),timeformat:'unixtime',timezone:'GMT'};
  const windUrl=new URL(historical?'https://archive-api.open-meteo.com/v1/archive':'https://api.open-meteo.com/v1/forecast');
  Object.entries({...range,latitude:lat,longitude:lon,hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn'}).forEach(([k,v])=>windUrl.searchParams.set(k,String(v)));
  if(historical)windUrl.searchParams.set('models','era5');
  const ensembleUrl=historical?null:new URL('https://ensemble-api.open-meteo.com/v1/ensemble');
  if(ensembleUrl)Object.entries({...range,latitude:lat,longitude:lon,hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'kn',models:'gfs_seamless'}).forEach(([k,v])=>ensembleUrl.searchParams.set(k,String(v)));
  const marineUrl=new URL('https://marine-api.open-meteo.com/v1/marine');
  Object.entries({...range,latitude:lat,longitude:lon,hourly:'wave_height,wave_direction,wave_period',wind_speed_unit:'kn',cell_selection:'sea',models:historical?'era5_ocean':'ncep_gfswave025'}).forEach(([k,v])=>marineUrl.searchParams.set(k,String(v)));
  const currentUrl=new URL('https://marine-api.open-meteo.com/v1/marine');
  const currentRange=historical||strict?range:{...range,start_date:day(Date.now()-HOUR)};
  Object.entries({...currentRange,latitude:lat,longitude:lon,hourly:'ocean_current_velocity,ocean_current_direction',wind_speed_unit:'kn',cell_selection:'sea',models:'meteofrance_currents'}).forEach(([k,v])=>currentUrl.searchParams.set(k,String(v)));
  const ttl=historical?24*HOUR:10*60000;
  let windFallback=false;
  const get=url=>requestJson(url.toString(),signal,ttl,inFlight);
  const windJob=get(windUrl).catch(error=>{if(!ensembleUrl||strict)throw error;windFallback=true;return get(ensembleUrl);});
  const jobs=[windJob,get(marineUrl),get(currentUrl)].map(job=>job.then(data=>seriesList(data,points.length)));
  const warnings=[];
  const [winds,marines,currents]=strict?await Promise.all(jobs.map((job,i)=>job.catch(error=>{
    warnings[i]=['Angin','Gelombang','Arus'][i]+': '+error.message;
    return [];
  }))):await Promise.all(jobs);
  const index=new Map(points.map((point,i)=>[point,i]));
  return {
    async sample(point,time){
      signal?.throwIfAborted?.();
      const i=index.get(point);if(i==null)throw Error('Titik Open-Meteo tidak dikenali.');
      const wind=sample(winds[i],time,{wind_speed_10m:{target:'kn'},wind_direction_10m:{angle:true}},strict);
      const marine=sample(marines[i],time,{wave_height:{},wave_direction:{angle:true},wave_period:{}},strict);
      const current=strict?sample(currents[i],time,{ocean_current_velocity:{target:'kn'},ocean_current_direction:{angle:true}},true):currentSample(currents[i],time,!historical);
      if(!strict&&(!wind||!marine||!current))throw Error('Slot waktu Open-Meteo tidak tersedia.');
      const w=wind?.values??{},m={...marine?.values,...current?.values};
      if(!strict&&Number.isFinite(m.wave_height)&&m.wave_height<.01&&!Number.isFinite(m.wave_direction))m.wave_direction=0;
      if(!strict&&Number.isFinite(m.ocean_current_velocity)&&m.ocean_current_velocity<.01&&!Number.isFinite(m.ocean_current_direction))m.ocean_current_direction=0;
      const weather={windSpeed:w.wind_speed_10m,windDirection:w.wind_direction_10m,waveHeight:m.wave_height,
        waveDirection:m.wave_direction,wavePeriod:m.wave_period,currentSpeed:m.ocean_current_velocity,currentDirection:m.ocean_current_direction,
        windSource:wind&&source(historical?'Open-Meteo · ERA5':windFallback?'Open-Meteo · GFS Ensemble':'Open-Meteo Forecast',winds[i],wind),
        waveSource:marine&&source(historical?'Open-Meteo Marine · ERA5-Ocean':'Open-Meteo Marine',marines[i],marine),
        currentSource:current&&source(current.extrapolated?'Open-Meteo Marine · MeteoFrance Currents · estimasi pola 25 jam':'Open-Meteo Marine · MeteoFrance Currents',currents[i],current)};
      const missing=['windSpeed','windDirection','waveHeight','waveDirection','currentSpeed','currentDirection'].filter(key=>!Number.isFinite(weather[key]));
      const rowWarnings=current?.extrapolated?['Arus melewati horizon forecast Open-Meteo; pola 25 jam terakhir diulang dan ditandai sebagai estimasi.']:warnings.filter(Boolean);
      return {...point,timestamp:new Date(time).toISOString(),weather,missing,warnings:rowWarnings,complete:missing.length===0};
    },
    metadata:{range:{from:start,to:end},fetchedAt:Date.now(),locations:points.length,
      sources:historical?['Open-Meteo · ERA5','Open-Meteo Marine · ERA5-Ocean','Open-Meteo Marine · MeteoFrance Currents']:[windFallback?'Open-Meteo · GFS Ensemble':'Open-Meteo Forecast','Open-Meteo Marine · GFS Wave','Open-Meteo Marine · MeteoFrance Currents']},
  };
}

export async function sampleOpenMeteoWeather(point,{signal}={}){
  if(!validPoint(point))throw Error('Waktu dan koordinat Open-Meteo tidak valid.');
  const time=Date.parse(point.timestamp),sampler=await createOpenMeteoSampler([point],{from:time-HOUR,to:time+HOUR,signal});
  return sampler.sample(point,time);
}
