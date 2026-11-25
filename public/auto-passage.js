import {coordinate, planPassage, readCoverage, routePosition} from './auto-passage-core.js';
import {assessWeather} from './auto-passage-weather.js';

const get = id => document.getElementById(id);
const wib = new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'});
const localTime = ms => wib.format(ms) + ' WIB';
const inputTime = ms => new Date(ms + 7 * 3600000).toISOString().slice(0,16);
const routeCoordinateKey = point => point.lat + ',' + point.lon;
const reviewColor = '#a76200';

function bankPorts(routes) {
  const locations = [];
  for (const route of routes) {
    if (route.archived || route.local || route.autoPassage) continue;
    const points = route.points || [];
    if (coordinate(points[0])) locations.push({...points[0], label:route.from});
    if (coordinate(points.at(-1))) locations.push({...points.at(-1),label:route.to});
    for (const point of points) {
      if (coordinate(point) && /^(jetty|jt\b|dermaga|pelabuhan|port\b)/i.test(point.name)) {
        locations.push({...point,label:point.name});
      }
    }
  }
  return locations;
}

function makeTable(container, headers, rows) {
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  for (const label of headers) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  container.replaceChildren(table);
}

function weatherText(leg, key, unit) {
  const value = leg.weather[key];
  return Number.isFinite(value) ? value.toFixed(1) + ' ' + unit : '—';
}

function maxima(candidate, key, unit) {
  const values = candidate.legs.map(leg => leg.weather[key]).filter(Number.isFinite);
  return values.length ? Math.max(...values).toFixed(1) + ' ' + unit : '—';
}

function resultStatus(candidate) {
  if (candidate.blocked) return 'Ditolak · batas cuaca terlampaui';
  if (candidate.review) return 'Perlu verifikasi · ' + candidate.review + ' segmen';
  return 'Draft · review Nakhoda';
}

