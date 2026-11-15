export function describeWaveEstimate(source){
 return source?.estimate&&Number.isFinite(source.gridOffsetNm)?
  source.estimate+' · '+source.gridOffsetNm.toFixed(2)+' NM':'';
}

export function toSimulationWeather(data){
 const w=data.weather,provenance=[w.windSource,w.waveSource,w.currentSource];
 return {wind:w.windSpeed,windFrom:w.windDirection,wave:w.waveHeight,waveFrom:w.waveDirection,
  period:w.wavePeriod,current:w.currentSpeed,currentTo:w.currentDirection,waveSource:w.waveSource,
  slotFrom:Math.min(...provenance.map(p=>p?.from??Infinity)),slotTo:Math.max(...provenance.map(p=>p?.to??-Infinity))};
}
export async function fetchPointWeather(point,time,signal){
 return (await fetchWeatherBatch([{...point,timestamp:new Date(time).toISOString()}],signal,{mode:'passage-simulation'}))[0];
}
export async function fetchWeatherBatch(points,signal,{mode='route-check',allowPartial=false}={}){
 const response=await fetch('/api/weather-batch',{method:'POST',signal,headers:{'Content-Type':'application/json'},
  body:JSON.stringify({mode,points})});
 const payload=await response.json();
 if(!response.ok)throw Error(payload.message||'PML Weather HTTP '+response.status);
 const data=payload.points;
 if(!Array.isArray(data)||data.length!==points.length)
  throw Object.assign(Error('Respons batch cuaca tidak lengkap.'),{code:'FORECAST_MISSING'});
 const incomplete=!allowPartial&&data.find(x=>!x.complete);
 if(incomplete)throw Object.assign(Error('Cuaca belum lengkap: '+incomplete.missing.join(', ')+'. '+incomplete.warnings.join(' ')),{code:'FORECAST_MISSING'});
 return data;
}

