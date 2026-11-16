import assert from 'node:assert/strict';
import {test} from 'node:test';
import {actualSog, passageSpeedLoss} from '../public/pml-passage-speed-loss.js';
import {modelSpeedLoss} from '../public/pml-speed-loss.js';
import {profile} from '../public/weather-eta-core.js';
import {prepareSimulation} from '../public/weather-simulation-core.js';

test('Passage Plan uses fixed-speed UTC samples, AIS-equivalent model input, and keeps incomplete points', async t=>{
  const trip=prepareSimulation([{name:'A',lat:-5,lon:115},{name:'B',lat:-5,lon:115.025}]);
  const start=Date.parse('2026-11-15T23:59+07:00');
  const p=profile('loaded',3.5,'Tug-Barge','BERBOBOT');
  const weather={windSpeed:15,windDirection:90,waveHeight:1,waveDirection:90,currentSpeed:0,currentDirection:90};
  const expected=modelSpeedLoss(p,weather,trip.segments[0].course);
  assert.ok(expected.sog>0&&expected.sog<p.baseline);
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const payload=JSON.parse(options.body);
    assert.equal(url,'/api/weather-batch');
    assert.equal(payload.mode,'passage-plan');
    assert.equal(payload.points[0].timestamp,'2026-11-15T16:59:00.000Z');
    assert.equal(payload.points[1].timestamp,new Date(start+trip.segments[0].total/p.baseline*3600000).toISOString());
    return Response.json({points:[{weather},{weather:{...weather,waveHeight:null}}]});
  });
  const rows=await passageSpeedLoss(trip,start,p,new AbortController().signal,()=>{});
  assert.deepEqual(rows[0].model,expected);
  assert.deepEqual(rows[1].missing,['waveHeight']);
  assert.equal(rows[1].model,null);
  assert.equal(actualSog(rows[0],[{...rows[0],speed:0}]),0);
  assert.equal(actualSog(rows[0],[{...rows[0],timestamp:'2026-11-15T17:00Z',speed:3}]),null);
});
