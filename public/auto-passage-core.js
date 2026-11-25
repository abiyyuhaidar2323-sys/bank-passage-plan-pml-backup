const earthRadiusNM = 3437.74677;
const rad = Math.PI / 180;
const mercatorY = lat => Math.log(Math.tan(Math.PI / 4 + lat * rad / 2));
const maxCells = 25000;
export const coordinate = p => Number.isFinite(p?.lat) && Math.abs(p.lat) < 85 &&
  Number.isFinite(p.lon) && Math.abs(p.lon) < 180;
const nonnegative = n => Number.isFinite(n) && n >= 0;
const positive = n => Number.isFinite(n) && n > 0;
const text = s => typeof s === 'string' && s.trim().length > 0 && s.length <= 160;
const same = (a, b) => a.lat === b.lat && a.lon === b.lon;
const pointKey = p => JSON.stringify([p.lat, p.lon]);
const edgeKey = (a, b) => JSON.stringify([pointKey(a), pointKey(b)]);
const cellKey = (row, col) => row + ',' + col;

export function interpolate(a, b, fraction) {
  if (fraction === 0) return {lat:a.lat,lon:a.lon};
  if (fraction === 1) return {lat:b.lat,lon:b.lon};
  const y = mercatorY(a.lat) + (mercatorY(b.lat) - mercatorY(a.lat)) * fraction;
  return {lat:(2 * Math.atan(Math.exp(y)) - Math.PI / 2) / rad,lon:a.lon + (b.lon - a.lon) * fraction};
}

export function distanceNM(a, b) {
  const first = a.lat * rad, second = b.lat * rad, delta = second - first;
  const psi = Math.log(Math.tan(Math.PI / 4 + second / 2) / Math.tan(Math.PI / 4 + first / 2));
  const q = Math.abs(psi) > 1e-12 ? delta / psi : Math.cos(first);
  return Math.hypot(delta, q * (b.lon - a.lon) * rad) * earthRadiusNM;
}

export function readCoverage(data) {
  const {version, source, edition, datum, validThrough, grid, cells, ports = [], validatedBankLegs = []} = data || {};
  const expires = Date.parse(validThrough);
  if (version !== 1 || !text(source) || !text(edition) || !text(datum) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(validThrough) || !Number.isFinite(expires) ||
      new Date(expires).toISOString().slice(0, 10) !== validThrough ||
      !Array.isArray(ports) || ports.length > 2000 ||
      !Array.isArray(validatedBankLegs) || validatedBankLegs.length > maxCells ||
      !Array.isArray(cells) || cells.length > maxCells) {
    throw Error('Format cakupan atau metadata sumber tidak valid.');
  }
  if (cells.length && (!coordinate(grid) || !positive(grid.stepLat) || !positive(grid.stepLon) ||
      grid.stepLat > 0.5 || grid.stepLon > 0.5)) throw Error('Origin atau interval grid tidak valid.');
  const index = new Map();
  for (const cell of cells) {
    const {row, col, state, depth, width, maxSpeed, maxDraft} = cell || {};
    const key = cellKey(row, col);
    const lat = grid.lat + row * grid.stepLat, lon = grid.lon + col * grid.stepLon;
    if (!Number.isSafeInteger(row) || !Number.isSafeInteger(col) ||
        !coordinate({lat,lon}) || !coordinate({lat:lat + grid.stepLat,lon:lon + grid.stepLon}) ||
        index.has(key) || !['open', 'closed'].includes(state) ||
        (state === 'open' && (!nonnegative(depth) || !positive(width))) ||
        (maxSpeed != null && !positive(maxSpeed)) || (maxDraft != null && !positive(maxDraft))) {
      throw Error('Sel grid tidak valid atau duplikat: ' + key);
    }
    index.set(key, cell);
  }
  if (ports.some(p => !coordinate(p) || !text(p.name))) throw Error('Data pelabuhan atau jetty tidak valid.');
  const verified = new Set();
  for (const entry of validatedBankLegs) {
    if (!coordinate(entry?.from) || !coordinate(entry?.to) || !text(entry.reference) ||
        typeof entry.routeId !== 'string' || !entry.routeId.length || entry.routeId.length > 120) {
      throw Error('Referensi validasi segmen Bank PML tidak valid.');
    }
    verified.add(JSON.stringify([entry.routeId, edgeKey(entry.from, entry.to)]));
  }
  return {source,edition,datum,expires:expires + 86400000,validThrough,grid,index,ports,verified};
}

