/* Open nautical preview. Depths are model estimates, never official soundings. */
const setupRasterBase=setupBathymetry;
function parseNauticalGrid(text){
 const lines=text.trim().split(/\r?\n/),h={};let start=0;
 for(;start<lines.length;start++){const m=lines[start].trim().match(/^(ncols|nrows|xllcorner|yllcorner|cellsize|nodata_value)\s+(.+)$/i);if(!m)break;h[m[1].toLowerCase()]=Number(m[2]);}
 if(!Number.isInteger(h.ncols)||!Number.isInteger(h.nrows)||h.ncols<1||h.nrows<1||h.ncols*h.nrows>1500000||!h.cellsize)throw Error('Grid kedalaman tidak valid');
 const values=new Float32Array(h.ncols*h.nrows);let offset=0;
 for(let row=start;row<lines.length;row++){for(const value of lines[row].trim().split(/\s+/)){if(!value)continue;if(offset>=values.length)throw Error('Grid berlebih');values[offset++]=Number(value);}}
 if(offset!==values.length)throw Error('Grid kedalaman tidak lengkap');
 return {...h,values};
}
function nauticalSample(grid,lat,lon){
 if(!grid)return null;
 const col=Math.floor((lon-grid.xllcorner)/grid.cellsize),row=grid.nrows-1-Math.floor((lat-grid.yllcorner)/grid.cellsize);
 if(col<0||row<0||col>=grid.ncols||row>=grid.nrows)return null;
 const v=grid.values[row*grid.ncols+col];return Number.isFinite(v)&&v!==grid.nodata_value&&Math.abs(v)<12000?v:null;
}
function nauticalSmoothSample(g,lat,lon){
 if(!g)return null;const x=(lon-g.xllcorner)/g.cellsize-.5,y=g.nrows-.5-(lat-g.yllcorner)/g.cellsize,c=Math.floor(x),r=Math.floor(y);
 if(c<0||r<0||c+1>=g.ncols||r+1>=g.nrows)return nauticalSample(g,lat,lon);
 const v=[g.values[r*g.ncols+c],g.values[r*g.ncols+c+1],g.values[(r+1)*g.ncols+c],g.values[(r+1)*g.ncols+c+1]];
 if(v.some(n=>!Number.isFinite(n)||n===g.nodata_value||Math.abs(n)>=12000))return null;
 const a=x-c,b=y-r;return (v[0]*(1-a)+v[1]*a)*(1-b)+(v[2]*(1-a)+v[3]*a)*b;
}
setupBathymetry=function(){
 // No relief WMS is mounted: zooming must never reveal the old bathymetry.
 const selector=document.getElementById('maplayer'),status=document.getElementById('mapstatus');
 selector.replaceChildren(new Option('Chart nautik','nautical',true,true),new Option('Peta ringan · nama & objek OSM','osm'),new Option('Satelit Indonesia · BIG 2025','satellite'));
 selector.hidden=false;document.getElementById('depthlegend').hidden=true;
 const satellite=L.tileLayer.wms('https://ows.piksel.big.go.id/wms',{
  layers:'s2_geomad_annual_spectral',styles:'rgb',time:'2025-01-01',format:'image/png',transparent:true,version:'1.3.0',tileSize:256,maxNativeZoom:14,maxZoom:19,updateWhenIdle:true,keepBuffer:1,
  attribution:'<a href="https://piksel.big.go.id/">Piksel · BIG</a> · Sentinel-2 GeoMAD 2025 · contains modified Copernicus Sentinel data 2025 · 10 m'
 });
 let satelliteFailed=false;
 satellite.on('tileerror',()=>{satelliteFailed=true;if(selector.value==='satellite')status.textContent='Sebagian citra BIG 2025 belum termuat · coba zoom keluar';});
 satellite.on('loading',()=>{satelliteFailed=false;});
 satellite.on('load',()=>{if(selector.value==='satellite'&&!satelliteFailed)status.textContent='Satelit BIG · komposit 2025 · 10 m';});
 document.getElementById('depthtool').onclick=()=>{depthMode=!depthMode;adding=false;document.getElementById('depthtool').classList.toggle('primary',depthMode);toast(depthMode?'Klik peta untuk estimasi kedalaman GEBCO.':'Mode kedalaman dinonaktifkan');};
 const base=L.layerGroup().addTo(map),coast=createChartCoast(map);coast.addTo(base);
 const fallbackPane=map.createPane('landFallback');fallbackPane.style.zIndex=220;fallbackPane.style.pointerEvents='none';
 fetch('land.json').then(r=>r.json()).then(data=>L.geoJSON(data,{pane:'landFallback',style:{color:'#a8a58e',weight:.6,fillColor:'#eee4bd',fillOpacity:1},interactive:false}).addTo(base)).catch(()=>{status.textContent='Garis pantai belum termuat';});
 const marks=L.layerGroup(),labels=L.layerGroup();let seamarkData=[],geographicLabels=[],occupied=[];
 const seamarkPane=map.createPane('seamarkPoints');seamarkPane.style.zIndex=450;
 const labelPane=map.createPane('chartLabels');labelPane.style.zIndex=410;labelPane.style.pointerEvents='none';
 const portLabels=[{name:'Kumai',lat:-2.74,lon:111.72,zoom:4,kind:'place',rank:900000},{name:'Kuala Kapuas',lat:-3.001329,lon:114.391577,zoom:4,kind:'place',rank:900000}];
 fetch('chart-labels.json').then(r=>r.json()).then(data=>{geographicLabels=[...portLabels,...data.map(p=>p.name==='Bandjarmasin'?{...p,name:'Banjarmasin'}:p)];renderMarks();}).catch(()=>{geographicLabels=portLabels;renderMarks();});
 const placeCache=new Map();let placeSerial=0;
 async function loadPlaces(){const z=map.getZoom(),b=map.getBounds();if(z<8||b.getNorth()-b.getSouth()>2||b.getEast()-b.getWest()>2)return;const box=[Math.floor(b.getSouth()*2)/2,Math.floor(b.getWest()*2)/2,Math.ceil(b.getNorth()*2)/2,Math.ceil(b.getEast()*2)/2],key=box.join(',');if(placeCache.has(key)){mergePlaces(placeCache.get(key));return;}const id=++placeSerial;try{const query='[out:json][timeout:12];node["place"~"^(city|town|village|hamlet)$"]["name"]('+box.join(',')+');out center 180;';const response=await fetch('https://overpass.kumi.systems/api/interpreter',{method:'POST',body:new URLSearchParams({data:query})});if(!response.ok)return;const data=await response.json();if(id!==placeSerial)return;const places=(data.elements||[]).filter(p=>p.tags?.name&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)).slice(0,180).map(p=>({name:String(p.tags['name:id']||p.tags.name).slice(0,70),lat:p.lat,lon:p.lon,zoom:p.tags.place==='city'?7:p.tags.place==='town'?8:p.tags.place==='village'?9:11,kind:'place',rank:p.tags.place==='city'?50000:p.tags.place==='town'?25000:10000}));placeCache.set(key,places);if(placeCache.size>24)placeCache.delete(placeCache.keys().next().value);mergePlaces(places);}catch{}}
 function mergePlaces(places){const known=new Set(geographicLabels.map(p=>p.name.toLowerCase()));for(const p of places)if(!known.has(p.name.toLowerCase())){geographicLabels.push(p);known.add(p.name.toLowerCase());}renderMarks();}
 function reserveLabel(x,y,w,h){
  const size=map.getSize();if(x<8||y<8||x+w>size.x-8||y+h>size.y-8||occupied.some(r=>x<r.x+r.w+5&&x+w+5>r.x&&y<r.y+r.h+4&&y+h+4>r.y))return false;
  occupied.push({x,y,w,h});return true;
 }
 function addLabel(ll,text,kind){
  if(!flags.names||!text)return;const p=map.latLngToContainerPoint(ll),w=Math.min(220,text.length*(kind==='sea'?7:6.1)),h=kind==='sea'?24:17;
  const offset=kind==='aid'?22:12;if(!reserveLabel(p.x+offset,p.y-8,w,h))return;
  L.marker(ll,{pane:'chartLabels',interactive:false,keyboard:false,icon:L.divIcon({className:'chart-name '+kind,html:esc(text),iconSize:[w,h],iconAnchor:[-offset,8]})}).addTo(labels);
 }
 function renderMarks(){
  marks.clearLayers();labels.clearLayers();occupied=[];if(!active)return;
  const size=map.getSize(),z=map.getZoom();
  // Reserve actual UI rectangles and route markers before laying out names.
  document.querySelectorAll('.maptag,.maptools,.maplegend,.nautical-options,.chart-compass').forEach(el=>{if(el.hidden)return;const a=el.getBoundingClientRect(),b=document.getElementById('map').getBoundingClientRect();occupied.push({x:a.left-b.left,y:a.top-b.top,w:a.width,h:a.height});});
  (typeof points!=='undefined'?points:[]).filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).forEach(p=>{const a=map.latLngToContainerPoint([p.lat,p.lon]);occupied.push({x:a.x-20,y:a.y-20,w:40,h:40});});
  const named=geographicLabels.filter(p=>p.zoom<=z&&map.getBounds().contains([p.lat,p.lon])).sort((a,b)=>a.kind==='sea'&&b.kind!=='sea'?-1:b.rank-a.rank);
  for(const p of named.slice(0,120))addLabel([p.lat,p.lon],p.name,p.kind);
  const visible=seamarkData.filter(p=>map.getBounds().pad(.05).contains([p.lat,p.lon]));
  const priority=p=>{const t=p.tags['seamark:type']||'';return t==='light_major'?0:/buoy|beacon/.test(t)?1:/rock|wreck|obstruction/.test(t)?2:/harbour|anchorage|pilot/.test(t)?3:4;};
  const symbolPositions=[],symbolSize=z<7?20:z<9?24:z<12?29:32,separation=z<7?43:z<9?29:z<11?8:3;let displayed=0;
  for(const p of (flags.marks?[...visible].sort((a,b)=>priority(a)-priority(b)):[]).slice(0,600)){
   if(p.layer==='sea_area'){addLabel([p.lat,p.lon],p.tags.name,'sea');continue;}
   const pos=map.latLngToContainerPoint([p.lat,p.lon]);
   if(symbolPositions.some(q=>Math.abs(q.x-pos.x)<separation&&Math.abs(q.y-pos.y)<separation))continue;
   if(z<9&&occupied.some(r=>pos.x>r.x-8&&pos.x<r.x+r.w+8&&pos.y>r.y-8&&pos.y<r.y+r.h+8))continue;
   symbolPositions.push(pos);displayed++;
   const type=p.tags['seamark:type']||(p.tags.man_made==='lighthouse'?'light_major':'unknown');
   const svg=chartSymbol(p.tags),lightInfo=chartLightDescription(p.tags);if(!svg)continue;
   const name=p.tags['seamark:name']||p.tags.name||type.replaceAll('_',' ');
   const marker=L.marker([p.lat,p.lon],{pane:'seamarkPoints',icon:L.divIcon({className:'seamark-symbol',html:svg,iconSize:[symbolSize,symbolSize],iconAnchor:[symbolSize/2,symbolSize*.84]}),title:name,keyboard:true});
   const pxy=map.latLngToContainerPoint([p.lat,p.lon]);occupied.push({x:pxy.x-14,y:pxy.y-27,w:28,h:30});
   marker.bindPopup('<div class="chart-popup"><small>OBJEK PETA · OSM</small><h4>'+esc(name)+'</h4><p>'+esc(type.replaceAll('_',' '))+'</p>'+(lightInfo?'<b>'+esc(lightInfo)+'</b>':'')+'<p>'+ddm(p.lat,true)+'<br>'+ddm(p.lon,false)+'</p><button type="button" data-chart-zoom>Perbesar area ↗</button><p><small>Open Waters / OpenStreetMap<br>Data komunitas; kelengkapan tidak dijamin.</small></p></div>');
   marker.on('popupopen',e=>{const button=e.popup.getElement().querySelector('[data-chart-zoom]');button.onclick=event=>{L.DomEvent.stop(event);map.setView([p.lat,p.lon],Math.max(13,map.getZoom()+1));map.closePopup();};});
   marker.addTo(marks);
   if(z>=9&&(p.tags.name||p.tags['seamark:name']))addLabel([p.lat,p.lon],name+(lightInfo?' · '+lightInfo:''),'aid');
  }
  if(flags.names)labels.addTo(map);
  draw();
  symbolStatus.textContent=visible.length?'Simbol: '+displayed+' ditampilkan / '+visible.length+' tersedia · zoom mendekat untuk detail.':'Belum ada simbol pada area ini di snapshot OSM.';
 }
 let symbolRequest=0;
 async function loadMarks(){
  if(!active)return;const id=++symbolRequest,b=map.getBounds(),z=Math.min(12,Math.max(3,Math.floor(map.getZoom()))),n=2**z;
  const tileX=lon=>Math.floor((lon+180)/360*n),tileY=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n),jobs=[];
  for(let x=Math.max(0,tileX(b.getWest()));x<=Math.min(n-1,tileX(b.getEast()));x++)for(let y=Math.max(0,tileY(b.getNorth()));y<=Math.min(n-1,tileY(b.getSouth()));y++)jobs.push([x,y]);
  if(jobs.length>36){symbolStatus.textContent='Zoom lebih dekat untuk memuat simbol.';return;}
  symbolStatus.textContent='Memuat buoy / beacon…';let cursor=0,failed=0;const result=[];
  async function worker(){while(cursor<jobs.length&&id===symbolRequest){const [x,y]=jobs[cursor++];try{result.push(...(await loadChartTile(z,x,y)).points);}catch{failed++;}}}
  await Promise.all([worker(),worker(),worker()]);if(id!==symbolRequest||!active)return;
  const unique=new Map();result.forEach(p=>unique.set(p.id||p.lat+','+p.lon,p));seamarkData=[...unique.values()];renderMarks();
  if(failed)symbolStatus.textContent+=' · '+failed+' tile gagal; geser untuk mencoba lagi.';
  else if(!seamarkData.length)symbolStatus.textContent=map.getZoom()<9?'Zoom ke pelabuhan (level 9+) untuk melihat buoy / beacon yang tersedia.':'Belum ada buoy / beacon pada area ini di sumber OSM.';
 }
 const depthPane=map.createPane('depthPreview');depthPane.style.zIndex=230;depthPane.style.pointerEvents='none';
 const canvas=document.createElement('canvas');canvas.className='nautical-canvas';canvas.setAttribute('aria-label','Warna, kontur, dan angka estimasi kedalaman GMRT');depthPane.append(canvas);
 let active=false,grid=null,controller=null,timer=null,serial=0,cache=[],flags={numbers:true,contours:true,marks:true,names:true};
 const panel=document.createElement('details');panel.className='nautical-options';panel.innerHTML='<summary>☷ Detail chart <span>4 layer</span></summary><label><input type="checkbox" data-layer="numbers" checked> Angka kedalaman ≈ m</label><label><input type="checkbox" data-layer="contours" checked> Kontur kedalaman</label><label><input type="checkbox" data-layer="marks" checked> Buoy, beacon & objek nautis</label><label><input type="checkbox" data-layer="names" checked> Nama tempat & perairan</label><div class="chart-color-key"><i></i><i></i><i></i><i></i><i></i></div><div class="chart-color-values"><span>0</span><span>10</span><span>20</span><span>50</span><span>200+ m</span></div><p>Objek ditampilkan hanya bila tersedia pada sumber OpenSeaMap / OSM.<br>≈ estimasi model GMRT / GEBCO; bukan sounding resmi atau acuan UKC.</p><div class="nautical-data-status" role="status"></div>';
 document.querySelector('.mapwrap').append(panel);L.DomEvent.disableClickPropagation(panel);L.DomEvent.disableScrollPropagation(panel);
 const detail=panel.querySelector('.nautical-data-status');
 const symbolStatus=document.createElement('div');symbolStatus.className='nautical-data-status';panel.append(symbolStatus);
 panel.querySelectorAll('input').forEach(input=>input.onchange=()=>{flags[input.dataset.layer]=input.checked;if(input.dataset.layer==='marks'){if(input.checked&&active){marks.addTo(map);loadMarks();}else map.removeLayer(marks);}if(input.dataset.layer==='names'&&!input.checked)map.removeLayer(labels);renderMarks();});
 const detailButton=document.createElement('button');detailButton.id='harbour-detail';detailButton.type='button';detailButton.textContent='⚓ Detail area';
 const fitButton=document.getElementById('fit');fitButton.parentNode.insertBefore(detailButton,fitButton);
 detailButton.onclick=()=>{const p=typeof points!=='undefined'&&points[selected]||typeof points!=='undefined'&&points.find(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon));if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)){toast('Pilih waypoint dengan koordinat valid.');return;}map.setView([p.lat,p.lon],13,{animate:true});toast('Detail area dibuka · simbol mengikuti data chart terbuka yang tersedia.');};
 const NauticalScale=L.Control.extend({options:{position:'bottomleft'},onAdd(){this._line=L.DomUtil.create('div','chart-scale');return this._line;}}),scale=new NauticalScale().addTo(map);
 function updateScale(){const size=map.getSize(),latlng=map.containerPointToLatLng([size.x/2,size.y/2]),next=map.containerPointToLatLng([size.x/2+100,size.y/2]),nm=map.distance(latlng,next)/1852,power=10**Math.floor(Math.log10(nm)),nice=[1,2,5,10].map(n=>n*power).filter(n=>n<=nm).pop()||power;scale._line.style.width=Math.max(20,100*nice/nm)+'px';scale._line.textContent=nice.toLocaleString('id-ID',{maximumFractionDigits:3})+' NM';}
 map.on('moveend resize',updateScale);updateScale();
 const cursor=document.createElement('div');cursor.className='chart-cursor';cursor.textContent='WGS 84 · kedalaman ≈ meter';document.querySelector('.mapwrap').append(cursor);
 let cursorFrame;map.on('mousemove',e=>{cancelAnimationFrame(cursorFrame);cursorFrame=requestAnimationFrame(()=>{cursor.textContent=ddm(e.latlng.lat,true)+'  ·  '+ddm(e.latlng.lng,false)+'  |  WGS 84';});});
 const compass=document.createElement('div');compass.className='chart-compass';compass.setAttribute('aria-label','Utara di atas');compass.innerHTML='<span>N</span><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3l8 30-8-6-8 6z" fill="#264b68"/><path d="M20 3v24l-8 6z" fill="#fff" stroke="#264b68" stroke-width=".7"/></svg>';document.querySelector('.mapwrap').append(compass);
 const credit='Kedalaman © <a href="https://www.gmrt.org/about/terms_of_use.php">GMRT · CC BY 4.0</a> / GEBCO · Simbol © <a href="https://openwaters.io/charts/seamap/">Open Waters: Seamap · CC BY 4.0</a> / <a href="https://www.openstreetmap.org/copyright">OSM contributors · ODbL</a> · Natural Earth · bukan navigasi';
 function color(d){return d<10?'#93cce2':d<20?'#b5ddec':d<50?'#d2e9f1':d<100?'#e5f1f4':d<200?'#eff6f5':'#f8faf5';}
 function draw(){
  if(!active||selector.value==='satellite')return;
  const size=map.getSize(),ratio=Math.min(window.devicePixelRatio||1,2);
  L.DomUtil.setPosition(depthPane,map.containerPointToLayerPoint([0,0]));
  canvas.width=size.x*ratio;canvas.height=size.y*ratio;canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';
  const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
  if(!grid)return;
  const step=4,cols=Math.ceil(size.x/step)+1,rows=Math.ceil(size.y/step)+1,field=[];
  for(let y=0;y<=rows;y++){field[y]=[];for(let x=0;x<=cols;x++){const ll=map.containerPointToLatLng([x*step,y*step]);field[y][x]=nauticalSmoothSample(grid,ll.lat,ll.lng);}}
  ctx.globalAlpha=1;let wet=0;
  // Geographic coast geometry masks the model; never use grid elevation as a coastline.
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const v=field[y][x];if(v!==null&&v<0){wet++;ctx.fillStyle=color(-v);ctx.fillRect(x*step,y*step,step+1,step+1);}}
  canvas.dataset.waterCells=wet;
  ctx.globalAlpha=1;
  if(flags.contours){
   for(const depth of [10,20,50,100,200,500,1000,2000,5000]){
    ctx.beginPath();
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
     const vals=[field[y][x],field[y][x+1],field[y+1][x+1],field[y+1][x]];if(vals.some(v=>v===null||v>=0))continue;
     const corners=[[x*step,y*step],[(x+1)*step,y*step],[(x+1)*step,(y+1)*step],[x*step,(y+1)*step]],cross=[];
     for(let i=0;i<4;i++){const j=(i+1)%4,a=-vals[i],b=-vals[j];if((a<depth)!==(b<depth)){const t=(depth-a)/(b-a);cross.push([corners[i][0]+t*(corners[j][0]-corners[i][0]),corners[i][1]+t*(corners[j][1]-corners[i][1])]);}}
     for(let i=0;i+1<cross.length;i+=2){ctx.moveTo(...cross[i]);ctx.lineTo(...cross[i+1]);}
    }
    ctx.strokeStyle=depth<=20?'#5696a7':'#91adb1';ctx.lineWidth=depth<=20?.9:.6;ctx.stroke();
   }
  }
  if(flags.numbers){
   ctx.font='italic 12px -apple-system,Segoe UI,Arial,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
   const spacing=size.x<600?88:96,routePoints=typeof points!=='undefined'?points:[];
   const reserved=routePoints.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).map(p=>map.latLngToContainerPoint([p.lat,p.lon]));
   for(let y=160;y<size.y-64;y+=70)for(let x=38+((Math.floor(y/70)%2)*24);x<size.x-30;x+=spacing){
    if(reserved.some(p=>Math.abs(p.x-x)<42&&Math.abs(p.y-y)<30))continue;
    if(occupied.some(r=>x>r.x-20&&x<r.x+r.w+20&&y>r.y-12&&y<r.y+r.h+12))continue;
    const ll=map.containerPointToLatLng([x,y]),v=nauticalSmoothSample(grid,ll.lat,ll.lng);if(v===null||v>=0)continue;
    const d=-v;if(d>0&&d<12000){const label='≈'+(d<20?d.toFixed(1):String(Math.round(d)));ctx.lineWidth=3;ctx.strokeStyle='#ffffffb0';ctx.strokeText(label,x,y);ctx.fillStyle=d<20?'#16495f':'#364f5c';ctx.fillText(label,x,y);}
   }
  }
 }
 async function refresh(){
  if(!active||selector.value==='satellite')return;
  const id=++serial,b=map.getBounds();
  const desiredCell=(b.getEast()-b.getWest())/Math.min(600,map.getSize().x)*2;
  const found=cache.find(g=>g.cellsize<=desiredCell&&b.getWest()>=g.xllcorner&&b.getEast()<g.xllcorner+g.ncols*g.cellsize&&b.getSouth()>=g.yllcorner&&b.getNorth()<g.yllcorner+g.nrows*g.cellsize);
  if(found){grid=found;draw();return;}
  controller?.abort();controller=new AbortController();const requestController=controller;
  const padded=b.pad(.15),north=Math.min(80,padded.getNorth()),south=Math.max(-80,padded.getSouth()),west=Math.max(-180,padded.getWest()),east=Math.min(180,padded.getEast());
  if(east<=west||north<=south)return;
  detail.textContent='Memuat grid kedalaman…';
  const timeout=setTimeout(()=>requestController.abort(),45000);
  try{
   const query=new URLSearchParams({north,south,west,east,format:'esriascii',layer:'topo',resolution:'default'});
   const response=await fetch('https://www.gmrt.org/services/GridServer?'+query,{signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);
   const loaded=parseNauticalGrid(await response.text());if(id!==serial||!active)return;
   grid=loaded;cache.unshift(grid);cache=cache.slice(0,2);draw();
   detail.textContent='Grid model aktif · angka ≈ meter';status.textContent='Chart nautik · OpenSeaMap + GMRT';
  }catch(error){if(id!==serial||!active)return;detail.textContent='Grid belum tersedia. Peta dan simbol tetap tampil; geser peta untuk mencoba lagi.';}
  finally{clearTimeout(timeout);}
 }
 function moved(){if(!active)return;renderMarks();clearTimeout(timer);timer=setTimeout(()=>{refresh();loadMarks();loadPlaces();},700);}
 map.on('moveend resize',moved);map.on('zoomstart',()=>{canvas.style.visibility='hidden';});map.on('zoomend',()=>{canvas.style.visibility='';});
 selector.onchange=event=>{
  if(selector.value==='satellite'&&new Date().getFullYear()-2025>3){selector.value='nautical';toast('Citra 2025 melewati batas usia 3 tahun. Sumber perlu diperbarui.');return;}
  active=true;const isSatellite=selector.value==='satellite',isOsm=selector.value==='osm';++serial;controller?.abort();clearTimeout(timer);canvas.hidden=isSatellite||isOsm;panel.hidden=false;
  panel.querySelectorAll('input[data-layer="numbers"],input[data-layer="contours"]').forEach(input=>input.disabled=isSatellite||isOsm);
  document.querySelector('.maplegend').textContent=isSatellite?'Sentinel-2 GeoMAD 2025 · komposit tahunan · Indonesia · 10 m':isOsm?'Peta ringan · garis pantai Natural Earth · nama & objek OSM · bukan navigasi':'≈ Kedalaman model (m) · simbol OpenSeaMap · bukan ENC / navigasi';
  detail.textContent=isSatellite?'Tanpa API key · komposit citra 2025, bukan foto langsung. Di luar Indonesia tidak tersedia.':isOsm?'Peta ringan aktif · nama tempat dan objek OSM dimuat saat zoom mendekat.':'Memuat grid kedalaman…';
  document.querySelector('.mapwrap').classList.toggle('satellite-mode',isSatellite);
  map.removeLayer(base);map.removeLayer(satellite);
  if(isSatellite){satellite.addTo(map);if(flags.marks)marks.addTo(map);status.textContent='BIG · memuat citra 2025';renderMarks();loadMarks();return;}
  if(isOsm){base.addTo(map);if(flags.marks)marks.addTo(map);status.textContent='Peta ringan · OSM nama & objek';renderMarks();loadMarks();loadPlaces();return;}
  if(!active)return;
  base.addTo(map);if(flags.marks)marks.addTo(map);map.attributionControl.addAttribution(credit);
  status.textContent='Chart nautik · simbol OSM';draw();moved();
 };
 const legend=document.querySelector('.maplegend');legend.textContent='≈ Kedalaman model (m) · simbol OpenSeaMap · bukan ENC / navigasi';
 selector.onchange({target:selector});
};
