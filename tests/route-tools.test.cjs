const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync('public/route-tools.js','utf8').replace('\nmountRouteTools();',''),ctx);
for(const [v,axis,expected] of [["03° 45.159' S",true,-3.75265],['115 38.943 E',false,115.64905],[`06° 20' 30" S`,true,-6.341666666666667],['03 60 S',true,null],['181 E',false,null],['91 N',true,null],['-3.2 N',true,null],['3 E',true,null],['',true,null]])assert.equal(ctx.axisCoordinate(v,axis),expected);
const parsed=ctx.parsePassageText(`1 OB BUNATI 03° 45.159' S 115° 38.943' E\n2 SEKA 03 55.859 S 115 39.048 E\nWP TEST;-3.93098;115.6508\n4 INCOMPLETE 04° 25.725' S`);
assert.equal(parsed.rows.length,4);assert.equal(parsed.rows[0].name,'OB BUNATI');assert.equal(ctx.axisCoordinate(parsed.rows[3].lon,false),null);assert.equal(parsed.rows[2].name,'WP TEST');console.log('Coordinate parsing: DDM, DMS, decimal, invalid angles, hemispheres and incomplete pairs passed.');
