const PMLBmkg = (() => {
  const base = 'https://maritim.bmkg.go.id/marine2026-data/';
  const format = new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});
  const stamp = value => Date.parse(String(value).replace(' UTC','Z').replace(' ','T'));
  const wib = value => Number.isFinite(stamp(value)) ? format.format(stamp(value))+' WIB' : 'Tidak tersedia';
  const show = (value,unit='') => value == null || value === '' ? 'Tidak tersedia' : value+unit;

  function ringContains({lat,lng}, ring) {
    let inside = false;
    for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [x,y]=ring[i], [a,b]=ring[j];
      if ((y>lat)!==(b>lat) && lng<(a-x)*(lat-y)/(b-y)+x) inside=!inside;
    }
    return inside;
  }
  function areaAt(features,point) {
    return features.find(({geometry:g}) => {
      const polygons=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
      return polygons.some(([outer,...holes])=>ringContains(point,outer)&&!holes.some(r=>ringContains(point,r)));
    });
  }

  function setup(map,wrap,panel,selectedDate) {
    const card=document.createElement('section');
    card.className='weather-panel bmkg-card';
    card.hidden=true;
    card.innerHTML='<div class="bmkg-heading"><strong>Prakiraan Maritim BMKG</strong><button type="button" data-expand aria-label="Perluas BMKG">⛶</button><button type="button" data-close aria-label="Tutup BMKG">×</button></div><label>Layer BMKG per zona <select data-layer><option value="wave_height">Gelombang</option><option value="wind_speed">Angin</option><option value="current_speed">Arus</option></select></label><label>Jam layer <input data-time type="datetime-local" aria-label="Jam layer BMKG WIB"> WIB</label><p data-scale></p><label>Prakiraan pelabuhan<select><option value="">Pilih pelabuhan</option></select></label><p role="status"></p><div data-result></div><p>Sumber: <a href="https://maritim.bmkg.go.id/" target="_blank" rel="noopener">BMKG</a> · <a href="https://maritim.bmkg.go.id/cuaca/peringatan/gelombang" target="_blank" rel="noopener">Peringatan gelombang resmi</a></p>';
    wrap.append(card);
    L.DomEvent.disableClickPropagation(card);
    L.DomEvent.disableScrollPropagation(card);
    const status=card.querySelector('[role=status]'), result=card.querySelector('[data-result]'), ports=card.querySelector('select:not([data-layer])');
    const cache=new Map();
    let controller, portIndex, current;
    async function read(path,signal) {
      const saved=cache.get(path);
      if (saved && Date.now()-saved.at<600000) return saved.data;
      const response=await fetch(base+path,{signal});
      if (!response.ok) throw Error('BMKG HTTP '+response.status);
      const data=await response.json();
      cache.set(path,{at:Date.now(),data});
      return data;
    }
    const layerChoice=card.querySelector('[data-layer]');
    const layerTime=card.querySelector('[data-time]');
    const scale=card.querySelector('[data-scale]');
    const overlay=L.layerGroup().addTo(map);
    const colors=['#3186ad','#27a892','#e4b83d','#ed7951','#9c427d'];
    const thresholds={wave_height:[.5,1,2,4],wind_speed:[5,10,20,30],current_speed:[.4,.8,1.6,2.4]};
    let zones, zoneRequest, active=false;
    const settings=document.createElement('button');
    settings.type='button';
    settings.textContent='Pengaturan BMKG';
    settings.hidden=true;
    settings.onclick=()=>open();
    card.append(settings);
    const national=document.createElement('button');national.type='button';national.textContent='Cakupan Indonesia';national.onclick=()=>{card.hidden=true;map.fitBounds([[-12,94],[7,142]]);};card.append(national);
    settings.textContent='Matikan layer BMKG';
    settings.onclick=()=>close();
    const compass=['utara','utara timur laut','timur laut','timur timur laut','timur','timur tenggara','tenggara','selatan tenggara','selatan','selatan barat daya','barat daya','barat barat daya','barat','barat barat laut','barat laut','utara barat laut'];
    const selectedTime=()=>layerTime.value ? Date.parse(layerTime.value+'+07:00') : Date.now();
    async function refreshZones() {
      if (!active) return;
      zoneRequest?.abort();
      zoneRequest=new AbortController();
      const {signal}=zoneRequest;
      const nextOverlay=L.layerGroup();
      const metric=layerChoice.value, target=selectedTime(), breaks=thresholds[metric];
      const unit=metric==='wave_height'?'m':'kt';
      scale.replaceChildren(...colors.map((color,i)=>{
        const key=document.createElement('span');
        key.style.cssText='border-bottom:3px solid '+color+';margin-right:7px';
        key.textContent=(i===0?'<'+breaks[0]:i===4?breaks[3]+'+':breaks[i-1]+'–'+breaks[i])+' '+unit;
        return key;
      }));
      const note=document.createElement('small');
      note.textContent=' · Memuat zona…';
      scale.append(note);
      try {
        if (!zones) {
          const geo=await read('meta/wilmetos.min.geojson',signal);
          if (signal.aborted) return;
          zones=geo.features.filter(f=>f.properties.ID_MAR).map(feature=>({
            feature,bounds:L.geoJSON(feature).getBounds()
          }));
        }
        const bounds=map.getBounds(), center=map.getCenter();
        const visible=zones.filter(z=>z.bounds.intersects(bounds)).sort((a,b)=>
          center.distanceTo(a.bounds.getCenter())-center.distanceTo(b.bounds.getCenter()));
        let painted=0,committed=false;
        for (let i=0;i<visible.length;i+=6) {
          if (signal.aborted) return;
          await Promise.all(visible.slice(i,i+6).map(async ({feature})=>{
            try {
              const code=encodeURIComponent(feature.properties.ID_MAR);
              const data=await read('perairan/'+code+'.json',signal);
              if (signal.aborted || target<stamp(data.valid_from) || target>=stamp(data.valid_to)) return;
              const rows=[1,2,3,4].flatMap(day=>data['forecast_day'+day]||[]);
              const row=rows.reduce((best,item)=>stamp(item.time)<=target &&
                (!best||stamp(item.time)>stamp(best.time))?item:best,null);
              const value=row?.[metric];
              if (!Number.isFinite(value)) return;
              const color=colors[breaks.filter(limit=>value>=limit).length];
              const label=document.createElement('span');
              const direction=metric==='wind_speed'?row.wind_from:metric==='current_speed'?row.current_to:null;
              label.textContent=data.name+' · '+value+' '+unit+(direction?' · '+direction:'')+' · '+wib(row.time);
              L.geoJSON(feature,{style:{color,weight:1,fillOpacity:.38},bubblingMouseEvents:false})
                .bindTooltip(label,{sticky:true}).on('click',event=>lookup('perairan',event.latlng,feature.properties.ID_MAR)).addTo(nextOverlay);
              const heading=compass.indexOf(String(direction||'').trim().toLowerCase().replace(/\s+/g,' '));
              if (heading>=0 && value>0) {
                const extent=L.geoJSON(feature).getBounds();
                const view=map.getBounds();
                const south=Math.max(extent.getSouth(),view.getSouth()), north=Math.min(extent.getNorth(),view.getNorth());
                const west=Math.max(extent.getWest(),view.getWest()), east=Math.min(extent.getEast(),view.getEast());
                const fractions=[.5,.25,.75,.125,.875];
                const point=fractions.flatMap(y=>fractions.map(x=>({
                  lat:south+(north-south)*y,lng:west+(east-west)*x
                }))).find(point=>areaAt([feature],point));
                if (point) {
                  const angle=heading*22.5+(metric==='wind_speed'?180:0);
                  const icon=L.divIcon({className:'bmkg-direction-arrow',iconSize:[28,28],iconAnchor:[14,14],
                    html:'<span style="transform:rotate('+angle+'deg)">↑</span>'});
                  L.marker(point,{icon,interactive:false,keyboard:false}).addTo(nextOverlay);
                }
              }
              painted++;
            } catch { /* Leave unavailable zones transparent. */ }
          }));
          if (!signal.aborted && painted && !committed) {overlay.clearLayers();overlay.addLayer(nextOverlay);committed=true;}
          if (!signal.aborted) note.textContent=' · '+painted+' zona · memuat area lain…';
        }
        if (!signal.aborted && !committed) overlay.clearLayers();
        if (!signal.aborted) note.textContent=painted?' · '+painted+' zona'+'':' · Tidak ada data untuk area atau jam ini.';
      } catch {
        if (!signal.aborted) note.textContent=' · Layer zona gagal dimuat.';
      }
    }
    let moveTimer;
    map.on('moveend',()=>{clearTimeout(moveTimer);moveTimer=setTimeout(refreshZones,250);});
    layerChoice.onchange=refreshZones;
    layerTime.onchange=()=>{
      refreshZones();
      if (current) render(current.data,current.kind,current.point);
    };

    function render(data,kind,point) {
      const rows=[1,2,3,4].flatMap(i=>data['forecast_day'+i]||[]).filter(r=>Number.isFinite(stamp(r.time))).sort((a,b)=>stamp(a.time)-stamp(b.time));
      const title=document.createElement('strong');
      title.textContent=(kind==='perairan'?'Perairan · ':'Pelabuhan · ')+data.name;
      const coord=document.createElement('div');
      coord.textContent=point.lat.toFixed(5)+', '+point.lng.toFixed(5);
      const times=document.createElement('select');
      times.setAttribute('aria-label','Waktu prakiraan BMKG');
      rows.forEach((r,i)=>times.add(new Option(wib(r.time),i)));
      const target=selectedTime();
      times.selectedIndex=rows.length && target>=stamp(data.valid_from) && target<stamp(data.valid_to)
        ? rows.reduce((best,r,i)=>Math.abs(stamp(r.time)-target)<Math.abs(stamp(rows[best].time)-target)?i:best,0) : -1;
      const values=document.createElement('dl');
      const issued=document.createElement('small');
      issued.textContent='Terbit '+wib(data.issued);
      times.onchange=()=>{
        const row=rows[times.selectedIndex];
        values.replaceChildren();
        status.textContent=row?'':rows.length?'Jam pilihan di luar cakupan. Pilih slot BMKG.':'Slot prakiraan tidak tersedia.';
        if (!row) return;
        const fields=[
          ['Cuaca',show(row.weather)],['Angin dari',show(row.wind_from)+' · '+show(row.wind_speed,' kt')],
          ['Gust',show(row.wind_gust,' kt')],['Arus ke',show(row.current_to)+' · '+show(row.current_speed,' kt')],
          ['Gelombang',show(row.wave_height,' m')+' · '+show(row.wave_cat)],
          ['Suhu',show(row.temp_avg,' °C')],['Kelembapan',show(row.rh_avg,'%')]
        ];
        if (kind==='pelabuhan') fields.push(['Visibilitas',show(row.visibility,' km')],['Pasang surut',show(row.tides,' m')]);
        for (const [label,value] of fields) {
          const dt=document.createElement('dt'),dd=document.createElement('dd');
          dt.textContent=label;
          dd.textContent=value;
          values.append(dt,dd);
        }
      };
      result.replaceChildren(title,coord,times,issued,values);
      times.onchange();
    }
    async function lookup(kind,point,code) {
      controller?.abort();
      controller=new AbortController();
      const {signal}=controller;
      current=null;
      result.replaceChildren();
      status.textContent='Memuat prakiraan BMKG…';
      try {
        if (kind==='perairan') ports.value='';
        if (kind==='perairan' && !code) {
          const geo=await read('meta/wilmetos.min.geojson',signal);
          if (signal.aborted) return;
          code=areaAt(geo.features,point)?.properties.ID_MAR;
        }
        if (!code) {status.textContent='Titik di luar cakupan perairan BMKG.';return;}
        const data=await read(kind+'/'+encodeURIComponent(code)+'.json',signal);
        if (signal.aborted) return;
        current={data,kind,point};
        render(data,kind,point);
      } catch {
        if (!signal.aborted) status.textContent='Prakiraan BMKG gagal dimuat. Coba lagi.';
      }
    }
    function close() {
      active=false;
      settings.hidden=true;
      controller?.abort();
      zoneRequest?.abort();
      overlay.clearLayers();
      card.hidden=true;
    }
    async function open() {
      if (!card.hidden) return;
      active=true;
      settings.hidden=false;
      card.hidden=false;
      panel.hidden=true;
      refreshZones();
      status.textContent='Ketuk laut atau waypoint, atau pilih pelabuhan.';
      result.replaceChildren();
      current=null;
      ports.value='';
      try {
        if (portIndex) return;
        const index=(await read('meta/pelabuhan.json')).features;
        if (portIndex) return;
        portIndex=index;
        for (const {properties} of index) ports.add(new Option(properties.name,properties.code));
      } catch {ports.options[0].textContent='Indeks gagal dimuat · buka ulang BMKG';}
    }
    card.querySelector('[data-expand]').onclick=()=>card.classList.toggle('bmkg-expanded');
    card.querySelector('[data-close]').onclick=()=>{
      controller?.abort();
      card.hidden=true;
    };
    ports.onchange=()=>{
      const port=portIndex?.find(f=>f.properties.code===ports.value);
      if (!port) return;
      const [lng,lat]=port.geometry.coordinates;
      lookup('pelabuhan',{lat,lng},ports.value);
    };
    map.on('click',event=>{
      if (!card.hidden && !mapTool && !adding && !editing) lookup('perairan',event.latlng);
    });
    return {open,close,waypoint:point=>{if (!card.hidden) lookup('perairan',point);}};
  }
  return {setup,areaAt,stamp,wib,show};
})();
