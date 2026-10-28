const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const c=vm.createContext({TextDecoder,DataView,Uint8Array,AbortSignal});
vm.runInContext(fs.readFileSync('public/seamark-data.js','utf8'),c);
vm.runInContext(fs.readFileSync('public/chart-display.js','utf8'),c);
const fixture=fs.readFileSync('tests/fixtures/openwaters-8-208-132.pbf');
const decoded=c.decodeChartTile(fixture.buffer.slice(fixture.byteOffset,fixture.byteOffset+fixture.byteLength),8,208,132);
test('real Java tile preserves coastline rings and known lighthouse location',()=>{
 const land=decoded.features.find(f=>f.layer==='land');assert.ok(land.geometry.length>1);
 for(const ring of land.geometry)assert.deepEqual(ring[0],ring.at(-1));
 const light=decoded.points.find(p=>p.tags.name==='Karang Djamuang');assert.ok(light);
 assert.ok(Math.abs(light.lat+6.92677)<.0001);assert.ok(Math.abs(light.lon-112.72694)<.0001);
 assert.equal(light.tags['seamark:type'],'light_major');
});
test('incomplete tiles fail cleanly and source-less colours are not invented',()=>{
 assert.throws(()=>c.decodeChartTile(new Uint8Array([26,127]).buffer,8,208,132));
 const svg=c.chartSymbol({'seamark:type':'buoy_lateral'});assert.ok(!svg.includes('#d73848'));assert.ok(!svg.includes('#158451'));
 assert.equal(c.chartLightDescription({}), '');
 assert.equal(c.chartLightDescription({'seamark:light:character':'Fl','seamark:light:period':'5','seamark:light:range':'12'}),'Fl 5s 12M');
});
test('land objects never fall back to an anchorage symbol',()=>{
 const landmark=c.chartSymbol({'seamark:type':'landmark'}),anchorage=c.chartSymbol({'seamark:type':'anchorage'});
 assert.ok(landmark.includes('M12 27l3-19'));
 assert.ok(!landmark.includes('M16 5v20M10 10h12'));
 assert.ok(anchorage.includes('M16 5v20M10 10h12'));
 assert.equal(c.chartSymbol({'seamark:type':'unknown'}),'');
});
