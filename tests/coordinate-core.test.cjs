const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('public/coordinate-core.js','utf8'),c);const {coordinate,parse}=c.PMLCoordinates;
test('DMS, DDM and decimal support prefix/suffix, commas, negative zero and explicit signs',()=>{
 for(const s of ['S 03° 30\' 00"','03 30 00 S','S 3:30:00','3°30.0\' S','-3.5','−3,5','3.5 S'])assert.equal(coordinate(s,true),-3.5,s);
 assert.equal(coordinate('-0 30',true),-.5);assert.ok(Math.abs(coordinate('E 114° 28\' 30"',false)-114.475)<1e-10);
 for(const s of ['3 60 S','3 30 60 S','3.5 30 S','-3 N','+3 S','3 N S','91 N','3..5 S','3 -20 S','3E','1e2','3.5abc'])assert.equal(coordinate(s,true),null,s);
});
test('table parser preserves incomplete rows and does not read hemisphere letters from names',()=>{
 const p=parse('1 GATE S 03° 30\' 00" E 114° 28\' 30"\n2 DDM 03° 30.000 S 114° 28.500 E\n3 DECIMAL -3.5 114.475\n4 INCOMPLETE 03° 30.000 S\n5 BAD 03° 60 S');
 assert.equal(p.rows.length,4);assert.equal(p.rows[0].name,'GATE');for(const r of p.rows.slice(0,3)){assert.equal(coordinate(r.lat,true),-3.5);assert.ok(Math.abs(coordinate(r.lon,false)-114.475)<1e-10);}assert.equal(p.rows[3].lon,'');assert.equal(p.rejected,1);
});
