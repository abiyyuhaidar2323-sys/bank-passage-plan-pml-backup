const {test}=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../public/weather-eta-core.js');
const calm={wind:0,windFrom:0,current:0,currentTo:0,wave:0,waveFrom:0,period:5};
test('KPI and geometry match loaded/ballast with no weather; invalid draft rejected',async()=>{const c=await load();for(const [state,draft,speed]of [['loaded',4.5,3.4],['ballast',.8,4.4]]){const p=c.profile(state,draft);assert.ok(Math.abs(c.segmentSpeed(p,calm,90).sog-speed)<1e-7);}assert.ok(Math.abs(c.profile('loaded',4.5).wet-3634.86)<1e-6);assert.throws(()=>c.profile('loaded',6.1));assert.throws(()=>c.profile('invalid',2));});
test('current vectors: following, opposing, crossing; impossible progression blocked',async()=>{const c=await load(),p=c.profile('loaded',4.5);const along=c.segmentSpeed(p,{...calm,current:.5,currentTo:90},90);assert.ok(Math.abs(along.sog-3.9)<.01);const against=c.segmentSpeed(p,{...calm,current:.5,currentTo:270},90);assert.ok(Math.abs(against.sog-2.9)<.01);const cross=c.segmentSpeed(p,{...calm,current:.5,currentTo:0},90);assert.ok(cross.sog<3.4&&cross.sog>3.3);assert.equal(c.segmentSpeed(p,{...calm,current:8,currentTo:270},90).blocked,true);});
test('headwind and headwaves reduce speed; ballast wind sensitivity; no fabricated period penalty',async()=>{const c=await load(),loaded=c.profile('loaded',4.5),ballast=c.profile('ballast',.8);const l=c.segmentSpeed(loaded,{...calm,wind:10,windFrom:90},90),b=c.segmentSpeed(ballast,{...calm,wind:10,windFrom:90},90);assert.ok(l.sog<3.4);assert.ok(b.sog<4.4);assert.ok(4.4-b.sog>3.4-l.sog);assert.ok(c.segmentSpeed(loaded,{...calm,wave:.5,waveFrom:90},90).sog<3.4);assert.equal(c.segmentSpeed(loaded,{...calm,period:3},90).sog,c.segmentSpeed(loaded,{...calm,period:10},90).sog);});
function forecast(value,unit='km/h'){const time=[1000,4600],wind={hourly:{time,wind_speed_10m:[value,value],wind_direction_10m:[359,1]},hourly_units:{wind_speed_10m:unit}},marine={hourly:{time,wave_height:[0,0],wave_direction:[null,null],wave_period:[null,null],ocean_current_velocity:[value,value],ocean_current_direction:[359,1]},hourly_units:{wave_height:'m',ocean_current_velocity:unit}};return {wind,marine};}
test('time interpolation wraps north, converts units once; zero distinct from missing; horizon enforced',async()=>{const c=await load();const w=c.weatherAt(forecast(1.852),2800000);assert.ok(Math.abs(w.current-1)<1e-6);assert.ok(w.currentTo<.001);const z=c.weatherAt(forecast(0),2800000);assert.equal(z.wave,0);assert.equal(z.period,null);const f=forecast(null);assert.throws(()=>c.weatherAt(f,2800000),/kosong/);assert.throws(()=>c.weatherAt(forecast(1),999000),/cakupan/);assert.throws(()=>c.weatherAt(forecast(1),5000000),/cakupan/);});
test('rhumb splitting keeps distance and waypoint boundaries, including dateline',async()=>{const c=await load();const s=c.splitRoute([{name:'A',lat:0,lon:179},{name:'B',lat:0,lon:-179}],5);assert.ok(s.every(x=>x.dist<=5.00001));assert.ok(Math.abs(s.at(-1).total-120)<.01);assert.equal(s.filter(x=>x.end).length,1);});
test('integration samples forecast at evolving arrival time, cumulative waypoint ETAs, partial failure has no final ETA',async()=>{const c=await load(),p=c.profile('loaded',4.5),start=Date.parse('2026-11-08T00:00:00Z'),segments=c.splitRoute([{name:'A',lat:0,lon:110},{name:'B',lat:0,lon:110.2},{name:'C',lat:0,lon:110.3}]);const times=[];const result=await c.integrate(segments,p,start,async(s,time)=>{times.push(time);return calm;});assert.equal(result.complete,true);assert.equal(result.waypoints.length,2);assert.ok(Math.abs(result.eta-result.standardEta)<1);assert.ok(times.at(-1)>times[0]);let count=0;const partial=await c.integrate(segments,p,start,async()=>{if(++count>5)throw Error('horizon');return calm;});assert.equal(partial.complete,false);assert.equal(partial.eta,null);assert.ok(partial.covered>0);const control=new AbortController();control.abort();await assert.rejects(()=>c.integrate(segments,p,start,async()=>calm,control.signal));});
test('real Open-Meteo responses support a complete short voyage with measured API units',async()=>{const c=await load(),f=require('./fixtures/weather-eta-real.json'),p=c.profile('loaded',4.5);const start=f.marine.hourly.time[12]*1000;const segments=c.splitRoute([{name:'A',lat:-5,lon:112},{name:'B',lat:-5,lon:112.05}]);const result=await c.integrate(segments,p,start,async(s,t)=>c.weatherAt(f,t));assert.equal(result.complete,true,result.reason);assert.ok(result.rows[0].weather.period>0);assert.ok(Number.isFinite(result.eta));console.log('REAL FORECAST EXAMPLE',JSON.stringify({start:new Date(start).toISOString(),eta:new Date(result.eta).toISOString(),kpi:new Date(result.standardEta).toISOString(),speed:result.rows[0].sog,weather:result.rows[0].weather}));});

