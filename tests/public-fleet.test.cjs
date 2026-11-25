const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
test('anonymous fleet reads allow roster and validated positions without leaking credentials; unknown IDs rejected',async()=>{
 const roster={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/pml-fleet.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:roster});
 const env={PML_FLEET_MAPPING:'543465:543465',CLS_VMS_USER:'secret-user',CLS_VMS_PASSWORD:'secret-pass',DB:{prepare:()=>({all:async()=>({results:[]})})}};let calls=0;
 const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/cls/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:n=>n==='cloudflare:workers'?{env}:n.includes('pml-fleet')?roster:{getChatGPTUser:async()=>null},URL,URLSearchParams,Response,AbortController,setTimeout,clearTimeout,console,fetch:async url=>{calls++;if(new URL(url).searchParams.get('type')==='3')assert.equal(new URL(url).searchParams.get('n'),'3');return Response.json({data:[{txid:'543465',name:'TB BRAHMA 6',lat:-5,lon:112,speed:0,heading:270,cog:89,date:'2026-11-07 23:00:00'}]});}});
 const get=q=>exports.GET(new Request('https://pml.test/api/cls?'+q));
 let response=await get('roster=1');assert.equal(response.status,200);let text=await response.text();assert.ok(text.includes('TB BRAHMA 6'));assert.ok(!text.includes('secret-'));
 response=await get('ids=543465&mode=last');assert.equal(response.status,200);const d=await response.json();assert.equal(d.vessels[0].track[0].speed,0);assert.equal(d.vessels[0].track[0].lat,-5);assert.equal(d.vessels[0].track[0].cog,89);assert.ok(!JSON.stringify(d).includes('secret-'));assert.equal(calls,1);
 assert.equal((await get('ids=123&mode=last')).status,400);assert.equal(calls,1);
});