export function validProfile(p) {
  return positive(p.tug) && positive(p.barge) && positive(p.speed) && p.speed <= 60 &&
    positive(p.speedLimit) && p.speed <= p.speedLimit && nonnegative(p.minimumUKC) &&
    nonnegative(p.allowance) && (p.waterLevel === null || Number.isFinite(p.waterLevel)) &&
    positive(p.width) && nonnegative(p.wind) && nonnegative(p.wave) &&
    nonnegative(p.current) && Number.isFinite(p.departure);
}

function assessCell(cell, profile) {
  const draft = Math.max(profile.tug, profile.barge);
  if (!cell) return {unknown:'Cakupan chart tidak tersedia'};
  if (cell.state === 'closed') return {blocked:'Di luar perairan atau alur yang diizinkan'};
  if (cell.width < profile.width || (cell.maxDraft != null && draft > cell.maxDraft) ||
      (cell.maxSpeed != null && profile.speed > cell.maxSpeed)) return {blocked:'Batas operasi alur terlampaui'};
  if (profile.waterLevel === null) return {unknown:'Elevasi air terhadap datum belum diisi'};
  const ukc = cell.depth + profile.waterLevel - draft - profile.allowance;
  return ukc + 1e-9 < profile.minimumUKC ? {blocked:'UKC di bawah minimum',ukc} : {ukc};
}

function scaled(grid, point) {
  return [(point.lat - grid.lat) / grid.stepLat, (point.lon - grid.lon) / grid.stepLon];
}

function touchingNumbers(value) {
  const nearest = Math.round(value);
  return Math.abs(value - nearest) < 1e-8 ? [nearest - 1, nearest] : [Math.floor(value)];
}

function touchingCells(chart, point) {
  const [row, col] = scaled(chart.grid, point);
  return touchingNumbers(row).flatMap(r => touchingNumbers(col).map(c => cellKey(r,c)));
}

function crossedCells(chart, a, b) {
  const from = scaled(chart.grid,a), to = scaled(chart.grid,b);
  const breaks = [0,1];
  for (let axis = 0; axis < 2; axis++) {
    const start = from[axis], end = to[axis];
    if (Math.abs(end - start) > maxCells) return null;
    for (let line = Math.floor(Math.min(start,end)) + 1; line < Math.max(start,end); line++) {
      const fraction = axis === 0 ?
        (mercatorY(chart.grid.lat + line * chart.grid.stepLat) - mercatorY(a.lat)) /
          (mercatorY(b.lat) - mercatorY(a.lat)) : (line - start) / (end - start);
      breaks.push(fraction);
    }
  }
  breaks.sort((a,b) => a-b);
  const cells = new Set();
  // Include both sides of a boundary and all incident cells at an exact corner.
  for (let i = 0; i < breaks.length; i++) {
    const at = breaks[i];
    for (const key of touchingCells(chart,interpolate(a,b,at))) cells.add(key);
    if (i) for (const key of touchingCells(chart,interpolate(a,b,(breaks[i-1]+at)/2))) cells.add(key);
  }
  return cells;
}

function assessLeg(chart, profile, from, to, arrival) {
  if (!chart?.index.size) return {unknown:['Cakupan chart tidak tersedia'],ukc:null};
  if (arrival >= chart.expires) return {unknown:['Masa berlaku cakupan chart berakhir'],ukc:null};
  const crossed = crossedCells(chart,from,to);
  if (!crossed) return {unknown:['Segmen melampaui batas evaluasi grid'],ukc:null};
  const unknown = new Set();
  let minimum = Infinity;
  for (const key of crossed) {
    const result = assessCell(chart.index.get(key),profile);
    if (result.blocked) return {blocked:result.blocked};
    if (result.unknown) unknown.add(result.unknown);
    if (Number.isFinite(result.ukc)) minimum = Math.min(minimum,result.ukc);
  }
  return {unknown:[...unknown],ukc:unknown.size || !Number.isFinite(minimum) ? null : minimum};
}

class MinHeap {
  items = [];
  push(item) {
    let index = this.items.length;
    this.items.push(item);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.items[parent].cost <= item.cost) break;
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.items[index] = item;
  }
  pop() {
    const first = this.items[0], last = this.items.pop();
    if (!this.items.length) return first;
    let index = 0;
    while (index * 2 + 1 < this.items.length) {
      let child = index * 2 + 1;
      if (this.items[child+1]?.cost < this.items[child].cost) child++;
      if (last.cost <= this.items[child].cost) break;
      this.items[index] = this.items[child];
      index = child;
    }
    this.items[index] = last;
    return first;
  }
}

