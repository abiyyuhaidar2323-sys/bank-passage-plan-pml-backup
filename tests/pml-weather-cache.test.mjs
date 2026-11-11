import test from 'node:test';
import assert from 'node:assert/strict';
import {cached,fromProvider,providerHealth} from '../lib/weather/cache.mjs';
import {nearestWeatherSlot} from '../public/pml-weather-api.js';

test('concurrent misses share upstream work, then use edge cache',async()=>{
 const entries=new Map(),cache={match:async k=>entries.get(k)?.clone(),put:async(k,v)=>entries.set(k,v)};
 const opts={cache,defer:()=>{}};
 let calls=0;
 const load=async()=>{calls++;return new Response('grid');};
 const request=()=>cached('dedup',60000,120000,load,opts);
 const [a,b]=await Promise.all([request(),request()]);
 assert.equal(await a.text(),'grid');
 assert.equal(await b.text(),'grid');
 assert.equal((await request()).headers.get('X-Weather-State'),'Cached');
 assert.equal(calls,1);
});

test('429 cooldown and provider outage retain original stale timestamp',async()=>{
 const stored=Date.now()-90000;
 const cache={match:async()=>new Response('last grid',{headers:{'X-Weather-Stored':String(stored)}})};
 const rateLimit=Object.assign(new Error('429'),{status:429,retryMs:120000});
 let jobs=[],calls=0;
 const load=()=>fromProvider('test-429',async()=>{calls++;throw rateLimit;});
 const request=()=>cached('stale',60000,120000,load,{cache,defer:job=>jobs.push(job)});
 const stale=await request();
 assert.equal(await stale.text(),'last grid');
 assert.equal(stale.headers.get('X-Weather-State'),'Stale');
 assert.equal(Number(stale.headers.get('X-Weather-Stored')),stored);
 await Promise.all(jobs);
 assert.ok(providerHealth('test-429').retryAt>Date.now()+100000);
 await request();
 await Promise.all(jobs);
 assert.equal(calls,1);
});

test('waypoint sampling will not extrapolate outside published slots',()=>{
 const product={from:0,to:50,slots:[20,30,40]};
 assert.equal(nearestWeatherSlot(product,26),30);
 assert.equal(nearestWeatherSlot(product,10),null);
 assert.equal(nearestWeatherSlot(product,45),null);
});
