(() => {
  const toggle = document.getElementById('fleet-toggle');
  const panel = document.getElementById('fleet-panel');
  const list = document.getElementById('fleet-list');
  const status = document.getElementById('fleet-status');
  const count = document.getElementById('fleet-count');
  const search = document.getElementById('fleet-search');
  let fleet = [], vesselLayer, trackLayer, ready = false, loading = false;
  const fmt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

  function boot() {
    if (ready || typeof map === 'undefined' || !map) return;
    vesselLayer = L.layerGroup().addTo(map);
    trackLayer = L.layerGroup().addTo(map);
    ready = true;
    if (!panel.hidden) refresh();
  }

  function age(iso) {
    const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    return minutes < 60 ? minutes + ' menit lalu' : minutes < 1440 ? Math.floor(minutes / 60) + ' jam lalu' : Math.floor(minutes / 1440) + ' hari lalu';
  }

  function highlight(v) {
    trackLayer.clearLayers();
    const coords = (v.track || []).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map(p => [p.lat, p.lon]);
    if (coords.length > 1) L.polyline(coords, { color: '#0d789b', weight: 3, dashArray: '6 5', opacity: .9 }).addTo(trackLayer);
    map.setView([v.lat, v.lon], Math.max(10, map.getZoom()), { animate: true });
  }

  function paint() {
    if (!ready) return;
    vesselLayer.clearLayers();
    for (const v of fleet) {
      const stale = Date.now() - Date.parse(v.timestamp) > 6 * 3600000;
      const icon = L.divIcon({ className: 'cls-ship-icon' + (stale ? ' stale' : ''), html: '<span>▲</span>', iconSize: [30, 30], iconAnchor: [15, 15] });
      const marker = L.marker([v.lat, v.lon], { icon }).addTo(vesselLayer);
      marker.getElement()?.querySelector('span')?.style.setProperty('transform', `rotate(${v.heading ?? 0}deg)`);
      marker.bindTooltip(v.name + ' · ' + age(v.timestamp), { direction: 'top' });
      marker.on('click', () => { panel.hidden = false; toggle.setAttribute('aria-expanded', 'true'); highlight(v); renderList(v.txid); });
    }
    renderList();
  }

  function renderList(activeId) {
    list.replaceChildren();
    const q = search.value.trim().toLocaleLowerCase('id');
    const shown = fleet.filter(v => (v.name + ' ' + v.txid).toLocaleLowerCase('id').includes(q));
    for (const v of shown) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'fleet-item' + (v.txid === activeId ? ' active' : '');
      const title = document.createElement('strong');
      title.textContent = v.name;
      const info = document.createElement('span');
      const speed = Number.isFinite(v.calculatedSpeed) ? v.calculatedSpeed : v.speed;
      info.textContent = `${speed === null ? '—' : speed.toFixed(1)} kn · ${v.heading === null ? '—' : Math.round(v.heading) + '°'} · ${age(v.timestamp)}`;
      const time = document.createElement('small');
      const place = [v.port, v.barge ? 'BG ' + v.barge : ''].filter(Boolean).join(' · ');
      time.textContent = `${place ? place + ' · ' : ''}Posisi ${fmt.format(new Date(v.timestamp))} WIB · ${v.lat.toFixed(5)}, ${v.lon.toFixed(5)}`;
      item.append(title, info, time);
      item.onclick = () => { highlight(v); renderList(v.txid); };
      list.append(item);
    }
    if (!shown.length && fleet.length) list.textContent = 'Kapal tidak ditemukan.';
  }

  async function refresh() {
    if (!ready || loading) return;
    loading = true;
    status.textContent = 'Memuat posisi dari CLS…';
    try {
      const response = await fetch('/api/cls', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Koneksi CLS gagal.');
      fleet = Array.isArray(data.vessels) ? data.vessels : [];
      count.textContent = String(fleet.length);
      status.textContent = `${fleet.length} kapal · histori 1 jam · diperbarui ${fmt.format(new Date(data.fetchedAt))} WIB`;
      paint();
    } catch (error) {
      status.textContent = error.message || 'Data CLS belum tersedia.';
      if (!fleet.length) count.textContent = '—';
    } finally { loading = false; }
  }

  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) { boot(); refresh(); }
  };
  document.getElementById('fleet-refresh').onclick = refresh;
  search.oninput = () => renderList();
  const timer = setInterval(() => { boot(); if (!panel.hidden && document.visibilityState === 'visible') refresh(); }, 60000);
  void timer;
  boot();
  if (!ready) { const start = setInterval(() => { boot(); if (ready) clearInterval(start); }, 250); }
})();