function shortest(graph, from, to, penalty) {
  const costs = new Map([[from,0]]), parent = new Map(), queue = new MinHeap();
  queue.push({key:from,cost:0});
  while (queue.items.length) {
    const {key,cost} = queue.pop();
    if (cost !== costs.get(key)) continue;
    if (key === to) {
      const path = [key];
      while (parent.has(path.at(-1))) path.push(parent.get(path.at(-1)));
      return path.reverse();
    }
    for (const next of graph.get(key) || []) {
      const total = cost + next.distance * (penalty.get(JSON.stringify([key,next.to])) || 1);
      if (total >= (costs.get(next.to) ?? Infinity)) continue;
      parent.set(next.to,key);
      costs.set(next.to,total);
      queue.push({key:next.to,cost:total});
    }
  }
  return null;
}

function graphBuilder() {
  const nodes = new Map(), graph = new Map();
  function add(key, point) {
    if (!nodes.has(key)) nodes.set(key,point);
    return key;
  }
  function link(from, to, validUntil = Infinity) {
    const distance = distanceNM(nodes.get(from),nodes.get(to));
    if (!graph.has(from)) graph.set(from,[]);
    graph.get(from).push({to,distance,validUntil});
  }
  return {nodes,graph,add,link};
}

function bankGraph(routes, chart, profile, draft = false) {
  const built = graphBuilder();
  for (const route of routes) {
    if (route.archived || route.autoPassage || route.local) continue;
    const routeValidated = ['TERVALIDASI','VALIDATED'].includes(String(route.status).trim().toUpperCase());
    for (let index = 1; index < (route.points || []).length; index++) {
      const from = route.points[index-1], to = route.points[index];
      if (!coordinate(from) || !coordinate(to) || same(from,to) || Math.abs(from.lon-to.lon) >= 180) continue;
      const evidence = JSON.stringify([String(route.id),edgeKey(from,to)]);
      const verified = chart?.expires > profile.departure && chart.verified.has(evidence);
      if ((!draft && !routeValidated && !verified) || assessLeg(chart,profile,from,to,profile.departure).blocked) continue;
      built.link(built.add(pointKey(from),from),built.add(pointKey(to),to),routeValidated || draft ? Infinity : chart.expires);
    }
  }
  return built;
}

function chartGraph(chart, profile, from, to) {
  const built = graphBuilder();
  for (const [key,cell] of chart.index) {
    const result = assessCell(cell,profile);
    if (result.blocked || result.unknown) continue;
    built.add(key,{lat:chart.grid.lat+(cell.row+0.5)*chart.grid.stepLat,
      lon:chart.grid.lon+(cell.col+0.5)*chart.grid.stepLon});
  }
  for (const key of built.nodes.keys()) {
    const {row,col} = chart.index.get(key);
    for (const neighbor of [cellKey(row+1,col),cellKey(row,col+1)]) {
      if (!built.nodes.has(neighbor)) continue;
      built.link(key,neighbor);
      built.link(neighbor,key);
    }
  }
  for (const [name,point] of [['from',from],['to',to]]) {
    built.add(name,point);
    const cells = touchingCells(chart,point);
    if (cells.some(key => !built.nodes.has(key))) continue;
    for (const key of cells) {
      if (name === 'from') built.link(name,key);
      else built.link(key,name);
    }
  }
  const start = touchingCells(chart,from);
  const end = touchingCells(chart,to);
  if (start.length === 1 && end.length === 1 && start[0] === end[0] && built.nodes.has(start[0])) {
    built.link('from','to');
  }
  return built;
}

function simplify(path) {
  const output = [];
  for (const point of path) {
    const last = output.at(-1), before = output.at(-2);
    if (last && same(last,point)) continue;
    if (before && ((before.lat === last.lat && last.lat === point.lat) ||
        (before.lon === last.lon && last.lon === point.lon))) {
      output.pop();
    }
    output.push(point);
  }
  return output;
}

