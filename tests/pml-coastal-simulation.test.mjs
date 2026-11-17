import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {test} from 'node:test';

const stubs={
 'cloudflare:workers':'export const env={};',
 'ecmwf-wind/route.ts':`export function GET(req){
   return new URL(req.url).searchParams.has('step')?new Response(new Uint8Array(16)):
     Response.json({run:Date.parse('2026-11-15T12:00Z'),steps:[0,3,6,9,12,15,18,21,24]});
 }`,
 'blosc.mjs':'export default class {async decode(raw){return new Uint8Array(new Float32Array([raw[12]===255?NaN:raw[12]]).buffer)}}',
 '/wind.mjs':'export function windGrid(){return {lat0:-7,lon0:113,latStep:1,lonStep:1,width:1,data:[0,3,0,0]}}',
 'marine-grid/route.ts':`export function GET(req){
   const p=new URL(req.url).searchParams, kind=p.get('kind');
   if(p.has('mode')){
     const raw=new Uint8Array(16);
     new DataView(raw.buffer).setUint32(4,4,true);
     const [,y,x]=p.get('key').split('.').map(Number);
     raw[12]=kind==='wave'?(x===6&&y===4?1:255):0;
     return new Response(raw);
   }
   const min=Date.parse('2026-11-13T00:00Z'),step=3600000;
   const names={wind:['eastward_wind','northward_wind'],wave:['VHM0','VMDR','VTM10'],current:['uo','vo']}[kind];
   return Response.json({base:'fixture/'+kind,coords:{
     time:{coords:{min,max:min+step*80,step}},latitude:{coords:{min:-7.5,step:1/12}},longitude:{coords:{min:112+1/3,step:1/12}}
   },variables:Object.fromEntries(names.map(n=>[n,{dimensions:['time','latitude','longitude'],shape:[81,9,9],chunks:[1,1,1],dtype:'<f4'}]))});
 }`
};
registerHooks({resolve(specifier,context,next){
 const key=Object.keys(stubs).find(k=>specifier.endsWith(k));
 if(key)return {url:'data:text/javascript,'+encodeURIComponent(stubs[key]),shortCircuit:true};
 if(/\/(?:weather-simulation\/route|weather-batch\/route|weather\/pandu-jobs)$/.test(specifier))return next(specifier+'.ts',context);
 return next(specifier,context);
}});

const {POST}=await import('../app/api/weather-simulation/route.ts');
const {sampleWeather}=await import('../lib/weather/pandu.mjs');
const {connectedWater,coastalWaveCells}=await import('../lib/weather/coastal-wave.mjs');
const {routeWeather}=await import('../public/pml-weather-route.js');
const wilmar={lat:-7.1610,lon:112.6754};
const timestamp='2026-11-16T00:00:00+07:00';
const mask=readFileSync(new URL('../public/land.json.gz',import.meta.url));

