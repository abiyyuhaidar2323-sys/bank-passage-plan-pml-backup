const {test}=require('node:test'),assert=require('node:assert/strict');
const forecast=(point)=>({lat:point.lat,lon:point.lon,timestamp:point.timestamp,fetchedAt:'2026-11-14T00:00:00Z',complete:true,missing:[],warnings:[],weather:{windSpeed:12,windDirection:45,waveHeight:1.2,waveDirection:90,wavePeriod:5,currentSpeed:.4,currentDirection:180,windSource:{source:'ERA5',from:Date.parse(point.timestamp),to:Date.parse(point.timestamp)},waveSource:{source:'Copernicus',from:Date.parse(point.timestamp),to:Date.parse(point.timestamp)},currentSource:{source:'Copernicus',from:Date.parse(point.timestamp),to:Date.parse(point.timestamp)}}});
test('route sampler batches four forecast points and reuses the result during integration',async()=>{
 const {createForecastSampler}=await import('../public/weather-eta-data.js?batch-test');
 const segments=Array.from({length:19},(_,i)=>({lat:-3,lon:115+i*.01,dist:2,total:(i+1)*2}));let calls=[];
 const fetcher=async points=>{calls.push(points);return points.map(forecast);};
 const sampler=createForecastSampler(segments,{baseline:4,fetcher}),start=Date.parse('2026-11-14T00:00:00Z');
 const a=await sampler.sample(segments[0],start+20*60000),again=await sampler.sample(segments[0],start+30*60000);
 assert.deepEqual(a,again);assert.equal(calls.length,1);assert.equal(calls[0].length,4);
 assert.equal(Date.parse(calls[0][0].timestamp),start+20*60000);
 assert.equal(Date.parse(calls[0][3].timestamp),start+1.5*3600000+20*60000);
 await sampler.sample(segments[4],start+2*3600000);await sampler.sample(segments[8],start+4*3600000);await sampler.sample(segments[12],start+6*3600000);await sampler.sample(segments[16],start+8*3600000);
 assert.deepEqual(calls.map(x=>x.length),[4,4,4,4,3]);assert.equal(sampler.metadata.locations,19);
 assert.deepEqual(sampler.metadata.sources,['ERA5','Copernicus']);
});
test('route sampler aborts promptly and rejects an unrecognized segment',async()=>{
 const {createForecastSampler}=await import('../public/weather-eta-data.js?abort-batch-test');
 const segments=[{lat:0,lon:110,dist:2,total:2}],ctrl=new AbortController();ctrl.abort();let calls=0;
 const sampler=createForecastSampler(segments,{signal:ctrl.signal,fetcher:async()=>{calls++;return [];}});
 await assert.rejects(()=>sampler.sample(segments[0],Date.now()),/abort|dibatalkan/i);assert.equal(calls,0);
 const fresh=createForecastSampler(segments,{fetcher:async p=>p.map(forecast)});
 await assert.rejects(()=>fresh.sample({...segments[0]},Date.now()),/tidak dikenali/i);
});
