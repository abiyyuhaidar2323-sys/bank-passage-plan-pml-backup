const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),{Miniflare}=require('miniflare');
test('shared voyage: authorization, snapshots, refresh, concurrent edits, sequential progress, reverse, lifecycle and all 74 vessels',async()=>{
 const core=await import('../public/voyage-core.js'),mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("ok")}}',compatibilityDate:'2026-01-01',d1Databases:['DB']});
 try{
 const env={DB:await mf.getD1Database('DB'),PML_FLEET_USERS:'a@pml.test,b@pml.test'};
 for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')))for(const sql of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))await env.DB.prepare(sql).run();
 const roster={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/pml-fleet.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:roster});
 let user={userId:'a',email:'a@pml.test'};
 const api=()=>{const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/voyages/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:n=>n==='cloudflare:workers'?{env}:n.includes('voyage-core')?core:n.includes('pml-fleet')?roster:{getChatGPTUser:async()=>user},Response,Request,URL,Date,crypto:require('node:crypto').webcrypto});return exports;};
 const a=api(),post=(action,revision,extra={},vesselId='543465',origin='https://pml.test')=>a.POST(new Request('https://pml.test/api/voyages',{method:'POST',headers:{origin},body:JSON.stringify({action,revision,vesselId,...extra})}));
 const config={route:{id:'test',title:'A-B-C',points:[{name:'A',lat:0,lon:110},{name:'B',lat:0,lon:111},{name:'C',lat:0,lon:112}]},direction:'forward',plannedSpeed:4,corridorNm:.5,radiusNm:.15,staleMinutes:360,departure:new Date().toISOString()};
 let r=await post('start',0,{config});assert.equal(r.status,200);const initial=await r.json();assert.equal(initial.voyage.revision,1);
 config.route.points[1].name='EDITED';user={userId:'b',email:'b@pml.test'};
 let data=await(await api().GET()).json();assert.equal(data.voyages[0].route.points[1].name,'B');
 assert.equal((await post('start',1,{config})).status,400);
 const result=await Promise.all([post('manual',1,{nextIndex:1}),post('manual',1,{nextIndex:2})]);assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
 const track=[{lat:0,lon:110.5,speed:4,timestamp:new Date().toISOString()}];assert.equal((await post('progress',2,{track})).status,200);
 assert.equal((await post('progress',3,{track})).status,200);data=await(await a.GET()).json();assert.equal(data.voyages[0].revision,3);
 assert.equal((await post('replace',3,{config:{...config,direction:'reverse'}})).status,200);data=await(await a.GET()).json();assert.equal(data.voyages[0].route.points[0].name,'C');
 assert.equal((await post('finish',4)).status,200);assert.equal((await post('manual',5,{nextIndex:1})).status,400);
 assert.equal((await post('start',5,{config})).status,200);assert.equal((await post('cancel',6)).status,200);
 assert.equal((await post('start',7,{config},'543465','https://evil.test')).status,403);
 const historyData=await(await a.GET(new Request('https://pml.test/api/voyages?vesselId=543465'))).json();assert.equal(historyData.history.length,5);assert.equal(historyData.history.at(-1).voyage.route.points[1].name,'B');
 user=null;const anonymous=await(await a.GET()).json();assert.equal(anonymous.canEdit,false);assert.equal(anonymous.canAssign,true);assert.equal(anonymous.voyages[0].state,'cancelled');const anonymousHistory=await(await a.GET(new Request('https://pml.test/api/voyages?vesselId=543465'))).json();assert.equal(anonymousHistory.history.length,5);assert.ok(!JSON.stringify(anonymousHistory).includes('saved_by'));assert.equal((await a.GET()).status,200);assert.equal((await post('start',7,{config,track})).status,200);
 assert.equal((await post('replace',8,{config})).status,200);
 assert.equal((await post('replace',8,{config})).status,409);
 assert.equal((await post('progress',9,{track})).status,403);
 assert.equal((await post('cancel',9)).status,403);
 const publicRecord=await env.DB.prepare('SELECT payload,updated_by FROM voyages WHERE vessel_id=?').bind('543465').first();assert.equal(publicRecord.updated_by,'public');assert.deepEqual(JSON.parse(publicRecord.payload).progress,{});
 user={userId:'x',email:'viewer@pml.test'};assert.equal((await a.GET()).status,200);
 user={userId:'a',email:'a@pml.test'};
 for(const v of roster.pmlFleet){if(v.id==='543465')continue;const duplicateConfig={...config,route:{...config.route,points:[config.route.points[0],...config.route.points]}};const created=await post('start',0,{config:duplicateConfig},v.id);assert.equal(created.status,200);const saved=await created.json();assert.equal(saved.voyage.route.points.length,3);assert.equal(saved.voyage.duplicatesRemoved,1);}
 data=await(await api().GET()).json();assert.equal(data.voyages.length,74);
 const weather=await post('weather',1,{weatherConfig:{condition:'ballast',draft:.8}},'533902');assert.equal(weather.status,200);const weatherSaved=await weather.json();assert.equal(weatherSaved.voyage.weatherConfig.condition,'ballast');assert.equal(weatherSaved.voyage.weatherConfig.draft,.8);assert.equal((await post('weather',2,{weatherConfig:{condition:'loaded',draft:8}},'533902')).status,400);
 const history=await env.DB.prepare('SELECT count(*) AS n FROM voyage_events WHERE vessel_id=?').bind('543465').first();assert.equal(history.n,9);
 }finally{await mf.dispose();}
});
