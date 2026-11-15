import test from 'node:test';
import assert from 'node:assert/strict';

test('Pandu Cuaca batches Open-Meteo locations and interpolates exact time',async()=>{
  const saved=globalThis.fetch,calls=[];
  const times=[Date.UTC(2020,0,1)/1000,Date.UTC(2020,0,1,1)/1000];
  try{
    globalThis.fetch=async url=>{
      calls.push(String(url));
      const parsed=new URL(url),marine=parsed.hostname.includes('marine-api'),current=parsed.searchParams.get('models')==='meteofrance_currents';
      const row=(i)=>marine?(current?{
        latitude:-5-i*.1,longitude:112+i*.1,hourly_units:{ocean_current_velocity:'km/h'},
        hourly:{time:times,ocean_current_velocity:[1.852,3.704],ocean_current_direction:[90,110]},
      }:{
        latitude:-5-i*.1,longitude:112+i*.1,
        hourly:{time:times,wave_height:[1,2],wave_direction:[350,10],wave_period:[4,6]},
      }):{latitude:-5-i*.1,longitude:112+i*.1,hourly_units:{wind_speed_10m:'kn'},
        hourly:{time:times,wind_speed_10m:[10,14],wind_direction_10m:[350,10]}};
      return Response.json([row(0),row(1)]);
    };
    const {createOpenMeteoSampler}=await import('../lib/weather/openmeteo.mjs?unit-batch');
    const points=[{lat:-5,lon:112},{lat:-5.1,lon:112.1}],time=Date.UTC(2020,0,1,0,30);
    const sampler=await createOpenMeteoSampler(points,{from:time-3600000,to:time+3600000});
    const result=await sampler.sample(points[0],time);
    assert.equal(calls.length,3);
    assert.ok(calls.every(url=>['era5','era5_ocean','meteofrance_currents'].includes(new URL(url).searchParams.get('models'))));
    assert.equal(result.complete,true,JSON.stringify(result));
    assert.equal(result.weather.windSpeed,12);
    assert.equal(result.weather.windDirection,0);
    assert.equal(result.weather.waveHeight,1.5);
    assert.equal(result.weather.waveDirection,0);
    assert.equal(result.weather.wavePeriod,5);
    assert.equal(result.weather.currentSpeed,1.5);
    assert.equal(result.weather.currentDirection,100);
  }finally{globalThis.fetch=saved;}
});

test('future wind automatically falls back to the official Open-Meteo GFS Ensemble API after HTTP 429',async()=>{
  const saved=globalThis.fetch,calls=[],time=Date.now()+2*86400000;
  try{
    globalThis.fetch=async url=>{
      const parsed=new URL(url);calls.push(parsed.hostname);
      if(parsed.hostname==='api.open-meteo.com')return Response.json({reason:'Daily API request limit exceeded.'},{status:429});
      const times=[Math.floor((time-3600000)/1000),Math.floor((time+3600000)/1000)];
      if(parsed.hostname==='ensemble-api.open-meteo.com')return Response.json({latitude:-5,longitude:112,hourly_units:{wind_speed_10m:'kn'},hourly:{time:times,wind_speed_10m:[12,14],wind_direction_10m:[90,100]}});
      return Response.json({latitude:-5,longitude:112,hourly_units:{ocean_current_velocity:'kn'},hourly:{time:times,wave_height:[1,1.2],wave_direction:[180,190],wave_period:[5,6],ocean_current_velocity:[1,1.2],ocean_current_direction:[45,55]}});
    };
    const {createOpenMeteoSampler}=await import('../lib/weather/openmeteo.mjs?unit-forecast-fallback');
    const point={lat:-5,lon:112},sampler=await createOpenMeteoSampler([point],{from:time-3600000,to:time+3600000});
    const result=await sampler.sample(point,time);
    assert.equal(result.complete,true);
    assert.equal(result.weather.windSource.source,'Open-Meteo · GFS Ensemble');
    assert.ok(calls.includes('ensemble-api.open-meteo.com'));
    assert.ok(calls.includes('marine-api.open-meteo.com'));
  }finally{globalThis.fetch=saved;}
});

