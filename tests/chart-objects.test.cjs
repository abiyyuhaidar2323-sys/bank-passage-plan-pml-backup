const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c=vm.createContext({TextDecoder,Uint8Array,DataView});
for(const path of ['seamark-data.js','chart-objects.js'])vm.runInContext(fs.readFileSync('public/'+path,'utf8'),c);
const feature=()=>({type:'FeatureCollection',features:[{type:'Feature',properties:{type:'buoy_lateral',source:'PML survey',source_date:'2026-10-28',permission:'Internal web display',verification:'unverified',datum:'WGS84',ref:'B-7'},geometry:{type:'Point',coordinates:[114.48,-3.65]}}]});
test('imports preserve real references, require provenance and reject invalid geometry/dates',()=>{
 assert.equal(c.validateChartImport(feature()).features[0].properties.ref,'B-7');
 for(const change of [f=>delete f.properties.source,f=>f.properties.source_date='2026-02-30',f=>f.properties.datum='unknown',f=>f.geometry.coordinates=[-3.65,114.48],f=>f.geometry.coordinates=[[114.48,-3.65]],f=>f.geometry={type:'LineString',coordinates:[[114.48,-3.65]]},f=>f.geometry={type:'Polygon',coordinates:[[[114,-3],[115,-3],[115,-4],[114,-4]]] }]){const d=feature();change(d.features[0]);assert.throws(()=>c.validateChartImport(d));}
});
test('polygon parts and holes are preserved; clipped tile edges are never chart boundaries',()=>{
 const f={type:3,tags:{type:'anchorage'},extent:100,geometry:[[[0,0],[80,0],[80,80],[0,80],[0,0]],[[20,20],[20,40],[40,40],[40,20],[20,20]],[[85,85],[95,85],[95,95],[85,95],[85,85]]]};
 const g=c.chartFeatureGeoJSON(f,12,3350,2090);assert.equal(g.geometry.type,'MultiPolygon');assert.equal(g.geometry.coordinates.length,2);assert.equal(g.geometry.coordinates[0].length,2);assert.equal(g.properties._chart_outline.length,10);
 assert.equal(c.chartObjectGroup('anchorage'),'anchorage');assert.equal(c.chartObjectGroup('beacon_lateral'),'marks');assert.equal(c.chartObjectGroup('submarine_cable'),'areas');
});
test('cancelling one consumer leaves shared tile request alive, last consumer aborts it',async()=>{
 const pending=[];const ctx=vm.createContext({AbortSignal,AbortController,DOMException,decodeChartTile:()=>({points:[]}),fetch:(url,o)=>new Promise((resolve,reject)=>{pending.push({signal:o.signal,resolve});o.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));})});
 vm.runInContext(fs.readFileSync('public/chart-display.js','utf8'),ctx);
 const a=new AbortController(),b=new AbortController();const p=ctx.loadChartTile(12,1,1,a.signal),q=ctx.loadChartTile(12,1,1,b.signal);a.abort();await assert.rejects(p,{name:'AbortError'});assert.equal(pending[0].signal.aborted,false);b.abort();await assert.rejects(q,{name:'AbortError'});assert.equal(pending[0].signal.aborted,true);
});
