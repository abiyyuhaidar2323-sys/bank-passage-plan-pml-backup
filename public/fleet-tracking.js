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
    if (response.redirected) throw Error('Masuk dengan akun internal PML.');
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
    return roster.filter(v => (!group || v.fleet === group) && (v.name + ' ' + v.id).toLowerCase().includes(q))
      .sort((a, b) => direction * a[sort].localeCompare(b[sort], 'id', { numeric: true }));
  }

  function render() {
    const rows = el('rows');
    rows.replaceChildren();
    const shown = visible(), eligible = shown.filter(v => v.verified);
    const all = el('all');
    all.disabled = !eligible.length;
    all.checked = !!eligible.length && eligible.every(v => selected.has(v.id));
    all.indeterminate = !all.checked && eligible.some(v => selected.has(v.id));
    el('count').textContent = selected.size + ' dipilih';
    el('refresh').disabled = loading || !configured || !selected.size;
    for (const v of shown) {
      const row = rows.insertRow(), check = document.createElement('input'), result = results.get(v.id);
      check.type = 'checkbox';
      check.disabled = !v.verified;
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
    }
  }

  let vesselMiniPopup;
  function show(v, index, tab = 'Data', center = true) {
    const p = v.track[index];
    if (center) {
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
        if (popupExpanded) map.panInside([p.lat, p.lon], { padding: [54, 54] });
      });
      resize.className = 'fleet-popup-resize';
      resize.setAttribute('aria-label', popupExpanded ? 'Kecilkan popup' : 'Lebarkan popup');
      resize.title = popupExpanded ? 'Kecilkan popup' : 'Lebarkan popup';
      headingActions.append(resize);
    }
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
    const weatherAction = button('Cuaca aktual sepanjang track', () => loadTrackWeather(vessel, section));
    weatherAction.classList.add('fleet-history-weather-action');
    heading.append(weatherAction);
    heading.append(button('Pandu Cuaca · speedloss', () => openTrackAnalysis(vessel, section)));
    section.append(heading);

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
  async function loadTrackWeather(vessel, section) {
    const points = vessel.track || [];
    if (!points.length) return;
    const action = section.querySelector('.fleet-history-weather-action');
    if (action) { action.disabled = true; action.textContent = 'Mengambil cuaca…'; }
    let output = section.querySelector('.fleet-track-weather');
    if (!output) { output = document.createElement('div'); output.className = 'fleet-track-weather'; section.append(output); }
    output.textContent = 'Mencocokkan cuaca model dengan waktu dan posisi laporan AIS…';
    try {
      const data={points:[],warnings:[],source:'PML Weather'};
      const {fetchAisWeather}=await import('./pml-ais-weather.js?v=1');
      const batchSize=8;
      for(let start=0;start<points.length;start+=batchSize){
        output.textContent=`Mencocokkan cuaca · ${start}/${points.length} laporan AIS`;
        const batch=points.slice(start,start+batchSize).map((p,i)=>({timestamp:p.timestamp,lat:p.lat,lon:p.lon,
          speed:p.speed,heading:p.heading,rpm:p.rpm,trackIndex:start+i}));
        const part=await fetchAisWeather(batch);
        data.points.push(...part);data.warnings.push(...part.flatMap(row=>row.warnings||[]));
      }
      data.warnings=[...new Set(data.warnings)];
      for(const row of data.points)points[row.trackIndex].historicalWeather=row.weather;
      const table=document.createElement('table');table.className='fleet-history-table';table.innerHTML='<thead><tr><th>Waktu WIB</th><th>Posisi AIS</th><th>SOG</th><th>Angin</th><th>Gelombang</th><th>Arus</th><th>Status</th></tr></thead>';
      const body=table.createTBody();
      for(const p of data.points) {
        const row=body.insertRow(), w=p.weather;
        const conditions=[
          [w.windSpeed==null?'—':`${weatherCell(w.windSpeed)} kn · ${weatherCell(w.windDirection)}°`,w.windSource],
          [w.waveHeight==null?'—':`${weatherCell(w.waveHeight)} m · ${weatherCell(w.wavePeriod)} s · ${weatherCell(w.waveDirection)}°`,w.waveSource],
          [w.currentSpeed==null?'—':`${weatherCell(w.currentSpeed)} kn · ${weatherCell(w.currentDirection)}°`,w.currentSource],
        ];
        for(const value of [wib(p.timestamp),`${Number(p.lat).toFixed(4)}, ${Number(p.lon).toFixed(4)}`,unit(p.speed,' kn')])
          row.insertCell().textContent=value;
        for(const [value,source] of conditions)
          row.insertCell().textContent=source?.source&&value!=='—'?`${value} · ${source.source}`:value;
        row.insertCell().textContent=p.complete?'Lengkap':p.missing.join(' · ');
        row.title='Klik untuk melihat titik AIS di peta';
        row.tabIndex=0;
        row.onclick=()=>show(vessel,p.trackIndex,'Data');
      }
      const note=document.createElement('p');note.textContent=`${data.source}. Data model pada sel grid terdekat, dicocokkan dengan waktu AIS. ${data.points.filter(p=>p.complete).length}/${points.length} titik memiliki data angin, gelombang dan arus lengkap. ${data.points.filter(p=>p.weather.waveSource?.neighborCell||p.weather.currentSource?.neighborCell).length} memakai sel laut sekitar (maks. 10 NM).${data.warnings?.length?' '+data.warnings.join(' '):''}`;
      output.replaceChildren(note,tableScroll(table));
      if(action){action.textContent=data.points.some(p=>p.complete)?'Perbarui cuaca historis':'Coba cuaca historis lagi';action.disabled=false;}
      return data;
    } catch(error) { output.textContent=error.message || 'Cuaca historis gagal dimuat.';if(action){action.textContent='Coba cuaca historis lagi';action.disabled=false;} }
  }

  function bearing(a,b){const r=Math.PI/180,y=Math.sin((b.lon-a.lon)*r)*Math.cos(b.lat*r),x=Math.cos(a.lat*r)*Math.sin(b.lat*r)-Math.sin(a.lat*r)*Math.cos(b.lat*r)*Math.cos((b.lon-a.lon)*r);return (Math.atan2(y,x)/r+360)%360;}
  function openTrackAnalysis(vessel, section){
    let panel=section.querySelector('.fleet-track-analysis');if(panel){panel.scrollIntoView({block:'nearest'});return;}
    panel=document.createElement('div');panel.className='fleet-track-analysis';
    const controls=document.createElement('div');controls.className='fleet-track-analysis-controls';
    const field=(label,type,value)=>{const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement(type==='select'?'select':'input');if(type!=='select')input.type=type;input.value=value;wrap.append(input);controls.append(wrap);return input;};
    const baseline=field('Standar / KPI (kn)','number','3.5');baseline.min='.1';baseline.max='60';baseline.step='.1';
    const condition=field('Kondisi pelayaran','select','loaded');[['loaded','Loaded'],['ballast','Ballast']].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;condition.append(o);});condition.value='loaded';
    const category=field('Kategori kapal','select','Tug-Barge');['Tug-Barge','General Cargo/Bulk','Tanker','Container'].forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;category.append(o);});
    const method=field('Metode','select','BERBOBOT');[['BERBOBOT','Berbobot · Pandu Cuaca'],['ADITIF','Aditif']].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;method.append(o);});
    const run=button('Jalankan analisis riwayat',async()=>{
      if(!baseline.value||!Number.isFinite(+baseline.value)||+baseline.value<=0){result.textContent='Masukkan speed standar yang valid.';return;}
      run.disabled=true;result.replaceChildren();result.textContent='Mengambil cuaca historis dan menghitung speedloss…';
      try{
        const data=await loadTrackWeather(vessel,section);if(!data)throw Error('Data cuaca historis gagal dimuat.');
        const {profile,speedBreakdown,MODEL}=await import('./weather-eta-core.js?v=7');const p=profile(condition.value,+baseline.value,category.value,method.value),points=vessel.track||[];
        const sampled=data.points.map(item=>({item,index:item.trackIndex,point:points[item.trackIndex]}));
        const rows=[];
        for(const sample of sampled){const {item,index,point}=sample;let course=index>0?bearing(points[index-1],point):index+1<points.length?bearing(point,points[index+1]):Number(point.heading);if(!Number.isFinite(course))course=Number(point.heading);const w=item.weather;let model=null,reason='';
          if([w.windSpeed,w.windDirection,w.waveHeight,w.waveDirection,w.currentSpeed,w.currentDirection].some(x=>!Number.isFinite(x)))reason='Cuaca tidak lengkap: '+item.missing.join(', ');
          else if(!Number.isFinite(course))reason='Course kapal tidak tersedia';
          else try{model=speedBreakdown(p,{wind:w.windSpeed,windFrom:w.windDirection,wave:w.waveHeight,waveFrom:w.waveDirection,period:w.wavePeriod,current:w.currentSpeed,currentTo:w.currentDirection},course);}catch(e){reason=e.message;}
          const actual=point.speed!=null&&Number.isFinite(Number(point.speed))?Number(point.speed):null,actualLoss=actual==null?null:(p.baseline-actual)/p.baseline*100,residual=model&&!model.blocked&&actual!=null?model.sog-actual:null;
          if(model?.blocked)reason=model.reason||'Model tidak menghasilkan laju positif';
          else if(model&&actual==null)reason='SOG aktual tidak tersedia';
          if(!item.complete)reason='Cuaca tidak lengkap: '+item.missing.join(', ');
          point.panduSpeedLoss={baseline:p.baseline,weatherSog:model&&!model.blocked?model.sog:null,weatherLossPct:model&&!model.blocked?model.totalPct:null,actualLossPct:actualLoss,residualKn:residual,course,reason};
          rows.push({point,item,model,actual,actualLoss,residual,course,reason});
        }
        const valid=rows.filter(r=>r.model&&!r.model.blocked&&r.actual!=null),mean=fn=>valid.length?valid.reduce((s,r)=>s+fn(r),0)/valid.length:null;
        const summary=document.createElement('p');summary.textContent=`Lookup ${MODEL.spreadsheet} · ${p.method} · ${valid.length}/${rows.length} titik dapat dibandingkan. Speed standar ${p.baseline.toFixed(2)} kn; rata-rata actual ${mean(r=>r.actual)?.toFixed(2)??'—'} kn; speed estimasi setelah cuaca ${mean(r=>r.model.sog)?.toFixed(2)??'—'} kn; loss aktual ${mean(r=>r.actualLoss)?.toFixed(1)??'—'}%; selisih model cuaca − actual ${mean(r=>r.residual)?.toFixed(2)??'—'} kn.`;
        const note=document.createElement('p');note.textContent='Selisih positif berarti kapal lebih lambat daripada estimasi cuaca. Ini indikator investigasi, bukan bukti crew menurunkan RPM: cek RPM ME aktual, beban/towing, kondisi mesin, arus lokal, waktu tunggu, dan kualitas laporan AIS. RPM kapal ditampilkan jika CLS mengirimkannya.';
        const table=document.createElement('table');table.className='fleet-history-table';table.innerHTML='<thead><tr><th>Waktu WIB</th><th>Course</th><th>Speed standar</th><th>SOG aktual</th><th>Speed model Pandu Cuaca</th><th>Loss aktual</th><th>Loss cuaca</th><th>Selisih model − actual</th><th>RPM ME 1/2/3</th><th>Status</th></tr></thead>';
        const body=table.createTBody();rows.forEach(r=>{const m=r.model&&!r.model.blocked?r.model:null,row=body.insertRow();[wib(r.point.timestamp),Number.isFinite(r.course)?r.course.toFixed(0)+'°':'—',p.baseline.toFixed(2)+' kn',r.actual==null?'—':r.actual.toFixed(2)+' kn',m?m.sog.toFixed(2)+' kn':'—',r.actualLoss==null?'—':r.actualLoss.toFixed(1)+'%',m?m.totalPct.toFixed(1)+'%':'—',r.residual==null?'—':(r.residual>=0?'+':'')+r.residual.toFixed(2)+' kn',(r.point.rpm||[]).map(x=>x==null?'—':x).join(' / '),r.reason||(m?'OK':'Data tidak lengkap')].forEach(value=>row.insertCell().textContent=value);});
        const skipped=document.createElement('p');
        skipped.textContent=`${rows.length-valid.length} titik dilewati dari perbandingan. Alasan per titik ada di kolom Status.`;
        result.replaceChildren(summary,skipped,note,tableScroll(table));
        const disclosure=section.querySelector('.fleet-history-points');if(disclosure?.dataset.loaded){disclosure.dataset.loaded='';disclosure.querySelector('.fleet-history-scroll')?.remove();if(disclosure.open)disclosure.dispatchEvent(new Event('toggle'));}
      }catch(error){result.textContent=error.message||'Analisis Pandu Cuaca gagal.';}finally{run.disabled=false;}
    });
    panel.append(controls,run);const result=document.createElement('div');result.className='fleet-track-analysis-result';panel.append(result);section.append(panel);panel.scrollIntoView({block:'nearest'});
  }

  function historyPeriodLabel() {
    const inputs = [...el('period').querySelectorAll('input')].map(input => input.value);
    if (mode.value === 'last') return 'Posisi terakhir';
    if (mode.value === 'hours') return `${inputs[0] || 1} jam terakhir`;
    if (mode.value === 'daily') return `${inputs[0] || '—'} WIB`;
    if (mode.value === 'monthly') return `${inputs[0] || '—'} WIB`;
    return `${inputs[0] || '—'} s.d. ${inputs[1] || '—'} WIB`;
  }

  function exportHistoryExcel(vessel) {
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
      point.speed == null ? '' : Number(point.speed), point.heading == null ? '' : Number(point.heading),
      ...(point.rpm||[null,null,null]).slice(0,3),i ? distance(points[i - 1], point) : 0, point.historicalWeather?.windSpeed??'',point.historicalWeather?.windDirection??'',point.historicalWeather?.waveHeight??'',point.historicalWeather?.waveDirection??'',point.historicalWeather?.wavePeriod??'',point.historicalWeather?.currentSpeed??'',point.historicalWeather?.currentDirection??'',point.panduSpeedLoss?.weatherSog??'',point.panduSpeedLoss?.actualLossPct??'',point.panduSpeedLoss?.weatherLossPct??'',point.panduSpeedLoss?.residualKn??'']));
    const summaryRows = [['Ringkasan tracking kapal', 'Nilai'], ['Kapal', `${vessel.name} (${vessel.id})`], ['Periode', historyPeriodLabel()],
      ['Jumlah laporan AIS', points.length], ['Jarak jejak total (NM)', points.slice(1).reduce((sum, point, i) => sum + distance(points[i], point), 0)],
      ['Rata-rata SOG (kn)', avgSpeed], ['SOG maksimum (kn)', maxSpeed], ['Laporan pertama WIB', wib(points[0].timestamp)], ['Laporan terakhir WIB', wib(points.at(-1).timestamp)]];
    const files = [
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Ringkasan" sheetId="1" r:id="rId1"/><sheet name="Rekap Harian" sheetId="2" r:id="rId2"/><sheet name="Detail AIS" sheetId="3" r:id="rId3"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/></Relationships>'],
      ['xl/worksheets/sheet1.xml', spreadsheetXml(summaryRows)],
      ['xl/worksheets/sheet2.xml', spreadsheetXml(dailyRows)],
      ['xl/worksheets/sheet3.xml', spreadsheetXml(detailRows)],
    ];
    const blob = new Blob([zipStore(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Tracking_${vessel.name.replace(/[^a-z0-9-_]+/gi, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function spreadsheetXml(rows) {
    const col = index => { let name = ''; for (index++; index; index = Math.floor((index - 1) / 26)) name = String.fromCharCode(65 + (index - 1) % 26) + name; return name; };
    const clean = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    const xmlRows = rows.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => {
      const ref = `${col(c)}${r + 1}`;
      return typeof value === 'number' && Number.isFinite(value) ? `<c r="${ref}"><v>${value}</v></c>`
        : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${clean(value)}</t></is></c>`;
    }).join('')}</row>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>`;
  }

  function zipStore(files) {
    const encoder = new TextEncoder(), entries = [], central = [];
    const crc32 = bytes => {
      let crc = -1;
      for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
      return (crc ^ -1) >>> 0;
    };
    let offset = 0;
    for (const [path, contents] of files) {
      const name = encoder.encode(path), data = encoder.encode(contents), crc = crc32(data);
      const local = new Uint8Array(30 + name.length + data.length), lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true); lv.setUint16(12, 33, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true); local.set(name, 30); local.set(data, 30 + name.length); entries.push(local);
      const dir = new Uint8Array(46 + name.length), dv = new DataView(dir.buffer);
      dv.setUint32(0, 0x02014b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 20, true); dv.setUint16(10, 0, true);
      dv.setUint16(12, 0, true); dv.setUint16(14, 33, true);
      dv.setUint32(16, crc, true); dv.setUint32(20, data.length, true); dv.setUint32(24, data.length, true);
      dv.setUint16(28, name.length, true); dv.setUint32(42, offset, true); dir.set(name, 46); central.push(dir); offset += local.length;
    }
    const directorySize = central.reduce((sum, item) => sum + item.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true);
    ev.setUint32(12, directorySize, true); ev.setUint32(16, offset, true);
    const parts = [...entries, ...central, end], archive = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let cursor = 0;
    for (const part of parts) { archive.set(part, cursor); cursor += part.length; }
    return archive;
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
      for (const v of data.vessels) {
        results.set(v.id, v);
        const p = v.track.at(-1);
        const stopped = p.speed === 0;
        const icon = L.divIcon({ className: 'cls-ship-icon' + (stopped ? ' stopped' : '') + (age(p) >= 360 ? ' stale' : ''), html: stopped ? '<span>●</span>' : '<span>▲</span>', iconSize: [30, 30], iconAnchor: [15, 15] });
        const marker = L.marker([p.lat, p.lon], { icon }).addTo(vessels);
        marker.getElement()?.querySelector('span')?.style.setProperty('transform', `rotate(${p.heading ?? 0}deg)`);
        const label = document.createElement('span');
        label.textContent = v.name + (stopped ? ' · 0 kn' : '');
        marker.bindTooltip(label, { permanent: true, direction: 'right', offset: [16, 0], className: 'cls-vessel-label' }).on('click', () => { panel.hidden = true; el('toggle').setAttribute('aria-expanded', 'false'); show(v, v.track.length - 1); });
      }
      window.dispatchEvent(new CustomEvent('pml:fleet-update', {detail:data}));
      if (data.vessels.length) map.fitBounds(data.vessels.map(v => { const p = v.track.at(-1); return [p.lat, p.lon]; }), { maxZoom: 11, padding: [30, 30] });
      const range = q.has('d1') ? ` · ${q.get('d1')} – ${q.get('d2')} WIB` : q.has('h') ? ` · ${q.get('h')} jam terakhir` : ' · Posisi terakhir';
      status.textContent = `${data.vessels.length}/${ids.length} kapal · ${data.failedIds.length} gagal${range} · Diambil ${wib(data.fetchedAt)}`;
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
    if (panel.hidden || rosterLoaded || loading) return;
    loading = true;
    status.textContent = 'Memuat daftar kapal…';
    try {
      const data = await request('roster=1');
      roster = data.roster;
      rosterLoaded = true;
      configured = data.configured;
      status.textContent = configured ? 'Pilih kapal terverifikasi untuk mencari posisi.' : 'Kredensial VMS belum tersedia.';
    } catch (error) { status.textContent = error.message; }
    finally { loading = false; render(); }
  };
  el('all').onchange = () => {
    for (const v of visible().filter(v => v.verified)) {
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