test('coastal wave fallback uses the same UTC sample, guards land crossings and labels the distance',async(t)=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-11-15T16:55Z'));
 t.mock.method(globalThis,'fetch',async url=>{
   assert.equal(new URL(url).pathname,'/land.json.gz');
   return new Response(mask);
 });
 const context=coastalWave=>({chunks:new Map(),marine:new Map(),decoded:new WeakMap(),passageForecast:true,coastalWave});
 const regular=await sampleWeather('https://pml.test',{...wilmar,timestamp},{aisContext:context(false)});
 assert.equal(regular.weather.waveHeight,null);
 const fallback=await sampleWeather('https://pml.test',{...wilmar,timestamp},{aisContext:context(true)});
 assert.equal(fallback.complete,true);
 assert.equal(fallback.weather.waveSource.estimate,'Estimasi dari grid laut terdekat');
 assert.equal(fallback.weather.waveSource.gridOffsetNm.toFixed(2),'9.41');
 assert.equal(fallback.weather.waveSource.from,Date.parse(timestamp));
 const barrier={features:[{geometry:{type:'Polygon',coordinates:[[[.03,-1],[.04,-1],[.04,1],[.03,1],[.03,-1]]]}}]};
 assert.equal(connectedWater(barrier,{lat:0,lon:0},{lat:0,lon:.08}),false);
 assert.equal(coastalWaveCells({lat:0,lon:0},[[0,0]],[[0,.2]]).length,0);
 const segment={...wilmar,course:90,dist:1,total:1,waypoint:'LUMPUR',end:true,start:wilmar,endPoint:{...wilmar,lon:wilmar.lon+.016}};
 async function run(start){
   const res=await POST(new Request('https://pml.test/api/weather-simulation',{method:'POST',
     body:JSON.stringify({segments:[segment],start,profile:{condition:'loaded',baseline:3.4,vessel:'Tug-Barge',method:'ADITIF'}})}));
   assert.equal(res.status,200);
   return (await res.text()).trim().split('\n').map(JSON.parse).at(-1);
 }
 const historical=await run('2026-11-14T00:00Z');
 assert.equal(historical.result.complete,true);
 assert.ok(historical.metadata.sources.includes('Copernicus Marine Wind NRT'));
 const crossing=await run('2026-11-15T16:46Z');
 assert.equal(crossing.result.complete,true);
 assert.ok(crossing.metadata.sources.includes('Copernicus Marine Wind NRT'));
 assert.ok(crossing.metadata.sources.includes('Prakiraan ECMWF IFS'));
 const beyond=await run('2026-11-20T00:00Z');
 assert.equal(beyond.result.complete,false);
 assert.match(beyond.result.reason,/Gelombang/);
});

test('route check uses PML, fixed-speed timestamps and per-point partial results',async(t)=>{
 t.mock.method(globalThis,'fetch',async(path,options)=>{
   assert.equal(path,'/api/weather-batch');
   const request=JSON.parse(options.body);
   assert.equal(request.mode,'passage-plan');
   return Response.json({points:request.points.map((point,i)=>i?
     {weather:{},warnings:['Gelombang tidak tersedia']}:
     {weather:{windSpeed:3,windDirection:220,windSource:{source:'Prakiraan ECMWF IFS'}}})});
 });
 const rows=await routeWeather([{lat:-4,lon:113,name:'A'},{lat:-4,lon:113.1,name:'B'}],
   {start:Date.parse(timestamp),speed:4,interval:20,signal:new AbortController().signal});
 assert.equal(rows.length,2);
 assert.equal(rows[1].timestamp,new Date(Date.parse(timestamp)+rows[1].distance/4*3600000).toISOString());
 assert.equal(rows[0].weather.windSource.source,'Prakiraan ECMWF IFS');
 assert.ok(rows[1].missing.includes('waveHeight'));
 assert.deepEqual(rows[1].warnings,['Gelombang tidak tersedia']);
});

test('Passage Plan selects archive before midnight WIB and PML forecast for earlier hours today', async(t)=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-11-16T04:00Z'));
 const requested=[];
 t.mock.method(globalThis,'fetch',async url=>{
   requested.push(String(url));
   if(String(url).endsWith('/land.json.gz'))return new Response(mask);
   return new Response(null,{status:404});
 });
 const {POST:batch}=await import('../app/api/weather-batch/route.ts');
 const response=await batch(new Request('https://pml.test/api/weather-batch',{method:'POST',body:JSON.stringify({
   mode:'passage-plan',points:['2026-11-15T16:59Z','2026-11-15T17:00Z','2026-11-15T23:00Z'].map(timestamp=>({...wilmar,timestamp}))
 })}));
 const {points}=await response.json();
 assert.equal(requested.filter(url=>url.endsWith('/.zmetadata')).length,1);
 assert.equal(points[0].complete,true);
 assert.equal(points[0].weather.windSource.source,'Copernicus Marine Wind NRT');
 assert.equal(points[0].weather.waveSource.source,'Copernicus Marine');
 assert.equal(points[0].weather.currentSource.source,'Copernicus Marine');
 for(const point of points.slice(1)){
   assert.equal(point.weather.windSource.source,'Prakiraan ECMWF IFS');
   assert.equal(point.weather.waveSource.source,'Copernicus Marine');
 }
});

