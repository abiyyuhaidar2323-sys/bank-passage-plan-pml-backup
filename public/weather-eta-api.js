import {openMeteoBatch,openMeteoPoint} from './openmeteo-pandu.js?v=4';

export function toSimulationWeather(data){
 const w=data.weather,provenance=[w.windSource,w.waveSource,w.currentSource];
 return {wind:w.windSpeed,windFrom:w.windDirection,wave:w.waveHeight,waveFrom:w.waveDirection,
  period:w.wavePeriod,current:w.currentSpeed,currentTo:w.currentDirection,
  slotFrom:Math.min(...provenance.map(p=>p?.from??Infinity)),slotTo:Math.max(...provenance.map(p=>p?.to??-Infinity))};
}
export async function fetchPointWeather(point,time,signal){
 const data=await openMeteoPoint(point,time,signal);
 if(!data.complete)throw Object.assign(Error('Cuaca belum lengkap: '+data.missing.join(', ')+'. '+data.warnings.join(' ')),{code:'FORECAST_MISSING'});
 return data;
}
export async function fetchWeatherBatch(points,signal){
 const data=await openMeteoBatch(points,signal);
 if(!Array.isArray(data)||data.length!==points.length)
  throw Object.assign(Error('Respons batch cuaca tidak lengkap.'),{code:'FORECAST_MISSING'});
 const incomplete=data.find(x=>!x.complete);
 if(incomplete)throw Object.assign(Error('Cuaca belum lengkap: '+incomplete.missing.join(', ')+'. '+incomplete.warnings.join(' ')),{code:'FORECAST_MISSING'});
 return data;
}

