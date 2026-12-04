(() => {
  const el = id => document.getElementById('fleet-' + id);
  const panel = el('panel'), mode = el('mode'), detail = el('detail'), status = el('status');
  panel.before(detail);
  el('minimize').onclick = () => {
    panel.hidden = true;
    el('toggle').setAttribute('aria-expanded', 'false');
    el('toggle').focus();
  };
  const dock = panel.parentElement;
  const legend = document.querySelector('.maplegend');
  function positionFleetDock() {
    const wrap = document.querySelector('.mapwrap');
    const bottom = legend && !legend.hidden
      ? wrap.getBoundingClientRect().bottom - legend.getBoundingClientRect().top + 10
      : 92;
    dock.style.bottom = Math.max(92, bottom) + 'px';
    dock.style.maxHeight = Math.max(120, wrap.clientHeight - bottom - 14) + 'px';
    dock.style.setProperty('--fleet-space', Math.max(120, wrap.clientHeight - bottom - 58) + 'px');
  }
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(positionFleetDock);
    observer.observe(document.querySelector('.mapwrap'));
    if (legend) observer.observe(legend);
  }
  positionFleetDock();
  const chart = document.querySelector('.nautical-options');
  chart?.addEventListener('toggle', () => {
    if (chart.open) {
      panel.hidden = true;
      el('toggle').setAttribute('aria-expanded', 'false');
    }
  });
  const selected = new Set();
  const results = new Map();
  let roster = [], rosterLoaded = false, configured = false, loading = false;
  let sort = 'name', direction = 1, vessels, track, popupExpanded = false;
  const fmt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Jakarta' });
  const wib = value => fmt.format(new Date(value)) + ' WIB';
  const age = p => Math.max(0, Math.floor((Date.now() - Date.parse(p.timestamp)) / 60000));
  const positionStatus = p => age(p) >= 360 ? 'Posisi lama' : 'Posisi tersedia';
  const unit = (value, suffix) => value == null ? 'N/A' : value + suffix;
  const button = (label, action) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = action;
    return b;
  };

  async function request(query) {
    const response = await fetch('/api/cls?' + query, { cache: 'no-store' });
    if (response.redirected) throw Error('Layanan tracking mengalihkan permintaan. Coba lagi.');
    const data = await response.json().catch(() => { throw Error('Server PML tidak mengembalikan data tracking.'); });
    if (!response.ok) throw Error(data.error || 'Koneksi CLS gagal.');
    return data;
  }

  async function requestPositions(query, ids) {
    const result = { vessels: [], failedIds: [], fetchedAt: null };
    let firstError;
    for (let start = 0; start < ids.length; start += 5) {
      const group = ids.slice(start, start + 5);
      const params = new URLSearchParams(query);
      params.set('ids', group.join(','));
      try {
        const data = await request(params);
        result.vessels.push(...data.vessels);
        result.failedIds.push(...data.failedIds);
        result.fetchedAt = data.fetchedAt;
      } catch (error) {
        firstError ??= error;
        result.failedIds.push(...group);
      }
      status.textContent = `Memuat posisi dari CLS… ${start + group.length}/${ids.length} diperiksa`;
    }
    if (!result.fetchedAt) throw firstError;
    return result;
  }

  function visible() {
    const q = el('search').value.trim().toLowerCase(), group = el('group').value;
    return roster.filter(v => (group==='archived' ? v.archived : !v.archived && (!group || v.fleet === group)) && (v.name + ' ' + v.id).toLowerCase().includes(q))
      .sort((a, b) => direction * a[sort].localeCompare(b[sort], 'id', { numeric: true }));
  }

  function render() {
    const rows = el('rows');
    rows.replaceChildren();
    const shown = visible(), eligible = shown.filter(v => v.verified && !v.archived);
    const all = el('all');
    all.disabled = !eligible.length;
    all.checked = !!eligible.length && eligible.every(v => selected.has(v.id));
    all.indeterminate = !all.checked && eligible.some(v => selected.has(v.id));
    el('count').textContent = selected.size + ' dipilih';
    el('refresh').disabled = loading || !configured || !selected.size;
    for (const v of shown) {
      const row = rows.insertRow(), check = document.createElement('input'), result = results.get(v.id);
      check.type = 'checkbox';
      check.disabled = !v.verified || v.archived;
      check.checked = selected.has(v.id);
      check.setAttribute('aria-label', v.name);
      check.onchange = () => { if (check.checked) selected.add(v.id); else selected.delete(v.id); render(); };
      row.insertCell().append(check);
      const name = row.insertCell();
      if (result?.track) name.append(button(v.name, () => show(result, result.track.length - 1)));
      else name.textContent = v.name;
      const state = document.createElement('small');
      state.textContent = result?.track ? positionStatus(result.track.at(-1)) + ' · ' + age(result.track.at(-1)) + ' menit'
        : result?.state || (v.verified ? 'Siap dicari' : 'ID menunggu verifikasi');
      name.append(state);
      
      const identity=row.insertCell();identity.className='fleet-identity';identity.append(document.createTextNode(v.id));if(v.verified){const voyage=button('Voyage',()=>window.PMLVoyage?.open(v));voyage.className='fleet-voyage-button';identity.append(voyage);}
      const menu=document.createElement('details');menu.className='fleet-row-menu';const toggle=document.createElement('summary');toggle.textContent='⋮';toggle.setAttribute('aria-label','Menu kapal '+v.name);menu.append(toggle);
      const action=button(v.archived?'Pulihkan kapal':'Arsipkan kapal',()=>archiveVessel(v,!v.archived,action));menu.append(action);identity.append(menu);

    }
  }

  async function archiveVessel(v,archived,action){
    if(!confirm((archived?'Arsipkan ':'Pulihkan ')+v.name+'?'+(archived?' Kapal akan dikeluarkan dari armada ON Hire.':'')))return;
    action.disabled=true;
    try{
      const response=await fetch('/api/fleet-archive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:String(v.id),archived})});
      const data=await response.json();if(!response.ok||!data.ok)throw Error(data.message||'Status arsip belum tersimpan.');
      v.archived=archived;selected.delete(v.id);
      if(archived){vessels?.eachLayer(layer=>{if(layer.options.pmlVesselId===v.id)vessels.removeLayer(layer);});track?.clearLayers();vesselMiniPopup?.remove();detail.hidden=true;window.PMLVoyage?.clear();}
      status.textContent=archived?v.name+' diarsipkan. Lihat Armada → Arsip kapal untuk memulihkan.':v.name+' dipulihkan ke ON Hire.';
      render();
    }catch(error){status.textContent=error.message;action.disabled=false;}
  }

  let vesselMiniPopup;
  let popupShift = { x: 0, y: 0 };

  function positionVesselPopup(x, y) {
    const popup = vesselMiniPopup?.getElement();
    if (!popup) return;
    const bounds = map.getContainer().getBoundingClientRect();
    const rect = popup.getBoundingClientRect();
    const left = rect.left - popupShift.x, top = rect.top - popupShift.y;
    const minX = bounds.left + 4 - left, minY = bounds.top + 4 - top;
    const maxX = Math.max(minX, bounds.right - 4 - rect.width - left);
    const maxY = Math.max(minY, bounds.bottom - 4 - rect.height - top);
    popupShift = { x: Math.max(minX, Math.min(x, maxX)), y: Math.max(minY, Math.min(y, maxY)) };
    popup.style.translate = popupShift.x + 'px ' + popupShift.y + 'px';
    popup.classList.toggle('is-moved', Boolean(popupShift.x || popupShift.y));
  }

  function popupMoveHandle() {
    const handle = button('✥', () => {});
    handle.className = 'fleet-popup-move';
    handle.title = 'Tahan dan geser pop-up';
    handle.setAttribute('aria-label', 'Geser pop-up. Gunakan tombol panah untuk memindahkan.');
    let drag;
    handle.addEventListener('touchstart', event => event.stopPropagation(), { passive: true });
    handle.addEventListener('mousedown', event => event.stopPropagation());
    handle.addEventListener('pointerdown', event => {
      if (drag || !event.isPrimary || event.button !== 0) return;
      event.stopPropagation();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, shift: popupShift };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      positionVesselPopup(drag.shift.x + event.clientX - drag.x, drag.shift.y + event.clientY - drag.y);
    });
    handle.addEventListener('lostpointercapture', () => { drag = null; });
    handle.addEventListener('keydown', event => {
      const step = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key];
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      positionVesselPopup(popupShift.x + step[0], popupShift.y + step[1]);
    });
    return handle;
  }

  function show(v, index, tab = 'Data', center = true) {
    const p = v.track[index];
    if (center) {
      popupShift = { x: 0, y: 0 };
      map.setView([p.lat, p.lon], Math.max(10, map.getZoom()));
      track.clearLayers();
      if (v.track.length > 1) {
        const line = L.polyline(v.track.map(q => [q.lat, q.lon]), { color: '#d05219', dashArray: '5 6', bubblingMouseEvents: false }).addTo(track);
        line.on('click', event => {
          if (mapTool) return;
          let closest = 0, distance = Infinity;
          v.track.forEach((point, i) => {
            const candidate = map.distance(event.latlng, [point.lat, point.lon]);
            if (candidate < distance) { closest = i; distance = candidate; }
          });
          show(v, closest, tab);
        });
      }
      const pointRenderer = L.canvas({ padding: .5 });
      v.track.forEach((point, i) => {
        const selectedPoint = i === index;
        const marker = L.circleMarker([point.lat, point.lon], {
          radius: selectedPoint ? 6 : 3.5,
          color: selectedPoint ? '#8c2d0b' : '#d05219',
          weight: selectedPoint ? 2 : 1,
          fillColor: selectedPoint ? '#f27a32' : '#fff7ed',
          fillOpacity: selectedPoint ? 1 : .95,
          bubblingMouseEvents: false,
          renderer: pointRenderer,
        }).addTo(track);
        marker.bindTooltip(`Laporan ${i + 1} · ${wib(point.timestamp)}`, { direction: 'top', opacity: .95 });
        marker.on('click', () => show(v, i, tab));
      });
      L.circleMarker([p.lat, p.lon], { radius: 9, color: '#d05219', fillOpacity: 0, interactive: false }).addTo(track);
    }
    detail.hidden = false;
    detail.replaceChildren();
    const title = document.createElement('h3');
    title.textContent = v.name + ' (' + v.id + ')';
    const heading = document.createElement('div');
    heading.className = 'fleet-detail-heading';
    const close = button('×', () => { detail.hidden = true; popupExpanded = false; vesselMiniPopup?.remove(); window.PMLVoyage?.clear(); });
    close.setAttribute('aria-label', 'Tutup detail kapal');
    const headingActions = document.createElement('div');
    headingActions.className = 'fleet-detail-actions';
    if (v.track.length) {
      const resize = button(popupExpanded ? '⤡' : '⤢', () => {
        popupExpanded = !popupExpanded;
        resize.textContent = popupExpanded ? '⤡' : '⤢';
        resize.setAttribute('aria-label', popupExpanded ? 'Kecilkan popup' : 'Lebarkan popup');
        resize.title = popupExpanded ? 'Kecilkan popup' : 'Lebarkan popup';
        vesselMiniPopup?.getElement()?.classList.toggle('is-expanded', popupExpanded);
        if (popupExpanded && !popupShift.x && !popupShift.y) map.panInside([p.lat, p.lon], { padding: [54, 54] });
      });
      resize.className = 'fleet-popup-resize';
      resize.setAttribute('aria-label', popupExpanded ? 'Kecilkan popup' : 'Lebarkan popup');
      resize.title = popupExpanded ? 'Kecilkan popup' : 'Lebarkan popup';
      headingActions.append(resize);
    }
    headingActions.prepend(popupMoveHandle());
    headingActions.append(close);
    heading.append(title, headingActions);
    detail.append(heading);
    for (const label of ['Data', 'Sensor', 'Lokasi', 'Cuaca']) {
      const b = button(label, () => show(v, index, label, false));
      b.setAttribute('aria-pressed', String(label === tab));
      detail.append(b);
    }
    const speeds = v.track.filter(q => q.speed != null);
    const mean = speeds.length >= 2 ? (speeds.reduce((sum, q) => sum + q.speed, 0) / speeds.length).toFixed(2) +
      ' kn · rata-rata ' + speeds.length + ' laporan · ' + wib(speeds[0].timestamp) + ' – ' + wib(speeds.at(-1).timestamp) : 'N/A';
    const coords = ddm(p.lat, true) + ' / ' + ddm(p.lon, false);
    const data = {
      Data: [['Waktu laporan', wib(p.timestamp)], ['Lat / Lon', coords], ['Kecepatan', unit(p.speed, ' kn')],
        ['Rata-rata', mean], ['Heading', unit(p.heading, '°')], ['Fuel consumption', unit(p.fuel, '')], ['RPM ME (P/C/S)', p.rpm.map(n => unit(n, '')).join(' / ')]],
      Sensor: [['Fuel consumption', unit(p.fuel, '')], ['RPM ME (P/C/S)', p.rpm.map(n => unit(n, '')).join(' / ')]],
      Lokasi: [['Lat / Lon', coords], ['Pelabuhan', p.port || 'N/A'], ['Tongkang', p.barge || 'N/A']],
      Cuaca: Object.entries(p.weather).map(([key, item]) => [({ ws: 'Angin (kn)', swh: 'Gelombang signifikan (m)', wmp: 'Periode gelombang (s)', psh: 'Swell utama (m)', psp: 'Periode swell utama (s)', wsh: 'Gelombang angin (m)', wsp: 'Periode gelombang angin (s)', csd_0: 'Arus permukaan (cm/s)', st_0: 'Suhu permukaan (°C)', s_0: 'Salinitas permukaan (PSU)' })[key] || key,
        unit(item.value, '') + (item.direction == null ? '' : ' · ' + item.direction + '°')]),
    }[tab];
    const table = document.createElement('table');
    for (const [label, value] of data.length ? data : [['Data cuaca', 'N/A']]) {
      const row = table.insertRow();
      row.insertCell().textContent = label;
      row.insertCell().textContent = value;
    }
    detail.append(table);
    if (tab === 'Data' || tab === 'Lokasi') detail.append(button('Salin koordinat', async () => {
      try { await navigator.clipboard.writeText(p.lat + ', ' + p.lon); toast('Koordinat disalin'); }
      catch { toast('Koordinat desimal ' + p.lat + ', ' + p.lon); }
    }));
    if (v.track.length > 1) {
      const prev = button('‹ Sebelumnya', () => show(v, index - 1, tab));
      const next = button('Berikutnya ›', () => show(v, index + 1, tab));
      prev.disabled = index === 0;
      next.disabled = index === v.track.length - 1;
      detail.append(prev, ' ' + (index + 1) + '/' + v.track.length + ' ', next);
    }
    appendHistorySummary(detail, v);
    vesselMiniPopup?.remove();
    vesselMiniPopup = L.tooltip({permanent:true,interactive:true,direction:'bottom',offset:[55,18],className:'fleet-mini-popup',opacity:1}).setLatLng([p.lat,p.lon]).setContent(detail).addTo(map);
    vesselMiniPopup.getElement()?.classList.toggle('is-expanded', popupExpanded);
    const savedShift = popupShift;
    popupShift = { x: 0, y: 0 };
    if (savedShift.x || savedShift.y) positionVesselPopup(savedShift.x, savedShift.y);
    L.DomEvent.disableClickPropagation(detail);
    L.DomEvent.disableScrollPropagation(detail);
    window.PMLVoyage?.select(v, index, detail);
  }

  function appendHistorySummary(container, vessel) {
    const points = vessel.track || [];
    if (!points.length) return;
    const section = document.createElement('section');
    section.className = 'fleet-history';
    const heading = document.createElement('div');
    heading.className = 'fleet-history-heading';
    const title = document.createElement('h4');
    title.textContent = 'Ringkasan riwayat AIS';
    heading.append(title, button('Ekspor Excel', () => exportHistoryExcel(vessel)));
    section.append(heading);

    openTrackAnalysis(vessel, section);

    const distanceNm = points.slice(1).reduce((sum, point, i) =>
      sum + map.distance([points[i].lat, points[i].lon], [point.lat, point.lon]) / 1852, 0);
    const speeds = points.map(point => Number(point.speed)).filter(speed => Number.isFinite(speed) && speed >= 0);
    const periodText = historyPeriodLabel();
    const avgSpeed = speeds.length ? speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length : null;
    const stats = document.createElement('table');
    stats.className = 'fleet-history-table fleet-history-stats';
    stats.innerHTML = '<thead><tr><th>Periode</th><th>Jumlah laporan</th><th>Jarak jejak</th><th>Rata-rata SOG</th><th>SOG maksimum</th><th>Waktu data</th></tr></thead>';
    const statsBody = stats.createTBody(), statsRow = statsBody.insertRow();
    [periodText, String(points.length), `${distanceNm.toFixed(2)} NM`, avgSpeed == null ? 'N/A' : `${avgSpeed.toFixed(2)} kn`,
      speeds.length ? `${speeds.reduce((max, speed) => Math.max(max, speed), -Infinity).toFixed(2)} kn` : 'N/A', `${wib(points[0].timestamp)} – ${wib(points.at(-1).timestamp)}`]
      .forEach(value => { statsRow.insertCell().textContent = value; });
    section.append(tableScroll(stats));

    const days = new Map();
    points.forEach((point, i) => {
      const local = new Date(Date.parse(point.timestamp) + 7 * 3600000);
      const key = local.toISOString().slice(0, 10);
      let day = days.get(key);
      if (!day) days.set(key, day = { count: 0, distance: 0, speeds: [], first: point.timestamp, last: point.timestamp });
      day.count++;
      day.last = point.timestamp;
      if (i) {
        const previousDay = new Date(Date.parse(points[i - 1].timestamp) + 7 * 3600000).toISOString().slice(0, 10);
        if (previousDay === key) day.distance += map.distance([points[i - 1].lat, points[i - 1].lon], [point.lat, point.lon]) / 1852;
      }
      const speed = Number(point.speed);
      if (Number.isFinite(speed) && speed >= 0) day.speeds.push(speed);
    });
    const recap = document.createElement('table');
    recap.className = 'fleet-history-table';
    recap.innerHTML = '<thead><tr><th>Tanggal WIB</th><th>Laporan</th><th>Jarak</th><th>Rata-rata SOG</th><th>SOG maks.</th><th>Waktu awal – akhir</th></tr></thead>';
    const recapBody = recap.createTBody();
    for (const [dayKey, day] of days) {
      const row = recapBody.insertRow();
      const avg = day.speeds.length ? day.speeds.reduce((sum, speed) => sum + speed, 0) / day.speeds.length : null;
      [dayKey, String(day.count), `${day.distance.toFixed(2)} NM`, avg == null ? 'N/A' : `${avg.toFixed(2)} kn`,
        day.speeds.length ? `${day.speeds.reduce((max, speed) => Math.max(max, speed), -Infinity).toFixed(2)} kn` : 'N/A', `${wib(day.first)} – ${wib(day.last)}`]
        .forEach(value => { row.insertCell().textContent = value; });
    }
    const recapTitle = document.createElement('h4');
    recapTitle.textContent = 'Rekap per hari (WIB)';
    section.append(recapTitle, tableScroll(recap));

    const disclosure = document.createElement('details');
    disclosure.className = 'fleet-history-points';
    const summary = document.createElement('summary');
    summary.textContent = `Detail semua titik AIS (${points.length})`;
    disclosure.append(summary);
    disclosure.addEventListener('toggle', () => {
      if (!disclosure.open || disclosure.dataset.loaded) return;
      const rows = document.createElement('table');
      rows.className = 'fleet-history-table';
      rows.innerHTML = '<thead><tr><th>No.</th><th>Waktu WIB</th><th>Latitude</th><th>Longitude</th><th>SOG</th><th>Heading</th><th>RPM ME 1/2/3</th><th>Angin kn</th><th>Angin °</th><th>Gelombang m</th><th>Periode s</th><th>Arus kn</th><th>Arus °</th><th>Speed model cuaca</th><th>Loss aktual %</th><th>Selisih kn</th></tr></thead>';
      const body = rows.createTBody();
      points.forEach((point, i) => {
        const row = body.insertRow();
        [String(i + 1), wib(point.timestamp), Number(point.lat).toFixed(5), Number(point.lon).toFixed(5), unit(point.speed, ' kn'), unit(point.heading, '°'), (point.rpm||[]).map(x=>x==null?'—':x).join(' / '), weatherCell(point.historicalWeather?.windSpeed), weatherCell(point.historicalWeather?.windDirection), weatherCell(point.historicalWeather?.waveHeight), weatherCell(point.historicalWeather?.wavePeriod), weatherCell(point.historicalWeather?.currentSpeed), weatherCell(point.historicalWeather?.currentDirection), weatherCell(point.panduSpeedLoss?.weatherSog), weatherCell(point.panduSpeedLoss?.actualLossPct), weatherCell(point.panduSpeedLoss?.residualKn)]
          .forEach(value => { row.insertCell().textContent = value; });
      });
      disclosure.append(tableScroll(rows));
      disclosure.dataset.loaded = 'true';
    });
    section.append(disclosure);
    container.append(section);
  }

  const weatherCell = value => Number.isFinite(value) ? Number(value).toFixed(1) : '—';
  function openTrackAnalysis(vessel, section){
    const panel=document.createElement('div');panel.className='fleet-track-analysis';
    const controls=document.createElement('div');controls.className='fleet-track-analysis-controls';
    const field=(label,type,value)=>{const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement(type==='select'?'select':'input');if(type!=='select')input.type=type;input.value=value;wrap.append(input);controls.append(wrap);return input;};
    const baseline=field('Standar / KPI (kn)','number','3.5');baseline.min='.1';baseline.max='60';baseline.step='.1';
    const condition=field('Kondisi pelayaran','select','loaded');[['loaded','Loaded'],['ballast','Ballast']].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;condition.append(o);});condition.value='loaded';
    const category=field('Kategori kapal','select','Tug-Barge');['Tug-Barge','General Cargo/Bulk','Tanker','Container'].forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;category.append(o);});
    const method=field('Metode','select','BERBOBOT');[['BERBOBOT','Berbobot · Pandu Cuaca'],['ADITIF','Aditif']].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;method.append(o);});
 const sourceSelect=field('Sumber Cuaca','select','');for(const [value,label] of [['pml','PML Weather'],['open-meteo','Open-Meteo']]){const option=new Option(label,value);sourceSelect.append(option);}
    const baselineDisplay = document.createElement('span');
    baselineDisplay.className = 'fleet-kpi-display';
    baselineDisplay.setAttribute('aria-hidden', 'true');
    baseline.classList.add('fleet-kpi-input');
    baseline.parentElement.classList.add('fleet-kpi-label');
    baseline.after(baselineDisplay);

    const draftKey = 'pml-ais-weather-draft:' + vessel.id;
    const draftFields = { baseline, condition, category, method, source: sourceSelect };
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey));
      for (const [name, input] of Object.entries(draftFields)) {
        const value = draft?.[name];
        if (typeof value !== 'string') continue;
        if (!input.options || Array.from(input.options).some(option => option.value === value)) {
          input.value = value;
        }
      }
    } catch {}
    const syncBaselineDisplay = () => { baselineDisplay.textContent = baseline.value; };
    syncBaselineDisplay();
    baseline.addEventListener('input', syncBaselineDisplay);
    const saveDraft = () => {
      const draft = Object.fromEntries(Object.entries(draftFields).map(([name, input]) => [name, input.value]));
      try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); } catch {}
    };
    baseline.addEventListener('input', saveDraft);
    controls.addEventListener('change', saveDraft);
    const run=button('Hitung Pandu Cuaca AIS',async()=>{
      if(!baseline.value||!Number.isFinite(+baseline.value)||+baseline.value<=0){result.textContent='Masukkan speed standar yang valid.';return;}
      const provider=sourceSelect.value;sourceSelect.disabled=true;run.disabled=true;result.replaceChildren();result.textContent='Mengambil cuaca historis dan menghitung speedloss…';
      try{
        const {profile,MODEL}=await import('./weather-eta-core.js?v=8');
        const [{runPanduJob},{playbackButton,weatherBearing}]=await Promise.all([import('./pandu-jobs.js?v=history-3'),import('./pandu-playback.js?v=2')]);
        const p=profile(condition.value,+baseline.value,category.value,method.value),points=vessel.track||[];
        const snapshot=points.map(({timestamp,lat,lon,speed,heading,rpm})=>({timestamp,lat,lon,speed,heading,rpm}));
        const data=await runPanduJob({kind:'ais',title:vessel.name,provider,profile:p,points:snapshot},null,
          (done,total,status)=>{result.textContent=status+' · '+done+'/'+total+' laporan AIS';});
        for(const row of data.points)points[row.trackIndex].historicalWeather=row.weather;
        const rows=data.rows;
        for(const row of rows)points[row.item.trackIndex].panduSpeedLoss=row.metrics;
        const valid=rows.filter(r=>r.model&&!r.model.blocked&&r.actual!=null),mean=fn=>valid.length?valid.reduce((s,r)=>s+fn(r),0)/valid.length:null;
        const summary=document.createElement('p');summary.textContent=`Penyedia cuaca ${data.source} · Lookup ${MODEL.spreadsheet} · ${p.method} · ${valid.length}/${rows.length} titik dapat dibandingkan. Speed standar ${p.baseline.toFixed(2)} kn; rata-rata actual ${mean(r=>r.actual)?.toFixed(2)??'—'} kn; speed estimasi setelah cuaca ${mean(r=>r.model.sog)?.toFixed(2)??'—'} kn; loss aktual ${mean(r=>r.actualLoss)?.toFixed(1)??'—'}%; selisih model cuaca − actual ${mean(r=>r.residual)?.toFixed(2)??'—'} kn.`;
        const note=document.createElement('p');note.textContent='Selisih positif berarti kapal lebih lambat daripada estimasi cuaca. Ini indikator investigasi, bukan bukti crew menurunkan RPM: cek RPM ME aktual, beban/towing, kondisi mesin, arus lokal, waktu tunggu, dan kualitas laporan AIS. RPM kapal ditampilkan jika CLS mengirimkannya.';
        const columns=['Waktu WIB','Latitude','Longitude','Course (°)','Speed standar (kn)','SOG aktual AIS (kn)','SOG Pandu Cuaca (kn)','Loss aktual (kn)','Loss aktual (%)','Loss estimasi (kn)','Loss estimasi (%)','Selisih estimasi − aktual (kn)','Angin (kn)','Arah angin (°)','Sumber angin','Gelombang (m)','Periode (s)','Arah gelombang (°)','Sumber gelombang','Arus (kn)','Arah arus (°)','Sumber arus','RPM ME 1/2/3','Status'];
        const labelSource=v=>[v?.source,v?.estimate, v?.estimate&&Number.isFinite(v.gridOffsetNm)?v.gridOffsetNm.toFixed(2)+' NM':null].filter(Boolean).join(' · ');
        const values=rows.map(r=>{
          const m=r.model&&!r.model.blocked?r.model:null,w=r.item.weather;
          return [wib(r.point.timestamp),r.point.lat,r.point.lon,Number.isFinite(r.course)?r.course:null,p.baseline,r.actual,m?.sog,
            r.actual==null?null:p.baseline-r.actual,r.actualLoss,m?.lossKn,m?.totalPct,r.residual,
            w.windSpeed,w.windDirection,labelSource(w.windSource),w.waveHeight,w.wavePeriod,w.waveDirection,labelSource(w.waveSource),
            w.currentSpeed,w.currentDirection,labelSource(w.currentSource),(r.point.rpm||[]).map(x=>x??'—').join(' / '),r.reason?'Parsial · '+r.reason:'Lengkap'];
        });
        const table=document.createElement('table');table.className='fleet-history-table';
        const head=table.createTHead().insertRow();
        const directionColumn = columns.indexOf('Course (°)') + 1;
        const displayColumns = columns.slice();
        displayColumns.splice(directionColumn, 0, 'Angin · Arus · Gel.');
        for(const title of displayColumns){const th=document.createElement('th');th.textContent=title;head.append(th);}
        const body=table.createTBody();
        values.forEach((fields, index) => {
          const row = body.insertRow();
          for (const value of fields) {
            row.insertCell().textContent = typeof value === 'number'
              ? value.toLocaleString('id-ID', {maximumFractionDigits:5}) : value || '—';
          }
          const cell = row.insertCell(directionColumn);
          cell.className = 'fleet-weather-directions';
          const weather = rows[index].item.weather;
          const bearings = [
            ['Angin', weatherBearing(weather.windDirection, true)],
            ['Arus', weatherBearing(weather.currentDirection)],
            ['Gelombang', weatherBearing(weather.waveDirection, true)],
          ];
          for (const [name, bearing] of bearings) {
            const arrow = document.createElement('span');
            arrow.className = 'fleet-weather-arrow';
            arrow.textContent = bearing ? '↑' : '—';
            arrow.title = name + ' · ' + (bearing?.label ?? 'Arah tidak tersedia');
            arrow.setAttribute('role', 'img');
            arrow.setAttribute('aria-label', arrow.title);
            if (bearing) arrow.style.rotate = bearing.rotation + 'deg';
            cell.append(arrow);
          }
        });
        const exportButton=button('Unduh Excel Pandu Cuaca AIS',()=>downloadHistoryWorkbook(vessel,[
          ['Ringkasan',[['Indikator','Nilai'],['Kapal',vessel.name],['Penyedia cuaca',data.source],['Model',MODEL.spreadsheet],['Kondisi',p.condition],
            ['Kategori',p.vessel],['Metode',p.method],['Speed standar (kn)',p.baseline],['Status',valid.length===rows.length?'Lengkap':'Parsial'],['Jumlah laporan',rows.length],
            ['Jumlah dapat dibandingkan',valid.length],['Rata-rata SOG aktual (kn)',mean(r=>r.actual)],['Rata-rata SOG estimasi (kn)',mean(r=>r.model.sog)],
            ['Rata-rata loss aktual (%)',mean(r=>r.actualLoss)],['Selisih estimasi − aktual (kn)',mean(r=>r.residual)]]],
          ['Detail AIS',[columns,...values]],
        ],'Pandu_Cuaca_AIS'));
        const skipped=document.createElement('p');
        skipped.textContent=`${rows.length-valid.length} titik dilewati dari perbandingan. Alasan per titik ada di kolom Status.`;
        result.replaceChildren(summary,playbackButton({...data,profile:p},{ais:true,title:vessel.name}),skipped,note,exportButton,tableScroll(table));
        const disclosure=section.querySelector('.fleet-history-points');if(disclosure?.dataset.loaded){disclosure.dataset.loaded='';disclosure.querySelector('.fleet-history-scroll')?.remove();if(disclosure.open)disclosure.dispatchEvent(new Event('toggle'));}
      }catch(error){result.textContent=error.message||'Analisis Pandu Cuaca gagal.';}finally{run.disabled=false;sourceSelect.disabled=false;}
    });
    panel.append(controls,run);const result=document.createElement('div');result.className='fleet-track-analysis-result';panel.append(result);section.append(panel);
  }

  function historyPeriodLabel() {
    const inputs = [...el('period').querySelectorAll('input')].map(input => input.value);
    if (mode.value === 'last') return 'Posisi terakhir';
    if (mode.value === 'hours') return `${inputs[0] || 1} jam terakhir`;
    if (mode.value === 'daily') return `${inputs[0] || '—'} WIB`;
    if (mode.value === 'monthly') return `${inputs[0] || '—'} WIB`;
    return `${inputs[0] || '—'} s.d. ${inputs[1] || '—'} WIB`;
  }

  async function exportHistoryExcel(vessel) {
    const points = vessel.track || [];
    if (!points.length) return;
    const distance = (a, b) => map.distance([a.lat, a.lon], [b.lat, b.lon]) / 1852;
    const speeds = points.map(point => Number(point.speed)).filter(value => Number.isFinite(value) && value >= 0);
    const avgSpeed = speeds.length ? speeds.reduce((sum, value) => sum + value, 0) / speeds.length : '';
    const maxSpeed = speeds.length ? speeds.reduce((max, value) => Math.max(max, value), -Infinity) : '';
    const days = new Map();
    points.forEach((point, i) => {
      const dayKey = new Date(Date.parse(point.timestamp) + 7 * 3600000).toISOString().slice(0, 10);
      let day = days.get(dayKey);
      if (!day) days.set(dayKey, day = { count: 0, distance: 0, speeds: [], first: point.timestamp, last: point.timestamp });
      day.count++;
      day.last = point.timestamp;
      if (i && new Date(Date.parse(points[i - 1].timestamp) + 7 * 3600000).toISOString().slice(0, 10) === dayKey) day.distance += distance(points[i - 1], point);
      const speed = Number(point.speed);
      if (Number.isFinite(speed) && speed >= 0) day.speeds.push(speed);
    });
    const dailyRows = [['Tanggal WIB', 'Jumlah laporan', 'Jarak jejak (NM)', 'Rata-rata SOG (kn)', 'SOG maksimum (kn)', 'Laporan awal WIB', 'Laporan akhir WIB']];
    for (const [dayKey, day] of days) dailyRows.push([dayKey, day.count, day.distance,
      day.speeds.length ? day.speeds.reduce((sum, value) => sum + value, 0) / day.speeds.length : '',
      day.speeds.length ? day.speeds.reduce((max, value) => Math.max(max, value), -Infinity) : '', wib(day.first), wib(day.last)]);
    const detailRows = [['No.', 'Waktu laporan WIB', 'Latitude', 'Longitude', 'SOG (kn)', 'Heading (°)', 'RPM ME 1', 'RPM ME 2', 'RPM ME 3', 'Jarak dari titik sebelumnya (NM)', 'Angin (kn)', 'Arah angin (°)', 'Gelombang (m)', 'Arah gelombang (°)', 'Periode gelombang (s)', 'Arus (kn)', 'Arah arus (°)', 'Speed model cuaca (kn)', 'Loss aktual (%)', 'Loss cuaca (%)', 'Selisih model-actual (kn)']];
    points.forEach((point, i) => detailRows.push([i + 1, wib(point.timestamp), Number(point.lat), Number(point.lon),
      point.speed == null ? '' : Number(point.speed), point.heading == null ? '' : (point.heading==null?NaN:Number(point.heading)),
      ...(point.rpm||[null,null,null]).slice(0,3),i ? distance(points[i - 1], point) : 0, point.historicalWeather?.windSpeed??'',point.historicalWeather?.windDirection??'',point.historicalWeather?.waveHeight??'',point.historicalWeather?.waveDirection??'',point.historicalWeather?.wavePeriod??'',point.historicalWeather?.currentSpeed??'',point.historicalWeather?.currentDirection??'',point.panduSpeedLoss?.weatherSog??'',point.panduSpeedLoss?.actualLossPct??'',point.panduSpeedLoss?.weatherLossPct??'',point.panduSpeedLoss?.residualKn??'']));
    const summaryRows = [['Ringkasan tracking kapal', 'Nilai'], ['Kapal', `${vessel.name} (${vessel.id})`], ['Periode', historyPeriodLabel()],
      ['Jumlah laporan AIS', points.length], ['Jarak jejak total (NM)', points.slice(1).reduce((sum, point, i) => sum + distance(points[i], point), 0)],
      ['Rata-rata SOG (kn)', avgSpeed], ['SOG maksimum (kn)', maxSpeed], ['Laporan pertama WIB', wib(points[0].timestamp)], ['Laporan terakhir WIB', wib(points.at(-1).timestamp)]];
    return downloadHistoryWorkbook(vessel,[['Ringkasan',summaryRows],['Rekap Harian',dailyRows],['Detail AIS',detailRows]],'Tracking');
  }

  async function downloadHistoryWorkbook(vessel,sheets,prefix){
    const {workbook}=await import('./pml-xlsx.js?v=1');
    const archive=workbook(sheets);
    const blob=new Blob([archive],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${prefix}_${vessel.name.replace(/[^a-z0-9-_]+/gi, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function tableScroll(table) {
    const wrapper = document.createElement('div');
    wrapper.className = 'fleet-history-scroll';
    wrapper.append(table);
    return wrapper;
  }

  function period() {
    const controls = el('period');
    controls.replaceChildren();
    const add = (name, type) => {
      const label = document.createElement('label'), input = document.createElement('input');
      label.textContent = name;
      input.type = type;
      input.required = true;
      if (type === 'number') { input.min = '1'; input.value = '1'; }
      label.append(input);
      controls.append(label);
    };
    if (mode.value === 'hours') add('Jam terakhir', 'number');
    if (mode.value === 'daily') add('Tanggal WIB', 'date');
    if (mode.value === 'monthly') add('Bulan WIB', 'month');
    if (mode.value === 'range') { add('Awal WIB', 'datetime-local'); add('Akhir WIB', 'datetime-local'); }
  }

  function params() {
    const q = new URLSearchParams({ ids: [...selected].join(','), mode: mode.value });
    const [a, b] = [...el('period').querySelectorAll('input')].map(input => input.value);
    if (mode.value === 'hours') q.set('h', a);
    if (['range', 'daily', 'monthly'].includes(mode.value)) {
      q.set('mode', 'range');
      const datetime = value => value.replace('T', ' ') + (value.length === 16 ? ':00' : '');
      const monthEnd = a.length === 7 ? new Date(Date.UTC(+a.slice(0, 4), +a.slice(5), 0)).getUTCDate() : 0;
      q.set('d1', b ? datetime(a) : a + (monthEnd ? '-01' : '') + ' 00:00:00');
      q.set('d2', b ? datetime(b) : a + (monthEnd ? '-' + monthEnd : '') + ' 23:59:59');
    }
    return q;
  }

  el('form').onsubmit = async event => {
    event.preventDefault();
    if (loading || !configured || !selected.size || !map) return;
    loading = true;
    const rfmsOnly = el('rfms').checked;
    const q = params(), ids = q.get('ids').split(',');
    results.clear();
    vessels ||= L.layerGroup().addTo(map);
    track ||= L.layerGroup().addTo(map);
    vessels.clearLayers();
    track.clearLayers();
    detail.hidden = true;
    vesselMiniPopup?.remove();
    status.textContent = 'Memuat posisi dari CLS…';
    render();
    try {
      const data = await requestPositions(q, ids);
      for (const id of ids) results.set(id, { state: data.failedIds.includes(id) ? 'Gagal dimuat' : 'Tidak ada posisi' });
      const matched = [];
      for (const v of data.vessels) {
        if (rfmsOnly) {
          const sensorTrack = v.track.filter(point => Number.isFinite(point.fuel) || point.rpm?.some(Number.isFinite));
          if (!sensorTrack.length) {
            results.set(v.id, { state: 'Data RFMS belum tersedia pada hasil CLS' });
            continue;
          }
          matched.push({ ...v, track: sensorTrack });
        } else {
          matched.push(v);
        }
      }
      data.vessels = matched;
      for (const v of data.vessels) {
        if(roster.find(r=>r.id===v.id)?.archived)continue;
        results.set(v.id, v);
        const p = v.track.at(-1);
        const stopped = p.speed === 0;
        const icon = L.divIcon({ className: 'cls-ship-icon' + (stopped ? ' stopped' : '') + (age(p) >= 360 ? ' stale' : ''), html: stopped ? '<span>●</span>' : '<span>▲</span>', iconSize: [30, 30], iconAnchor: [15, 15] });
        const marker = L.marker([p.lat, p.lon], { icon, pmlVesselId:v.id }).addTo(vessels);
        marker.getElement()?.querySelector('span')?.style.setProperty('transform', `rotate(${p.heading ?? 0}deg)`);
        const label = document.createElement('span');
        label.textContent = v.name + (stopped ? ' · 0 kn' : '');
        marker.bindTooltip(label, { permanent: true, direction: 'right', offset: [16, 0], className: 'cls-vessel-label' }).on('click', () => { panel.hidden = true; el('toggle').setAttribute('aria-expanded', 'false'); show(v, v.track.length - 1); });
        registerVesselMeasureTarget(marker, () => ({...p, vessel:{name:v.name, speed:p.speed}}));
      }
      window.dispatchEvent(new CustomEvent('pml:fleet-update', {detail:data}));
      if (data.vessels.length) map.fitBounds(data.vessels.map(v => { const p = v.track.at(-1); return [p.lat, p.lon]; }), { maxZoom: 11, padding: [30, 30] });
      const range = q.has('d1') ? ` · ${q.get('d1')} – ${q.get('d2')} WIB` : q.has('h') ? ` · ${q.get('h')} jam terakhir` : ' · Posisi terakhir';
      status.textContent = `${data.vessels.length}/${ids.length} kapal · ${data.failedIds.length} gagal${range}${rfmsOnly ? ' · Filter RFMS' : ''} · Diambil ${wib(data.fetchedAt)}`;
    } catch (error) {
      ids.forEach(id => results.set(id, { state: 'Gagal dimuat' }));
      status.textContent = error.message;
    } finally { loading = false; render(); }
  };

  el('toggle').onclick = async () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      const chart = document.querySelector('.nautical-options');
      if (chart) chart.open = false;
      document.querySelector('.map-tool-menu')?.removeAttribute('open');
    }
    el('toggle').setAttribute('aria-expanded', String(!panel.hidden));
    if (panel.hidden || loading) return;
    loading = true;
    status.textContent = 'Memuat daftar kapal…';
    try {
      const data = await request('roster=1');
      roster = data.roster;
      for(const v of roster)if(v.archived)selected.delete(v.id);
      rosterLoaded = true;
      configured = data.configured;
      status.textContent = configured ? 'Pilih kapal terverifikasi untuk mencari posisi.' : 'Kredensial VMS belum tersedia.';
    } catch (error) { status.textContent = error.message; }
    finally { loading = false; render(); }
  };
  el('all').onchange = () => {
    for (const v of visible().filter(v => v.verified && !v.archived)) {
      if (el('all').checked) selected.add(v.id); else selected.delete(v.id);
    }
    render();
  };
  for (const b of panel.querySelectorAll('[data-sort]')) b.onclick = () => {
    direction = sort === b.dataset.sort ? -direction : 1;
    sort = b.dataset.sort;
    render();
  };
  el('group').onchange = render;
  el('search').oninput = render;
  mode.onchange = period;
  render();
})();