test('missing Open-Meteo cells remain missing instead of becoming zero',async()=>{
  const saved=globalThis.fetch,time=Date.UTC(2020,0,1);
  try{
    globalThis.fetch=async url=>Response.json(String(url).includes('marine-api')?
      (String(url).includes('meteofrance_currents')?{latitude:-5,longitude:112,hourly_units:{ocean_current_velocity:'kn'},hourly:{time:[time/1000],ocean_current_velocity:[null],ocean_current_direction:[null]}}:
      {latitude:-5,longitude:112,hourly:{time:[time/1000],wave_height:[null],wave_direction:[null],wave_period:[null]}}):
      {latitude:-5,longitude:112,hourly_units:{wind_speed_10m:'kn'},hourly:{time:[time/1000],wind_speed_10m:[null],wind_direction_10m:[null]}});
    const {createOpenMeteoSampler}=await import('../lib/weather/openmeteo.mjs?unit-missing');
    const point={lat:-5,lon:112},sampler=await createOpenMeteoSampler([point],{from:time,to:time});
    const result=await sampler.sample(point,time);
    assert.equal(result.complete,false);
    assert.equal(result.missing.length,6);
  }finally{globalThis.fetch=saved;}
});

test('browser Open-Meteo helper caches URL objects without discarding a successful response',async()=>{
  const saved=globalThis.fetch,time=Date.now()+86400000,calls=[];
  try{
    globalThis.fetch=async url=>{
      const parsed=new URL(url),times=[Math.floor((time-3600000)/1000),Math.floor((time+3600000)/1000)];calls.push(parsed.hostname+parsed.pathname+parsed.search);
      if(parsed.hostname==='api.open-meteo.com')return Response.json({reason:'Daily API request limit exceeded.'},{status:429});
      if(parsed.hostname==='ensemble-api.open-meteo.com')return Response.json({latitude:-5,longitude:112,hourly_units:{wind_speed_10m:'kn'},hourly:{time:times,wind_speed_10m:[10,12],wind_direction_10m:[90,100]}});
      return Response.json({latitude:-5,longitude:112,hourly_units:{ocean_current_velocity:'kn'},hourly:{time:times,wave_height:[1,1.2],wave_direction:[180,190],wave_period:[5,6],ocean_current_velocity:[1,1.2],ocean_current_direction:[45,55]}});
    };
    const {createOpenMeteoSampler}=await import('../public/openmeteo-pandu.js?unit-browser-cache');
    const point={lat:-5,lon:112},sampler=await createOpenMeteoSampler([point],{from:time-3600000,to:time+3600000});
    const result=await sampler.sample(point,time);
    const second=await createOpenMeteoSampler([point],{from:time-3600000,to:time+3600000});
    const secondResult=await second.sample(point,time);
    assert.equal(result.complete,true);
    assert.equal(secondResult.complete,true);
    assert.equal(result.weather.windSource.source,'Open-Meteo · GFS Ensemble');
    assert.equal(calls.filter(url=>url.startsWith('ensemble-api.open-meteo.com')).length,1);
    assert.equal(calls.filter(url=>url.startsWith('marine-api.open-meteo.com')).length,2);
  }finally{globalThis.fetch=saved;}
});

test('browser helper extends only out-of-horizon current with a marked 25-hour Open-Meteo pattern',async()=>{
  const saved=globalThis.fetch,time=Math.floor((Date.now()+3*86400000)/1000)*1000,times=[time-26*3600000,time-25*3600000,time-3600000,time].map(x=>Math.floor(x/1000));
  try{
    globalThis.fetch=async url=>{
      const parsed=new URL(url),model=parsed.searchParams.get('models');
      if(parsed.hostname==='api.open-meteo.com')return Response.json({reason:'Daily API request limit exceeded.'},{status:429});
      if(parsed.hostname==='ensemble-api.open-meteo.com')return Response.json({latitude:-5,longitude:112,hourly_units:{wind_speed_10m:'kn'},hourly:{time:times,wind_speed_10m:[10,11,12,13],wind_direction_10m:[90,95,100,105]}});
      if(model==='meteofrance_currents')return Response.json({latitude:-5,longitude:112,hourly_units:{ocean_current_velocity:'kn'},hourly:{time:times,ocean_current_velocity:[1,1.2,null,null],ocean_current_direction:[45,55,null,null]}});
      return Response.json({latitude:-5,longitude:112,hourly:{time:times,wave_height:[1,1.1,1.2,1.3],wave_direction:[180,185,190,195],wave_period:[5,5,6,6]}});
    };
    const {createOpenMeteoSampler}=await import('../public/openmeteo-pandu.js?unit-current-extension');
    const point={lat:-5,lon:112},sampler=await createOpenMeteoSampler([point],{from:time-26*3600000,to:time});
    const result=await sampler.sample(point,time);
    assert.equal(result.complete,true,JSON.stringify(result));
    assert.match(result.weather.currentSource.source,/estimasi pola 25 jam/);
    assert.equal(result.warnings.length,1);
  }finally{globalThis.fetch=saved;}
});
