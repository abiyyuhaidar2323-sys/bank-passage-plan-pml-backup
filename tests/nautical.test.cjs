const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context=vm.createContext({setupBathymetry(){}});
vm.runInContext(fs.readFileSync('public/nautical.js','utf8'),context);
const grid=context.parseNauticalGrid('ncols 2\nnrows 2\nxllcorner 110\nyllcorner -6\ncellsize 1\nNODATA_value -9999\n-12 -25\n7 -9999\n');
test('grid rows map north to south, longitude maps west to east',()=>{
 assert.equal(context.nauticalSample(grid,-4.5,110.5),-12);
 assert.equal(context.nauticalSample(grid,-4.5,111.5),-25);
 assert.equal(context.nauticalSample(grid,-5.5,110.5),7);
});
test('missing and out-of-bounds values never become depth numbers',()=>{
 assert.equal(context.nauticalSample(grid,-5.5,111.5),null);
 assert.equal(context.nauticalSample(grid,0,110),null);
 assert.equal(context.nauticalSample(null,-5,110),null);
 assert.throws(()=>context.parseNauticalGrid('ncols 2\nnrows 2\ncellsize 1\n-3'));
});
test('depth interpolation keeps a smooth surface without turning missing data into zero',()=>{
 assert.equal(context.nauticalSmoothSample(grid,-5,111),null);
 const valid=context.parseNauticalGrid('ncols 2\nnrows 2\nxllcorner 110\nyllcorner -6\ncellsize 1\n-10 -20\n-30 -40\n');
 assert.equal(context.nauticalSmoothSample(valid,-5,111),-25);
});
