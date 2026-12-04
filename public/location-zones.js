(() => {
  const toolbar = document.querySelector('.maptools');
  const wrap = toolbar.closest('.mapwrap');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Zona lokasi';
  toolbar.append(button);
  const panel = document.createElement('section');
  panel.className = 'location-zones';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Zona lokasi');
  panel.innerHTML = `
    <header><strong>Zona lokasi</strong><button type="button" data-close aria-label="Tutup zona lokasi">×</button></header>
    <nav><button type="button" data-list>Daftar lokasi</button><button type="button" data-add>Tambah lokasi</button></nav>
    <div data-list-view hidden>
      <label>Kategori <select data-category></select></label>
      <label>Wilayah <select data-region></select></label>
      <div data-results></div>
    </div>
    <form hidden>
      <div data-tools>
        <button type="button" data-pin>Pasang pin</button>
        <button type="button" data-zone>Gambar zona</button>
        <button type="button" data-done hidden>Selesai menandai</button>
        <button type="button" data-undo hidden>Urungkan titik</button>
      </div>
      <div data-fields>
        <label>Nama lokasi <input name="name" required maxlength="100"></label>
        <label>Alias (pisahkan dengan koma) <input name="aliases" maxlength="600"></label>
        <label>Kategori <select name="category"></select></label>
        <label>Wilayah <input name="region" maxlength="100"></label>
        <label>Catatan <textarea name="note" maxlength="500" rows="2"></textarea></label>
        <button type="submit">Simpan</button>
      </div>
      <button type="button" data-cancel>Batal</button>
    </form>
    <p role="status"></p>`;
  wrap.append(panel);
  L.DomEvent.disableClickPropagation(panel);
  L.DomEvent.disableScrollPropagation(panel);
  const get = key => panel.querySelector('[data-' + key + ']');
  const form = panel.querySelector('form');
  const status = panel.querySelector('[role=status]');
  const categories = {Jetty:'#165bd5', Pelabuhan:'#165bd5', Anchorage:'#087f77', STS:'#773bc0', 'Area perhatian':'#a64c00', Lainnya:'#48647b'};
  const iconZoom = 10;
  const labelZoom = 15;
  const zoneLabelZoom = 10;
  let records = [], pending, mapLayers, draftLayer, selected, draft, mode, saving = false;

  let visible = true, focusedPopup;

  function options(select, items, empty) {
    const previous = select.value;
    select.replaceChildren(...(empty ? [new Option(empty, '')] : []), ...items.map(value => new Option(value, value)));
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
  }
  options(form.elements.category, Object.keys(categories));
  options(get('category'), Object.keys(categories), 'Semua kategori');

  function startMap() {
    if (mapLayers) return;
    mapLayers = L.layerGroup().addTo(map);
    draftLayer = L.layerGroup().addTo(map);
    map.on('zoomend', paint);
    map.getContainer().addEventListener('click', event => {
      if (!mode || !event.target.closest('.leaflet-map-pane') && event.target !== map.getContainer()) return;
      if (event.target.closest('.leaflet-popup, .leaflet-control')) return;
      event.stopPropagation();
      if (mode === 'zone' && draft.zone.length >= 60) return;
      const { lat, lng } = map.mouseEventToLatLng(event).wrap();
      const point = [Number(lat.toFixed(7)), Number(lng.toFixed(7))];
      if (mode === 'pin') {
        draft.pin = point;
        setMode(null);
      } else if (!draft.zone.some(p => p[0] === point[0] && p[1] === point[1])) draft.zone.push(point);
      paintDraft();
    }, true);
  }

  function center(location) {
    if (!location.zone.length) return location.pin;
    // Pick the midpoint of the widest interior span, including concave zones.
    const ring = location.zone;
    const levels = [...new Set(ring.map(point => point[0]))].sort((a, b) => a - b);
    let anchor = ring[0], width = 0;
    for (let i = 1; i < levels.length; i++) {
      const lat = (levels[i - 1] + levels[i]) / 2;
      const crossings = [];
      for (let j = 0; j < ring.length; j++) {
        const [latA, lngA] = ring[j];
        const [latB, lngB] = ring[(j + 1) % ring.length];
        if ((latA > lat) !== (latB > lat)) {
          crossings.push(lngA + (lngB - lngA) * (lat - latA) / (latB - latA));
        }
      }
      crossings.sort((a, b) => a - b);
      for (let j = 1; j < crossings.length; j += 2) {
        const span = crossings[j] - crossings[j - 1];
        if (span > width) {
          width = span;
          anchor = [lat, (crossings[j] + crossings[j - 1]) / 2];
        }
      }
    }
    return anchor;
  }
  function detail(location) {
    const box = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = location.name;
    box.append(title);
    for (const value of ['Penanda internal PML', [location.category, location.region].filter(Boolean).join(' · '), location.aliases.join(', '), location.note]) {
      if (!value) continue;
      const row = document.createElement('div');
      row.textContent = value;
      box.append(row);
    }
    return box;
  }
  function paint() {
    const zoom = map.getZoom();
    mapLayers.clearLayers();
    if (!visible) return;
    for (const location of records) {
      const color = categories[location.category] || categories.Lainnya;
      const focused = selected === location.id;
      const label = document.createElement('span');
      label.textContent = location.name;
      if (location.zone.length) {
        L.polygon(location.zone, {color, dashArray:'7 5', weight:focused ? 3 : 2, fillOpacity:.16})
          .addTo(mapLayers).bindPopup(() => detail(location));
        if (zoom >= zoneLabelZoom) {
          L.tooltip({permanent:true, direction:'center', className:'location-zone-label'})
            .setLatLng(center(location)).setContent(label).addTo(mapLayers);
        }
        continue;
      }
      if (zoom < iconZoom) continue;
      const icon = L.divIcon({className:'location-zone-icon', html:'◆', iconSize:[14,14], iconAnchor:[7,7]});
      const marker = L.marker(center(location), {icon}).addTo(mapLayers).bindPopup(() => detail(location));
      const markerElement = marker.getElement();
      markerElement.style.color = color;
      markerElement.setAttribute('aria-label', location.name);
      if (zoom >= labelZoom) marker.bindTooltip(label, {permanent:true, direction:'right', offset:[6,0]});
    }
  }
  function focus(location) {
    startMap();
    selected = location.id;
    panel.hidden = true;
    if (location.zone.length) map.fitBounds(L.latLngBounds(location.zone), {maxZoom:17, padding:[36,36]});
    else map.setView(location.pin, 16);
    paint();
    if (visible) focusedPopup = L.popup().setLatLng(center(location)).setContent(detail(location)).openOn(map);
  }

  async function load() {
    if (!pending) pending = (async () => {
      const response = await fetch('/api/location-zones', {signal:AbortSignal.timeout(8000)});
      if (!response.ok) throw Error('Daftar lokasi gagal dimuat. Coba buka kembali.');
      records = (await response.json()).locations;
      startMap();
      paint();
    })().finally(() => { pending = null; });
    return pending;
  }
  function renderList() {
    options(get('region'), [...new Set(records.map(item => item.region).filter(Boolean))].sort(), 'Semua wilayah');
    const matches = records.filter(item => (!get('category').value || get('category').value === item.category) &&
      (!get('region').value || get('region').value === item.region));
    const results = get('results');
    results.replaceChildren();
    for (const item of matches) {
      const actions = document.createElement('div');
      actions.className = 'location-zone-row';
      const row = document.createElement('button');
      row.type = 'button';
      row.textContent = [item.name, item.category, item.region].filter(Boolean).join(' · ');
      row.onclick = () => focus(item);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Hapus';
      remove.setAttribute('aria-label', 'Hapus ' + item.name);
      remove.onclick = () => deleteLocation(item, remove);
      actions.append(row, remove);
      results.append(actions);
    }
    if (!matches.length) results.textContent = 'Belum ada lokasi untuk filter ini.';
  }
  async function deleteLocation(item, button) {
    if (!confirm('Hapus ”' + item.name + '” dari daftar lokasi bersama?')) return;
    button.disabled = true;
    status.textContent = 'Menghapus lokasi…';
    try {
      const response = await fetch('/api/location-zones?' + new URLSearchParams({id:item.id}), {
        method:'DELETE', signal:AbortSignal.timeout(12000),
      });
      if (!response.ok) throw Error('Lokasi gagal dihapus. Coba lagi.');
      await pending?.catch(() => {});
      records = records.filter(location => location.id !== item.id);
      if (selected === item.id) { selected = null; map.closePopup(); }
      paint();
      renderList();
      status.textContent = 'Lokasi dihapus.';
    } catch (error) {
      status.textContent = error.name === 'TimeoutError' ? 'Waktu habis. Coba hapus lagi.' : error.message;
    } finally {
      button.disabled = false;
    }
  }
  function setMode(next) {
    mode = next;
    get('fields').hidden = Boolean(mode);
    get('done').hidden = !mode;
    get('undo').hidden = mode !== 'zone';
    map.getContainer().classList.toggle('location-zone-drawing', Boolean(mode));
    status.textContent = mode === 'pin' ? 'Ketuk titik pin di peta.' : mode === 'zone' ?
      'Ketuk minimal tiga sudut zona, lalu pilih Selesai menandai.' : '';
  }
  function paintDraft() {
    draftLayer.clearLayers();
    if (draft.pin && !draft.zone.length) L.marker(draft.pin, {interactive:false}).addTo(draftLayer);
    if (draft.zone.length) {
      L.polygon(draft.zone, {color:'#165bd5', dashArray:'7 5', fillOpacity:.16, interactive:false}).addTo(draftLayer);
      for (const point of draft.zone) L.circleMarker(point, {radius:4, interactive:false}).addTo(draftLayer);
    }
  }
  function cancel() {
    setMode(null);
    draftLayer.clearLayers();
    form.hidden = true;
    draft = null;
  }
  button.onclick = () => {
    if (typeof map === 'undefined' || !map) return;
    startMap();
    panel.hidden = false;
  };
  get('close').onclick = () => { if (!saving) { cancel(); get('list-view').hidden = true; panel.hidden = true; } };
  get('list').onclick = async () => {
    if (saving) return;
    cancel();
    get('list-view').hidden = false;
    status.textContent = 'Memuat daftar lokasi…';
    try { await load(); renderList(); if (!form.hidden || panel.hidden) return; status.textContent = ''; }
    catch (error) { if (!get('list-view').hidden) status.textContent = error.message; }
  };
  get('add').onclick = () => {
    if (saving) return;
    cancel();
    get('list-view').hidden = true;
    form.reset();
    draft = {id:crypto.randomUUID(), pin:null, zone:[]};
    form.hidden = false;
  };
  get('category').onchange = renderList;
  get('region').onchange = renderList;
  get('pin').onclick = () => setMode('pin');
  get('zone').onclick = () => setMode('zone');
  get('done').onclick = () => {
    if (mode === 'zone' && draft.zone.length > 0 && draft.zone.length < 3) {
      status.textContent = 'Zona butuh minimal tiga titik. Tambahkan titik atau urungkan.';
      return;
    }
    setMode(null);
  };
  get('undo').onclick = () => { draft.zone.pop(); paintDraft(); };
  get('cancel').onclick = () => { if (!saving) cancel(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (mode || saving || !draft) return;
    if (!draft.pin && !draft.zone.length) { status.textContent = 'Pasang pin atau gambar zona dulu.'; return; }
    const fields = Object.fromEntries(new FormData(form));
    const payload = {...draft, ...fields, aliases:fields.aliases.split(',').map(x=>x.trim()).filter(Boolean)};
    saving = true;
    const controls = [...form.elements];
    controls.forEach(control => { control.disabled = true; });
    status.textContent = 'Menyimpan lokasi…';
    try {
      const response = await fetch('/api/location-zones', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload), signal:AbortSignal.timeout(12000)});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Lokasi gagal disimpan.');
      records = [...records.filter(item => item.id !== result.location.id), result.location];
      cancel();
      focus(result.location);
    } catch (error) {
      status.textContent = error.name === 'TimeoutError' ? 'Waktu habis. Coba simpan lagi.' : error.message;
    } finally {
      controls.forEach(control => { control.disabled = false; });
      saving = false;
    }
  };
  window.PMLLocationZones = {
    load,
    setVisible(next) {
      visible = next;
      if (!visible && focusedPopup) {
        focusedPopup.remove();
        focusedPopup = undefined;
      }
      if (mapLayers) paint();
    },
    entries: () => records.map(location => {
      const p = L.latLng(center(location));
      return {...location, lat:p.lat, lon:p.lng, source:'Penanda internal PML', context:'', savedLocation:location};
    }),
    focus,
  };
  function initialize() {
    if (typeof map === 'undefined' || !map) { setTimeout(initialize, 250); return; }
    load().catch(() => {});
  }
  initialize();
})();
