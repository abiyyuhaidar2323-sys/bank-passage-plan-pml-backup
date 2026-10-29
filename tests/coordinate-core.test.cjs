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
test('printed Patria 39 dotted DDM table preserves all nine rows and numeric waypoint names',()=>{
 const text=`1 OB Sebangau 03.18.395 S 113.30.244 E
2 Tg Malatayur 03.23.995 S 113.28.744 E 185 150 5,6 NM
3 02 03.58.125 S 113.15.778 E 201 150 37,7 NM
4 03 04.12.089 S 113.30.374 E 132 150 25,8 NM
5 TG Selatan 1 04.36.471 S 114.44.085 E 108 150 87,9 NM
6 TG Selatan 2 04.35.419 S 114.56.426 E 085 150 12,5 NM
7 S Cuka 04.14.760 S 115.28.618 E 057 150 48,4 NM
8 Satui 04.02.187 S 115.36.167 E 031 150 16,7 NM
9 OB Bunati 03.50.097 S 115.37.362 E 005 150 14,1 NM`;
 const p=parse(text);assert.equal(p.rows.length,9);assert.equal(p.rejected,0);assert.equal(p.rows[2].name,'02');assert.equal(p.rows[3].name,'03');
 assert.ok(Math.abs(coordinate(p.rows[0].lat,true)+(3+18.395/60))<1e-12);
 assert.ok(Math.abs(coordinate(p.rows[8].lon,false)-(115+37.362/60))<1e-12);
 assert.equal(coordinate('03.60.395 S',true),null);assert.equal(coordinate('03.18.39 S',true),null);
});
