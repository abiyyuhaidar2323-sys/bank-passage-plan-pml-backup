const {test}=require('node:test'),assert=require('node:assert/strict');
const calm={wind:0,windFrom:0,current:0,currentTo:0,wave:0,waveFrom:0,period:5};
const points=[{name:'A',lat:0,lon:110},{name:'B',lat:0,lon:110.1},{name:'C',lat:.1,lon:110.1}];
test('simulation snapshots draft points, reverse order and selected start without mutating source',async()=>{
 const c=await import('../public/weather-simulation-core.js');const saved=JSON.stringify(points);const forward=c.prepareSimulation(points),reverse=c.prepareSimulation(points,{direction:'reverse'}),middle=c.prepareSimulation(points,{startIndex:1});
 assert.deepEqual(forward.points.map(p=>p.name),['A','B','C']);assert.deepEqual(reverse.points.map(p=>p.name),['C','B','A']);assert.deepEqual(middle.points.map(p=>p.name),['B','C']);assert.equal(JSON.stringify(points),saved);forward.points[0].lat=20;assert.equal(points[0].lat,0);
 const copy=structuredClone(points);copy[1].lon=null;assert.throws(()=>c.prepareSimulation(copy),/koordinat/);assert.throws(()=>c.prepareSimulation(points,{startIndex:2}),/awal/);assert.notEqual(c.snapshotKey({id:1},points),c.snapshotKey({id:1},copy));
});
test('WIB parsing is independent of device timezone and rejects invalid normalized dates',async()=>{
 const c=await import('../public/weather-simulation-core.js'),time=c.parseWibInput('2026-11-09T07:30');assert.equal(new Date(time).toISOString(),'2026-11-09T00:30:00.000Z');assert.equal(c.toWibInput(time),'2026-11-09T07:30');assert.throws(()=>c.parseWibInput('2026-02-30T07:30'));assert.throws(()=>c.parseWibInput('2026-11-09T24:00'));
});
test('time inspection follows sailed segments and turns, handles before/after and partial coverage',async()=>{
 const c=await import('../public/weather-simulation-core.js'),core=await import('../public/weather-eta-core.js?v=3'),trip=c.prepareSimulation(points),start=Date.parse('2026-11-09T00:00:00Z');
 const result=await core.integrate(trip.segments,core.profile('loaded',4.5),start,async()=>calm);
 const before=c.inspectSimulation(result,start-1,start,trip.points[0]);assert.equal(before.state,'before');assert.equal(before.position.lat,0);
 const at=c.inspectSimulation(result,start+3600000,start,trip.points[0]);assert.equal(at.state,'sailing');assert.ok(Math.abs(at.position.lat)<1e-9);assert.ok(at.position.lon>110&&at.position.lon<110.1);
 const turn=result.waypoints[0].eta,next=c.inspectSimulation(result,turn+600000,start,trip.points[0]);assert.ok(next.position.lat>0);assert.ok(Math.abs(next.position.lon-110.1)<1e-8);assert.equal(next.waypoint,'C');
 assert.equal(c.inspectSimulation(result,result.eta+1,start,trip.points[0]).state,'after');const last=c.inspectSimulation(result,result.eta,start,trip.points[0]);assert.equal(last.state,'sailing');assert.ok(last.remaining<1e-7);
 const partial={...result,complete:false,eta:null,rows:result.rows.slice(0,1)};assert.equal(c.inspectSimulation(partial,partial.rows[0].arrival+1,start,trip.points[0]).state,'uncovered');
});
test('simulation uses exactly the same hourly integrator as voyage for identical inputs, including dateline',async()=>{
 const c=await import('../public/weather-simulation-core.js'),core=await import('../public/weather-eta-core.js?v=3'),start=Date.parse('2026-11-09T00:00:00Z'),p=core.profile('ballast',.8),route=[{name:'A',lat:0,lon:179.99},{name:'B',lat:0,lon:-179.99}],w={...calm,current:.3,currentTo:90};
 const sim=await core.integrate(c.prepareSimulation(route).segments,p,start,async()=>w),voyage=await core.integrate(core.splitRoute(structuredClone(route)),p,start,async()=>w);assert.deepEqual(sim,voyage);assert.equal(sim.complete,true);
 const halfway=c.inspectSimulation(sim,(start+sim.eta)/2,start,route[0]);assert.ok(Math.abs(halfway.position.lon)>179.9);
});
test('integrator reports completed segments while preserving its exact weather-time samples',async()=>{
 const c=await import('../public/weather-eta-core.js?v=7'),trip=c.splitRoute([{name:'A',lat:0,lon:110},{name:'B',lat:0,lon:110.08}]);
 const progress=[],times=[],start=Date.parse('2026-11-09T00:00:00Z');
 const result=await c.integrate(trip,c.profile('loaded',4.5),start,async(_segment,time)=>{times.push(time);return calm;},undefined,(done,total)=>progress.push([done,total]));
 assert.equal(result.complete,true);assert.equal(progress.length,trip.length);assert.deepEqual(progress.at(-1),[trip.length,trip.length]);
 assert.ok(times.length>trip.length);assert.ok(times.at(-1)>times[0]);assert.ok(progress.every(([done,total],i)=>done===i+1&&total===trip.length));
});
test('resumed simulation chunks reproduce one uninterrupted ETA result',async()=>{
 const c=await import('../public/weather-eta-core.js?v=7'),segments=c.splitRoute(points,2),p=c.profile('loaded',4.5),start=Date.parse('2026-11-09T00:00:00Z'),sample=async()=>calm;
 const whole=await c.integrate(segments,p,start,sample),cut=Math.ceil(segments.length/2),total=segments.at(-1).total;
 const first=await c.integrate(segments.slice(0,cut),p,start,sample,undefined,()=>{},{total,progressOffset:0,progressTotal:segments.length});
 const second=await c.integrate(segments.slice(cut),p,start,sample,undefined,()=>{},{...first.state,total,progressOffset:cut,progressTotal:segments.length});
 const resumed={...second,rows:[...first.rows,...second.rows],waypoints:[...first.waypoints,...second.waypoints],hourly:[...first.hourly,...second.hourly]};delete resumed.state;delete whole.state;
 assert.equal(first.complete,true);assert.equal(second.complete,true);assert.deepEqual(resumed,whole);
});