test('route check and planned speed loss read the same weather at identical UTC points', async(t)=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-11-16T04:00Z'));
 const {POST:batch}=await import('../app/api/weather-batch/route.ts');
 const {passageSpeedLoss}=await import('../public/pml-passage-speed-loss.js');
 const {prepareSimulation}=await import('../public/weather-simulation-core.js');
 const {profile}=await import('../public/weather-eta-core.js');
 t.mock.method(globalThis,'fetch',async (url,options)=>{
   if(url==='/api/weather-batch')return batch(new Request('https://pml.test'+url,options));
   if(String(url).endsWith('/land.json.gz'))return new Response(mask);
   return new Response(null,{status:404});
 });
 const route=[{...wilmar,name:'WILMAR'},{...wilmar,name:'LUMPUR',lon:wilmar.lon+.016}];
 const signal=new AbortController().signal;
 const start=Date.parse('2026-11-15T16:59Z');
 const checked=await routeWeather(route,{start,speed:3.4,interval:2,signal});
 const loss=await passageSpeedLoss(prepareSimulation(route),start,profile('loaded',3.4),signal,()=>{});
 const withoutModel=({model,sourceIndex,...row})=>row;
 assert.equal(checked.length,2);
 assert.deepEqual(checked,loss.map(withoutModel));
 assert.deepEqual(checked[0].missing,[]);
 assert.equal(checked[0].weather.windSource.source,'Copernicus Marine Wind NRT');
 assert.ok(loss[0].model.sog>0);
 assert.equal(checked[1].weather.windSource.source,'Prakiraan ECMWF IFS');
 assert.equal(checked[1].weather.waveSource.estimate,'Estimasi dari grid laut terdekat');
});

