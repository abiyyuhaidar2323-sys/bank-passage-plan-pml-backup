export function toSimulationWeather(data){
 const w=data.weather,provenance=[w.windSource,w.waveSource,w.currentSource];
 return {wind:w.windSpeed,windFrom:w.windDirection,wave:w.waveHeight,waveFrom:w.waveDirection,
  period:w.wavePeriod,current:w.currentSpeed,currentTo:w.currentDirection,
  slotFrom:Math.min(...provenance.map(p=>p?.from??Infinity)),slotTo:Math.max(...provenance.map(p=>p?.to??-Infinity))};
}

export async function fetchPointWeather(point,time,signal){
 const response=await fetch('/api/openmeteo-point',{method:'POST',signal,
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({lat:point.lat,lon:point.lon,timestamp:new Date(time).toISOString()})});
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(data.message||'Open-Meteo gagal dimuat'),{code:'UPSTREAM_CONNECTION'});
 if(!data.complete)throw Object.assign(Error('Cuaca belum lengkap: '+data.missing.join(', ')+'. '+data.warnings.join(' ')),{code:'FORECAST_MISSING'});
 return data;
}

export async function fetchWeatherBatch(points,signal){
 const response=await fetch('/api/openmeteo-batch',{method:'POST',signal,
  headers:{'Content-Type':'application/json'},body:JSON.stringify({points})});
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(data.message||'Batch Open-Meteo gagal dimuat'),{code:'UPSTREAM_CONNECTION'});
 if(!Array.isArray(data.points)||data.points.length!==points.length)
  throw Object.assign(Error('Respons batch cuaca tidak lengkap.'),{code:'FORECAST_MISSING'});
 const incomplete=data.points.find(x=>!x.complete);
 if(incomplete)throw Object.assign(Error('Cuaca belum lengkap: '+incomplete.missing.join(', ')+'. '+incomplete.warnings.join(' ')),{code:'FORECAST_MISSING'});
 return data.points;
}