test('hourly voyage positions follow turns and reach destination without skipping hours',async()=>{
 const c=await load(),p=c.profile('loaded',4.5),start=Date.parse('2026-11-08T00:17:00Z');
 const segments=c.splitRoute([{name:'A',lat:0,lon:110},{name:'B',lat:0,lon:110.2},{name:'C',lat:.15,lon:110.2}]);
 const r=await c.integrate(segments,p,start,async()=>calm);
 assert.equal(r.complete,true,r.reason);assert.ok(r.hourly.length>6);
 for(let i=1;i<r.hourly.length-1;i++){assert.equal(r.hourly[i].time,start+i*3600000);assert.ok(r.hourly[i].distance>r.hourly[i-1].distance);assert.ok(Math.abs(r.hourly[i].lat)<1e-8||Math.abs(r.hourly[i].lon-110.2)<1e-8);}
 assert.ok(r.rows.every(x=>x.arrival-x.departure<=3600001));assert.ok(Math.abs(r.hourly.at(-1).lat-.15)<1e-8);assert.ok(Math.abs(r.hourly.at(-1).lon-110.2)<1e-8);assert.equal(r.hourly.at(-1).arrival,true);assert.ok(r.hourly.at(-1).remaining<1e-7);assert.equal(r.hourly.at(-1).time,r.eta);
});
test('hourly integration responds to later weather and rejects uncovered interval end',async()=>{
 const c=await load(),p=c.profile('loaded',4.5),start=Date.parse('2026-11-08T00:00:00Z'),segments=c.splitRoute([{name:'A',lat:0,lon:110},{name:'B',lat:0,lon:110.3}]);
 const r=await c.integrate(segments,p,start,async(s,t)=>({...calm,current:t>=start+3600000?.5:0,currentTo:270}));assert.equal(r.complete,true,r.reason);assert.ok(r.eta>r.standardEta);assert.ok(r.hourly[2].distance-r.hourly[1].distance<r.hourly[1].distance);
 const short=c.splitRoute([{name:'A',lat:0,lon:110},{name:'B',lat:0,lon:110.01}]);const failed=await c.integrate(short,p,start,async(s,t)=>{if(t>start+400000)throw Object.assign(Error('horizon'),{code:'FORECAST_HORIZON'});return calm;});assert.equal(failed.complete,false);assert.equal(failed.eta,null);assert.equal(failed.code,'FORECAST_HORIZON');
 const controller=new AbortController();await assert.rejects(()=>c.integrate(short,p,start,async()=>{controller.abort();return calm;},controller.signal),/dibatalkan/);
});
test('130.5 NM scenario keeps every hourly projection through arrival using real hourly fixture',async()=>{
 const c=await load(),f=require('./fixtures/weather-eta-real.json'),p=c.profile('loaded',4.5),start=f.marine.hourly.time[24]*1000;
 const segments=c.splitRoute([{name:'Start',lat:-5,lon:112},{name:'End',lat:-5,lon:112+130.5/(60*Math.cos(5*Math.PI/180))}]);
 const r=await c.integrate(segments,p,start,async(s,t)=>c.weatherAt(f,t));assert.equal(r.complete,true,r.reason);assert.ok(Math.abs(r.covered-130.5)<.1);assert.ok(r.hourly.length>30);assert.ok(r.hourly.at(-1).arrival);for(let i=1;i<r.hourly.length-1;i++)assert.equal(r.hourly[i].time-r.hourly[i-1].time,3600000);
 console.log('130.5 NM fixture simulation',JSON.stringify({hours:(r.eta-start)/3600000,hourlyPoints:r.hourly.length,segments:segments.length}));
});
test('force receipt reconstructs coupled SOG without percentage multiplication for loaded and ballast',async()=>{
 const c=await load();for(const [condition,draft]of [['loaded',4.5],['ballast',.8]])for(const to of [0,90,180,270]){
  const p=c.profile(condition,draft),w={...calm,wind:12,windFrom:110,wave:.7,waveFrom:90,current:.7,currentTo:to},r=c.segmentSpeed(p,w,90),b=c.speedBreakdown(p,w,90);
  assert.equal(b.blocked,false);assert.equal(b.sog,r.sog);
  assert.ok(Math.abs(p.baseline+b.weatherDelta+b.crossDelta+b.alongDelta-b.sog)<1e-10);
  assert.ok(Math.abs(b.totalPercent-(b.sog/p.baseline-1)*100)<1e-10);assert.ok(b.crossDelta<=0);
  assert.ok(Math.abs(Math.hypot(b.forces.water+b.forces.windLong+b.forces.wave,b.forces.windSide)-b.forces.combined)<1e-9);
  assert.ok(Math.abs(b.forces.combined-b.forces.reference)<1e-8);
  assert.equal(b.scenarios.windOnly,c.segmentSpeed(p,{...w,current:0,wave:0},90).sog);
  assert.equal(b.scenarios.waveOnly,c.segmentSpeed(p,{...w,current:0,wind:0},90).sog);
 }
});
test('force receipt zero-weather and blocked cases remain honest; hourly course is included',async()=>{
 const c=await load(),p=c.profile('loaded',4.5),b=c.speedBreakdown(p,calm,0);assert.ok(Math.abs(b.totalPercent)<1e-7);assert.equal(b.crossDelta,0);assert.equal(b.alongDelta,0);
 assert.equal(c.speedBreakdown(p,{...calm,current:8,currentTo:180},0).blocked,true);
 const r=await c.integrate(c.splitRoute([{name:'A',lat:0,lon:110},{name:'B',lat:.1,lon:110}]),p,Date.now(),async()=>calm);assert.ok(r.hourly.every(row=>Number.isFinite(row.course)));
});
test('interpolates a short internal marine gap but does not extrapolate',async()=>{const c=await load(),f=forecast(1.852);for(const q of [f.wind,f.marine]){q.hourly.time=[1000,4600,8200];for(const [k,v] of Object.entries(q.hourly)){if(k!=='time')q.hourly[k]=[v[0],v[0],v[0]];}}f.marine.hourly.ocean_current_velocity=[1.852,null,3.704];const w=c.weatherAt(f,4600000);assert.equal(w.gapInterpolated,true);assert.ok(Math.abs(w.current-1.5)<1e-6);f.marine.hourly.ocean_current_velocity=[1.852,null,null];assert.throws(()=>c.weatherAt(f,4600000),/arus kosong/);});

