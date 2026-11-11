import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadGrid} from '../public/pml-weather-api.js';
test('pan cancellation keeps a shared download and contained views reuse full resolution', async()=>{
 const original=globalThis.fetch;let calls=0,finish;
 globalThis.fetch=()=>{calls++;return new Promise(resolve=>finish=()=>resolve(new Response(new Float32Array(16).buffer,{headers:{'X-Weather-Grid':JSON.stringify({width:2,height:2}),'X-Weather-State':'Fresh'}})));};
 try {
  const controller=new AbortController(),bounds={south:-5,north:5,west:100,east:120};
  const first=loadGrid('wind',123,bounds,1,controller.signal);
  const second=loadGrid('wind',123,bounds,1);
  await new Promise(resolve=>setTimeout(resolve,0));
  controller.abort();finish();
  await assert.rejects(first,{name:'AbortError'});
  await second;
  const inside=await loadGrid('wind',123,{south:-4,north:4,west:102,east:118},2);
  assert.equal(calls,1);assert.equal(inside.state,'Cached');assert.equal(inside.stride,1);
 } finally {globalThis.fetch=original;}
});
