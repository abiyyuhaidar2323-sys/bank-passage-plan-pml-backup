import {positionOnLeg} from './auto-passage-core.js?v=2';

const checks = [
  ['windSpeed','wind','Angin'],
  ['waveHeight','wave','Gelombang'],
  ['currentSpeed','current','Arus'],
];
const maxSamples = 240;

function weatherSamples(candidates) {
  const samples = new Map();
  for (const candidate of candidates) {
    for (const leg of candidate.legs) {
      leg.weather = {};
      leg.weatherMissing = new Set();
      leg.exceeded = new Set();
      const count = Math.max(1,Math.ceil(leg.distance / 20),Math.ceil((leg.end-leg.start) / 10800000));
      if (count > maxSamples) {
        leg.unknown.push('Segmen melampaui kapasitas sampling cuaca');
        continue;
      }
      for (let i = 0; i < count; i++) {
        const fraction = (i+0.5) / count;
        const point = {...positionOnLeg(leg.from,leg.to,fraction),
          timestamp:new Date(leg.start + (leg.end-leg.start) * fraction).toISOString()};
        const key = JSON.stringify(point);
        if (!samples.has(key) && samples.size >= maxSamples) {
          if (!leg.unknown.includes('Batas jumlah sampel cuaca tercapai')) leg.unknown.push('Batas jumlah sampel cuaca tercapai');
          continue;
        }
        if (!samples.has(key)) samples.set(key,{point,legs:[]});
        samples.get(key).legs.push(leg);
      }
    }
  }
  return [...samples.values()];
}

function record(row, legs, profile) {
  for (const leg of legs) {
    for (const [key,limit,label] of checks) {
      const value = row?.weather?.[key];
      if (!Number.isFinite(value)) leg.weatherMissing.add(label);
      else {
        leg.weather[key] = Math.max(leg.weather[key] ?? 0,value);
        if (Number.isFinite(profile[limit]) && value > profile[limit]) leg.exceeded.add(label);
      }
    }
  }
}

export async function assessWeather(candidates, profile, signal, progress, fetcher = fetch) {
  const samples = weatherSamples(candidates);
  let cursor = 0, complete = 0;
  async function worker() {
    while (cursor < samples.length) {
      signal.throwIfAborted();
      const group = samples.slice(cursor,cursor+8);
      cursor += group.length;
      let rows;
      try {
        const response = await fetcher('/api/weather-batch',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({mode:'passage-plan',provider:'pml',points:group.map(s => s.point)}),
          signal:AbortSignal.any([signal,AbortSignal.timeout(50000)]),
        });
        if (response.ok) rows = (await response.json()).points;
      } catch {
        signal.throwIfAborted();
      }
      group.forEach(({legs},index) => record(rows?.[index],legs,profile));
      complete += group.length;
      progress(complete,samples.length);
    }
  }
  await Promise.all([worker(),worker()]);
  for (const candidate of candidates) {
    for (const leg of candidate.legs) {
      if (leg.weatherMissing.size) leg.unknown.push('Cuaca tidak lengkap (' + [...leg.weatherMissing].join(', ') + ')');
      leg.overLimit = [...leg.exceeded];
    }
    candidate.blocked = candidate.legs.some(leg => leg.overLimit.length);
    candidate.review = candidate.legs.filter(leg => leg.unknown.length).length;
  }
  return candidates.sort((a,b) => Number(a.blocked) - Number(b.blocked) || a.review-b.review || a.total-b.total);
}