test('Aditif advances through a forecast loss-band jump and Berbobot retains its ETA',async()=>{
 const c=await load(),hour=3600000,start=Date.parse('2026-11-25T18:00:00+07:00');
 const slotTime=start+hour,bandChange=slotTime+12*60000;
 const points=[{name:'AIS',lat:0,lon:0},{name:'RANGKU',lat:0,lon:1/60}];
 const segments=c.splitRoute(points);
 const sample=async(_segment,time)=>{
  if(time<slotTime)return {...calm,wind:24,windFrom:90};
  const wind= time<bandChange ? 24 : 16;
  return {...calm,wind,windFrom:90};
 };
 // Use the same segment after a one-hour resume, as the server queue does.
 const resume={time:slotTime,nextHour:slotTime+hour,covered:0,initialEmitted:true};
 const additive=c.profile('loaded',3.4,'Tug-Barge','ADITIF');
 const result=await c.integrate(segments,additive,start,sample,undefined,undefined,resume);
 assert.equal(result.complete,true,result.reason);
 assert.ok(result.rows.length>1);
 assert.equal(result.waypoints.at(-1).name,'RANGKU');
 const slow=c.segmentSpeed(additive,await sample(null,slotTime),90).sog;
 const fast=c.segmentSpeed(additive,await sample(null,bandChange),90).sog;
 const expected=bandChange+(segments[0].dist-slow*.2)/fast*hour;
 assert.ok(Math.abs(result.eta-expected)<60000,new Date(result.eta).toISOString());
 assert.ok(Math.abs(result.covered-result.total)<1e-7);
 for(const row of result.rows){
  assert.equal(row.sog,c.segmentSpeed(additive,await sample(null,row.weatherTime),row.course).sog);
 }

 const weighted=c.profile('loaded',3.4,'Tug-Barge','BERBOBOT');
 const weightedResult=await c.integrate(segments,weighted,start,sample,undefined,undefined,resume);
 assert.equal(weightedResult.complete,true,weightedResult.reason);
 const weightedSpeed=c.segmentSpeed(weighted,await sample(null,slotTime),90).sog;
 assert.ok(Math.abs(weightedResult.eta-(slotTime+segments[0].dist/weightedSpeed*hour))<100);
});
