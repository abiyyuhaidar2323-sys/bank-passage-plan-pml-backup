const {test}=require('node:test'),assert=require('node:assert/strict');
let core;const now=Date.parse('2026-11-07T12:00:00Z');
const pos=(lat,lon,speed=4,ago=0)=>({lat,lon,speed,timestamp:new Date(now-ago*60000).toISOString()});
const route={title:'Test',points:[{name:'A',lat:0,lon:110},{name:'B',lat:0,lon:111},{name:'C',lat:0,lon:112}]};
const voyage=(extra={})=>({route,plannedSpeed:4,corridorNm:.5,radiusNm:.15,staleMinutes:360,progress:{},...extra});
const ready=()=>import('../public/voyage-core.js').then(m=>core=m);
test('rhumb distance matches equatorial NM and projects endpoint, port/starboard and antimeridian',async()=>{await ready();assert.ok(Math.abs(core.leg(route.points[0],route.points[1]).dist-60)<.01);assert.ok(core.project(pos(.01,110.5),...route.points).xte>0);assert.ok(core.project(pos(-.01,110.5),...route.points).xte<0);assert.ok(core.project(pos(0,112),route.points[0],route.points[1]).distance>59);assert.ok(core.leg({lat:0,lon:179},{lat:0,lon:-179}).dist<121);});
test('on track chooses ordered next WP and cumulative ETA, including UTC anchor',async()=>{await ready();const p=core.evaluate(voyage(),[pos(0,110.4,4,60),pos(0,110.5)],now);assert.equal(p.nextIndex,1);assert.equal(p.status,'Arah belum terkonfirmasi');assert.equal(p.routeStatus,'Sesuai rute');assert.equal(p.speed,4);assert.ok(Math.abs(p.eta[0].distanceNm-30)<.01);assert.ok(Math.abs(p.eta[1].distanceNm-90)<.01);assert.equal(p.eta[1].actual,'2026-11-08T10:29:59.999Z');});
test('offtrack with confirmed segment, hysteresis and required rejoin',async()=>{await ready();let v=voyage({progress:{nextIndex:1}});let p=core.evaluate(v,[pos(.01,110.5)],now);assert.equal(p.routeStatus,'Keluar rute');assert.equal(p.requiresRejoin,true);v.progress=p;p=core.evaluate(v,[pos(.008,110.51)],now);assert.equal(p.routeStatus,'Keluar rute');});
test('reached waypoint advances once; repeats never skip and never go backwards',async()=>{await ready();const v=voyage({progress:{nextIndex:1}});const p=core.evaluate(v,[pos(0,111)],now);assert.equal(p.nextIndex,2);v.progress=p;assert.equal(core.evaluate(v,[pos(0,111)],now).nextIndex,2);assert.equal(core.evaluate(v,[pos(0,110.5,4,-1)],now+60000).nextIndex,2);});
test('low SOG, missing speed and stale reports explain unconfirmed direction',async()=>{
 await ready();
 for(const speed of [0,.4,null]){
  const p=core.evaluate(voyage(),[pos(0,110.4,4,60),pos(0,110.5,speed)],now);
  assert.equal(p.eta[0].actual,null);
  assert.equal(p.status,'Arah belum terkonfirmasi');
  assert.match(p.directionReason,/SOG/);
 }
 const stale=core.evaluate(voyage(),[pos(0,110.5,4,400)],now);
 assert.equal(stale.status,'Arah belum terkonfirmasi');
 assert.match(stale.directionReason,/umur/);
 assert.equal(stale.eta[0].planned,null);
});
test('reverse requires two consecutive backward movements across three AIS reports',async()=>{
 await ready();
 const v=voyage({progress:{nextIndex:1}});
 const track=[pos(0,110.7,4,120),pos(0,110.6,4,60),pos(0,110.5)];
 const reverse=core.evaluate(v,track,now);
 assert.equal(reverse.status,'Bergerak berlawanan');
 assert.equal(reverse.eta[0].actual,null);
 assert.equal(core.evaluate(v,track.slice(1),now).status,'Arah belum terkonfirmasi');
 assert.equal(core.evaluate(v,[...track.slice(0,2),pos(0,110.65)],now).status,'Arah belum terkonfirmasi');
 assert.equal(core.evaluate(v,[...track.slice(0,2),{...track[2],cog:270}],now).cogSource,'ais');
});
test('crossing without course asks confirmation, manual choice sticks',async()=>{await ready();const r={points:[{name:'A',lat:-1,lon:110},{name:'B',lat:1,lon:112},{name:'C',lat:1,lon:110},{name:'D',lat:-1,lon:112}]};let v=voyage({route:r});let p=core.evaluate(v,[pos(0,111)],now);assert.equal(p.needsConfirmation,true);v.progress={...p,nextIndex:3,needsConfirmation:false,manualPending:true};p=core.evaluate(v,[pos(0,111)],now);assert.equal(p.nextIndex,3);assert.equal(p.needsConfirmation,false);});
test('large report gaps do not silently skip legs; late report cannot rewind state',async()=>{await ready();const v=voyage({progress:{nextIndex:1,position:pos(0,110.5,4,500)}});const p=core.evaluate(v,[pos(0,111.5)],now);assert.equal(p.nextIndex,1);assert.equal(p.needsConfirmation,true);v.progress=p;assert.equal(core.evaluate(v,[pos(0,110.6,4,400)],now).position.lon,111.5);});
test('retains speed estimate on reload; age invalidates ETA; no heading-derived course',async()=>{await ready();const v=voyage();v.progress=core.evaluate(v,[pos(0,110.4,4,60),pos(0,110.5)],now);const p=core.evaluate(v,[v.progress.position],now);assert.equal(p.speed,4);assert.equal(p.eta[0].actual,v.progress.eta[0].actual);assert.equal(core.evaluate(v,[v.progress.position],now+7*3600000).eta[0].actual,null);assert.equal(core.evaluate(v,[{...v.progress.position,heading:270}],now).cogSource,'derived');assert.equal(core.evaluate(voyage(),[{...v.progress.position,heading:270}],now).courseOverGround,null);});
test('passes next waypoint between reports without requiring exact radius hit',async()=>{await ready();const v=voyage({progress:{nextIndex:1,position:pos(0,110.95,4,60)}});const p=core.evaluate(v,[pos(0,110.95,4,60),pos(0,111.02)],now);assert.equal(p.nextIndex,2);assert.equal(p.needsConfirmation,false);});
test('XTE is perpendicular even when the waypoint is behind the projection',async()=>{
 await ready();
 const p=core.evaluate(voyage({progress:{nextIndex:1}}),[pos(.01,111.5)],now);
 assert.ok(Math.abs(p.xteNm-.6)<.01);
 assert.ok(Math.abs(p.eta[0].distanceNm-30) < .01);
 assert.ok(Math.abs(p.eta[0].distanceNm-p.deviationNm)<.01);
});
test('an outdated segment recovers only with ordered matches on later legs',async()=>{
 await ready();
 const v=voyage({progress:{nextIndex:1,position:pos(0,111.5)}});
 const track=[pos(0,111.3,4,120),pos(0,111.4,4,60),pos(0,111.5)];
 const recovered=core.evaluate(v,track,now);
 assert.equal(recovered.nextIndex,2);
 assert.equal(recovered.status,'Searah rute');
 assert.equal(core.evaluate(v,track.slice(1),now).nextIndex,1);
 assert.equal(core.evaluate({...v,progress:{...v.progress,manualPending:true}},track,now).nextIndex,1);
});
test('off-track AIS progression advances across the next waypoint and keeps residual voyage usable',async()=>{
 await ready();
 const track=[pos(.02,110.98,2,60),pos(.02,111.02,2)];
 const v=voyage({progress:{nextIndex:1,position:track[0]}});
 const progress=core.evaluate(v,track,now);
 assert.equal(progress.nextIndex,2);
 assert.equal(progress.routeStatus,'Keluar rute');
 assert.equal(progress.eta[0].name,'C');
 assert(progress.eta[0].planned);
 const summary=core.summarizePosition(v,track,now);
 assert.equal(summary.nextIndex,progress.nextIndex);
 assert.equal(summary.remainingNm,progress.eta.at(-1).distanceNm);
 const reversed=[pos(.02,111.02,2,60),pos(.02,110.98,2)];
 assert.equal(core.evaluate({...v,progress:{nextIndex:1}},reversed,now).nextIndex,1);
});
