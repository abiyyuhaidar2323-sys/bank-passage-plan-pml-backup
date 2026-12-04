/* Animated PML Weather API overlay; model data, never for navigation. */
(function(){
 function ready(){if(typeof map==='undefined'||!map||!document.querySelector('.mapwrap'))return setTimeout(ready,120);setupWeatherOverlay();}
 function setupWeatherOverlay(){
  const wrap=document.querySelector('.mapwrap'),toolbar=document.querySelector('.maptools');
  const button=document.createElement('button');button.id='weather-toggle';button.type='button';button.textContent='☁ Cuaca';toolbar.insertBefore(button,document.getElementById('harbour-detail'));
  const panel=document.createElement('section');panel.className='weather-panel';panel.hidden=true;panel.innerHTML='<header><strong>PML Weather Center</strong><button type="button" data-weather-close aria-label="Tutup">×</button></header><div class="weather-tabs"><button type="button" data-weather="wind">Wind</button><button type="button" data-weather="current">Current</button><button type="button" data-weather="wave">Wave</button><button type="button" data-weather="off">Off</button></div><div class="weather-time"><button type="button" data-weather-play aria-label="Putar waktu prakiraan">▶</button><input type="range" min="-56" max="56" value="0" step="1" aria-label="Waktu layer cuaca"><output></output></div><div class="weather-legend"><i></i><span data-weather-value>Pilih Wind, Arus, atau Wave.</span></div><p class="weather-note">Pilih tanggal WIB atau geser waktu.<br>PML Weather API · data model, bukan acuan navigasi atau keselamatan.</p><div class="weather-status" role="status"></div>';
  panel.querySelector('.weather-legend').insertAdjacentHTML('afterend','<div class="weather-scale" data-weather-scale aria-label="Legenda intensitas cuaca"></div><p class="weather-hint">Arahkan pointer ke peta untuk melihat estimasi di lokasi tersebut.</p>');
  panel.querySelector('.weather-tabs').insertAdjacentHTML('beforebegin','<label class="weather-source" style="display:none" hidden>Sumber data<select aria-label="Sumber cuaca" data-provider><option value="pml" selected>PML Weather API · Wind / Arus / Wave</option></select></label>');wrap.append(panel);L.DomEvent.disableClickPropagation(panel);L.DomEvent.disableScrollPropagation(panel);
  const tip=document.createElement('div');tip.className='weather-hover';tip.hidden=true;tip.setAttribute('role','status');wrap.append(tip);
  const pane=map.createPane('weatherFx');pane.style.zIndex=390;pane.style.pointerEvents='none';
  const surface=document.createElement('div');
  surface.style.position='absolute';pane.append(surface);
  const colors=document.createElement('canvas'),canvas=document.createElement('canvas');
  for(const element of [colors,canvas]){
   element.className='weather-canvas';
   element.style.mixBlendMode='normal';
   surface.append(element);
  }
  const colorContext=colors.getContext('2d');
  const ctx=canvas.getContext('2d'),slider=panel.querySelector('input'),output=panel.querySelector('output'),status=panel.querySelector('.weather-status'),value=panel.querySelector('[data-weather-value]'),play=panel.querySelector('[data-weather-play]');
  let provider='pml',requestController=null,playTimer=0,copernicusLayer=null,hoverTimer=0,hoverController=null;const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;let layer='off',field=[],particles=[],frame=0,timer=0,serial=0,playing=false,cache=new Map(),lastFrame=0,projected=[],background=document.createElement('canvas'),bgReady=false,moving=false,holdingView=false,renderedSize=null,renderAnchor=null,renderZoom=null;
  let pinnedPoint=false,motionPaused=false,velocityGrid=[],velocityWidth=0,velocityHeight=0;const velocityStep=8;const weatherMetrics={};
  let palette=['#3c528b','#267b80','#339345','#9d963b','#9b4e55','#777d99'];
  const stops={wind:[0,5,10,20,30,45],current:[0,.4,.8,1.2,1.6,2,3.2],wave:[0,.5,1,2,4,6]};
  const dock=document.createElement('div');dock.className='weather-flow-legend';dock.hidden=true;dock.setAttribute('role','img');wrap.append(dock);L.DomEvent.disableClickPropagation(dock);
  function ramp(magnitude){const ticks=stops[layer]||stops.wind;let hi=1;while(hi<ticks.length-1&&magnitude>ticks[hi])hi++;const lo=hi-1,t=Math.max(0,Math.min(1,(magnitude-ticks[lo])/(ticks[hi]-ticks[lo])));return {lo,hi,t};}
  function choosePalette(){palette=layer==='current'?['#3b4984','#318633','#896e30','#873e57','#644380','#46737e','#88898a']:['#3c528b','#267b80','#339345','#9d963b','#9b4e55','#777d99'];}
  function legend(){choosePalette();const unit=layer==='wave'?'m':'kt',ticks=stops[layer]||stops.wind,max=ticks.at(-1),gradient='linear-gradient(0deg,'+palette.map((c,i)=>c+' '+(i/(ticks.length-1)*100)+'%').join(',')+')';panel.querySelector('.weather-legend i').style.background=gradient;panel.querySelector('[data-weather-scale]').replaceChildren();dock.replaceChildren();dock.hidden=layer==='off'||!field.length;
   dock.setAttribute('aria-label',(layer==='wind'?'Angin':layer==='current'?'Arus':'Gelombang')+' dalam '+unit+', warna dari '+ticks[0]+' hingga '+max);
   const caption=document.createElement('div');caption.className='weather-flow-caption';caption.textContent=layer==='wind'?'Angin':layer==='current'?'Arus':'Wave';const bar=document.createElement('div');bar.className='weather-flow-ramp';bar.style.background=gradient;const u=document.createElement('b');u.className='weather-flow-unit';u.textContent=unit;bar.append(u);ticks.forEach((n,i)=>{if(layer==='current'&&n===1.2)return;const tick=document.createElement('span');tick.style.bottom=(i/(ticks.length-1)*100)+'%';tick.textContent=n===max?n+'+':String(n);bar.append(tick);});dock.append(caption,bar);
   if(layer==='current'&&provider==='openmeteo'){
    const label=document.createElement('small');label.className='marine-stamp';label.textContent='Abu-abu · data kosong';label.hidden=true;label.dataset.weatherNoData='';dock.append(label);
   }
  }
  let geographicSample=()=>null,pixelSample=()=>null;
  function sampleAt(x,y){const ll=map.containerPointToLatLng([x,y]);return geographicSample(ll.lat,ll.lng);}
  function showAt(e){if(pinnedPoint)return;if(provider==='pml'||provider==='copernicus'||provider==='ecmwf'){showMarineAt(e);return;}if(!isSeaPixel(e.containerPoint.x,e.containerPoint.y)){tip.hidden=true;return;}if(provider==='copernicus'){showMarineAt(e);return;}if(layer==='off'||!field.length||moving||holdingView){tip.hidden=true;return;}const p=e.containerPoint,s=sampleAt(p.x,p.y);if(!s){tip.hidden=true;return;}const unit=layer==='wave'?'m':'kt',name=layer==='wind'?'Angin':layer==='current'?'Arus':'Gelombang';tip.replaceChildren();const title=document.createElement('strong'),measure=document.createElement('b'),note=document.createElement('small');title.textContent=name+' · '+(provider==='copernicus'?'Copernicus Marine':'Open-Meteo')+' · interpolasi';measure.textContent='≈ '+s.magnitude.toFixed(1)+' '+unit;note.textContent=(layer==='current'?'Arus menuju ':'Dari ')+(s.heading===null?'tidak dominan':Math.round((s.heading+(layer==='current'?0:180))%360)+'°')+(s.period!==null?' · periode '+s.period.toFixed(1)+' dtk':'')+' · '+e.latlng.lat.toFixed(3)+'°, '+e.latlng.lng.toFixed(3)+'°';tip.append(title,measure,note);const box=map.getSize();tip.style.left=Math.max(8,Math.min(p.x+17,box.x-210))+'px';tip.style.top=Math.max(8,Math.min(p.y+16,box.y-105))+'px';tip.hidden=false;}
  map.pmlInspectsCurrent=()=>layer==='current'&&provider==='openmeteo'&&!moving&&!mapTool&&!depthMode&&!editing&&!adding;
  async function inspectCurrent(e){
   if(!map.pmlInspectsCurrent())return;
   hoverController?.abort();
   const controller=new AbortController(),time=stamp(selectedDate()),cfg=apiConfig();
   hoverController=controller;pinnedPoint=true;
   const {lat,lng}=e.latlng,p=e.containerPoint,size=map.getSize();
   const location=lat.toFixed(6)+', '+lng.toFixed(6);
   tip.style.left=Math.max(8,Math.min(p.x+12,size.x-250))+'px';
   tip.style.top=Math.max(8,Math.min(p.y+12,size.y-120))+'px';
   tip.textContent='Memeriksa arus Open-Meteo · '+location;tip.hidden=false;
   const timeout=setTimeout(()=>controller.abort(),12000);
   try{
    const q=new URLSearchParams({latitude:lat.toFixed(6),longitude:lng.toFixed(6),hourly:cfg.variables,start_hour:time,end_hour:time,timezone:'GMT',cell_selection:'sea'});
    const queue=await queuePromise;
   const response=await queue.request(cfg.url+'?'+q,{signal:controller.signal,cost:1});
    if(response.status===429)throw queue.error();
   if(!response.ok)throw Error('Open-Meteo HTTP '+response.status);
    const row=await response.json();
    if(hoverController!==controller||controller.signal.aborted)return;
    const sample=PMLMarine.openMeteoPoint({lat,lon:lng},row,cfg,time);
    if(!sample)throw Error('Arus model tidak tersedia');
    const distance=map.distance(e.latlng,[sample.lat,sample.lon])/1000;
    if(distance>15)throw Error('Sel arus valid terlalu jauh ('+distance.toFixed(1)+' km)');
    tip.textContent='Arus Open-Meteo · '+sample.magnitude.toFixed(2)+' kt menuju '+sample.direction+'° · '+wib(time+'Z')+' · titik '+location+' · sel model '+sample.lat.toFixed(5)+', '+sample.lon.toFixed(5)+' ('+distance.toFixed(1)+' km)';
   }catch(error){
    if(pinnedPoint&&hoverController===controller)tip.textContent=(controller.signal.aborted?'Permintaan arus melebihi batas waktu':error.message)+' · '+location;
   }finally{clearTimeout(timeout);}
  }
  const weatherEpoch=new Date();weatherEpoch.setMinutes(0,0,0);
  function selectedDate(){const d=new Date(weatherEpoch);d.setMinutes(0,0,0);d.setHours(d.getHours()+Number(slider.value)*6);return d;}
  function stamp(d){return d.toISOString().slice(0,13)+':00';}
  if (typeof PMLBmkg !== 'undefined') {
   map.pmlBmkg = PMLBmkg.setup(map,wrap,panel,selectedDate);
   const bmkgButton=document.createElement('button');bmkgButton.type='button';bmkgButton.textContent='☁ Cuaca BMKG';toolbar.append(bmkgButton);bmkgButton.onclick=()=>{choose('off');map.pmlBmkg.open();};
  }
  function updateTime(){if(provider==='pml'){const t=pmlProduct?.slots[Number(slider.value)];output.textContent=t?wib(t):'Memeriksa cakupan data…';if(t)dateInput.value=wibDay(t);return;}if(provider==='ecmwf'){output.textContent=ecmwfRun?'Wind Forecast · '+wib(ecmwfRun.run+ecmwfRun.steps[Number(slider.value)]*3600000):'Memeriksa run ECMWF…';return;}if(provider==='copernicus'&&layer==='wind'){const r=marineRanges.get('wind');output.textContent=r?'Wind NRT · '+wib(marineRequested||r.end)+' · bukan prakiraan':'Memeriksa waktu Wind NRT…';return;}const d=selectedDate(),delta=Number(slider.value)*6/24;output.textContent=d.toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})+' WIB · '+(delta===0?'sekarang':delta>0?'+'+delta.toFixed(delta%1?1:0)+' hari':delta.toFixed(delta%1?1:0)+' hari');}
  function grid(){
   const b=map.getBounds(),zoom=map.getZoom();
   const view={north:b.getNorth(),south:b.getSouth(),west:b.getWest(),east:b.getEast()};
   const indonesia={north:9,south:-13,west:93,east:143};
   if(zoom<=7&&view.east>=indonesia.west&&view.west<=indonesia.east&&view.north>=indonesia.south&&view.south<=indonesia.north)
    return {...PMLWeatherField.overviewLattice(indonesia,zoom),national:true};
   return PMLWeatherField.overviewLattice(view,zoom);
  }
  function apiConfig(){if(layer==='wind')return {url:'https://api.open-meteo.com/v1/forecast',variables:'wind_speed_10m,wind_direction_10m',speed:'wind_speed_10m',direction:'wind_direction_10m',unit:'kt',factor:.539957,reverse:true};if(layer==='current')return {url:'https://marine-api.open-meteo.com/v1/marine',variables:'ocean_current_velocity,ocean_current_direction',speed:'ocean_current_velocity',direction:'ocean_current_direction',unit:'kt',factor:.539957,reverse:false};return {url:'https://marine-api.open-meteo.com/v1/marine',variables:'wave_height,wave_direction,wave_period',speed:'wave_height',direction:'wave_direction',period:'wave_period',unit:'m',factor:1,reverse:true};}
  const motionButton=document.createElement('button');motionButton.type='button';motionButton.className='weather-motion';motionButton.textContent='⏸ Jeda gerak partikel';motionButton.onclick=()=>{motionPaused=!motionPaused;motionButton.textContent=motionPaused?'▶ Gerakkan partikel':'⏸ Jeda gerak partikel';if(motionPaused){cancelAnimationFrame(frame);draw(0);}else animate();};panel.querySelector('.weather-time').append(motionButton);
  const earthCache=new Map();
  let nationalRequest=null;
  const queuePromise=import('./openmeteo-queue.js?v=1').then(m=>m.weatherQueue);
  const diskPrefix='pml-weather-grid-v1|';
  function restoreGrid(key){
   try{
    for(const [id,row] of JSON.parse(localStorage.getItem(diskPrefix+key)||'[]')){
     if(!earthCache.has(id)&&Date.now()-row._pmlFetchedAt<=900000)rememberWeather(id,row);
    }
   }catch{}
  }
  function persistGrid(key,ids){
   try{
    const name=diskPrefix+key,old=new Map(JSON.parse(localStorage.getItem(name)||'[]'));
    for(const id of ids){const row=freshWeather(id);if(row)old.set(id,row);}
    const fresh=[...old].filter(([,row])=>Date.now()-row._pmlFetchedAt<=900000).slice(-1600);
    const names=Object.keys(localStorage).filter(k=>k.startsWith(diskPrefix)&&k!==name).sort((a,b)=>a.localeCompare(b));
    while(names.length>=8)localStorage.removeItem(names.shift());
    localStorage.setItem(name,JSON.stringify(fresh));
   }catch{}
  }
  const currentCoastStep=1/24, currentColorRadius=12000;
  async function fetchOpenMeteo(batch,cfg,time,signal){
   const q=new URLSearchParams({latitude:batch.map(p=>p.lat.toFixed(6)).join(','),longitude:batch.map(p=>p.lon.toFixed(6)).join(','),hourly:cfg.variables,start_hour:time,end_hour:time,timezone:'GMT',cell_selection:'sea'});
   const queue=await queuePromise;
   const response=await queue.request(cfg.url+'?'+q,{signal,cost:batch.length,timeoutMs:18000});
   if(response.status===429)throw queue.error();
   if(!response.ok)throw Error('Open-Meteo HTTP '+response.status+(response.status===429?' · batas permintaan sumber; tunggu lalu coba lagi.':''));
   const raw=await response.json(),rows=Array.isArray(raw)?raw:[raw];
   if(rows.length!==batch.length)throw Error('Jumlah lokasi respons berbeda.');
   return rows.map((row,i)=>{
    if((row.location_id??i)!==i)throw Error('Urutan respons lokasi tidak cocok.');
    row._pmlFetchedAt=Date.now();return row;
   });
  }
  function rememberWeather(key,row){
   earthCache.set(key,row);
   if(earthCache.size>8000)earthCache.delete(earthCache.keys().next().value);
  }
  function freshWeather(key){const row=earthCache.get(key);return row&&Date.now()-row._pmlFetchedAt<=900000?row:null;}
  async function refineCurrentColor(holes,cfg,time,id){
   if(!holes.length||id!==serial)return;
   const controller=new AbortController();requestController=controller;
   const key=p=>'coast|'+time+'|'+p.lat.toFixed(6)+','+p.lon.toFixed(6);
   const storageKey=time+'|current';if(holes.some(p=>!freshWeather(key(p))))restoreGrid(storageKey);const missing=holes.filter(p=>!freshWeather(key(p)));
   try{
    if(missing.length){
     const rows=[];for(let offset=0;offset<missing.length;offset+=48)rows.push(...await fetchOpenMeteo(missing.slice(offset,offset+48),cfg,time,controller.signal));
     if(id!==serial||controller.signal.aborted)return;
     rows.forEach((row,i)=>rememberWeather(key(missing[i]),row));persistGrid(storageKey,holes.map(key));
    }
    const samples=holes.map(p=>PMLMarine.openMeteoPoint(p,freshWeather(key(p)),cfg,time)).filter(Boolean);
    if(samples.length&&id===serial)paintWeatherColor(renderedSize,samples);
   }catch(error){
    if(id===serial&&!controller.signal.aborted)status.textContent+=' · Detail pesisir belum termuat ('+error.message+').';
   }
  }
  let weatherLoading=false,loadGeneration=0;
  async function load(keepView=false){const generation=++loadGeneration;weatherLoading=true;try{return await loadData(keepView);}finally{if(generation===loadGeneration)weatherLoading=false;}}
  async function loadData(keepView=false){
   if(!keepView){dock.hidden=true;nationalRequest?.controller.abort();nationalRequest=null;}++serial;requestController?.abort();clearTimeout(hoverTimer);if(!keepView){hoverController?.abort();pinnedPoint=false;cancelAnimationFrame(frame);}if(copernicusLayer){map.removeLayer(copernicusLayer);copernicusLayer=null;}updateTime();if(!pinnedPoint)tip.hidden=true;if(layer==='off'){field=[];projected=[];status.textContent='';value.textContent='Layer cuaca nonaktif.';draw();return;}
   if(provider==='pml'){await loadPml(serial,keepView);return;}
   if(provider==='ecmwf'){if(!keepView){field=[];projected=[];particles=[];bgReady=false;draw();}await loadEcmwf(serial);return;}
   if(provider==='copernicus'){if(!keepView){field=[];projected=[];particles=[];bgReady=false;draw();}await loadMarine(serial);return;}
   const loadStarted=performance.now(),maskSerial=serial;let nextMask;try{nextMask=await prepareSeaMask(maskSerial);}catch{if(!keepView){field=[];projected=[];draw();}status.textContent='Batas darat–laut belum termuat; tampilan terakhir dipertahankan.';return;}if(maskSerial!==serial||!nextMask)return;
   if(provider==='copernicus'){if(!keepView){field=[];projected=[];draw();}await loadMarine(serial,nextMask);return;}if(!keepView){field=[];projected=[];bgReady=false;draw();}const id=serial,g=grid(),cfg=apiConfig(),time=stamp(selectedDate()),key=time+'|'+layer;
   status.textContent='Memuat '+(layer==='current'?'arus':layer)+'…';button.classList.add('primary');
   try{
    if(g.points.length>480)throw Error('Area peta terlalu luas untuk dimuat.');
    const pointKey=p=>layer+'|'+time+'|'+p.lat+','+p.lon;if(g.points.some(p=>!freshWeather(pointKey(p))))restoreGrid(key);const missing=g.points.filter(p=>!freshWeather(pointKey(p)));
    if(missing.length){
     if(g.national&&nationalRequest?.key===key)await nationalRequest.promise;
     else{
      const controller=new AbortController();
      if(!g.national)requestController=controller;
      const fetchGrid=async()=>{let cursor=0;await Promise.all(Array.from({length:Math.min(1,Math.ceil(missing.length/48))},async()=>{while(cursor<missing.length){const offset=cursor;cursor+=48;if(controller.signal.aborted)return;const batch=missing.slice(offset,offset+48);const rows=await fetchOpenMeteo(batch,cfg,time,controller.signal);if(controller.signal.aborted)return;rows.forEach((row,i)=>rememberWeather(pointKey(batch[i]),row));persistGrid(key,batch.map(pointKey));}}));};
      const promise=fetchGrid();
      if(g.national)nationalRequest={key,promise,controller};
      try{await promise;}finally{if(nationalRequest?.promise===promise)nationalRequest=null;}
     }
    }
    if(id!==serial)return;

    if(missing.length)persistGrid(key,g.points.map(pointKey));
    const data=g.points.map(p=>earthCache.get(pointKey(p)));
    if(id!==serial)return;const rows=Array.isArray(data)?data:[data];const nextField=g.points.map((p,i)=>PMLMarine.openMeteoPoint(p,rows[i],cfg,time)).filter(Boolean);

    if(!nextField.length)throw Error(layer==='current'&&Number(slider.value)>40?'Prakiraan arus tersedia sekitar 10 hari ke depan.':'Data model tidak tersedia pada waktu atau area ini.');
    commitView(nextMask);field=[...new Map(nextField.map(p=>[p.lat.toFixed(6)+','+p.lon.toFixed(6),p])).values()];weatherMetrics.loadMs=performance.now()-loadStarted;const avg=field.reduce((s,p)=>s+p.magnitude,0)/field.length,max=Math.max(...field.map(p=>p.magnitude));value.textContent=(layer==='wind'?'Wind':layer==='current'?'Arus':'Wave')+' rata-rata '+avg.toFixed(1)+' '+cfg.unit+' · maksimum '+max.toFixed(1)+' '+cfg.unit;
    status.textContent=(g.national?'Cakupan Indonesia · ':'')+(g.overview?'Ikhtisar zoom luas · jarak permintaan '+g.step+'° (±'+Math.round(g.step*111)+' km utara–selatan); detail lokal tidak terwakili. Perbesar peta untuk detail. · ':'')+'Warna pesisir: perluasan visual lokal · angka tetap dari sel sumber. Open‑Meteo · '+field.length+' titik model · '+(layer==='current'?'SMOC · total arus Eulerian + gelombang + pasut':'tampilan interpolasi');legend();if(g.overview){const label=document.createElement('small');label.className='marine-stamp';label.textContent='Ikhtisar · '+g.step+'°';dock.append(label);}particles=[];const holes=prepare();draw();animate();
    if(layer==='current')void refineCurrentColor(holes,cfg,time,id);
   }catch(error){if(id!==serial)return;tip.hidden=true;if(!keepView){field=[];projected=[];draw();}value.textContent=keepView?'Menampilkan data terakhir.':'Data belum tersedia.';status.textContent=error.message||'Layer gagal dimuat.';}
  }
  const marineDatasets={current:'GLOBAL_ANALYSISFORECAST_PHY_001_024/cmems_mod_glo_phy-cur_anfc_0.083deg_PT6H-i_202406/sea_water_velocity',wave:'GLOBAL_ANALYSISFORECAST_WAV_001_027/cmems_mod_glo_wav_anfc_0.083deg_PT3H-i_202411/VHM0',wind:'WIND_GLO_PHY_L4_NRT_012_004/cmems_obs-wind_glo_phy_nrt_l4_0.125deg_PT1H_202207/wind'},marineMeta=new Map(),marineRanges=new Map(),marinePointCache=new Map();let marineTime='',marineRequested=null,hoverGeneration=0;
  const marineControls=document.createElement('div');marineControls.hidden=true;marineControls.className='marine-controls';marineControls.innerHTML='<label>Waktu Copernicus (WIB)<input type="datetime-local" aria-label="Waktu Copernicus WIB"></label><button type="button">Data terakhir tersedia</button><small>Wind: analisis NRT. Warna dan partikel memakai gaya Open-Meteo, dengan data Copernicus. ▶ waktu mengganti slot; jeda partikel hanya menghentikan gerak.</small>';panel.append(marineControls);
  const marineInput=marineControls.querySelector('input');marineInput.onchange=()=>{if(!marineInput.value)return;marineRequested=new Date(marineInput.value+':00+07:00');clearInterval(playTimer);playing=false;play.textContent='▶';load();};marineControls.querySelector('button').onclick=()=>{const r=marineRanges.get(layer);if(r){marineRequested=new Date(r.end);load();}};
  const wib=d=>new Date(d).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})+' WIB';
  async function loadMarine(id){
   const kind=layer;marineControls.hidden=false;panel.querySelector('[data-weather-scale]').replaceChildren();status.textContent='Memuat grid numerik Copernicus…';value.textContent='Memuat…';requestController=new AbortController();const signal=requestController.signal;
   try{const loadStarted=performance.now(),loader=await import('./marine-grid-client.js?v=2'),meta=await loader.metadata(kind,signal);if(id!==serial||signal.aborted)return;const range=PMLMarine.timeRange(meta.coords.time),{start,end,step}=range;marineRanges.set(kind,range);marineInput.min=new Date(start+7*3600000).toISOString().slice(0,16);marineInput.max=new Date(end+7*3600000).toISOString().slice(0,16);marineInput.step=step/1000;const requested=PMLMarine.requestedTime(kind,range,marineRequested,selectedDate()),slot=PMLMarine.slot(range,requested);panel.querySelector('.weather-note').textContent=meta.dataset+' · '+(kind==='wind'?'Wind NRT':kind==='current'?'arus Eulerian permukaan ±0,49 m':'tinggi, arah dan periode gelombang')+' · cakupan '+wib(start)+' — '+wib(end);if(slot===null)throw Error('Waktu diminta '+wib(requested)+' di luar cakupan. Data terakhir '+wib(end)+'. Pilih Data terakhir tersedia.');const chosen=new Date(slot);marineTime=chosen.toISOString();marineInput.value=new Date(slot+7*3600000).toISOString().slice(0,16);output.textContent=kind==='wind'?'Wind NRT · '+wib(chosen)+' · bukan prakiraan':wib(requested)+' · slot '+wib(chosen);if(kind==='wind'){slider.min=0;slider.max=48;slider.value=Math.max(0,48-Math.round((end-slot)/3600000));}const b=map.getBounds();const [result,nextMask]=await Promise.all([loader.load(kind,marineTime,{north:b.getNorth(),south:b.getSouth(),west:b.getWest(),east:b.getEast()},signal),prepareSeaMask(id)]);if(id!==serial||signal.aborted||!nextMask)return;commitView(nextMask);weatherMetrics.loadMs=performance.now()-loadStarted;weatherMetrics.worker=result.metrics;field={...result.grid,length:result.values};particles=[];bgReady=false;legend();prepare();draw();animate();button.classList.add('primary');value.textContent=(kind==='current'?'Arus permukaan':kind==='wind'?'Wind NRT':'Gelombang')+' · '+(kind==='wave'?'m':'kt')+' · '+result.values.toLocaleString('id-ID')+' sel grid';status.textContent='Slot '+wib(chosen)+' · grid tampilan '+(result.grid.latStep*111).toFixed(1)+' km · '+result.requests+' chunk · warna pesisir diperluas lokal · '+(result.vectors?'animasi arah aktif':'arah tidak tersedia, warna saja')+(kind==='wind'?' · analisis NRT, umur '+Math.max(0,Math.round((Date.now()-slot)/3600000))+' jam':'')+(kind==='wave'?' · gerak visual, bukan kecepatan rambat fisik':'');const label=document.createElement('small');label.className='marine-stamp';label.textContent=(kind==='wind'?'NRT · ':'')+wib(chosen);dock.append(label);
   }catch(e){if(id===serial&&!signal.aborted){value.textContent=field.length?'Menampilkan slot sebelumnya.':'Layer Copernicus belum tersedia.';status.textContent=e.message;}}
  }
  let pmlProduct=null,pmlSource='',pmlLayer='',pmlSelectedTime=null;
  const dateLabel=document.createElement('label');
  dateLabel.className='weather-date';
  dateLabel.hidden=true;
  dateLabel.style.marginTop='.4rem';
  dateLabel.append('Tanggal cuaca (WIB) ');
  const dateInput=document.createElement('input');
  dateInput.type='date';
  dateLabel.append(dateInput);
  panel.querySelector('.weather-time').after(dateLabel);
  const wibDay=time=>new Date(time+7*3600000).toISOString().slice(0,10);
  dateInput.onchange=()=>{
   if(!pmlProduct||!dateInput.value)return;
   const start=Date.parse(dateInput.value+'T00:00:00+07:00');
   const index=pmlProduct.slots.findIndex(time=>time>=start&&time<start+24*3600000);
   if(index<0){
    status.textContent='Tidak ada slot '+layer+' untuk tanggal '+dateInput.value+'.';
    dateInput.value=wibDay(pmlProduct.slots[Number(slider.value)]);
    return;
   }
   slider.value=String(index);
   slider.oninput();
  };

  async function loadPml(id,keepView){
   dateLabel.hidden=false;
   requestController=new AbortController();
   const signal=requestController.signal,kind=layer;
   status.textContent='Memuat '+kind+' · PML Weather API…';
   panel.querySelector('.weather-note').textContent='ECMWF / Copernicus Marine · cakupan diperiksa dari produk sumber.';
   if(!keepView&&pmlLayer!==kind){field=[];projected=[];particles=[];bgReady=false;draw();}
   try{
    const api=await import('./pml-weather-api.js?v=3');
    const [forecast,history]=await Promise.all([
     api.product(kind,signal).catch(error=>{if(kind!=='wind')throw error;return null;}),
     kind==='wind'?api.product(kind,signal,true).catch(()=>null):null,
    ]);
    if(id!==serial||signal.aborted)return;
    const main=forecast||history;
    if(!main)throw Error('Cakupan angin belum dapat dimuat.');
    const slots=[...new Set([...(history?.slots||[]),...main.slots])].sort((a,b)=>a-b);
    const currentTime=pmlProduct?.slots[Number(slider.value)]??pmlSelectedTime;
    const p={...main,slots};
    const reference=currentTime??Date.now();
    let index=slots.findIndex(t=>t>=reference);
    if(index<0)index=slots.length-1;
    if(currentTime!==null&&index>0&&Math.abs(slots[index-1]-reference)<Math.abs(slots[index]-reference))index--;
    slider.min=0;
    slider.max=slots.length-1;
    slider.value=index;
    dateInput.min=wibDay(slots[0]);
    dateInput.max=wibDay(slots.at(-1));
    pmlProduct=p;pmlLayer=kind;updateTime();
    const at=slots[index],b=map.getBounds(),zoom=map.getZoom();
    pmlSelectedTime=at;
    const bounds=api.windowBounds({south:b.getSouth(),north:b.getNorth(),west:b.getWest(),east:b.getEast()},zoom<7?4:2);
    const [result,nextMask]=await Promise.all([api.loadGrid(kind,at,bounds,zoom<6?4:zoom<8?2:1,signal),prepareSeaMask(id)]);
    if(id!==serial||signal.aborted||!nextMask)return;
    const display=await preparePmlDisplay(result.grid,nextMask,signal);
    if(id!==serial||signal.aborted)return;
    commitView(nextMask);
    marineTime=new Date(result.at).toISOString();
    pmlSource=result.source;
    field={...result.grid,length:result.grid.width*result.grid.height};
    particles=[];bgReady=false;legend();prepare(display);draw();animate();
    value.textContent=result.source+' · '+(kind==='wave'?'m':'kt')+' · '+result.state;
    const age=result.storedAt?Math.max(0,Math.round((Date.now()-result.storedAt)/60000)):null;
    status.textContent='Berlaku '+wib(result.at)+(result.run?' · run '+wib(result.run):'')+
     (result.updatedAt?' · metadata '+wib(result.updatedAt):'')+(age==null?'':' · cache '+age+' mnt');
    panel.querySelector('.weather-note').textContent=result.source+' · cakupan '+wib(p.slots[0])+' — '+wib(p.slots.at(-1));
   }catch(error){
    if(id===serial&&!signal.aborted){
     value.textContent=field.length?'Stale · grid terakhir '+wib(marineTime):'Unavailable';
     status.textContent=error.message;
    }
   }
  }
  let ecmwfRun=null,ecmwfWorker=null;
  async function loadEcmwf(id){
   requestController=new AbortController();
   const signal=requestController.signal;
   status.textContent='Memuat angin ECMWF Open Data…';
   try{
    if(!ecmwfRun){
     const response=await fetch('/api/ecmwf-wind',{signal});
     if(!response.ok)throw Error('Run ECMWF belum dapat dimuat.');
     const run=await response.json();
     if(id!==serial||signal.aborted)return;
     ecmwfRun=run;
     slider.min=0;slider.max=run.steps.length-1;
     const index=run.steps.findIndex(h=>run.run+h*3600000>=Date.now());
     slider.value=index<0?0:index;
    }
    const {run,steps}=ecmwfRun,lead=steps[Number(slider.value)],b=map.getBounds();
    updateTime();
    if(!ecmwfWorker)ecmwfWorker=new Worker(new URL('ecmwf-wind-worker.js?v=1',location.href),{type:'module'});
    const worker=ecmwfWorker;
    const gridPromise=new Promise((resolve,reject)=>{
     function cleanup(){
      worker.removeEventListener('message',onMessage);
      worker.removeEventListener('error',onError);
      signal.removeEventListener('abort',onAbort);
     }
     function onMessage(e){if(e.data.id!==id)return;cleanup();e.data.error?reject(Error(e.data.error)):resolve(e.data.grid);}
     function onError(){cleanup();worker.terminate();ecmwfWorker=null;reject(Error('Decoder ECMWF gagal dimuat.'));}
     function onAbort(){cleanup();reject(new DOMException('Dibatalkan','AbortError'));}
     worker.addEventListener('message',onMessage);
     worker.addEventListener('error',onError);
     signal.addEventListener('abort',onAbort,{once:true});
     worker.postMessage({id,run,lead,bounds:{west:b.getWest(),east:b.getEast(),south:b.getSouth(),north:b.getNorth()}});
    });
    const [grid,nextMask]=await Promise.all([gridPromise,prepareSeaMask(id)]);
    if(id!==serial||signal.aborted||!nextMask)return;
    commitView(nextMask);
    marineTime=new Date(run+lead*3600000).toISOString();
    field={...grid,length:grid.width*grid.height};
    particles=[];bgReady=false;legend();prepare();draw();animate();
    value.textContent='ECMWF IFS · Angin 10 m · kt';
    status.textContent='Run '+wib(run)+' · berlaku '+wib(marineTime)+' · +'+lead+' jam';
    panel.querySelector('.weather-note').textContent='Sumber: ECMWF Open Data (CC BY 4.0) · IFS 0,25° · prakiraan angin.';
   }catch(error){
    if(id===serial&&!signal.aborted){
     value.textContent=field.length?'Menampilkan grid sebelumnya.':'Angin ECMWF belum tersedia.';
     status.textContent=error.message;
    }
   }
  }
  function showMarineAt(e){tip.hidden=true;if(layer==='off'||moving||holdingView||renderedWeatherKind!==layer||!field.data||!isSeaPixel(e.containerPoint.x,e.containerPoint.y))return;const g=field,x=Math.round((e.latlng.lng-g.lon0)/g.lonStep),y=Math.round((e.latlng.lat-g.lat0)/g.latStep);if(x<0||y<0||x>=g.width||y>=g.height)return;const i=(y*g.width+x)*4,m=g.data[i];if(!Number.isFinite(m))return;const u=g.data[i+1],v=g.data[i+2],valid=Number.isFinite(u)&&Number.isFinite(v)&&Math.hypot(u,v)>1e-8,heading=valid?(Math.atan2(u,-v)*180/Math.PI+360+(layer==='current'?0:180))%360:null;tip.textContent=(provider==='pml'?pmlSource:provider==='ecmwf'?'ECMWF IFS':'Copernicus')+' · sel sumber tersampel · '+m.toFixed(2)+(layer==='wave'?' m':' kt')+(heading===null?' · arah tidak tersedia':' · '+(layer==='current'?'Arus menuju ':'Dari ')+Math.round(heading)+'°')+(layer==='wave'&&Number.isFinite(g.data[i+3])?' · '+g.data[i+3].toFixed(1)+' s':'')+' · '+wib(marineTime)+' · grid '+(g.lat0+y*g.latStep).toFixed(4)+'°, '+(g.lon0+x*g.lonStep).toFixed(4)+'°';tip.style.left=Math.max(8,Math.min(e.containerPoint.x+12,map.getSize().x-235))+'px';tip.style.top=Math.max(8,Math.min(e.containerPoint.y+12,map.getSize().y-110))+'px';tip.hidden=false;}
  let seaMask=document.createElement('canvas'),seaPixels=null,landDataPromise;
  let renderedWeatherKind=null;
  function commitView(nextMask){renderedWeatherKind=layer;seaMask=nextMask.canvas;seaPixels=nextMask.pixels;holdingView=false;renderedSize=null;}
  function isSeaPixel(x,y){const ix=Math.floor(x),iy=Math.floor(y);return seaPixels&&ix>=0&&iy>=0&&ix<seaMask.width&&iy<seaMask.height&&seaPixels[(iy*seaMask.width+ix)*4+3]>250;}
  function waterPixels(x1,y1,x2,y2){const n=Math.max(1,Math.ceil(Math.hypot(x2-x1,y2-y1)/3));for(let i=0;i<=n;i++){const f=i/n;if(!isSeaPixel(x1+(x2-x1)*f,y1+(y2-y1)*f))return false;}return true;}
  function waterConnection(lat,lon,a,b){const p=map.latLngToContainerPoint([lat,lon]),q=map.latLngToContainerPoint([a,b]);const n=Math.max(1,Math.ceil(Math.hypot(q.x-p.x,q.y-p.y)/3));for(let i=0;i<=n;i++){const f=i/n,x=p.x+(q.x-p.x)*f,y=p.y+(q.y-p.y)*f;if(x>=0&&y>=0&&x<seaMask.width&&y<seaMask.height&&!isSeaPixel(x,y))return false;}return true;}
  async function prepareSeaMask(id){
   if(!landDataPromise)landDataPromise=fetchPmlGzipJson('land.json.gz').catch(e=>{landDataPromise=null;throw new Error('Batas darat–laut tidak termuat: '+(e.message||e));});
   const land=await landDataPromise;if(id!==serial)return;const size=map.getSize(),stagedMask=document.createElement('canvas');stagedMask.width=Math.ceil(size.x);stagedMask.height=Math.ceil(size.y);const m=stagedMask.getContext('2d',{willReadFrequently:true});m.fillStyle='white';m.fillRect(0,0,size.x,size.y);m.globalCompositeOperation='destination-out';
   for(const f of land.features){const polygons=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[];for(const rings of polygons){m.beginPath();rings[0].forEach(([lon,lat],i)=>{const q=map.latLngToContainerPoint([lat,lon]);i?m.lineTo(q.x,q.y):m.moveTo(q.x,q.y);});m.closePath();m.fill();}}
   m.globalCompositeOperation='source-over';
   // Reuse the chart's detailed coast tiles where available, without another tile provider.
   if(typeof loadChartTile==='function'){
    const z=Math.min(12,Math.max(2,Math.floor(map.getZoom()))),bounds=map.getPixelBounds(),factor=2**(map.getZoom()-z),minX=Math.floor(bounds.min.x/factor/256),maxX=Math.floor(bounds.max.x/factor/256),minY=Math.floor(bounds.min.y/factor/256),maxY=Math.floor(bounds.max.y/factor/256),jobs=[];
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++)if(jobs.length<30)jobs.push({x,y});
    const loaded=await Promise.all(jobs.map(async p=>{try{return {...p,data:await Promise.race([loadChartTile(z,p.x,p.y),new Promise((_,reject)=>setTimeout(()=>reject(Error('Coast tile timeout')),1200))])};}catch{return null;}}));if(id!==serial)return;
    for(const tile of loaded.filter(Boolean)){const top=map.latLngToContainerPoint(map.unproject([tile.x*256,tile.y*256],z)),scale=map.getZoomScale(map.getZoom(),z);m.save();m.beginPath();m.rect(top.x,top.y,256*scale,256*scale);m.clip();m.globalCompositeOperation='source-over';m.fillRect(top.x,top.y,256*scale,256*scale);m.globalCompositeOperation='destination-out';for(const f of tile.data.features.filter(f=>f.layer==='land'&&f.type===3)){m.beginPath();for(const ring of f.geometry){ring.forEach(([x,y],i)=>{const px=top.x+x/f.extent*256*scale,py=top.y+y/f.extent*256*scale;i?m.lineTo(px,py):m.moveTo(px,py);});m.closePath();}m.fill('evenodd');}m.restore();}
   }
   return {canvas:stagedMask,pixels:m.getImageData(0,0,stagedMask.width,stagedMask.height).data};
  }
  function syncSurface(target){
   if(!renderAnchor||renderZoom===null)return;
   const zoom=target?.zoom??map.getZoom();
   const origin=target?map._latLngToNewLayerPoint(renderAnchor,zoom,target.center):map.latLngToLayerPoint(renderAnchor);
   L.DomUtil.setTransform(surface,origin,map.getZoomScale(zoom,renderZoom));
  }
  function resize(){
   if(holdingView&&renderedSize)return renderedSize;
   const size=map.getSize(),ratio=Math.min(devicePixelRatio||1,1.5);
   const width=Math.round(size.x*ratio),height=Math.round(size.y*ratio);
   if(canvas.width!==width||canvas.height!==height){
    for(const element of [canvas,colors]){
     element.width=width;element.height=height;
     element.style.width=size.x+'px';element.style.height=size.y+'px';
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    colorContext.setTransform(ratio,0,0,ratio,0,0);bgReady=false;
   }
   renderAnchor=map.containerPointToLatLng([0,0]);renderZoom=map.getZoom();renderedSize=size;
   syncSurface();return size;
  }
  function preparePmlDisplay(grid,mask,signal){
   if(typeof Worker==='undefined'||signal.aborted)return Promise.resolve(null);
   const size=map.getSize(),step=velocityStep,zoom=map.getZoom();
   const width=Math.ceil(size.x/step)+1,height=Math.ceil(size.y/step)+1;
   const spacing=Math.max(Math.abs(grid.latStep),Math.abs(grid.lonStep));
   const centre=map.containerPointToLatLng([size.x/2,size.y/2]);
   const p=map.latLngToContainerPoint(centre),q=map.latLngToContainerPoint([centre.lat+spacing,centre.lng]);
   const radius=Math.min(48,Math.ceil(Math.abs(q.y-p.y)*1.5/step));
   const latitudes=Array.from({length:height},(_,y)=>map.containerPointToLatLng([0,y*step]).lat);
   const longitudes=Array.from({length:width},(_,x)=>map.containerPointToLatLng([x*step,0]).lng);
   return new Promise(resolve=>{
    let worker;
    try{worker=new Worker(new URL('weather-display-worker.js?v=1',location.href));}
    catch{resolve(null);return;}
    const timeout=setTimeout(()=>finish(null),8000);
    function finish(cells){
     clearTimeout(timeout);
     signal.removeEventListener('abort',abort);
     worker.terminate();
     resolve(cells);
    }
    function abort(){finish(null);}
    signal.addEventListener('abort',abort,{once:true});
    worker.onmessage=event=>finish(event.data);
    worker.onerror=()=>finish(null);
    try{
     worker.postMessage({grid,mask:mask.pixels,maskWidth:mask.canvas.width,maskHeight:mask.canvas.height,
      width,height,step,latitudes,longitudes,radius,origin:map.getPixelBounds().min,worldSize:map.options.crs.scale(zoom)});
    }catch{finish(null);}
   });
  }
  function velocityAt(x,y){if(!isSeaPixel(x,y))return null;return velocityGrid[Math.round(y/velocityStep)*velocityWidth+Math.round(x/velocityStep)]||null;}
  function prepare(display){const started=performance.now(),size=resize();geographicSample=field.data?PMLWeatherField.gridField(field,waterConnection):PMLWeatherField.strictField(field,layer==='wave',waterConnection);const sampler=geographicSample,origin=map.getPixelBounds().min,z=map.getZoom();pixelSample=(x,y)=>{const ll=map.unproject([origin.x+x,origin.y+y],z);return sampler(ll.lat,ll.lng);};const step=velocityStep,w=Math.ceil(size.x/step)+1,h=Math.ceil(size.y/step)+1;background.width=w;background.height=h;velocityWidth=w;velocityHeight=h;
 if(display?.length===w*h){velocityGrid=display;}else{velocityGrid=[];const water=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,px=x*step,py=y*step;water[i]=isSeaPixel(px,py)?1:0;const ll=map.containerPointToLatLng([px,py]);velocityGrid[i]=water[i]?geographicSample(ll.lat,ll.lng):null;}
 const spacing=field.data?Math.max(Math.abs(field.latStep),Math.abs(field.lonStep)):(field[0]?.step||.125),centre=map.containerPointToLatLng([size.x/2,size.y/2]),p=map.latLngToContainerPoint([centre.lat,centre.lng]),q=map.latLngToContainerPoint([centre.lat+spacing,centre.lng]);const radius=Math.min(48,Math.ceil(Math.abs(q.y-p.y)*1.5/step));
 velocityGrid=PMLWeatherField.coastalDisplay(velocityGrid,w,h,water,(i,j)=>waterPixels(i%w*step,Math.floor(i/w)*step,j%w*step,Math.floor(j/w)*step),radius);
 }
 const holes=paintWeatherColor(size);
 bgReady=true;weatherMetrics.prepareMs=performance.now()-started;canvas.dataset.weatherMetrics=JSON.stringify(weatherMetrics);
 return holes;
 }
 function paintWeatherColor(size,extra=[]){
  const w=velocityWidth,h=velocityHeight,step=velocityStep,current=provider==='openmeteo'&&layer==='current';
  const bctx=background.getContext('2d'),pixels=bctx.createImageData(w,h),rgb=palette.map(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)));
  const holes=new Map();
  let local=()=>null;
  if(current){
   const center=map.containerPointToLatLng([size.x/2,size.y/2]);
   const p=map.latLngToContainerPoint(center),q=map.latLngToContainerPoint([center.lat+0.1,center.lng]);
   const radius=Math.max(1,Math.abs(q.y-p.y)*currentColorRadius/11120);
   const samples=[...field,...extra].map(sample=>({...sample,...map.latLngToContainerPoint([sample.lat,sample.lon])}));
   local=PMLWeatherField.localMarineColor(samples,radius,(x,y,sx,sy)=>waterPixels(x,y,sx,sy));
  }
  let extended=0,missing=0;
  for(let i=0;i<velocityGrid.length;i++){
   const x=i%w*step,y=Math.floor(i/w)*step;
   let sample=velocityGrid[i];
   if(current&&!sample&&isSeaPixel(x,y)){
    sample=local(x,y);
    if(!sample){
     missing++;
     if(map.getZoom()>=8&&!extra.length){
      const ll=map.containerPointToLatLng([x,y]);
      const bin=Math.floor(ll.lat/currentCoastStep)+','+Math.floor(ll.lng/currentCoastStep);
      const distance=(x-size.x/2)**2+(y-size.y/2)**2;
      if(!holes.has(bin)||distance<holes.get(bin).distance)holes.set(bin,{lat:ll.lat,lon:ll.lng,distance,step:currentCoastStep});
     }
    }else extended++;
   }
   if(!sample)continue;
   if(sample.coastalEstimate)extended++;
   const {lo,hi,t}=ramp(sample.magnitude);
   for(let c=0;c<3;c++)pixels.data[i*4+c]=Math.round(rgb[lo][c]*(1-t)+rgb[hi][c]*t);
   pixels.data[i*4+3]=155;
  }
  bctx.putImageData(pixels,0,0);colorContext.clearRect(0,0,size.x,size.y);
  colorContext.save();
  // Compose the data first, then tint only the transparent gaps underneath it.
  colorContext.drawImage(background,current?-step/2:0,current?-step/2:0,background.width*step,background.height*step);
  if(current){
   colorContext.globalCompositeOperation='destination-over';
   colorContext.fillStyle='rgba(100,116,139,.24)';
   colorContext.fillRect(0,0,size.x,size.y);
   const label=dock.querySelector('[data-weather-no-data]');if(label)label.hidden=!missing; if(label)label.style.display=missing?'':'none';
  }
  colorContext.globalCompositeOperation='destination-in';
  colorContext.drawImage(seaMask,0,0,size.x,size.y);colorContext.restore();
  weatherMetrics.coastalDisplayCells=extended;weatherMetrics.uncoveredSeaCells=missing;
  canvas.dataset.weatherMetrics=JSON.stringify(weatherMetrics);
  return [...holes.values()].sort((a,b)=>a.distance-b.distance).slice(0,48);
 }
  function draw(dt=1, particleLimit=Infinity){const size=renderedSize||resize();ctx.clearRect(0,0,size.x,size.y);if(!field.length){colorContext.clearRect(0,0,size.x,size.y);return;}if(!bgReady)prepare();ctx.lineCap='round';
   if(!particles.length)for(let i=0;i<Math.min(size.x<700?650:1500,Math.max(180,Math.round(size.x*size.y/350)));i++)particles.push({x:Math.random()*size.x,y:Math.random()*size.y,age:Math.random()*140,life:140+Math.random()*80,trail:[]});
   const max=stops[renderedWeatherKind||layer].at(-1);
   const trails=Array.from({length:8},()=>[]);
   if(!motionPaused&&!reducedMotion)for(let i=0;i<Math.min(particleLimit,particles.length);i++){const p=particles[i];const v=velocityAt(p.x,p.y);if(!v||v.directionAvailable===false){p.age=p.life+1;p.trail=[];p.x=Math.random()*size.x;p.y=Math.random()*size.y;continue;}const speed=(.55+Math.min(1,v.magnitude/max)*2.2)*dt;const mid=velocityAt(p.x+v.dx*speed*.5,p.y+v.dy*speed*.5)||v;
    p.trail.push([p.x,p.y]);if(p.trail.length>28)p.trail.shift();const nx=p.x+mid.dx*speed,ny=p.y+mid.dy*speed;if(!waterPixels(p.x,p.y,nx,ny)){p.trail=[];p.age=p.life+1;continue;}p.x=nx;p.y=ny;p.age+=dt;
    const alpha=Math.max(0,Math.min(1,p.age/18,(p.life-p.age)/25));
    const bucket=Math.round(alpha*7);
    if(bucket&&p.trail.length>1)trails[bucket].push(p.trail);
    if(p.age>p.life||p.x<0||p.y<0||p.x>size.x||p.y>size.y||!isSeaPixel(p.x,p.y)){p.x=Math.random()*size.x;p.y=Math.random()*size.y;p.age=0;p.trail=[];}
   }
   ctx.lineWidth=size.x<700?.85:1;
   trails.forEach((group,i)=>{
    if(!group.length)return;
    ctx.strokeStyle='rgba(255,255,239,'+(i*.78/7)+')';
    ctx.beginPath();
    for(const trail of group){
     ctx.moveTo(trail[0][0],trail[0][1]);
     for(let j=1;j<trail.length;j++)ctx.lineTo(trail[j][0],trail[j][1]);
    }
    ctx.stroke();
   });
   if (motionPaused || reducedMotion) {
    ctx.strokeStyle = 'rgba(18,48,66,.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let y = 34; y < size.y - 16; y += 68) {
     for (let x = 30; x < size.x - 16; x += 60) {
      const v = velocityAt(x,y);
      if (!v || !isSeaPixel(x,y) || Math.hypot(v.dx,v.dy) < .001) continue;
      const angle = Math.atan2(v.dy,v.dx);
      const tipX = x + 8 * Math.cos(angle), tipY = y + 8 * Math.sin(angle);
      ctx.moveTo(x - 8 * Math.cos(angle),y - 8 * Math.sin(angle));
      ctx.lineTo(tipX,tipY);
      for (const wing of [-.65,.65]) {
       ctx.moveTo(tipX,tipY);
       ctx.lineTo(tipX - 6 * Math.cos(angle + wing),tipY - 6 * Math.sin(angle + wing));
      }
     }
    }
    ctx.stroke();
   }
   ctx.save();ctx.globalCompositeOperation='destination-in';ctx.drawImage(seaMask,0,0,size.x,size.y);ctx.restore();
  }
  function animate(){
   cancelAnimationFrame(frame);
   if(layer==='off'||!field.length||document.hidden||reducedMotion||motionPaused)return;
   lastFrame=0;
   let count=0,slow=0,since=performance.now();
   const tick=t=>{
    frame=requestAnimationFrame(tick);
    if(!lastFrame)lastFrame=t-16.7;
    const elapsed=t-lastFrame;
    if(moving&&elapsed<31)return;
    const start=performance.now();
    draw(Math.min(2,elapsed/33),moving?240:Infinity);
    lastFrame=t;
    const cost=performance.now()-start;
    slow=cost>15?slow+1:Math.max(0,slow-1);
    if(slow>20&&particles.length>180){
     particles.length=Math.max(180,Math.floor(particles.length*.8));
     slow=0;
    }
    if(++count>=30){
     weatherMetrics.fps=Math.round(count*1000/(t-since));
     weatherMetrics.particles=moving?Math.min(240,particles.length):particles.length;
     weatherMetrics.frameMs=Math.round(cost*10)/10;
     canvas.dataset.weatherMetrics=JSON.stringify(weatherMetrics);
     count=0;
     since=t;
    }
   };
   frame=requestAnimationFrame(tick);
  }
  function choose(next){dateLabel.hidden=next==='off'||provider!=='pml';clearTimeout(timer);clearTimeout(moveTimer);const keepView=provider==='pml'&&next!=='off'&&bgReady&&field.length>0;if(provider==='pml'&&next!==layer){pmlLayer='';pmlProduct=null;}if(provider==='ecmwf'&&next==='wind'&&layer==='off')ecmwfRun=null;if(next!==layer){marineRequested=null;slider.min=-56;slider.max=provider==='copernicus'?36:56;slider.value=0;}holdingView=keepView;if(!keepView)renderedSize=null;layer=next;choosePalette();panel.querySelectorAll('[data-weather]').forEach(b=>b.classList.toggle('active',b.dataset.weather===next));button.classList.toggle('primary',next!=='off');if(next==='off'){cancelAnimationFrame(frame);clearInterval(playTimer);playing=false;play.textContent='▶';}load(keepView);}
  button.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden&&layer==='off'&&panel.querySelector('[data-provider]').value!=='bmkg')choose(provider==='copernicus'?'current':'wind');};panel.querySelector('[data-weather-close]').onclick=()=>panel.hidden=true;panel.querySelectorAll('[data-weather]').forEach(b=>b.onclick=()=>{
   const source=panel.querySelector('[data-provider]');
   if(source.value==='bmkg'){
    source.value=provider;
    map.pmlBmkg.close();
   }
   choose(b.dataset.weather);
  });
  slider.oninput=()=>{marineRequested=null;if(provider==='copernicus'){const r=marineRanges.get(layer);marineRequested=layer==='wind'&&r?new Date(Math.max(r.start,r.end-(48-Number(slider.value))*3600000)):selectedDate();}playing=false;clearInterval(playTimer);play.textContent='▶';updateTime();clearTimeout(timer);timer=setTimeout(()=>load(true),400);};play.onclick=()=>{playing=!playing;play.textContent=playing?'❚❚':'▶';clearInterval(playTimer);if(playing)playTimer=setInterval(()=>{if(document.hidden||weatherLoading)return;if(provider==='copernicus'&&marineRanges.has(layer)){const r=marineRanges.get(layer),next=Date.parse(marineTime)+r.step;marineRequested=new Date(next>r.end?Math.max(r.start,r.end-48*3600000):next);load(true);return;}let n=Number(slider.value)+1;if(n>Number(slider.max))n=Number(slider.min);slider.value=n;load(true);},4000);};
  panel.querySelector('[data-provider]').onchange=e=>{
   if(e.target.value==='bmkg'){
    e.target.dataset.previous=provider;
    choose('off');
    map.pmlBmkg.open();
    return;
   }
   map.pmlBmkg?.close();
   provider=e.target.value;
   ecmwfRun=null;
   for(const kind of ['current','wave'])panel.querySelector('[data-weather="'+kind+'"]').disabled=provider==='ecmwf';
   if(provider==='ecmwf')layer='wind';
clearInterval(playTimer);playing=false;play.textContent='▶';panel.querySelector('[data-weather="wind"]').disabled=false;if(provider==='copernicus'&&layer==='off')layer='current';marineRequested=null;marineControls.hidden=provider!=='copernicus';slider.min=-56;slider.max=provider==='copernicus'?36:56;slider.value=0;panel.querySelector('.weather-note').textContent=provider==='copernicus'?'Copernicus Marine · cakupan waktu dicek dari metadata sumber. Arus permukaan; bukan arus pasut pelabuhan.':'Open-Meteo · rentang −14 sampai +14 hari bergantung ketersediaan model; bukan acuan navigasi.';choose(layer);};
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);requestController?.abort();}else if(layer!=='off'&&!field.length)load();else animate();});
  map.on('zoomanim',e=>{if(field.length)syncSurface(e);});
  map.on('move zoom viewreset resize',()=>{if(field.length&&!map._animatingZoom)syncSurface();});
  let moveTimer;
  map.on('mousemove',showAt);
  map.getContainer().addEventListener('mouseleave',()=>{if(pinnedPoint)return;clearTimeout(hoverTimer);hoverController?.abort();tip.hidden=true;});
  map.on('movestart zoomstart',()=>{
   moving=true;holdingView=field.length>0;++serial;
   requestController?.abort();hoverController?.abort();pinnedPoint=false;
   clearTimeout(hoverTimer);clearTimeout(moveTimer);tip.hidden=true;
  });
  map.on('click',e=>{if(provider==='pml'||provider==='copernicus'||provider==='ecmwf')showMarineAt(e);else inspectCurrent(e);});
  map.on('moveend zoomend resize',()=>{
   moving=false;syncSurface();
   if(layer==='off')return;
   if(field.length)holdingView=true;
   clearTimeout(moveTimer);moveTimer=setTimeout(()=>load(true),250);
  });
  updateTime();
 }
 ready();
})();
