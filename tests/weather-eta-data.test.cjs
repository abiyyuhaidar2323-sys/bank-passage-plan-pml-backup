const {test}=require('node:test'),assert=require('node:assert/strict');
test('shared sampler caches across simulation/voyage, reads coverage and preserves zero vs missing',async()=>{
 const {createForecastSampler}=await import('../public/weather-eta-data.js?v=1'),fixture=require('./fixtures/weather-eta-real.json');let calls=0;const s=[{lat:10.12345,lon:110.12345}],fetcher=async batch=>{calls++;return {fetchedAt:'2026-11-08T00:00:00Z',points:batch.map(p=>({...fixture,...p}))};};
 const a=createForecastSampler(s,{fetcher});await a.point(s[0]);const time=fixture.wind.hourly.time[25]*1000;const w=await a.sample(s[0],time);assert.ok(w.current>=0);assert.equal(calls,1);assert.equal(a.metadata.range.from,Math.max(fixture.wind.hourly.time[0],fixture.marine.hourly.time[0])*1000);
 const b=createForecastSampler(s.map(p=>({...p})),{fetcher});await b.sample(s[0],time);assert.equal(calls,1);await assert.rejects(()=>b.sample(s[0],b.metadata.range.to+3600000),/cakupan/);
 const ctrl=new AbortController();ctrl.abort();const canceled=createForecastSampler(s,{fetcher,signal:ctrl.signal});await assert.rejects(()=>canceled.point(s[0]),/Dibatalkan/);
});
