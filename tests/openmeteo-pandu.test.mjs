import test from 'node:test';
import assert from 'node:assert/strict';

test('Pandu Cuaca batches locations into two Open-Meteo requests and interpolates exact time',async()=>{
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
    assert.equal(result.complete,true);
    assert.equal(result.weather.windSpeed,12);
    assert.equal(result.weather.windDirection,0);
    assert.equal(result.weather.waveHeight,1.5);
    assert.equal(result.weather.waveDirection,0);
    assert.equal(result.weather.wavePeriod,5);
    assert.equal(result.weather.currentSpeed,1.5);
    assert.equal(result.weather.currentDirection,100);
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
