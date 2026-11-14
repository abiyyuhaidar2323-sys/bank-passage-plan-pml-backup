export async function fetchPointWeather(point,time,signal){
 const response=await fetch('/api/weather-point',{method:'POST',signal,
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({lat:point.lat,lon:point.lon,timestamp:new Date(time).toISOString()})});
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(data.message||'PML Weather gagal dimuat'),{code:'UPSTREAM_CONNECTION'});
 if(!data.complete)throw Object.assign(Error('Cuaca belum lengkap: '+data.missing.join(', ')+'. '+data.warnings.join(' ')),{code:'FORECAST_MISSING'});
 return data;
}
