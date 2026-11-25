import {coordinate, describe, planPassage, routePosition} from './auto-passage-core.js?v=3';
import {assessWeather} from './auto-passage-weather.js?v=2';

const get = id => document.getElementById(id);
const wib = new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'});
const localTime = ms => wib.format(ms) + ' WIB';
const routeCoordinateKey = point => point.lat + ',' + point.lon;
const reviewColor = '#a76200';

function generateWaterPath(from,to,signal) {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const worker=new Worker(new URL('./water-path-worker.js',import.meta.url),{type:'module'});
    function finish(action,value) {
      worker.terminate();
      signal.removeEventListener('abort',abort);
      action(value);
    }
    function abort() { finish(reject,signal.reason); }
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>finish(reject,Error('Pencarian jalur air gagal dimuat.'));
    worker.onmessage=({data})=>data.error?finish(reject,Error(data.error)):finish(resolve,data.points);
    worker.postMessage({from,to});
  });
}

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
  if (candidate.review) return (candidate.generated ? 'Jalur otomatis · ' : '') + 'Perlu verifikasi · ' + candidate.review + ' segmen';
  return 'Draft · review Nakhoda';
}

export function mountAutoPassage(adapter) {
  const dialog = get('auto-passage'), form = get('auto-passage-form'), fields = form.elements;
  const results = get('auto-results'), choice = get('auto-choice'), status = get('auto-status');
  const progress = get('auto-progress'), play = get('auto-play'), scrub = get('auto-scrub');
  const save = get('auto-save'), saveStatus = get('auto-save-status');
  const pickHint = get('auto-pick-hint'), pickMapElement = get('auto-pick-map');
  const pickButtons = {from:get('auto-pick-from'),to:get('auto-pick-to')};
  const pins = new Map();
  let ports = new Map(), controller, candidates = [], current, profile;
  let picker, pickMarkers, endpointMarkers, selecting, preview, layers, ship, drawFrame, playFrame;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function refreshPorts() {
    const locations = bankPorts(adapter.routes());
    ports = new Map(locations.filter(p => p.label).map(p => [p.label + '|' + routeCoordinateKey(p),p]));
    const entries = [...ports.entries()].sort((a,b) => a[1].label.localeCompare(b[1].label,'id'));
    for (const [name,selector] of [['from',fields.from],['to',fields.to]]) {
      const previous = selector.value;
      selector.replaceChildren(new Option('Pilih pelabuhan atau jetty',''),...entries.map(([key,p]) =>
        new Option(p.label + ' · ' + p.lat.toFixed(4) + ', ' + p.lon.toFixed(4),key)));
      if (pins.has(name)) {
        const pin = pins.get(name);
        selector.add(new Option(pin.label,pin.key));
      }
      if (ports.has(previous) || pins.get(name)?.key === previous) selector.value = previous;
    }
  }

  function activePoint(name) {
    const key = fields[name].value, pin = pins.get(name);
    return ports.get(key) || (pin?.key === key ? pin : null);
  }

  function setPicker(name) {
    selecting = name;
    pickMapElement.classList.toggle('is-picking',Boolean(name));
    for (const [side,button] of Object.entries(pickButtons)) {
      button.setAttribute('aria-pressed',String(side === name));
    }
    pickHint.textContent = name ? 'Klik titik ' + (name === 'from' ? 'awal' : 'akhir') +
      ' di peta. Titik biru terhubung ke lokasi di Bank PML.' :
      'Pilih pelabuhan dari daftar atau tentukan titik di peta.';
  }

  function showEndpoints(focus) {
    endpointMarkers.clearLayers();
    const locations = [];
    for (const [side,label] of [['from','A'],['to','B']]) {
      const point = activePoint(side);
      if (!point) continue;
      locations.push([point.lat,point.lon]);
      L.marker([point.lat,point.lon],{interactive:false,
        icon:L.divIcon({className:'auto-endpoint ' + side,html:label,iconSize:[23,23],iconAnchor:[11,11]})})
        .addTo(endpointMarkers);
    }
    if (!focus || !locations.length) return;
    if (locations.length === 1) picker.setView(locations[0],Math.max(picker.getZoom(),11));
    else picker.fitBounds(locations,{padding:[24,24],maxZoom:12});
  }

  function pickPoint(point, key) {
    if (!selecting || controller || !coordinate(point)) return;
    const side = selecting;
    if (!key) {
      const label = 'Titik ' + (side === 'from' ? 'awal' : 'akhir') + ' · ' +
        point.lat.toFixed(5) + ', ' + point.lon.toFixed(5);
      key = 'pin-' + side;
      fields[side].querySelector('option[value="' + key + '"]')?.remove();
      fields[side].add(new Option(label,key));
      pins.set(side,{...point,label,key});
    }
    fields[side].value = key;
    invalidate();
    showEndpoints(false);
    setPicker(side === 'from' && !activePoint('to') ? 'to' : null);
    if (!selecting) pickHint.textContent = activePoint(side).label + ' dipilih.';
  }

  function addBasemap(target) {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(target);
  }

  function showPickerMap() {
    if (!picker) {
      picker = L.map(pickMapElement).setView([-3,117],5);
      addBasemap(picker);
      pickMarkers = L.layerGroup().addTo(picker);
      endpointMarkers = L.layerGroup().addTo(picker);
      picker.on('click',event => pickPoint({lat:event.latlng.lat,lon:event.latlng.lng}));
    }
    picker.invalidateSize(false);
    pickMarkers.clearLayers();
    const seen = new Set();
    for (const [key,point] of ports) {
      const coords = routeCoordinateKey(point);
      if (seen.has(coords)) continue;
      seen.add(coords);
      const tip = document.createElement('span');
      tip.textContent = point.label;
      L.circleMarker([point.lat,point.lon],{radius:4,color:'#fff',weight:1,
        fillColor:'#2457d6',fillOpacity:1,bubblingMouseEvents:false})
        .bindTooltip(tip).on('click',() => pickPoint(point,key)).addTo(pickMarkers);
    }
    showEndpoints(false);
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
      if (element.matches('input, select, button[type=submit], #auto-pick-from, #auto-pick-to')) element.disabled = busy;
    }
    progress.hidden = !busy;
    get('auto-cancel').hidden = !busy;
  }

  function ensureMap() {
    if (!preview) {
      preview = L.map('auto-passage-map',{attributionControl:true});
      addBasemap(preview);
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
    get('auto-eta-basis').textContent = 'ETA memakai pengaturan voyage PML · ' + profile.speed +
      ' kn · berangkat ' + localTime(profile.departure) + '.';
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
    showPickerMap();
    if (preview && current) preview.invalidateSize(false);
  });
  get('auto-passage-close').addEventListener('click',() => dialog.close());
  get('auto-cancel').addEventListener('click',() => controller?.abort());
  dialog.addEventListener('close',() => { controller?.abort(); stopPreview(); });
  form.addEventListener('input',event => {
    invalidate();
    if (event.target === fields.from || event.target === fields.to) {
      setPicker(null);
      showEndpoints(true);
    }
  });
  for (const [name,button] of Object.entries(pickButtons)) {
    button.addEventListener('click',() => {
      setPicker(selecting === name ? null : name);
      if (selecting) pickMapElement.scrollIntoView({block:'nearest'});
    });
  }

  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (controller) return;
    invalidate();
    setPicker(null);
    profile = {...adapter.etaSettings(),tug:fields.tug.valueAsNumber,barge:fields.barge.valueAsNumber};
    controller = new AbortController();
    const {signal} = controller;
    setBusy(true);
    status.textContent = 'Mencari kandidat sesuai batas operasi…';
    progress.removeAttribute('value');
    try {
      await new Promise(resolve => setTimeout(resolve,0));
      signal.throwIfAborted();
      const from=activePoint('from'),to=activePoint('to');
      if (!coordinate(from)||!coordinate(to)||(from.lat===to.lat && from.lon===to.lon))
        throw Error('Pilih titik awal dan akhir yang berbeda.');
      let paths;
      try {
        paths=planPassage({mode:'draft',profile,routes:adapter.routes(),from,to});
      } catch(error) {
        if (!error.message.includes('belum punya jalur')) throw error;
        status.textContent='Membuat jalur air dan waypoint dari garis pantai…';
        const geometry=await generateWaterPath(from,to,signal);
        const candidate=describe(geometry,profile,null,'draft');
        for(const leg of candidate.legs) leg.unknown.push('Jalur otomatis · garis pantai Natural Earth 1:50 juta. Periksa kedalaman, UKC, batas alur, dan area terlarang.');
        candidate.generated=true;
        paths=[candidate];
      }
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
      const from = activePoint('from').label, to = activePoint('to').label;
      adapter.save({from,to,candidate:current,profile,mode:current.generated?'automatic':'draft'});
      dialog.close();
    } catch (error) {
      saveStatus.textContent = error.message;
    }
  });
}