test('provider choice reaches Passage Plan, Voyage and AIS without mixing providers', async(t)=>{
 let clock=Date.parse('2026-11-16T04:00Z');
 t.mock.method(Date,'now',()=>clock);
 const {Miniflare}=await import('miniflare');
 const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("ok")}}',compatibilityDate:'2026-01-01',d1Databases:['DB']});
 t.after(()=>mf.dispose());
 const {env}=await import('cloudflare:workers');
 env.DB=await mf.getD1Database('DB');
 for(const file of ['0002_pandu_jobs','0003_pandu_job_metrics'])
   for(const sql of readFileSync('drizzle/'+file+'.sql','utf8').split('--> statement-breakpoint'))await env.DB.prepare(sql).run();
 const {drainPanduJobs}=await import('../lib/weather/pandu-jobs.ts');
 const {POST:startJob,GET:readJob}=await import('../app/api/pandu-jobs/route.ts');
 const {POST:batch}=await import('../app/api/weather-batch/route.ts');
 const {prepareSimulation}=await import('../public/weather-simulation-core.js');
 const {profile}=await import('../public/weather-eta-core.js');
 let missingCurrent=false,openCalls=0,idSequence=0;
 t.mock.method(globalThis,'fetch',async (url,options)=>{
   if(url==='/api/weather-batch')return batch(new Request('https://pml.test'+url,options));
   if(url==='/api/weather-simulation')return POST(new Request('https://pml.test'+url,options));
   if(String(url).endsWith('/land.json.gz'))return new Response(mask);
   const u=new URL(url);
   if(u.hostname.endsWith('.open-meteo.com')){
     openCalls++;
     const hourly=u.searchParams.get('hourly').split(',');
     if(missingCurrent&&hourly.includes('ocean_current_velocity'))return Response.json({reason:'limit ujicoba'},{status:429});
     const time=Array.from({length:72},(_,i)=>Date.parse('2026-11-15T00:00Z')/1000+i*3600);
     return Response.json({latitude:wilmar.lat,longitude:wilmar.lon,hourly:{time,...Object.fromEntries(hourly.map(k=>[k,time.map(()=>k.includes('direction')?90:1)]))},hourly_units:{}});
   }
   return new Response(null,{status:404});
 });
 const track=[{...wilmar,trackIndex:0,timestamp:'2026-11-16T00:00:00Z'}];
 const start=Date.parse(track[0].timestamp);
 const trip=prepareSimulation([{...wilmar,name:'A'},{...wilmar,name:'B',lon:wilmar.lon+.016}]);
 const origin='https://pml.test';
 const run=async(kind,provider,time=start)=>{
   const id=(++idSequence).toString(16).padStart(64,'0');
   const simulation=kind==='ais'?{points:[{...track[0],timestamp:new Date(time).toISOString(),heading:90,speed:3}]}:
     {segments:trip.segments,start:new Date(time).toISOString()};
   const queued=await startJob(new Request(origin+'/api/pandu-jobs',{method:'POST',headers:{Origin:origin},body:JSON.stringify({
      id,kind,title:'Rute uji',provider,profile:profile('loaded',3.4),...simulation
   })}));
   assert.equal(queued.status,202);
   assert.equal((await queued.json()).status,'queued');
   assert.equal((await readJob(new Request(origin+'/api/pandu-jobs?result=1'))).status,404);
   // No browser request remains open while the independent scheduler drains.
   for(let i=0;i<3;i++){await drainPanduJobs(env.DB,origin,240_000);clock+=60_000;}
   const saved=await(await readJob(new Request(origin+'/api/pandu-jobs?result=1',{headers:{Authorization:'Bearer '+id}}))).json();
   assert.ok(['complete','partial'].includes(saved.status),JSON.stringify(saved));
   return saved.output;
 };
 for(const mode of ['passage','voyage']){
   const pml=await run(mode,'pml');assert.equal(pml.result.complete,true);
   assert.ok(pml.metadata.sources.every(source=>!source.includes('Open-Meteo')));
   const other=await run(mode,'open-meteo');assert.equal(other.result.complete,true);
   assert.ok(other.metadata.sources.every(source=>source.includes('Open-Meteo')));
 }
 const pml=(await run('ais','pml')).points;assert.equal(pml[0].complete,true);
 assert.ok(!pml[0].weather.windSource.source.includes('Open-Meteo'));
 const other=(await run('ais','open-meteo')).points;assert.equal(other[0].complete,true);
 assert.equal(other[0].timestamp,'2026-11-16T00:00:00.000Z');assert.ok(openCalls>0);
 const selected='a'.repeat(64),active='b'.repeat(64),different='c'.repeat(64),sameRoute='d'.repeat(64),legacy='e'.repeat(64);
 const records=[[selected,'rute-1','complete'],[active,'rute-1','running'],
   [different,'rute-2','complete'],[sameRoute,'rute-1','partial'],[legacy,null,'complete']];
 for(const [id,route,status] of records){
   await env.DB.prepare(`INSERT INTO pandu_jobs(id,kind,title,provider,payload,created,available,total,status,route_key)
     VALUES (?,'passage','Judul sama','pml','{}',?,?,1,?,?)`).bind(id,clock,clock,status,route).run();
   await env.DB.prepare("INSERT INTO pandu_job_parts(id,offset,data) VALUES (?,0,'{}')").bind(id).run();
 }
 const clear=await startJob(new Request(origin+'/api/pandu-jobs?clear-history=1',{method:'POST',
   headers:{Origin:origin,Authorization:'Bearer '+selected},body:JSON.stringify({ids:records.map(([id])=>id)})}));
 assert.equal(clear.status,200);
 assert.deepEqual((await clear.json()).deleted.sort(),[selected,sameRoute].sort());
 for(const id of [active,different,legacy]){
   assert.equal((await readJob(new Request(origin+'/api/pandu-jobs',{headers:{Authorization:'Bearer '+id}}))).status,200);
 }
 assert.equal((await env.DB.prepare('SELECT id FROM pandu_job_parts WHERE id=?').bind(sameRoute).first()),null);
 await env.DB.prepare('DELETE FROM pandu_jobs WHERE id=?').bind(active).run();
 missingCurrent=true;
 const nextDay=Date.parse('2026-11-17T00:00Z');
 const partial=await run('passage','open-meteo',nextDay);
 assert.equal(partial.result.complete,false);assert.match(partial.result.reason,/429/);
 const ais=(await run('ais','open-meteo',nextDay)).points;
 assert.equal(ais[0].complete,false);assert.equal(ais[0].weather.windSpeed,1);assert.match(ais[0].missing.join(' '),/429/);
});
