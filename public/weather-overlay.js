/* Animated planning overlay using Open-Meteo. Model data; never for navigation. */
(function(){
 function ready(){if(typeof map==='undefined'||!map||!document.querySelector('.mapwrap'))return setTimeout(ready,120);setupWeatherOverlay();}
 function setupWeatherOverlay(){
  const wrap=document.querySelector('.mapwrap'),toolbar=document.querySelector('.maptools');
  const button=document.createElement('button');button.id='weather-toggle';button.type='button';button.textContent='☁ Cuaca';toolbar.insertBefore(button,document.getElementById('harbour-detail'));
  const panel=document.createElement('section');panel.className='weather-panel';panel.hidden=true;panel.innerHTML='<header><strong>Layer cuaca laut</strong><button type="button" data-weather-close aria-label="Tutup">×</button></header><div class="weather-tabs"><button type="button" data-weather="wind">Wind</button><button type="button" data-weather="current">Arus</button><button type="button" data-weather="wave">Wave</button><button type="button" data-weather="off">Off</button></div><div class="weather-time"><button type="button" data-weather-play aria-label="Putar animasi">▶</button><input type="range" min="-56" max="56" value="0" step="1" aria-label="Waktu layer cuaca"><output></output></div><div class="weather-legend"><i></i><span data-weather-value>Pilih Wind, Arus, atau Wave.</span></div><p class="weather-note">−14 hari sampai +14 hari · interval 6 jam.<br>Model Open‑Meteo; bukan data navigasi atau acuan keselamatan.</p><div class="weather-status" role="status"></div>';
  panel.querySelector('.weather-legend').insertAdjacentHTML('afterend','<div class="weather-scale" data-weather-scale aria-label="Legenda intensitas cuaca"></div><p class="weather-hint">Arahkan pointer ke peta untuk melihat estimasi di lokasi tersebut.</p>');
  panel.querySelector('.weather-tabs').insertAdjacentHTML('beforebegin','<label class="weather-source">Sumber data<select aria-label="Sumber cuaca" data-provider><option value="openmeteo">Open-Meteo · animasi</option><option value="copernicus">Copernicus Marine · arus / wave</option></select></label>');wrap.append(panel);L.DomEvent.disableClickPropagation(panel);L.DomEvent.disableScrollPropagation(panel);
  const tip=document.createElement('div');tip.className='weather-hover';tip.hidden=true;tip.setAttribute('role','status');wrap.append(tip);
  const pane=map.createPane('weatherFx');pane.style.zIndex=390;pane.style.pointerEvents='none';
  const canvas=document.createElement('canvas');canvas.className='weather-canvas';pane.append(canvas);
  const ctx=canvas.getContext('2d'),slider=panel.querySelector('input'),output=panel.querySelector('output'),status=panel.querySelector('.weather-status'),value=panel.querySelector('[data-weather-value]'),play=panel.querySelector('[data-weather-play]');
  let provider='openmeteo',requestController=null,playTimer=0,copernicusLayer=null,hoverTimer=0,hoverController=null;const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;let layer='off',field=[],particles=[],frame=0,timer=0,serial=0,playing=false,cache=new Map(),lastFrame=0,projected=[],background=document.createElement('canvas'),bgReady=false,moving=false,holdingView=false,renderedSize=null,renderAnchor=null,renderZoom=null;
  let velocityGrid=[],velocityWidth=0,velocityHeight=0;const velocityStep=16;
  let palette=['#3c528b','#267b80','#339345','#9d963b','#9b4e55','#777d99'];
  const stops={wind:[0,5,10,20,30,45],current:[0,.4,.8,1.2,1.6,2,3.2],wave:[0,.5,1,2,4,6]};
  const dock=document.createElement('div');dock.className='weather-flow-legend';dock.hidden=true;dock.setAttribute('role','img');wrap.append(dock);L.DomEvent.disableClickPropagation(dock);
  function ramp(magnitude){const ticks=stops[layer]||stops.wind;let hi=1;while(hi<ticks.length-1&&magnitude>ticks[hi])hi++;const lo=hi-1,t=Math.max(0,Math.min(1,(magnitude-ticks[lo])/(ticks[hi]-ticks[lo])));return {lo,hi,t};}
  function choosePalette(){palette=layer==='current'?['#3b4984','#318633','#896e30','#873e57','#644380','#46737e','#88898a']:['#3c528b','#267b80','#339345','#9d963b','#9b4e55','#777d99'];}
  function legend(){choosePalette();const unit=layer==='wave'?'m':'kt',ticks=stops[layer]||stops.wind,max=ticks.at(-1),gradient='linear-gradient(0deg,'+palette.map((c,i)=>c+' '+(i/(ticks.length-1)*100)+'%').join(',')+')';panel.querySelector('.weather-legend i').style.background=gradient;panel.querySelector('[data-weather-scale]').replaceChildren();dock.replaceChildren();dock.hidden=layer==='off'||!field.length;
   dock.setAttribute('aria-label',(layer==='wind'?'Angin':layer==='current'?'Arus':'Gelombang')+' dalam '+unit+', warna dari '+ticks[0]+' hingga '+max);
   const caption=document.createElement('div');caption.className='weather-flow-caption';caption.textContent=layer==='wind'?'Angin':layer==='current'?'Arus':'Wave';const bar=document.createElement('div');bar.className='weather-flow-ramp';bar.style.background=gradient;const u=document.createElement('b');u.className='weather-flow-unit';u.textContent=unit;bar.append(u);ticks.forEach((n,i)=>{if(layer==='current'&&n===1.2)return;const tick=document.createElement('span');tick.style.bottom=(i/(ticks.length-1)*100)+'%';tick.textContent=n===max?n+'+':String(n);bar.append(tick);});dock.append(caption,bar);
  }
  let geographicSample=()=>null,pixelSample=()=>null;
  function sampleAt(x,y){const ll=map.containerPointToLatLng([x,y]);return geographicSample(ll.lat,ll.lng);}
  function showAt(e){if(!isSeaPixel(e.containerPoint.x,e.containerPoint.y)){tip.hidden=true;return;}if(provider==='copernicus'&&!field.length){showMarineAt(e);return;}if(layer==='off'||!field.length||moving||holdingView){tip.hidden=true;return;}const p=e.containerPoint,s=sampleAt(p.x,p.y);if(!s)return;const unit=layer==='wave'?'m':'kt',name=layer==='wind'?'Angin':layer==='current'?'Arus':'Gelombang';tip.replaceChildren();const title=document.createElement('strong'),measure=document.createElement('b'),note=document.createElement('small');title.textContent=name+' · '+(provider==='copernicus'?'Copernicus Marine':'Open-Meteo')+' · interpolasi';measure.textContent='≈ '+s.magnitude.toFixed(1)+' '+unit;note.textContent='Arah aliran '+(s.heading===null?'tidak dominan':Math.round(s.heading)+'°')+(s.period!==null?' · periode '+s.period.toFixed(1)+' dtk':'')+' · '+e.latlng.lat.toFixed(3)+'°, '+e.latlng.lng.toFixed(3)+'°';tip.append(title,measure,note);const box=map.getSize();tip.style.left=Math.max(8,Math.min(p.x+17,box.x-210))+'px';tip.style.top=Math.max(8,Math.min(p.y+16,box.y-105))+'px';tip.hidden=false;}
  const weatherEpoch=new Date();weatherEpoch.setMinutes(0,0,0);
  function selectedDate(){const d=new Date(weatherEpoch);d.setMinutes(0,0,0);d.setHours(d.getHours()+Number(slider.value)*6);return d;}
  function stamp(d){return d.toISOString().slice(0,13)+':00';}
  if (typeof PMLBmkg !== 'undefined') {
   map.pmlBmkg = PMLBmkg.setup(map,wrap,panel,selectedDate);
   panel.querySelector('[data-provider]').add(new Option('BMKG · prakiraan maritim','bmkg'));
  }
  function updateTime(){const d=selectedDate(),delta=Number(slider.value)*6/24;output.textContent=d.toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})+' WIB · '+(delta===0?'sekarang':delta>0?'+'+delta.toFixed(delta%1?1:0)+' hari':delta.toFixed(delta%1?1:0)+' hari');}
  function grid(coarse=1){const b=map.getBounds(),step=coarse*2.8125,lat=(b.getNorth()+b.getSouth())/2,lon=(b.getWest()+b.getEast())/2;return PMLWeatherField.lattice({north:Math.min(b.getNorth(),lat+16),south:Math.max(b.getSouth(),lat-16),west:Math.max(b.getWest(),lon-24),east:Math.min(b.getEast(),lon+24)},step);}
  function apiConfig(){if(layer==='wind')return {url:'https://api.open-meteo.com/v1/forecast',variables:'wind_speed_10m,wind_direction_10m',speed:'wind_speed_10m',direction:'wind_direction_10m',unit:'kt',factor:.539957,reverse:true};if(layer==='current')return {url:'https://marine-api.open-meteo.com/v1/marine',variables:'ocean_current_velocity,ocean_current_direction',speed:'ocean_current_velocity',direction:'ocean_current_direction',unit:'kt',factor:.539957,reverse:false};return {url:'https://marine-api.open-meteo.com/v1/marine',variables:'wave_height,wave_direction,wave_period',speed:'wave_height',direction:'wave_direction',period:'wave_period',unit:'m',factor:1,reverse:true};}
  const earthCache=new Map();
  async function load(keepView=false){
   if(!keepView)dock.hidden=true;++serial;requestController?.abort();clearTimeout(hoverTimer);hoverController?.abort();if(!keepView)cancelAnimationFrame(frame);if(copernicusLayer){map.removeLayer(copernicusLayer);copernicusLayer=null;}updateTime();tip.hidden=true;if(layer==='off'){field=[];projected=[];status.textContent='';value.textContent='Layer cuaca nonaktif.';draw();return;}
   const maskSerial=serial;let nextMask;try{nextMask=await prepareSeaMask(maskSerial);}catch{if(!keepView){field=[];projected=[];draw();}status.textContent='Batas darat–laut belum termuat; tampilan terakhir dipertahankan.';return;}if(maskSerial!==serial||!nextMask)return;
   if(provider==='copernicus'){if(!keepView){field=[];projected=[];draw();}await loadMarine(serial,nextMask);return;}if(!keepView){field=[];projected=[];bgReady=false;draw();}const id=serial,g=grid(),cfg=apiConfig(),time=stamp(selectedDate()),key=layer+'|'+time+'|'+g.points.map(p=>p.lat.toFixed(2)+','+p.lon.toFixed(2)).join(';');
   status.textContent='Memuat '+(layer==='current'?'arus':layer)+'…';button.classList.add('primary');
   try{
    const pointKey=p=>layer+'|'+time+'|'+p.lat+','+p.lon;const missing=g.points.filter(p=>!earthCache.has(pointKey(p)));
    if(missing.length){const q=new URLSearchParams({latitude:missing.map(p=>p.lat.toFixed(6)).join(','),longitude:missing.map(p=>p.lon.toFixed(6)).join(','),hourly:cfg.variables,start_hour:time,end_hour:time,timezone:'GMT',cell_selection:'sea'});const controller=new AbortController();requestController=controller;const timeout=setTimeout(()=>controller.abort(),18000);let data;try{const response=await fetch(cfg.url+'?'+q,{signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);data=await response.json();}finally{clearTimeout(timeout);}if(id!==serial)return;const rows=Array.isArray(data)?data:[data];missing.forEach((p,i)=>earthCache.set(pointKey(p),rows[i]));while(earthCache.size>1200)earthCache.delete(earthCache.keys().next().value);}
    const data=g.points.map(p=>earthCache.get(pointKey(p)));
    if(id!==serial)return;const rows=Array.isArray(data)?data:[data];const nextField=g.points.map((p,i)=>{const h=rows[i]?.hourly||{},speed=h[cfg.speed]?.[0],direction=h[cfg.direction]?.[0],period=cfg.period?h[cfg.period]?.[0]:null;if(!Number.isFinite(speed)||!Number.isFinite(direction))return null;const magnitude=speed*cfg.factor,angle=(direction+(cfg.reverse?180:0))*Math.PI/180;return {...p,magnitude,direction,period,dx:Math.sin(angle),dy:-Math.cos(angle)};}).filter(Boolean);
    if(!nextField.length)throw Error(layer==='current'&&Number(slider.value)>40?'Prakiraan arus tersedia sekitar 10 hari ke depan.':'Data model tidak tersedia pada waktu atau area ini.');
    commitView(nextMask);field=nextField;const avg=field.reduce((s,p)=>s+p.magnitude,0)/field.length,max=Math.max(...field.map(p=>p.magnitude));value.textContent=(layer==='wind'?'Wind':layer==='current'?'Arus':'Wave')+' rata-rata '+avg.toFixed(1)+' '+cfg.unit+' · maksimum '+max.toFixed(1)+' '+cfg.unit;
    status.textContent='Open‑Meteo · '+field.length+' titik model · '+(layer==='current'?'resolusi arus ±8 km':'tampilan interpolasi');legend();particles=[];prepare();draw();animate();
   }catch(error){if(id!==serial)return;tip.hidden=true;if(!keepView){field=[];projected=[];draw();}value.textContent=keepView?'Menampilkan data terakhir.':'Data belum tersedia.';status.textContent=error.message||'Layer gagal dimuat.';}
  }
  const marineDatasets={current:'GLOBAL_ANALYSISFORECAST_PHY_001_024/cmems_mod_glo_phy-cur_anfc_0.083deg_PT6H-i_202406/sea_water_velocity',wave:'GLOBAL_ANALYSISFORECAST_WAV_001_027/cmems_mod_glo_wav_anfc_0.083deg_PT3H-i_202411/VHM0'},marineMeta=new Map();let marineTime='';
  async function loadMarine(id,nextMask){
   panel.querySelector('[data-weather-scale]').replaceChildren();panel.querySelector('.weather-legend i').style.background='none';status.textContent='Memeriksa cakupan Copernicus Marine…';value.textContent='Memuat layer '+layer+'…';
   try{let meta=marineMeta.get(layer);if(!meta){requestController=new AbortController();const path=marineDatasets[layer].split('/').slice(0,-1).join('/');let res;try{res=await fetch('https://wmts.marine.copernicus.eu/teroWmts/'+path+'?SERVICE=WMTS&VERSION=1.0.0&REQUEST=GetCapabilities',{signal:requestController.signal});if(!res.ok)throw Error();}catch(err){if(requestController.signal.aborted)throw err;res=await fetch('/api/marine?mode=meta&kind='+layer,{signal:requestController.signal});}if(!res.ok)throw Error('Metadata Copernicus belum tersedia.');meta=new DOMParser().parseFromString(await res.text(),'application/xml');marineMeta.set(layer,meta);}if(id!==serial)return;
    const xmlLayer=[...meta.getElementsByTagNameNS('*','Layer')].find(el=>[...el.children].some(c=>c.localName==='Identifier'&&c.textContent===marineDatasets[layer]));if(!xmlLayer)throw Error('Layer tidak ditemukan di katalog Copernicus.');
    const dimension=[...xmlLayer.getElementsByTagNameNS('*','Dimension')].find(el=>[...el.children].some(c=>c.localName==='Identifier'&&c.textContent==='time'));const range=dimension?.getElementsByTagNameNS('*','Value')[0]?.textContent?.split('/');if(!range||range.length<2)throw Error('Cakupan waktu belum terbaca.');const chosen=selectedDate();chosen.setUTCHours(Math.floor(chosen.getUTCHours()/6)*6,0,0,0);if(chosen<new Date(range[0])||chosen>new Date(range[1]))throw Error('Data tersedia '+new Date(range[0]).toLocaleDateString('id-ID')+' sampai '+new Date(range[1]).toLocaleDateString('id-ID')+'. Pilih waktu dalam cakupan.');marineTime=chosen.toISOString();
    const params=new URLSearchParams({SERVICE:'WMTS',VERSION:'1.0.0',REQUEST:'GetTile',LAYER:marineDatasets[layer],FORMAT:'image/png',TILEMATRIXSET:'EPSG:3857',TIME:marineTime,STYLE:layer==='current'?'vectorStyle:solid,cmap:speed,range:0/2':'cmap:thermal,range:0/6'});const base='https://wmts.marine.copernicus.eu/teroWmts/?'+params;
    const tile=L.tileLayer(base+'&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',{pane:'weatherFx',opacity:.65,maxNativeZoom:9,maxZoom:19,updateWhenIdle:true,keepBuffer:1,attribution:'Copernicus Marine Service'});copernicusLayer=tile;tile.on('tileerror',()=>{if(copernicusLayer===tile)status.textContent='Sebagian tile Copernicus gagal dimuat; coba waktu lain atau Open-Meteo.';});/* Numeric weather is shown only after the sea mask is ready. */value.textContent=layer==='current'?'Arus permukaan · 0–3,89 kt (0–2 m/s)':'Tinggi gelombang signifikan · 0–6 m';status.textContent='Copernicus Marine · '+chosen.toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB · tersedia sampai '+new Date(range[1]).toLocaleDateString('id-ID');panel.querySelector('[data-weather-scale]').replaceChildren();panel.querySelector('.weather-legend i').style.background='none';const img=document.createElement('img');img.alt='Legenda Copernicus '+(layer==='current'?'arus dalam m/s; kalikan 1,94384 untuk kt':'tinggi gelombang dalam meter');img.style.cssText='max-width:100%;max-height:95px';img.src=base.replace('REQUEST=GetTile','REQUEST=GetLegend').replace('FORMAT=image%2Fpng','FORMAT=image%2Fsvg%2Bxml');panel.querySelector('[data-weather-scale]').append(img);await marineParticles(id,nextMask);
   }catch(e){if(id===serial){value.textContent='Layer Copernicus belum tersedia.';status.textContent=e.message;}}
  }
  const marinePointCache=new Map();
  async function marinePoint(p,kind,time,signal,direction=false){
   const name=direction?'VMDR':kind==='current'?'sea_water_velocity':'VHM0',dataset=marineDatasets[kind].split('/').slice(0,-1).join('/'),key=[name,time,p.lat.toFixed(3),p.lon.toFixed(3)].join('|');if(marinePointCache.has(key))return marinePointCache.get(key);
   const z=8,q=map.project([p.lat,p.lon],z),params=new URLSearchParams({SERVICE:'WMTS',REQUEST:'GetFeatureInfo',VERSION:'1.0.0',LAYER:dataset+'/'+name,TILEMATRIXSET:'EPSG:3857',TILEMATRIX:String(z),TILECOL:String(Math.floor(q.x/256)),TILEROW:String(Math.floor(q.y/256)),I:String(Math.floor(q.x%256)),J:String(Math.floor(q.y%256)),INFOFORMAT:'application/json',TIME:time});
   let data;try{const r=await fetch('https://wmts.marine.copernicus.eu/teroWmts/?'+params,{signal});if(!r.ok)throw Error();const body=await r.json();data=body.features?.[0]?.properties||{};}catch(e){if(signal.aborted)throw e;const proxy=new URLSearchParams({kind,lat:p.lat.toFixed(4),lon:p.lon.toFixed(4),time,...(direction?{direction:'1'}:{})});const r=await fetch('/api/marine?'+proxy,{signal});if(!r.ok)throw Error('Lecture Copernicus indisponible');data=await r.json();}
   const result={value:data.value,u:data.component1Value??data.u,v:data.component2Value??data.v};if(typeof result.value==='number'){marinePointCache.set(key,result);if(marinePointCache.size>180)marinePointCache.delete(marinePointCache.keys().next().value);}return result;
  }
  async function marineParticles(id,nextMask){
   const kind=layer,time=marineTime,samples=grid(2).points;
   requestController=new AbortController();const controller=requestController,deadline=setTimeout(()=>controller.abort(),45000);let cursor=0;const results=[];status.textContent='Copernicus Marine · memuat arah partikel…';
   try{await Promise.all(Array.from({length:3},async()=>{while(cursor<samples.length&&!controller.signal.aborted){const p=samples[cursor++];try{const d=await marinePoint(p,kind,time,controller.signal);if(!Number.isFinite(d.value))continue;let dx,dy;if(kind==='current'){if(!Number.isFinite(d.u)||!Number.isFinite(d.v))continue;const norm=Math.hypot(d.u,d.v);dx=norm?d.u/norm:0;dy=norm?-d.v/norm:0;}else{const dir=await marinePoint(p,kind,time,controller.signal,true);if(!Number.isFinite(dir.value))continue;const angle=(dir.value+180)*Math.PI/180;dx=Math.sin(angle);dy=-Math.cos(angle);}results.push({...p,magnitude:d.value*(kind==='current'?1.943844:1),dx,dy});}catch{}}}));
    if(id!==serial||controller.signal.aborted)return;if(results.length<4){status.textContent='Arah Copernicus belum cukup tersedia di area ini; peta statis tetap ditampilkan.';return;}
    commitView(nextMask);field=results;particles=[];bgReady=false;if(copernicusLayer){map.removeLayer(copernicusLayer);copernicusLayer=null;}legend();prepare();draw();animate();const avg=field.reduce((sum,p)=>sum+p.magnitude,0)/field.length;value.textContent=(kind==='current'?'Arus':'Wave')+' rata-rata '+avg.toFixed(2)+(kind==='current'?' kt':' m');status.textContent='Copernicus Marine · '+results.length+' titik model · '+new Date(time).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB · arah diinterpolasi';
   }finally{clearTimeout(deadline);}
  }
  function showMarineAt(e){clearTimeout(hoverTimer);hoverController?.abort();tip.hidden=true;if(layer==='off'||moving||!copernicusLayer)return;const id=serial,kind=layer;hoverTimer=setTimeout(async()=>{hoverController=new AbortController();try{const q=new URLSearchParams({kind,lat:e.latlng.lat.toFixed(4),lon:e.latlng.lng.toFixed(4),time:marineTime});const z=8,p=map.project(e.latlng,z),params=new URLSearchParams({SERVICE:'WMTS',REQUEST:'GetFeatureInfo',VERSION:'1.0.0',LAYER:marineDatasets[kind],TILEMATRIXSET:'EPSG:3857',TILEMATRIX:String(z),TILECOL:String(Math.floor(p.x/256)),TILEROW:String(Math.floor(p.y/256)),I:String(Math.floor(p.x%256)),J:String(Math.floor(p.y%256)),INFOFORMAT:'application/json',TIME:marineTime});let res,d;try{res=await fetch('https://wmts.marine.copernicus.eu/teroWmts/?'+params,{signal:hoverController.signal});if(!res.ok)throw Error();const raw=await res.json();d=raw.features?.[0]?.properties||{};}catch(err){if(hoverController.signal.aborted)throw err;res=await fetch('/api/marine?'+q,{signal:hoverController.signal});d=await res.json();}if(id!==serial||!res.ok||typeof d.value!=='number')return;tip.textContent='Copernicus · '+(kind==='current'?(d.value*1.943844).toFixed(2)+' kt':d.value.toFixed(2)+' m')+' · '+new Date(marineTime).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB';tip.style.left=Math.max(8,Math.min(e.containerPoint.x+12,map.getSize().x-235))+'px';tip.style.top=Math.max(8,Math.min(e.containerPoint.y+12,map.getSize().y-80))+'px';tip.hidden=false;}catch{}},650);}
  let seaMask=document.createElement('canvas'),seaPixels=null,landDataPromise;
  function commitView(nextMask){seaMask=nextMask.canvas;seaPixels=nextMask.pixels;holdingView=false;renderedSize=null;}
  function isSeaPixel(x,y){const ix=Math.floor(x),iy=Math.floor(y);return seaPixels&&ix>=0&&iy>=0&&ix<seaMask.width&&iy<seaMask.height&&seaPixels[(iy*seaMask.width+ix)*4+3]>250;}
  async function prepareSeaMask(id){
   if(!landDataPromise)landDataPromise=fetch('land.json').then(r=>{if(!r.ok)throw Error();return r.json();}).catch(e=>{landDataPromise=null;throw e;});
   const land=await landDataPromise;if(id!==serial)return;const size=map.getSize(),stagedMask=document.createElement('canvas');stagedMask.width=Math.ceil(size.x);stagedMask.height=Math.ceil(size.y);const m=stagedMask.getContext('2d',{willReadFrequently:true});m.fillStyle='white';m.fillRect(0,0,size.x,size.y);m.globalCompositeOperation='destination-out';
   for(const f of land.features){const polygons=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[];for(const rings of polygons){m.beginPath();rings[0].forEach(([lon,lat],i)=>{const q=map.latLngToContainerPoint([lat,lon]);i?m.lineTo(q.x,q.y):m.moveTo(q.x,q.y);});m.closePath();m.fill();}}
   m.globalCompositeOperation='source-over';
   // Reuse the chart's detailed coast tiles where available, without another tile provider.
   if(typeof loadChartTile==='function'){
    const z=Math.min(12,Math.max(2,Math.floor(map.getZoom()))),bounds=map.getPixelBounds(),factor=2**(map.getZoom()-z),minX=Math.floor(bounds.min.x/factor/256),maxX=Math.floor(bounds.max.x/factor/256),minY=Math.floor(bounds.min.y/factor/256),maxY=Math.floor(bounds.max.y/factor/256),jobs=[];
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++)if(jobs.length<30)jobs.push({x,y});
    const loaded=await Promise.all(jobs.map(async p=>{try{return {...p,data:await loadChartTile(z,p.x,p.y)};}catch{return null;}}));if(id!==serial)return;
    for(const tile of loaded.filter(Boolean)){const top=map.latLngToContainerPoint(map.unproject([tile.x*256,tile.y*256],z)),scale=map.getZoomScale(map.getZoom(),z);m.save();m.beginPath();m.rect(top.x,top.y,256*scale,256*scale);m.clip();m.globalCompositeOperation='source-over';m.fillRect(top.x,top.y,256*scale,256*scale);m.globalCompositeOperation='destination-out';for(const f of tile.data.features.filter(f=>f.layer==='land'&&f.type===3)){m.beginPath();for(const ring of f.geometry){ring.forEach(([x,y],i)=>{const px=top.x+x/f.extent*256*scale,py=top.y+y/f.extent*256*scale;i?m.lineTo(px,py):m.moveTo(px,py);});m.closePath();}m.fill('evenodd');}m.restore();}
   }
   return {canvas:stagedMask,pixels:m.getImageData(0,0,stagedMask.width,stagedMask.height).data};
  }
  function resize(){if(holdingView&&renderedSize)return renderedSize;const size=map.getSize(),ratio=Math.min(devicePixelRatio||1,1.5),w=Math.round(size.x*ratio),h=Math.round(size.y*ratio);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';ctx.setTransform(ratio,0,0,ratio,0,0);bgReady=false;}L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));renderAnchor=map.containerPointToLatLng([0,0]);renderZoom=map.getZoom();renderedSize=size;return size;}
  function velocityAt(x,y){return pixelSample(x,y);}
  function prepare(){const size=resize();geographicSample=PMLWeatherField.field(field,layer==='wave');const sampler=geographicSample,origin=map.getPixelBounds().min,z=map.getZoom();pixelSample=(x,y)=>{const ll=map.unproject([origin.x+x,origin.y+y],z);return sampler(ll.lat,ll.lng);};const step=16,w=Math.ceil(size.x/step)+1,h=Math.ceil(size.y/step)+1;background.width=w;background.height=h;velocityWidth=w;velocityHeight=h;velocityGrid=[];const bctx=background.getContext('2d'),pixels=bctx.createImageData(w,h),rgb=palette.map(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)));for(let y=0;y<h;y++)for(let x=0;x<w;x++){const ll=map.containerPointToLatLng([x*step,y*step]),v=geographicSample(ll.lat,ll.lng),i=(y*w+x)*4;velocityGrid[y*w+x]=v;if(!v)continue;const {lo,hi,t}=ramp(v.magnitude);for(let c=0;c<3;c++)pixels.data[i+c]=Math.round(rgb[lo][c]*(1-t)+rgb[hi][c]*t);pixels.data[i+3]=155;}bctx.putImageData(pixels,0,0);bgReady=true;}
  function draw(dt=1){const size=resize();ctx.clearRect(0,0,size.x,size.y);if(!field.length)return;if(!bgReady)prepare();canvas.style.visibility='';ctx.imageSmoothingEnabled=true;ctx.drawImage(background,0,0,background.width*velocityStep,background.height*velocityStep);ctx.lineCap='round';
   if(!particles.length)for(let i=0;i<Math.min(innerWidth<700?260:650,Math.max(100,size.x*size.y/1150));i++)particles.push({x:Math.random()*size.x,y:Math.random()*size.y,age:Math.random()*140,life:140+Math.random()*80,trail:[]});
   for(const p of particles){const v=velocityAt(p.x,p.y);if(!v){p.age=p.life+1;p.trail=[];p.x=Math.random()*size.x;p.y=Math.random()*size.y;continue;}const max=stops[layer].at(-1),speed=(.55+Math.min(1,v.magnitude/max)*2.2)*dt;const mid=velocityAt(p.x+v.dx*speed*.5,p.y+v.dy*speed*.5)||v;
    p.trail.push([p.x,p.y]);if(p.trail.length>26)p.trail.shift();p.x+=mid.dx*speed;p.y+=mid.dy*speed;p.age+=dt;
    const alpha=Math.max(0,Math.min(1,p.age/18,(p.life-p.age)/25))*.78;ctx.strokeStyle='rgba(255,255,239,'+alpha+')';ctx.lineWidth=innerWidth<700?.85:1;ctx.beginPath();p.trail.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.stroke();
    if(p.trail.length>4){ctx.strokeStyle='rgba(255,255,255,'+Math.min(1,alpha+.15)+')';ctx.lineWidth=1.4;ctx.beginPath();const tail=p.trail.at(-4);ctx.moveTo(tail[0],tail[1]);ctx.lineTo(p.x,p.y);ctx.stroke();}
    if(p.age>p.life||p.x<0||p.y<0||p.x>size.x||p.y>size.y||!isSeaPixel(p.x,p.y)){p.x=Math.random()*size.x;p.y=Math.random()*size.y;p.age=0;p.trail=[];}
   }
   if (size.x < 700 || reducedMotion) {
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
  function animate(){cancelAnimationFrame(frame);if(layer==='off'||!field.length||document.hidden||reducedMotion)return;lastFrame=0;const tick=t=>{if(!lastFrame)lastFrame=t-33;const elapsed=t-lastFrame;if(elapsed>=32){draw(Math.min(2,elapsed/33));lastFrame=t;}frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);}
  function choose(next){holdingView=false;renderedSize=null;layer=next;choosePalette();panel.querySelectorAll('[data-weather]').forEach(b=>b.classList.toggle('active',b.dataset.weather===next));button.classList.toggle('primary',next!=='off');if(next==='off'){cancelAnimationFrame(frame);clearInterval(playTimer);playing=false;play.textContent='▶';}load();}
  button.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden&&layer==='off'&&panel.querySelector('[data-provider]').value!=='bmkg')choose(provider==='copernicus'?'current':'wind');};panel.querySelector('[data-weather-close]').onclick=()=>panel.hidden=true;panel.querySelectorAll('[data-weather]').forEach(b=>b.onclick=()=>{
   const source=panel.querySelector('[data-provider]');
   if(source.value==='bmkg'){
    source.value=provider;
    map.pmlBmkg.close();
   }
   choose(b.dataset.weather);
  });
  slider.oninput=()=>{playing=false;clearInterval(playTimer);play.textContent='▶';updateTime();clearTimeout(timer);timer=setTimeout(load,400);};play.onclick=()=>{playing=!playing;play.textContent=playing?'❚❚':'▶';clearInterval(playTimer);if(playing)playTimer=setInterval(()=>{if(document.hidden)return;let n=Number(slider.value)+1;if(n>Number(slider.max))n=Number(slider.min);slider.value=n;load();},4000);};
  panel.querySelector('[data-provider]').onchange=e=>{
   if(e.target.value==='bmkg'){
    e.target.dataset.previous=provider;
    choose('off');
    map.pmlBmkg.open();
    return;
   }
   map.pmlBmkg?.close();
   provider=e.target.value;clearInterval(playTimer);playing=false;play.textContent='▶';panel.querySelector('[data-weather="wind"]').disabled=provider==='copernicus';if(provider==='copernicus'&&(layer==='wind'||layer==='off'))layer='current';slider.max=provider==='copernicus'?36:56;slider.value=Math.min(Number(slider.max),Number(slider.value));panel.querySelector('.weather-note').textContent=provider==='copernicus'?'Copernicus Marine · cakupan waktu dicek dari metadata sumber. Arus permukaan; bukan arus pasut pelabuhan.':'Open-Meteo · rentang −14 sampai +14 hari bergantung ketersediaan model; bukan acuan navigasi.';choose(layer);};
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);requestController?.abort();}else animate();});
  map.on('zoomanim',e=>{if(!field.length||!renderAnchor||renderZoom===null)return;const scale=map.getZoomScale(e.zoom,renderZoom),a=map.project(renderAnchor,e.zoom),c=map.project(e.center,e.zoom),size=map.getSize();L.DomUtil.setTransform(canvas,L.point(a.x-c.x+size.x/2,a.y-c.y+size.y/2),scale);});
  let moveTimer;map.on('mousemove',showAt);map.getContainer().addEventListener('mouseleave',()=>{clearTimeout(hoverTimer);hoverController?.abort();tip.hidden=true;});map.on('movestart zoomstart',()=>{moving=true;holdingView=field.length>0;++serial;requestController?.abort();hoverController?.abort();clearTimeout(hoverTimer);clearTimeout(moveTimer);tip.hidden=true;});map.on('moveend zoomend',()=>{moving=false;});map.on('moveend resize',()=>{if(layer==='off')return;if(field.length)holdingView=true;clearTimeout(moveTimer);moveTimer=setTimeout(()=>load(true),350);});updateTime();
 }
 ready();
})();
