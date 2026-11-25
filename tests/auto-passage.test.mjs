import test from 'node:test';
import assert from 'node:assert/strict';
import {planPassage, readCoverage, routePosition} from '../public/auto-passage-core.js';
import {assessWeather} from '../public/auto-passage-weather.js';

const departure = Date.parse('2026-11-25T07:00:00+07:00');
const profile = {tug:3,barge:4,speed:4,speedLimit:5,minimumUKC:1,allowance:0.5,
  waterLevel:0.5,width:100,wind:20,wave:2,current:2,departure};
const from = {name:'Jetty A',lat:-2.95,lon:110.05};
const to = {name:'Jetty B',lat:-2.95,lon:110.25};
const fixture = (overrides = {}) => ({
  version:1,source:'Test chart',edition:'1',datum:'Test chart datum',validThrough:'2026-11-30',
  grid:{lat:-3,lon:110,stepLat:0.1,stepLon:0.1},
  cells:Array.from({length:9},(_,i) => ({row:Math.floor(i/3),col:i%3,
    state:i===1?'closed':'open',depth:6,width:150})),...overrides,
});

test('new route bypasses the closed cell and passes conservative chart UKC',() => {
  const candidates = planPassage({mode:'new',profile,chart:readCoverage(fixture()),from,to});
  assert.ok(candidates[0].points.some(p => p.lat > -2.9));
  assert.ok(candidates[0].legs.every(leg => leg.ukc === 2 && !leg.unknown.length));
  assert.equal(candidates[0].eta,departure+candidates[0].total/4*3600000);
  assert.deepEqual(routePosition(candidates[0],0),{lat:from.lat,lon:from.lon});
  assert.deepEqual(routePosition(candidates[0],1),{lat:to.lat,lon:to.lon});
});

test('new route rejects inadequate UKC and missing local data',() => {
  const chart = readCoverage(fixture());
  assert.throws(() => planPassage({mode:'new',profile:{...profile,minimumUKC:2.01},chart,from,to}),/Tidak ada jalur/);
  assert.throws(() => planPassage({mode:'new',profile:{...profile,width:151},chart,from,to}),/Tidak ada jalur/);
  assert.throws(() => planPassage({mode:'new',profile,chart,from,to:{lat:-4,lon:110}}),/Tidak ada jalur/);
  assert.throws(() => planPassage({mode:'new',profile:{...profile,waterLevel:null},chart,from,to}),/elevasi air/i);
  assert.throws(() => planPassage({mode:'new',profile,chart:readCoverage(fixture({validThrough:'2026-11-20'})),from,to}),/yang berlaku/);
});

test('bank uses directed validation with exact endpoint coordinates and flags missing chart',() => {
  const routes = [{id:12,status:'TERTRANSKRIPSI',points:[from,to]}];
  const draft = {id:'auto-12',status:'TERVALIDASI',local:true,points:[from,to]};
  assert.throws(() => planPassage({mode:'bank',profile,from,to,routes:[...routes,draft]}),/Belum ada segmen/);
  const chart = readCoverage(fixture({cells:[],validatedBankLegs:[{routeId:'12',from,to,reference:'review test'}]}));
  const [candidate] = planPassage({mode:'bank',profile,chart,from,to,routes});
  assert.equal(candidate.legs[0].ukc,null);
  assert.match(candidate.legs[0].unknown[0],/Cakupan chart/);
  assert.throws(() => planPassage({mode:'bank',profile,chart,from:to,to:from,routes}),/Tidak ada sambungan/);
  assert.throws(() => planPassage({mode:'bank',profile,chart:readCoverage(fixture()),from,to,
    routes:[{...routes[0],status:'TERVALIDASI'}]}),/Belum ada segmen/);
});

test('bank chart screening catches a blocked cell touched only at a corner',() => {
  const end = {lat:-2.85,lon:110.15};
  const mid = {lat:-2.9,lon:110.1};
  const routes = [{id:12,status:'TERVALIDASI',points:[from,mid,end]}];
  assert.throws(() => planPassage({mode:'bank',profile,chart:readCoverage(fixture()),from,to:end,routes}),/Belum ada segmen/);
});

test('weather checks forecast times, rejects limits exceeded and flags missing fields',async () => {
  const routes = [{id:12,status:'TERVALIDASI',points:[from,to]}];
  const candidates = planPassage({mode:'bank',profile,from,to,routes});
  const fetcher = async (url,request) => {
    assert.equal(url,'/api/weather-batch');
    const {provider,points} = JSON.parse(request.body);
    assert.equal(provider,'pml');
    assert.ok(points.every(p => Date.parse(p.timestamp) > departure && Date.parse(p.timestamp) < candidates[0].eta));
    return Response.json({points:points.map(() => ({weather:{windSpeed:25,waveHeight:null,currentSpeed:0.8}}))});
  };
  await assessWeather(candidates,profile,new AbortController().signal,() => {},fetcher);
  assert.equal(candidates[0].blocked,true);
  assert.deepEqual(candidates[0].legs[0].overLimit,['Angin']);
  assert.ok(candidates[0].legs[0].unknown.includes('Cuaca tidak lengkap (Gelombang)'));
});

test('simplified draft can reuse a transcribed route without inventing a connection or UKC',() => {
  const routes = [{id:12,status:'TERTRANSKRIPSI',points:[from,to]}];
  const simple = {tug:3,barge:4,speed:4,departure};
  const [draft] = planPassage({mode:'draft',routes,profile:simple,from,to});
  assert.equal(draft.legs[0].ukc,null);
  assert.ok(draft.legs[0].unknown.some(reason => reason.includes('UKC')));
  assert.throws(() => planPassage({mode:'draft',routes,profile:simple,from:{lat:-2.94,lon:110.05},to}),/belum punya jalur/);
});
