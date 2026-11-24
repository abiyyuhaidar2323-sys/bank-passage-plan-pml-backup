/* AISStream traffic overlay. Separate from the private CLS/VMS fleet layer. */
(() => {
  const button = document.getElementById('ais-toggle');
  if (!button) return;
  const box = button.querySelector('[data-ais-state]');
  let enabled = false, socket = null, layer = null, moveTimer = 0, staleTimer = 0, reconnectTimer = 0, boundsKey = '', activeBounds = null, count = 0, reconnectAttempt = 0, switchingArea = false;
  const vessels = new Map();
  const timeFmt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Jakarta' });
  const setStatus = text => {
    button.title = text; button.setAttribute('aria-label', text);
    if (box) {
      box.textContent = /gagal|error|ditolak|tidak bisa/i.test(text) ? 'Error' : count ? `${count} kapal` : /tersambung|siap/i.test(text) ? 'Tersambung' : /menunggu|nunggu/i.test(text) ? 'Menunggu kapal' : /menyambung|sinkron/i.test(text) ? 'Menyambung…' : enabled ? '0 kapal' : '';
      box.dataset.state = /gagal|error|ditolak|tidak bisa/i.test(text) ? 'error' : count ? 'active' : 'waiting';
    }
  };

  function currentBounds() {
    const center = map.getCenter();
    const lat = Math.max(-10, Math.min(6, center.lat));
    const lon = Math.max(96, Math.min(140, center.lng));
    // Keep a stable regional subscription. Zooming must not churn the stream.
    const halfLat = 2.8, halfLon = 2.8;
    const round = n => Math.round(n * 10) / 10;
    return {
      south: round(Math.max(-12, lat - halfLat)), north: round(Math.min(8, lat + halfLat)),
      west: round(Math.max(94, lon - halfLon)), east: round(Math.min(142, lon + halfLon)),
    };
  }

  function centerInsideActiveBounds(margin = .65) {
    if (!activeBounds) return false;
    const c = map.getCenter(), b = activeBounds;
    return c.lat > b.south + margin && c.lat < b.north - margin && c.lng > b.west + margin && c.lng < b.east - margin;
  }

  function retryConnection() {
    if (!enabled) return;
    const delay = Math.min(60000, 2500 * (2 ** Math.min(reconnectAttempt++, 5))) + Math.floor(Math.random() * 900);
    clearTimeout(reconnectTimer); reconnectTimer = setTimeout(connect, delay);
  }

  function targetIcon(heading) {
    const angle = Number.isFinite(heading) && heading >= 0 ? heading : 0;
    return L.divIcon({
      className: 'ais-target-icon',
      html: `<span class="ais-target-ship" style="transform:rotate(${angle}deg)" aria-hidden="true"><svg viewBox="0 0 24 28"><path d="M12 1.8 20 22.5l-8-3.8-8 3.8L12 1.8Z"/></svg></span>`,
      iconSize: [24, 28], iconAnchor: [12, 14],
    });
  }

  function popup(v) {
    const content = document.createElement('div');
    content.className = 'ais-vessel-popup';
    const title = document.createElement('strong');
    title.textContent = v.name || `MMSI ${v.mmsi}`;
    content.append(title);
    const rows = [
      ['MMSI', v.mmsi], ['SOG', Number.isFinite(v.speed) ? `${v.speed.toFixed(1)} kn` : 'N/A'],
      ['COG', Number.isFinite(v.course) ? `${Math.round(v.course)}°` : 'N/A'],
      ['Posisi diterima', v.timestamp ? `${timeFmt.format(new Date(v.timestamp))} WIB` : 'N/A'],
      ['Koordinat', `${v.lat.toFixed(5)}, ${v.lon.toFixed(5)}`],
    ];
    const table = document.createElement('table');
    for (const [label, value] of rows) {
      const tr = table.insertRow(); tr.insertCell().textContent = label; tr.insertCell().textContent = value;
    }
    content.append(table);
    const note = document.createElement('small');
    note.textContent = 'AIS umum · data pemantauan, bukan acuan navigasi.';
    content.append(note);
    return content;
  }

  function updateLabel(v) {
    if (!v.marker) return;
    const visible = map.getZoom() >= 9 && v.name;
    if (v.labelVisible === visible && v.labelName === v.name) return;
    v.labelVisible = visible;
    v.labelName = v.name;
    if (visible) {
      v.marker.unbindTooltip();
      v.marker.bindTooltip(v.name, { permanent: true, direction: 'right', offset: [10, 0], className: 'ais-vessel-label' });
    } else v.marker.unbindTooltip();
    registerVesselMeasureTarget(v.marker, () => ({
      lat:v.lat, lon:v.lon, vessel:{name:v.name, speed:v.speed}
    }));
  }

  function updateVessel(mmsi, patch) {
    if (!/^[0-9]{6,12}$/.test(String(mmsi || ''))) return;
    const v = vessels.get(String(mmsi)) || { mmsi: String(mmsi), name: '', lat: null, lon: null, speed: null, course: null, heading: null, timestamp: null, marker: null };
    const oldHeading = v.heading;
    Object.assign(v, patch);
    v.receivedAt = Date.now();
    if (v.lat == null || v.lon == null || !Number.isFinite(v.lat) || !Number.isFinite(v.lon) || Math.abs(v.lat) > 90 || Math.abs(v.lon) > 180) {
      vessels.set(v.mmsi, v); return;
    }
    if (!v.name) v.name = `MMSI ${v.mmsi}`;
    if (!v.marker) {
      v.marker = L.marker([v.lat, v.lon], { icon: targetIcon(v.heading), keyboard: true, title: v.name, riseOnHover: true });
      v.marker.on('click', () => v.marker.bindPopup(popup(v), { maxWidth: 260 }).openPopup());
      v.marker.addTo(layer);
    } else {
      v.marker.setLatLng([v.lat, v.lon]);
      if (Number.isFinite(v.heading) && (!Number.isFinite(oldHeading) || Math.abs(v.heading - oldHeading) >= 8)) v.marker.setIcon(targetIcon(v.heading));
      v.marker.options.title = v.name;
    }
    updateLabel(v);
    vessels.set(v.mmsi, v);
    count = vessels.size;
    setStatus(`AIS aktif · ${count} kapal di area ini`);
  }

  function consume(raw) {
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    if (data.MessageType === 'SubscriptionConfirmation') {
      reconnectAttempt = 0;
      const compressed = data.Message?.CompressionEnabled;
      setStatus(`AISStream berlangganan${compressed === false ? ' · kompresi tidak aktif' : ' · kompresi aktif'} · menunggu laporan kapal live di area ini`);
      return;
    }
    if (data.Error || data.MessageType === 'Error') {
      const message = String(data.Error || data.Message?.error || data.Message?.message || 'AISStream menolak koneksi').slice(0, 160);
      setStatus(`AIS gagal: ${message}`);
      if (socket) { try { socket.close(1011, 'AISStream mengirim error'); } catch { /* already closed */ } }
      return;
    }
    const meta = data.MetaData || {}, mmsi = String(meta.MMSI ?? meta.Mmsi ?? '');
    if (!mmsi) return;
    const message = data.Message || {}, type = data.MessageType || '';
    const position = message.PositionReport || message.StandardClassBPositionReport || message.ExtendedClassBPositionReport || {};
    const stat = message.ShipStaticData || message.StaticDataReport || {};
    const patch = {};
    if (Number.isFinite(Number(meta.Latitude))) patch.lat = Number(meta.Latitude);
    if (Number.isFinite(Number(meta.Longitude))) patch.lon = Number(meta.Longitude);
    if (position.Sog != null && Number.isFinite(Number(position.Sog))) patch.speed = Number(position.Sog);
    if (position.Cog != null && Number.isFinite(Number(position.Cog))) patch.course = Number(position.Cog);
    if (position.TrueHeading != null && Number.isFinite(Number(position.TrueHeading)) && Number(position.TrueHeading) < 360) patch.heading = Number(position.TrueHeading);
    if (stat.Name || meta.ShipName) patch.name = String(stat.Name || meta.ShipName).trim().replace(/@+$/g, '') || `MMSI ${mmsi}`;
    if (type.includes('Position') || type === 'PositionReport') patch.timestamp = meta.time_utc || meta.timeUTC || new Date().toISOString();
    if (Object.keys(patch).length) updateVessel(mmsi, patch);
  }

  function shutdown(update = true) {
    clearTimeout(moveTimer);
    clearTimeout(reconnectTimer); reconnectTimer = 0; switchingArea = false;
    if (socket) { const old = socket; socket = null; try { old.close(1000, 'AIS dimatikan'); } catch { /* already closed */ } }
    if (layer) { layer.clearLayers(); map.removeLayer(layer); layer = null; }
    clearInterval(staleTimer); staleTimer = 0;
    vessels.clear(); count = 0; boundsKey = ''; activeBounds = null; reconnectAttempt = 0;
    if (update) setStatus('AIS nonaktif');
  }

  async function connect() {
    if (!enabled || !map || switchingArea) return;
    if (socket && socket.readyState <= WebSocket.OPEN && centerInsideActiveBounds()) return;
    if (socket) {
      switchingArea = true;
      setStatus('Pembaruan area AIS…');
      const old = socket; socket = null;
      try { old.close(1000, 'Keluar area langganan'); } catch { /* already closed */ }
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => { switchingArea = false; connect(); }, 1400);
      return;
    }
    const bounds = currentBounds(), key = Object.values(bounds).join(',');
    const changedArea = key !== boundsKey;
    boundsKey = key; activeBounds = bounds;
    if (!layer) layer = L.layerGroup().addTo(map);
    if (changedArea) { layer.clearLayers(); vessels.clear(); count = 0; }
    setStatus('Menyambungkan AISStream…');
    try {
      const health = await fetch('/api/aisstream', { cache: 'no-store' });
      const config = await health.json();
      if (!health.ok || !config.configured) { setStatus(config.error || 'API key AISStream belum diatur di backend PML.'); retryConnection(); return; }
    } catch { setStatus('Tidak bisa memeriksa koneksi AIS PML; mencoba lagi.'); retryConnection(); return; }
    if (!enabled || key !== boundsKey) return;
    const params = new URLSearchParams(bounds);
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${location.host}/api/aisstream?${params}`);
    socket = ws;
    ws.onopen = () => { if (enabled && socket === ws) setStatus('AISStream tersambung · menunggu target di area'); };
    ws.onmessage = event => { if (enabled && socket === ws) consume(event.data); };
    ws.onerror = () => { if (enabled && socket === ws) setStatus('AISStream gagal tersambung; mencoba lagi.'); };
    ws.onclose = event => {
      if (socket !== ws) return;
      socket = null;
      if (enabled) {
        setStatus(`AISStream terputus${event.reason ? ': ' + event.reason : ''} · mencoba ulang`);
        retryConnection();
      }
    };
  }

  function toggle() {
    enabled = !enabled;
    button.setAttribute('aria-pressed', String(enabled));
    button.classList.toggle('is-on', enabled);
    button.querySelector('[data-ais-dot]')?.classList.toggle('is-on', enabled);
    if (!enabled) shutdown(); else {
      staleTimer = setInterval(() => {
        const cutoff = Date.now() - 30 * 60000;
        for (const [id, v] of vessels) if (v.receivedAt < cutoff) { v.marker?.remove(); vessels.delete(id); }
        count = vessels.size;
        setStatus(`AIS aktif · ${count} kapal di area ini`);
      }, 60000);
      connect();
    }
  }

  function ready() {
    if (typeof map === 'undefined' || !map) return setTimeout(ready, 120);
    layer = L.layerGroup();
    button.addEventListener('click', toggle);
      map.on('moveend', () => {
      if (!enabled) return;
      clearTimeout(moveTimer);
        moveTimer = setTimeout(() => { if (!centerInsideActiveBounds()) connect(); }, 1400);
    });
    map.on('zoomend', () => vessels.forEach(updateLabel));
    setStatus('Aktifkan kapal AIS sekitar');
  }
  ready();
})();