export function describe(path, profile, chart, mode) {
  let total = 0;
  const points = path.map((p,index) => ({lat:p.lat,lon:p.lon,name:p.name || 'WP ' + (index+1)}));
  const legs = points.slice(1).map((to,index) => {
    const from = points[index], distance = distanceNM(from,to);
    const start = profile.departure + total / profile.speed * 3600000;
    total += distance;
    const end = profile.departure + total / profile.speed * 3600000;
    return {from,to,distance,start,end,...assessLeg(chart,profile,from,to,end)};
  });
  if (legs.some(leg => leg.blocked || (mode === 'new' && leg.unknown.length))) return null;
  return {points,legs,total,eta:legs.at(-1).end};
}

export function planPassage({mode,routes,chart,profile,from,to}) {
  const draft = mode === 'draft';
  const basicProfile = positive(profile.tug) && positive(profile.barge) && positive(profile.speed) &&
    profile.speed <= 60 && Number.isFinite(profile.departure);
  if (draft ? !basicProfile : !validProfile(profile)) throw Error('Periksa draft dan pengaturan ETA.');
  if (!coordinate(from) || !coordinate(to) || same(from,to) || Math.abs(from.lon-to.lon) >= 180) {
    throw Error('Pilih asal dan tujuan berbeda dalam cakupan yang sama.');
  }
  if (mode === 'new' && (!chart?.index.size || chart.expires <= profile.departure)) {
    throw Error('Muat cakupan chart resmi yang berlaku untuk Cari Rute Baru.');
  }
  if (mode === 'new' && profile.waterLevel === null) throw Error('Isi elevasi air minimum terhadap datum chart.');
  const built = mode === 'new' ? chartGraph(chart,profile,from,to) : bankGraph(routes,chart,profile,draft);
  if (mode === 'bank' && !built.graph.size) {
    throw Error('Belum ada segmen Bank PML yang lolos validasi dan pemeriksaan chart. Muat referensi validasi yang sesuai.');
  }
  const candidates = [], seen = new Set(), penalty = new Map();
  const start = mode === 'new' ? 'from' : pointKey(from), destination = mode === 'new' ? 'to' : pointKey(to);
  for (let attempt = 0; attempt < 5 && candidates.length < 3; attempt++) {
    const keys = shortest(built.graph,start,destination,penalty);
    if (!keys) break;
    for (let i = 1; i < keys.length; i++) {
      const key = JSON.stringify([keys[i-1],keys[i]]);
      penalty.set(key,(penalty.get(key) || 1) * 2);
    }
    const raw = keys.map(key => built.nodes.get(key));
    const path = mode === 'new' ? simplify(raw) : raw;
    if (path.length < 2 || path.length > 400) continue;
    path[0] = {...from,name:from.label || from.name};
    path[path.length-1] = {...to,name:to.label || to.name};
    const signature = JSON.stringify(path.map(pointKey));
    if (seen.has(signature)) continue;
    seen.add(signature);
    const plan = describe(path,profile,chart,mode);
    if (!plan) continue;
    if (mode === 'bank' && plan.legs.some((leg,index) => !built.graph.get(keys[index])?.some(
      edge => edge.to === keys[index+1] && edge.validUntil > leg.end))) continue;
    if (draft) for (const leg of plan.legs) leg.unknown.push('UKC dan batas operasi perlu verifikasi');
    candidates.push(plan);
  }
  if (!candidates.length) {
    if (draft) throw Error('Bank PML belum punya jalur yang menyambungkan titik ini. Pilih titik biru di peta atau pilih pelabuhan dari daftar.');
    throw Error(mode === 'bank' ? 'Tidak ada sambungan segmen tervalidasi yang memenuhi batas untuk asal dan tujuan ini.' :
      'Tidak ada jalur dalam cakupan chart yang memenuhi UKC, batas alur, dan batas operasi.');
  }
  return candidates;
}

export function positionOnLeg(a,b,fraction) {
  if (a.lat === b.lat || fraction === 0 || fraction === 1) return interpolate(a,b,fraction);
  const lat = a.lat + (b.lat-a.lat)*fraction;
  return {lat,lon:a.lon+(b.lon-a.lon)*(mercatorY(lat)-mercatorY(a.lat))/(mercatorY(b.lat)-mercatorY(a.lat))};
}

export function routePosition(candidate, fraction) {
  const target = candidate.total * Math.min(1,Math.max(0,fraction));
  let covered = 0;
  for (const leg of candidate.legs) {
    if (covered + leg.distance >= target) {
      return positionOnLeg(leg.from,leg.to,leg.distance ? (target-covered)/leg.distance : 0);
    }
    covered += leg.distance;
  }
  return candidate.points.at(-1);
}
