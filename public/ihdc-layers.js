/* Public reference overlays supplied for the PML chart. Data is bundled locally
   and loaded only when each layer is enabled. Lines are clipped to Indonesia. */
function createIhdcLayers(map, status) {
  const region = { west: 90, south: -15, east: 145, north: 15 };
  const definitions = {
    ihdcAlur: { file: 'alur.geojson', label: 'Alur resmi', color: '#137b78', fill: '#36aaa0', pane: 402, area: true },
    ihdcLabuh: { file: 'labuh.geojson', label: 'Area labuh', color: '#c66a08', fill: '#f2a52e', pane: 403, area: true },
    ihdcPipa: { file: 'pipa.geojson', label: 'Pipa bawah laut', color: '#d34a3a', pane: 420 },
    ihdcKabel: { file: 'kabel.geojson', label: 'Kabel bawah laut', color: '#7642b9', fill: '#7642b9', pane: 421 }
  };
  const cache = new Map(), groups = new Map(), pending = new Map(), enabled = new Set();
  for (const [key, def] of Object.entries(definitions)) {
    const pane = map.createPane(key);
    pane.style.zIndex = String(def.pane);
  }

  function clipSegment(a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    if (Math.abs(dx) > 180) return null;
    let lo = 0, hi = 1;
    for (const [p, q] of [[-dx, a[0] - region.west], [dx, region.east - a[0]], [-dy, a[1] - region.south], [dy, region.north - a[1]]]) {
      if (p === 0) { if (q < 0) return null; continue; }
      const t = q / p;
      if (p < 0) { if (t > hi) return null; lo = Math.max(lo, t); }
      else { if (t < lo) return null; hi = Math.min(hi, t); }
    }
    const point = t => [a[0] + t * dx, a[1] + t * dy];
    return [point(lo), point(hi)];
  }
  function clipLine(coords) {
    const pieces = []; let current = [];
    for (let i = 1; i < coords.length; i++) {
      const clipped = clipSegment(coords[i - 1], coords[i]);
      if (!clipped) { if (current.length > 1) pieces.push(current); current = []; continue; }
      const [start, end] = clipped;
      if (!current.length || Math.abs(current.at(-1)[0] - start[0]) > 1e-7 || Math.abs(current.at(-1)[1] - start[1]) > 1e-7) {
        if (current.length > 1) pieces.push(current);
        current = [start];
      }
      current.push(end);
    }
    if (current.length > 1) pieces.push(current);
    return pieces;
  }
  function clipFeature(feature, key) {
    const geometry = feature?.geometry;
    if (!geometry) return null;
    if (key === 'ihdcPipa' || key === 'ihdcKabel') {
      const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : [];
      const clipped = lines.flatMap(clipLine);
      if (!clipped.length) return null;
      return { ...feature, geometry: { type: 'MultiLineString', coordinates: clipped } };
    }
    return feature;
  }
  function popupContent(feature, def) {
    const root = document.createElement('div'); root.className = 'chart-popup';
    const source = document.createElement('small'); source.textContent = 'IHDC · PUSHIDROSAL'; root.append(source);
    const heading = document.createElement('h4'); heading.textContent = def.label; root.append(heading);
    const properties = feature.properties || {};
    const names = {
      alur_pelabuhan: 'Pelabuhan / alur', zona: 'Zona', pelabuhan: 'Pelabuhan',
      rute: 'Rute', nama_kabel: 'Nama kabel', jenis_objek: 'Jenis objek',
      pemilik: 'Pemilik', daerah: 'Daerah', kedalaman_alur: 'Kedalaman alur',
      kedalaman: 'Kedalaman', lebar_alur: 'Lebar alur', panjang_alur: 'Panjang alur',
      draft_kapal_maks: 'Draft kapal maksimum', luasan: 'Luas',
      tahun_penggelaran: 'Tahun penggelaran', no_pli: 'Nomor PLI',
      dasar_penetapan: 'Dasar penetapan', keterangan: 'Keterangan'
    };
    for (const [key, label] of Object.entries(names)) {
      const value = properties[key];
      if (value == null || String(value).trim() === '') continue;
      const row = document.createElement('p');
      const strong = document.createElement('b'); strong.textContent = `${label}: `;
      row.append(strong, document.createTextNode(String(value).slice(0, 500))); root.append(row);
    }
    const link = document.createElement('a'); link.href = 'https://ihdc.pushidrosal.id/arcgis/apps/sites/';
    link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'Buka geoportal IHDC ↗'; root.append(link);
    return root;
  }
  function makeLayer(data, key, def) {
    return L.geoJSON(data, {
      pane: key,
      smoothFactor: 1.5,
      style: () => ({ color: def.color, weight: def.area ? 1.7 : key === 'ihdcKabel' ? 2.2 : 2.8,
        opacity: .92, fillColor: def.fill || def.color, fillOpacity: key === 'ihdcAlur' ? .13 : .2,
        dashArray: key === 'ihdcAlur' ? '6 4' : key === 'ihdcKabel' ? '7 5' : null }),
      onEachFeature: (feature, layer) => layer.on('click', event => {
        L.popup().setLatLng(event.latlng).setContent(popupContent(feature, def)).openOn(map);
      })
    });
  }
  async function setVisible(key, visible) {
    const def = definitions[key]; if (!def) return;
    if (!visible) { enabled.delete(key); if (groups.has(key)) map.removeLayer(groups.get(key)); return; }
    enabled.add(key);
    if (groups.has(key)) { groups.get(key).addTo(map); return; }
    if (pending.has(key)) return pending.get(key);
    status.textContent = `Memuat ${def.label} dari paket IHDC…`;
    const job = (async () => {
      try {
        let data = cache.get(key);
        if (!data) {
          const raw = await fetchPmlGzipJson(`ihdc/${def.file}.gz`);
          const features = (raw.features || []).map(feature => clipFeature(feature, key)).filter(Boolean);
          data = { type: 'FeatureCollection', features }; cache.set(key, data);
        }
        if (enabled.has(key)) { const layer = makeLayer(data, key, def); groups.set(key, layer); layer.addTo(map); }
        status.textContent = `${def.label}: ${data.features.length.toLocaleString('id-ID')} fitur · data paket statis.`;
      } catch (error) {
        status.textContent = `${def.label} gagal dimuat (${String(error.message || error)}).`;
        throw error;
      } finally { pending.delete(key); }
    })();
    pending.set(key, job); return job;
  }
  return { setVisible, definitions };
}

async function fetchPmlGzipJson(url) {
  const response = await fetch(url, { cache: 'force-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Some hosts transparently decompress .gz responses; others return raw gzip bytes.
  const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = isGzip
    ? (typeof window.pako?.ungzip === 'function' ? window.pako.ungzip(bytes, { to: 'string' }) : (() => { throw new Error('Modul pembuka data terkompresi tidak tersedia.'); })())
    : new TextDecoder().decode(bytes);
  return JSON.parse(text);
}