export function mountAutoPassage(adapter) {
  const dialog = get('auto-passage'), form = get('auto-passage-form'), fields = form.elements;
  const results = get('auto-results'), choice = get('auto-choice'), status = get('auto-status');
  const progress = get('auto-progress'), play = get('auto-play'), scrub = get('auto-scrub');
  const save = get('auto-save'), saveStatus = get('auto-save-status'), chartFile = get('auto-chart-file');
  let chart, ports = new Map(), controller, candidates = [], current, profile, mode;
  let preview, layers, ship, drawFrame, playFrame, fileRevision = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  fields.departure.value = inputTime(Date.now());

  function refreshPorts() {
    const locations = [...bankPorts(adapter.routes()),...(chart?.ports || []).map(p => ({...p,label:p.name}))];
    ports = new Map(locations.filter(p => p.label).map(p => [p.label + '|' + routeCoordinateKey(p),p]));
    const entries = [...ports.entries()].sort((a,b) => a[1].label.localeCompare(b[1].label,'id'));
    for (const selector of [fields.from,fields.to]) {
      const previous = selector.value;
      selector.replaceChildren(new Option('Pilih lokasi',''),...entries.map(([key,p]) =>
        new Option(p.label + ' · ' + p.lat.toFixed(4) + ', ' + p.lon.toFixed(4),key)));
      if (ports.has(previous)) selector.value = previous;
    }
  }

  function stopPreview() {
    cancelAnimationFrame(drawFrame);
    cancelAnimationFrame(playFrame);
    playFrame = null;
    play.textContent = 'Simulasikan kapal';
  }

  function invalidate() {
    stopPreview();
    results.hidden = true;
    current = null;
    candidates = [];
    saveStatus.textContent = '';
    status.textContent = '';
  }

  function setBusy(busy) {
    for (const element of form.elements) {
      if (element.matches('input, select, button[type=submit]')) element.disabled = busy;
    }
    progress.hidden = !busy;
    get('auto-cancel').hidden = !busy;
  }

  function ensureMap() {
    if (!preview) {
      preview = L.map('auto-passage-map',{attributionControl:true});
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(preview);
      layers = L.layerGroup().addTo(preview);
    }
    preview.invalidateSize(false);
  }

  function updateShip(fraction) {
    const p = routePosition(current,fraction), ahead = routePosition(current,Math.min(1,fraction+0.001));
    const behind = routePosition(current,Math.max(0,fraction-0.001));
    const heading = Math.atan2((ahead.lon-behind.lon)*Math.cos(p.lat*Math.PI/180),ahead.lat-behind.lat)*180/Math.PI;
    ship.setLatLng([p.lat,p.lon]);
    ship.getElement()?.style.setProperty('--auto-heading',heading+'deg');
    scrub.value = Math.round(fraction*1000);
    get('auto-sim-time').textContent = localTime(profile.departure+(current.eta-profile.departure)*fraction);
  }

  function showCandidate() {
    stopPreview();
    current = candidates[Number(choice.value)];
    save.disabled = current.blocked;
    saveStatus.textContent = current.blocked ? 'Kandidat ini melampaui batas cuaca yang diisi.' : '';
    ensureMap();
    layers.clearLayers();
    const coords = current.points.map(p => [p.lat,p.lon]);
    preview.fitBounds(coords,{padding:[28,28],maxZoom:15,animate:false});
    const options = {weight:4,interactive:false};
    let drawn = 0;
    function drawPoint(i) {
      const point = current.points[i], segment = current.legs[i-1];
      if (segment) {
        const color = segment.overLimit.length ? '#ad3040' : segment.unknown.length ? reviewColor : '#2457d6';
        L.polyline([coords[i-1],coords[i]],{...options,color}).addTo(layers);
      }
      const tooltip = document.createElement('span');
      tooltip.textContent = point.name;
      L.circleMarker(coords[i],{radius:4,color:'#ffffff',weight:1,fillColor:'#173b84',fillOpacity:1})
        .bindTooltip(tooltip).addTo(layers);
    }
    function buildFrame(time) {
      const fraction = Math.min(1,(time-animationStart)/1100);
      const count = Math.max(1,Math.ceil(coords.length*fraction));
      for (; drawn < count; drawn++) drawPoint(drawn);
      if (drawn < coords.length) drawFrame = requestAnimationFrame(buildFrame);
    }
    const animationStart = performance.now();
    if (reducedMotion.matches) coords.forEach((_,i) => drawPoint(i));
    else drawFrame = requestAnimationFrame(buildFrame);
    ship = L.marker(coords[0],{interactive:false,zIndexOffset:500,
      icon:L.divIcon({className:'auto-vessel',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(layers);
    updateShip(0);
    makeTable(get('auto-legs'),['Segmen','Waktu lintas','Jarak','UKC min.','Angin','Gelombang','Arus','Pemeriksaan'],
      current.legs.map(leg => [
        leg.from.name + ' → ' + leg.to.name,localTime(leg.start) + ' – ' + localTime(leg.end),
        leg.distance.toFixed(2) + ' NM',Number.isFinite(leg.ukc) ? leg.ukc.toFixed(2) + ' m' : '—',
        weatherText(leg,'windSpeed','kn'),weatherText(leg,'waveHeight','m'),weatherText(leg,'currentSpeed','kn'),
        [...leg.overLimit.map(label => 'Batas terlampaui: ' + label),
          ...leg.unknown.map(label => 'Perlu verifikasi: ' + label)].join(' · ') || 'Dalam batas yang diperiksa',
      ]));
  }

  function showResults() {
    results.hidden = false;
    choice.replaceChildren(...candidates.map((candidate,index) =>
      new Option('Kandidat ' + (index+1) + ' · ' + resultStatus(candidate),index)));
    makeTable(get('auto-summary'),['Rute','Jarak','ETA','Angin maks.','Gelombang maks.','Arus maks.','Status'],
      candidates.map((candidate,index) => [
        'Kandidat ' + (index+1),candidate.total.toFixed(1) + ' NM',localTime(candidate.eta),
        maxima(candidate,'windSpeed','kn'),maxima(candidate,'waveHeight','m'),
        maxima(candidate,'currentSpeed','kn'),resultStatus(candidate),
      ]));
    showCandidate();
    results.scrollIntoView({block:'start'});
  }

  get('auto-passage-open').addEventListener('click',() => {
    refreshPorts();
    dialog.showModal();
    if (preview && current) preview.invalidateSize(false);
  });
  get('auto-passage-close').addEventListener('click',() => dialog.close());
  get('auto-cancel').addEventListener('click',() => controller?.abort());
  dialog.addEventListener('close',() => { controller?.abort(); stopPreview(); });
  form.addEventListener('input',event => { if (event.target !== chartFile) invalidate(); });
  fields.mode.addEventListener('change',() => {
    fields.waterLevel.required = fields.mode.value === 'new';
    if (fields.mode.value === 'new' && !chart?.index.size) get('auto-coverage').open = true;
  });
  chartFile.addEventListener('change',async () => {
    invalidate();
    const id = ++fileRevision, file = chartFile.files[0], message = get('auto-chart-status');
    chart = null;
    refreshPorts();
    if (!file) { message.textContent = 'Belum ada cakupan chart yang dimuat.'; return; }
    get('auto-generate').disabled = true;
    try {
      if (file.size > 6 * 1024 * 1024) throw Error('Ukuran maksimum 6 MB.');
      const imported = readCoverage(JSON.parse(await file.text()));
      if (id !== fileRevision) return;
      chart = imported;
      message.textContent = [chart.source,chart.edition,chart.datum,chart.index.size + ' sel',
        chart.verified.size + ' segmen Bank','berlaku hingga ' + chart.validThrough + ' UTC'].join(' · ');
      refreshPorts();
    } catch (error) {
      if (id === fileRevision) message.textContent = 'File belum dapat dimuat. ' + error.message;
    } finally {
      if (id === fileRevision) get('auto-generate').disabled = false;
    }
  });

  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (controller) return;
    invalidate();
    mode = fields.mode.value;
    const number = name => fields[name].valueAsNumber;
    profile = Object.fromEntries(['tug','barge','speed','speedLimit','minimumUKC','allowance',
      'width','wind','wave','current'].map(name => [name,number(name)]));
    profile.waterLevel = fields.waterLevel.value === '' ? null : number('waterLevel');
    profile.departure = Date.parse(fields.departure.value + '+07:00');
    controller = new AbortController();
    const {signal} = controller;
    setBusy(true);
    status.textContent = 'Mencari kandidat sesuai batas operasi…';
    progress.removeAttribute('value');
    try {
      await new Promise(resolve => setTimeout(resolve,0));
      signal.throwIfAborted();
      const paths = planPassage({mode,profile,chart,routes:adapter.routes(),
        from:ports.get(fields.from.value),to:ports.get(fields.to.value)});
      status.textContent = 'Memeriksa cuaca PML sepanjang kandidat…';
      candidates = await assessWeather(paths,profile,signal,(done,total) => {
        progress.max = total;
        progress.value = done;
        status.textContent = 'Memeriksa sampel cuaca ' + done + ' dari ' + total + '…';
      });
      signal.throwIfAborted();
      status.textContent = candidates.length + ' kandidat selesai diperiksa.';
      showResults();
    } catch (error) {
      status.textContent = signal.aborted ? 'Pemeriksaan dibatalkan.' : error.message;
    } finally {
      controller = null;
      setBusy(false);
    }
  });

  choice.addEventListener('change',showCandidate);
  scrub.addEventListener('input',() => {
    cancelAnimationFrame(playFrame);
    playFrame = null;
    play.textContent = 'Simulasikan kapal';
    updateShip(Number(scrub.value)/1000);
  });
  play.addEventListener('click',() => {
    if (playFrame != null) {
      cancelAnimationFrame(playFrame);
      playFrame = null;
      play.textContent = 'Lanjutkan simulasi';
      return;
    }
    const start = performance.now(), duration = 14000;
    const previous = Number(scrub.value) === 1000 ? 0 : Number(scrub.value) / 1000;
    play.textContent = 'Jeda simulasi';
    function frame(time) {
      const fraction = Math.min(1,previous + (time-start)/duration);
      updateShip(fraction);
      playFrame = fraction < 1 ? requestAnimationFrame(frame) : null;
      if (fraction === 1) play.textContent = 'Ulangi simulasi';
    }
    playFrame = requestAnimationFrame(frame);
  });
  save.addEventListener('click',() => {
    if (!current || current.blocked) return;
    try {
      const from = ports.get(fields.from.value).label, to = ports.get(fields.to.value).label;
      adapter.save({from,to,candidate:current,profile,mode,chart});
      dialog.close();
    } catch (error) {
      saveStatus.textContent = error.message;
    }
  });
}
