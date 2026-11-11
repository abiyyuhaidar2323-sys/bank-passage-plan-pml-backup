const {test}=require('node:test'),assert=require('node:assert/strict');
test('browser forecast uses public hourly products, falls back to proxy and honors cancellation',async()=>{
 const {fetchVoyageWeather}=await import('../public/weather-eta-api.js');const native=global.fetch,fixture=require('./fixtures/weather-eta-real.json');let calls=[];
 try{
 global.fetch=async(url)=>{calls.push(url);return Response.json(String(url).includes('marine-api')?fixture.marine:fixture.wind);};
 const data=await fetchVoyageWeather([{lat:-5,lon:112}]);assert.equal(data.transport,'direct');assert.equal(data.points.length,1);assert.equal(calls.length,2);assert.ok(calls.every(u=>u.includes('past_days=1')&&u.includes('forecast_days=7')));assert.equal(data.points[0].marine.hourly_units.ocean_current_velocity,'km/h');
 global.fetch=async(url)=>{if(String(url).startsWith('https:'))throw TypeError('network');return Response.json({points:[fixture]});};assert.equal((await fetchVoyageWeather([{lat:-6,lon:112}])).transport,'proxy');
 const ctrl=new AbortController();ctrl.abort();calls=[];global.fetch=async(url,options)=>{calls.push(url);if(options.signal.aborted)throw Error('aborted');return Response.json({});};await assert.rejects(()=>fetchVoyageWeather([{lat:-5,lon:112}],ctrl.signal),/aborted/);assert.ok(calls.every(u=>!u.startsWith('/api/')));
 global.fetch=async()=>Response.json({code:'UPSTREAM_HTTP',message:'HTTP 429'},{status:429,headers:{'Retry-After':'3600'}});await assert.rejects(()=>fetchVoyageWeather([{lat:-7,lon:112}]),e=>e.code==='UPSTREAM_HTTP');
 }finally{global.fetch=native;}
});
test('429 retains successful wind, respects Retry-After and never falls through to proxy',async()=>{
 const {fetchVoyageWeather}=await import('../public/weather-eta-api.js?retry-test');const native=global.fetch,fixture=require('./fixtures/weather-eta-real.json');let wind=0,marine=0,proxy=0;
 try{global.fetch=async url=>{if(String(url).startsWith('/')){proxy++;throw Error('unexpected proxy');}if(String(url).includes('marine-api')){marine++;return marine===1?new Response('',{status:429,headers:{'Retry-After':'1'}}):Response.json(fixture.marine);}wind++;return Response.json(fixture.wind);};
 const data=await fetchVoyageWeather([{lat:-5,lon:113}]);assert.equal(data.points.length,1);assert.equal(wind,1);assert.equal(marine,2);assert.equal(proxy,0);
 await fetchVoyageWeather([{lat:-5,lon:113}]);assert.equal(wind,1);assert.equal(marine,2);
 }finally{global.fetch=native;}
});
test('abort interrupts rate limit wait without issuing retry or proxy',async()=>{
 const {fetchVoyageWeather}=await import('../public/weather-eta-api.js?abort-test');const native=global.fetch;let calls=0;const ctrl=new AbortController();
 try{global.fetch=async()=>{calls++;setTimeout(()=>ctrl.abort(),15);return new Response('',{status:429,headers:{'Retry-After':'60'}});};await assert.rejects(fetchVoyageWeather([{lat:-4,lon:113}],ctrl.signal),e=>e.name==='AbortError');assert.equal(calls,1);}finally{global.fetch=native;}
});
