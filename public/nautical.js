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
 selector.replaceChildren(new Option('Chart nautik','nautical',true,true),new Option('Peta Ringan · OpenStreetMap','osm'),new Option('Satelit · Esri World Imagery','satellite'),new Option('Satelit Alur Barito','barito'));
 selector.hidden=false;document.getElementById('depthlegend').hidden=true;
 const osmUrl='https://tile.openstreetmap.org/{z}/{x}/{y}.png';
 const osmBase=L.tileLayer(osmUrl,{
  maxNativeZoom:19,maxZoom:19,updateWhenIdle:true,keepBuffer:1,
  attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">Kontributor OpenStreetMap</a>'
 });
 const chartLand=createChartLandBasemap(map,osmUrl,osmBase.options.attribution);
 const satellite=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
  tileSize:256,maxNativeZoom:19,maxZoom:19,updateWhenIdle:true,keepBuffer:1,
  attribution:'Tiles &copy; <a href="https://www.esri.com/">Esri</a> · Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community'
 });
 const barito=PMLBarito.create(map,text=>{if(selector.value==='barito')status.textContent=text;});
 let satelliteFailed=false;
 satellite.on('tileerror',()=>{satelliteFailed=true;if(selector.value==='satellite')status.textContent='Sebagian tile Esri belum termuat · coba zoom keluar';});
 satellite.on('loading',()=>{satelliteFailed=false;});
 satellite.on('load',()=>{if(selector.value==='satellite'&&!satelliteFailed)status.textContent='Esri World Imagery · citra satelit global';});
 document.getElementById('depthtool').onclick=()=>{depthMode=!depthMode;adding=false;document.getElementById('depthtool').classList.toggle('primary',depthMode);toast(depthMode?'Klik peta untuk estimasi kedalaman GEBCO.':'Mode kedalaman dinonaktifkan');};
 const landFill=()=>selector.value==='barito'?'#f6d17b':'#f2efe9';
 const base=L.layerGroup().addTo(map),coast=createChartCoast(map,()=>flags,landFill);coast.addTo(base);
 const fallbackPane=map.createPane('landFallback');fallbackPane.style.zIndex=220;fallbackPane.style.pointerEvents='none';
 let landFallback;
 fetchPmlGzipJson('land.json.gz').then(data=>{
  landFallback=L.geoJSON(data,{pane:'landFallback',style:{color:'#a8a58e',weight:.6,fillColor:landFill(),fillOpacity:1},interactive:false}).addTo(base);
 }).catch(()=>{status.textContent='Garis pantai belum termuat';});
 const marks=L.layerGroup(),labels=L.layerGroup();let seamarkData=[],geographicLabels=[],occupied=[];
 const visibleMarks = new Map(), visibleLabels = new Map();
 const tileAreas = new WeakMap();
 function retainLayer(layers, wanted, group, key, create) {
  wanted.add(key);
  if (!layers.has(key)) layers.set(key, create().addTo(group));
 }
 function pruneLayers(layers, wanted, group) {
  for (const [key, layer] of layers) if (!wanted.has(key)) {
   group.removeLayer(layer);
   layers.delete(key);
  }
 }
 const seamarkPane=map.createPane('seamarkPoints');seamarkPane.style.zIndex=450;
 const labelPane=map.createPane('chartLabels');labelPane.style.zIndex=410;labelPane.style.pointerEvents='none';
 const portLabels=[{name:'Kumai',lat:-2.74,lon:111.72,zoom:4,kind:'place',rank:900000},{name:'Kuala Kapuas',lat:-3.001329,lon:114.391577,zoom:4,kind:'place',rank:900000}];
 fetch('chart-labels.json').then(r=>r.json()).then(data=>{geographicLabels=[...portLabels,...data.map(p=>p.name==='Bandjarmasin'?{...p,name:'Banjarmasin'}:p)];renderMarks();}).catch(()=>{geographicLabels=portLabels;renderMarks();});
 const buoyMinZoom = 10;
 const placeCache=new Map();let placeSerial=0,buoySnapshot=[],buoySnapshotLoaded=false,buoySnapshotLoading=false,buoySnapshotRetryAfter=0;
 async function loadPlaces(){const z=map.getZoom(),b=map.getBounds();if(z<8||b.getNorth()-b.getSouth()>2||b.getEast()-b.getWest()>2)return;const box=[Math.floor(b.getSouth()*2)/2,Math.floor(b.getWest()*2)/2,Math.ceil(b.getNorth()*2)/2,Math.ceil(b.getEast()*2)/2],key=box.join(',');if(placeCache.has(key)){mergePlaces(placeCache.get(key));return;}const id=++placeSerial;try{const query='[out:json][timeout:12];node["place"~"^(city|town|village|hamlet)$"]["name"]('+box.join(',')+');out center 180;';const response=await fetch('https://overpass.kumi.systems/api/interpreter',{method:'POST',body:new URLSearchParams({data:query})});if(!response.ok)return;const data=await response.json();if(id!==placeSerial)return;const places=(data.elements||[]).filter(p=>p.tags?.name&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)).slice(0,180).map(p=>({name:String(p.tags['name:id']||p.tags.name).slice(0,70),lat:p.lat,lon:p.lon,zoom:p.tags.place==='city'?7:p.tags.place==='town'?8:p.tags.place==='village'?9:11,kind:'place',rank:p.tags.place==='city'?50000:p.tags.place==='town'?25000:10000}));placeCache.set(key,places);if(placeCache.size>24)placeCache.delete(placeCache.keys().next().value);mergePlaces(places);}catch{}}
 function mergePlaces(places){const known=new Set(geographicLabels.map(p=>p.name.toLowerCase()));for(const p of places)if(!known.has(p.name.toLowerCase())){geographicLabels.push(p);known.add(p.name.toLowerCase());}renderMarks();}
 function reserveLabel(x,y,w,h){
  const size=map.getSize();if(x<8||y<8||x+w>size.x-8||y+h>size.y-8||occupied.some(r=>x<r.x+r.w+5&&x+w+5>r.x&&y<r.y+r.h+4&&y+h+4>r.y))return false;
  occupied.push({x,y,w,h});return true;
 }
 function addLabel(ll,text,kind,wanted){
  if(!(kind==='aid'?flags.numbersNames:flags.names)||!text)return;const p=map.latLngToContainerPoint(ll),w=Math.min(220,text.length*(kind==='sea'?7:6.1)),h=kind==='sea'?24:17;
  const offset=kind==='aid'?22:12;if(!reserveLabel(p.x+offset,p.y-8,w,h))return;
  retainLayer(visibleLabels,wanted,labels,JSON.stringify([ll,text,kind]),()=>L.marker(ll,{pane:'chartLabels',interactive:false,keyboard:false,icon:L.divIcon({className:'chart-name '+kind,html:esc(text),iconSize:[w,h],iconAnchor:[-offset,8]})}));
 }
 async function loadBuoySnapshot(){
  if(buoySnapshotLoaded||buoySnapshotLoading||Date.now()<buoySnapshotRetryAfter)return;buoySnapshotLoading=true;
  try{
   const data=await fetchPmlGzipJson('buoy.geojson.gz');if(data?.type!=='FeatureCollection'||!Array.isArray(data.features))throw Error('GeoJSON tidak valid.');
   buoySnapshot=data.features.flatMap(feature=>{
    const props=feature?.properties||{},coordinates=feature?.geometry?.type==='Point'?feature.geometry.coordinates:null;
    if(!Array.isArray(coordinates)||coordinates.length<2)return[];
    const lon=Number(coordinates[0]),lat=Number(coordinates[1]);if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat < -90||lat>90||lon < -180||lon>180)return[];
    const remark=String(props.keterangan||props.remark||'');
    const number=remark.match(/\b(?:no\.?|nomor|number)\s*[:#]?\s*(\d+(?:[./-]\d+)*(?:[a-z]\b)?)/i)?.[1];
    return [{lat,lon,name:String(props.nama||'Buoy'),number:number?'No. '+number.toUpperCase():'',
     sbnpNumber:String(props.nomor??'').trim(),
     color:String(props.warna||'').trim().toLowerCase(),type:String(props.tipe||''),
     source:String(props.sumber||'SBNP BIG / Kementerian Perhubungan'),remark}];
   });
   if(!buoySnapshot.length)throw Error('GeoJSON tidak berisi titik buoy yang valid.');
   buoySnapshotLoaded=true;if(active)renderMarks();
  }catch(error){buoySnapshotRetryAfter=Date.now()+10000;console.warn('buoy snapshot',error);if(active)symbolStatus.textContent='Data buoy gagal dimuat; sistem akan mencoba lagi saat peta digeser.';}
  finally{buoySnapshotLoading=false;}
 }
 function renderMarks(){
  if(!active)return;
  occupied=[];
  const wantedMarks = new Set(), wantedLabels = new Set();
  const z=map.getZoom(),bounds=map.getBounds(),paddedBounds=bounds.pad(.05);
  const mapRect=map.getContainer().getBoundingClientRect();
  // Reserve actual UI rectangles and route markers before laying out names.
  document.querySelectorAll('.maptag,.maptools,.maplegend,.nautical-options,.chart-compass').forEach(el=>{if(el.hidden)return;const a=el.getBoundingClientRect(),b=mapRect;occupied.push({x:a.left-b.left,y:a.top-b.top,w:a.width,h:a.height});});
  (typeof points!=='undefined'?points:[]).filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).forEach(p=>{const a=map.latLngToContainerPoint([p.lat,p.lon]);occupied.push({x:a.x-20,y:a.y-20,w:40,h:40});});
  const named=geographicLabels.filter(p=>p.zoom<=z&&bounds.contains([p.lat,p.lon])).sort((a,b)=>a.kind==='sea'&&b.kind!=='sea'?-1:b.rank-a.rank);
  for(const p of named.slice(0,120))addLabel([p.lat,p.lon],p.name,p.kind,wantedLabels);
  const visible=seamarkData.filter(p=>{
   const group=chartObjectGroup(p.tags['seamark:type']||'');
   return (group!=='marks'||z>=buoyMinZoom)&&paddedBounds.contains([p.lat,p.lon]);
  });
  const snapshotVisible=flags.buoySnapshot&&selector.value==='nautical'&&z>=buoyMinZoom?buoySnapshot.filter(p=>bounds.contains([p.lat,p.lon])):[];
  const priority=p=>{const t=p.tags['seamark:type']||'';return t==='light_major'?0:/buoy|beacon/.test(t)?1:/rock|wreck|obstruction/.test(t)?2:/harbour|anchorage|pilot/.test(t)?3:4;};
  const symbolPositions=[],symbolSize=z<7?20:z<9?24:z<12?29:32,separation=z<7?43:z<9?29:z<11?8:3;let displayed=0;
  for(const p of [...visible].filter(p=>flags[chartObjectGroup(p.tags["seamark:type"]||"")]).sort((a,b)=>priority(a)-priority(b)).slice(0,600)){
   if(p.layer==='sea_area'){addLabel([p.lat,p.lon],p.tags.name,'sea',wantedLabels);continue;}
   const pos=map.latLngToContainerPoint([p.lat,p.lon]);
   if(symbolPositions.some(q=>Math.abs(q.x-pos.x)<separation&&Math.abs(q.y-pos.y)<separation))continue;
   if(z<9&&occupied.some(r=>pos.x>r.x-8&&pos.x<r.x+r.w+8&&pos.y>r.y-8&&pos.y<r.y+r.h+8))continue;
   symbolPositions.push(pos);displayed++;
   const type=p.tags['seamark:type']||(p.tags.man_made==='lighthouse'?'light_major':'unknown');
   const svg=chartSymbol(p.tags),lightInfo=chartLightDescription(p.tags);if(!svg)continue;
   const name=p.tags['seamark:name']||p.tags.name||p.tags['seamark:ref']||p.tags.ref||type.replaceAll('_',' ');
   occupied.push({x:pos.x-14,y:pos.y-27,w:28,h:30});
   const key=JSON.stringify(['osm',p.id,p.lat,p.lon,symbolSize,p.tags]);
   retainLayer(visibleMarks,wantedMarks,marks,key,()=>{
   const marker=L.marker([p.lat,p.lon],{pane:'seamarkPoints',icon:L.divIcon({className:'seamark-symbol',html:svg,iconSize:[symbolSize,symbolSize],iconAnchor:[symbolSize/2,symbolSize*.84]}),title:name,keyboard:true});
   const popupHtml='<div class="chart-popup"><small>OBJEK PETA · OSM</small><h4>'+esc(name)+'</h4><p>'+esc(type.replaceAll('_',' '))+'</p>'+(lightInfo?'<b>'+esc(lightInfo)+'</b>':'')+'<p>Nomor: '+esc(p.tags['seamark:ref']||p.tags.ref||'belum tersedia')+'<br>Lampu: '+esc(lightInfo||'belum tersedia')+'<br>Bentuk: '+esc(p.tags['seamark:'+type+':shape']||p.tags.shape||'belum tersedia')+'<br>Warna: '+esc(p.tags['seamark:'+type+':colour']||p.tags.color||'belum tersedia')+'<br>Topmark: '+esc(p.tags['seamark:topmark:shape']||'belum tersedia')+'<br>Status: belum diverifikasi otoritas</p><p>'+ddm(p.lat,true)+'<br>'+ddm(p.lon,false)+'</p><button type="button" data-chart-zoom>Perbesar area ↗</button><p><small>Open Waters / OpenStreetMap<br>Data komunitas; kelengkapan tidak dijamin.<br>Pembaruan objek: ' + esc(p.tags.timestamp||p.tags['source:date']||'tidak tersedia') + '</small></p></div>';
   marker.on('click',()=>{const popup=L.popup(chartPopupOptions(map)).setLatLng([p.lat,p.lon]).setContent(popupHtml).openOn(map);const button=popup.getElement().querySelector('[data-chart-zoom]');button.onclick=event=>{L.DomEvent.stop(event);map.setView([p.lat,p.lon],Math.max(13,map.getZoom()+1));map.closePopup();};});
   return marker;
   });
   if(flags.numbersNames&&z>=9&&(p.tags.name||p.tags['seamark:name']||p.tags.ref||p.tags['seamark:ref']))addLabel([p.lat,p.lon],name+((p.tags['seamark:ref']||p.tags.ref)&&(p.tags['seamark:ref']||p.tags.ref)!==name?' · '+(p.tags['seamark:ref']||p.tags.ref):'')+(lightInfo?' · '+lightInfo:''),'aid',wantedLabels);
  }
  for(const p of snapshotVisible){
   const palette={merah:'#d73848',hijau:'#158451',kuning:'#e9c734',hitam:'#30343b',putih:'#fff'};
   const fillColor=Object.hasOwn(palette,p.color)?palette[p.color]:'#92a0aa';displayed++;
   const pos=map.latLngToContainerPoint([p.lat,p.lon]),labelWidth=Math.max(26,p.number.length*8+10);
   const showNumber=p.number&&reserveLabel(pos.x+10,pos.y-10,labelWidth,20);
   const radius=z>=11?8:6;
   const key=JSON.stringify(['sbnp',p.lat,p.lon,p.sbnpNumber,p.name,p.number,p.color,p.type,p.source,p.remark,radius,Boolean(showNumber)]);
   retainLayer(visibleMarks,wantedMarks,marks,key,()=>{
   const name=p.name, marker=L.circleMarker([p.lat,p.lon],{pane:'seamarkPoints',radius,color:'#17384c',weight:2,fillColor,fillOpacity:.98,interactive:true});
   marker.bindTooltip(esc(showNumber?p.number:(p.number?p.number+' · '+name:name)),showNumber?
    {permanent:true,direction:'right',offset:[8,0]}:{direction:'top',offset:[0,-5]});
   const popupHtml='<div class="chart-popup"><small>BUOY · SBNP</small><h4>'+esc(name)+'</h4><p>Nomor buoy: '+esc(p.number||'Tidak tercantum')+'<br>Nomor SBNP: '+esc(p.sbnpNumber||'Tidak tercantum')+'<br>Warna: '+esc(p.color||'Tidak tercantum')+(p.type&&p.type!=='-'?'<br>Tipe: '+esc(p.type):'')+'<br>Koordinat: '+ddm(p.lat,true)+' · '+ddm(p.lon,false)+'<br>Sumber: '+esc(p.source)+'</p><p>'+esc(p.remark)+'</p><button type="button" data-buoy-zoom>Perbesar area ↗</button></div>';
   marker.on('click',()=>{const popup=L.popup(chartPopupOptions(map)).setLatLng([p.lat,p.lon]).setContent(popupHtml).openOn(map);const button=popup.getElement()?.querySelector('[data-buoy-zoom]');if(button)button.onclick=event=>{L.DomEvent.stop(event);map.setView([p.lat,p.lon],Math.max(13,map.getZoom()+1));map.closePopup();};});return marker;
   });
  }
  pruneLayers(visibleMarks,wantedMarks,marks);
  pruneLayers(visibleLabels,wantedLabels,labels);
  if(flags.names||flags.numbersNames)labels.addTo(map);
  draw();
  symbolStatus.textContent=z<buoyMinZoom&&(flags.marks||flags.buoySnapshot)?'Buoy dan rambu muncul mulai zoom '+buoyMinZoom+'.':visible.length+snapshotVisible.length?'Simbol: '+displayed+' ditampilkan / '+(visible.length+snapshotVisible.length)+' tersedia · '+snapshotVisible.length+' buoy SBNP di area ini.':'Tidak ada buoy SBNP dalam area peta ini.';
 }
 let symbolRequest=0,symbolController=null;
 async function loadMarks(){
  if(!active)return;symbolController?.abort();symbolController=new AbortController();const signal=symbolController.signal;const id=++symbolRequest,b=map.getBounds(),z=Math.min(12,Math.max(3,Math.floor(map.getZoom()))),n=2**z;
  const tileX=lon=>Math.floor((lon+180)/360*n),tileY=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n),jobs=[];
  for(let x=Math.max(0,tileX(b.getWest()));x<=Math.min(n-1,tileX(b.getEast()));x++)for(let y=Math.max(0,tileY(b.getNorth()));y<=Math.min(n-1,tileY(b.getSouth()));y++)jobs.push([x,y]);
  if(jobs.length>36){symbolStatus.textContent='Zoom lebih dekat untuk memuat simbol.';return;}
  symbolStatus.textContent='Memuat buoy / beacon…';let cursor=0,failed=0;const result=[],areaFeatures=[];
  async function worker(){while(cursor<jobs.length&&id===symbolRequest){const [x,y]=jobs[cursor++];try{const tile=await loadChartTile(z,x,y,signal);result.push(...tile.points);let areas=tileAreas.get(tile);if(!areas){areas=[];for(const f of tile.features){if(f.layer!=='seamark'||f.type===1)continue;const type=chartObjectType(f.tags);if(!/tss|separation|traffic|navigation_line|recommended_track|precautionary|inshore|cable|pipeline|restricted|fairway|dredged|anchorage|platform|pile|mooring|harbour|shoreline_construction/.test(type))continue;areas.push(chartFeatureGeoJSON(f,z,x,y));}tileAreas.set(tile,areas);}areaFeatures.push(...areas);}catch{failed++;}}}
  await Promise.all([worker(),worker(),worker()]);if(id!==symbolRequest||!active)return;
  const unique=new Map();result.forEach(p=>unique.set(p.id||p.lat+','+p.lon,p));seamarkData=[...unique.values()];objects.setTiles(areaFeatures);renderMarks();symbolStatus.textContent+=' · '+areaFeatures.length+' bagian garis/area (terpotong tile).';
  if(failed)symbolStatus.textContent+=' · '+failed+' tile gagal; geser untuk mencoba lagi.';
  else if(!seamarkData.length&&!areaFeatures.length&&!buoySnapshot.some(p=>flags.buoySnapshot&&selector.value==='nautical'&&map.getZoom()>=buoyMinZoom&&map.getBounds().contains([p.lat,p.lon])))symbolStatus.textContent=map.getZoom()<buoyMinZoom?'Buoy dan rambu muncul mulai zoom '+buoyMinZoom+'.':'Belum ada buoy / beacon pada area ini di sumber OSM.';
 }
 const depthPane=map.createPane('depthPreview');depthPane.style.zIndex=230;depthPane.style.pointerEvents='none';
 const canvas=document.createElement('canvas');canvas.className='nautical-canvas';canvas.setAttribute('aria-hidden','true');depthPane.append(canvas);
 let active=false,grid=null,controller=null,timer=null,serial=0,cache=[],flags={chart:true,numbers:true,contours:true,marks:true,buoySnapshot:true,names:true,areas:true,anchorage:true,numbersNames:true,ihdcAlur:false,ihdcLabuh:false,ihdcPipa:false,ihdcKabel:false,route:true};
 try{const saved=JSON.parse(localStorage.getItem('pml-chart-layers-v1')||'{}');for(const k of Object.keys(flags))if(typeof saved[k]==='boolean')flags[k]=saved[k];}catch{}
 flags.route=false;
 const objects=createChartObjects(map,()=>({...flags,active}));
 const vectorDepth=createVectorDepth(map,()=>flags,text=>{detail.textContent=text;});
 const panel=document.createElement('details');panel.className='nautical-options';panel.innerHTML='<summary>☷ Detail chart <span>13 layer</span></summary><label><input type="checkbox" data-layer="chart" checked> Chart · zona kedalaman</label><label><input type="checkbox" data-layer="numbers" checked> Angka kedalaman ≈ m</label><label><input type="checkbox" data-layer="contours" checked> Kontur kedalaman</label><label><input type="checkbox" data-layer="marks" checked> Buoy & rambu OSM</label><label><input type="checkbox" data-layer="buoySnapshot" checked> Buoy · SBNP</label><label><input type="checkbox" data-layer="names" checked> Nama tempat & perairan</label><label><input type="checkbox" data-layer="areas" checked> Alur & area dari OSM</label><label><input type="checkbox" data-layer="anchorage" checked> Anchorage · OSM</label><label><input type="checkbox" data-layer="numbersNames" checked> Nama / nomor rambu</label><label><input type="checkbox" data-layer="ihdcAlur"> Alur resmi · IHDC</label><label><input type="checkbox" data-layer="ihdcLabuh"> Area labuh resmi · IHDC</label><label><input type="checkbox" data-layer="ihdcPipa"> Pipa bawah laut · IHDC</label><label><input type="checkbox" data-layer="ihdcKabel"> Kabel bawah laut · IHDC</label><button type="button" data-chart-weather>Pengaturan cuaca ↗</button><div class="chart-color-key"><i></i><i></i><i></i><i></i><i></i></div><div class="chart-color-values"><span>0</span><span>2</span><span>5</span><span>10</span><span>20+ m</span></div><p>Buoy &amp; rambu OSM dan buoy SBNP tampil mulai zoom '+buoyMinZoom+' pada area peta yang terlihat. ≈ estimasi kedalaman, bukan sounding survei atau acuan UKC. <a href="https://openwaters.io/charts/seascape/" target="_blank" rel="noopener">Sumber kedalaman</a> · <a href="https://openwaters.io/charts/seamap/" target="_blank" rel="noopener">Sumber objek</a></p><div class="nautical-data-status" role="status"></div>';
 document.querySelector('.mapwrap').append(panel);L.DomEvent.disableClickPropagation(panel);L.DomEvent.disableScrollPropagation(panel);

 // Detach the closed details node so iOS cannot retain its fullscreen paint box.
 const chartButton=document.createElement('button');
 chartButton.type='button';chartButton.className='chart-details-button';
 chartButton.textContent='☷ Detail chart · 13 layer';chartButton.setAttribute('aria-expanded','false');
 const collapseChart=()=>{if(panel.isConnected)panel.replaceWith(chartButton);};
 chartButton.onclick=()=>{chartButton.replaceWith(panel);panel.open=true;document.getElementById('fleet-panel')?.setAttribute('hidden','');};
 panel.querySelector('summary').addEventListener('click',event=>{if(panel.open){event.preventDefault();panel.open=false;collapseChart();}});
 panel.addEventListener('toggle',()=>{if(!panel.open)collapseChart();});
 L.DomEvent.disableClickPropagation(chartButton);L.DomEvent.disableScrollPropagation(chartButton);
 collapseChart();
 const detail=panel.querySelector('.nautical-data-status');
 const ihdcStatus=document.createElement('div');ihdcStatus.className='nautical-data-status';panel.append(ihdcStatus);
 const ihdc=createIhdcLayers(map,ihdcStatus);
 const symbolStatus=document.createElement('div');symbolStatus.className='nautical-data-status';panel.append(symbolStatus);
 const ihdcLegend=document.createElement('div');ihdcLegend.className='ihdc-layer-legend';ihdcLegend.innerHTML='<span class="ihdc-alur">Alur</span><span class="ihdc-labuh">Area labuh</span><span class="ihdc-pipa">Pipa</span><span class="ihdc-kabel">Kabel</span>';panel.append(ihdcLegend);const coverage=document.createElement('p');coverage.textContent='Layer IHDC/PUSHIDROSAL ini berasal dari paket publik dan dimuat saat dipilih; paketnya statis, tidak otomatis mengikuti pembaruan IHDC. Periksa dasar penetapan dan publikasi nautika terbaru sebelum dipakai untuk perencanaan. Peta ini bukan pengganti ENC resmi.';panel.append(coverage);const ihdcLink=document.createElement('a');ihdcLink.href='https://ihdc.pushidrosal.id/arcgis/apps/sites/';ihdcLink.target='_blank';ihdcLink.rel='noopener';ihdcLink.textContent='Sumber & pembaruan: Geoportal IHDC ↗';panel.append(ihdcLink);const auditLink=document.createElement('a');auditLink.href='chart-coverage.json';auditLink.target='_blank';auditLink.rel='noopener';auditLink.textContent='Lihat audit cakupan Barito & Gresik ↗';panel.append(auditLink);
 panel.querySelector('[data-chart-weather]').onclick=()=>document.getElementById('weather-toggle')?.click();
 document.querySelector('.mapwrap').classList.toggle('chart-route-hidden',!flags.route);
 const routeToggle=document.createElement('button');
 routeToggle.id='passage-route-toggle';
 routeToggle.type='button';
 routeToggle.setAttribute('role','switch');
 routeToggle.setAttribute('aria-checked','false');
 routeToggle.textContent='Rute Passage Plan · OFF';
 routeToggle.onclick=()=>{
   flags.route=!flags.route;
   routeToggle.setAttribute('aria-checked',String(flags.route));
   routeToggle.textContent='Rute Passage Plan · '+(flags.route?'ON':'OFF');
   document.querySelector('.mapwrap').classList.toggle('chart-route-hidden',!flags.route);
 };
 document.querySelector('.mapwrap').append(routeToggle);
 L.DomEvent.disableClickPropagation(routeToggle);

 panel.querySelectorAll('input').forEach(input=>{input.checked=flags[input.dataset.layer];input.onchange=()=>{flags[input.dataset.layer]=input.checked;try{localStorage.setItem('pml-chart-layers-v1',JSON.stringify(flags));}catch{}if(input.dataset.layer.startsWith('ihdc'))ihdc.setVisible(input.dataset.layer,input.checked).catch(()=>{});if(input.dataset.layer==='buoySnapshot'&&input.checked&&active&&selector.value==='nautical'&&map.getZoom()>=buoyMinZoom)loadBuoySnapshot();vectorDepth.repaint();objects.redraw();document.querySelector('.mapwrap').classList.toggle('chart-route-hidden',!flags.route);if(active){marks.addTo(map);loadMarks();}if(input.dataset.layer==='names'&&!input.checked)map.removeLayer(labels);renderMarks();};});
 panel.querySelectorAll('input[data-layer^="ihdc"]').forEach(input=>{if(input.checked)ihdc.setVisible(input.dataset.layer,true).catch(()=>{});});
 const importButton=document.createElement('button');importButton.type='button';importButton.textContent='Impor objek GeoJSON · browser ini';
 const importFile=document.createElement('input');importFile.type='file';importFile.accept='.geojson,.json';importFile.hidden=true;
 const note=document.createElement('p');note.textContent='GeoJSON: properties.type, source, source_date (YYYY-MM-DD), permission, verification (verified/unverified), datum (WGS84). Impor mengganti layer internal browser ini; tidak mengubah Bank Route atau dibagikan ke user lain.';
 importButton.onclick=()=>importFile.click();importFile.onchange=async()=>{try{const f=importFile.files[0];if(!f)return;if(f.size>3000000)throw Error('Batas file 3 MB.');const count=objects.import(JSON.parse(await f.text()));toast(count+' objek internal dimuat.');}catch(e){toast('Impor ditolak: '+e.message);}finally{importFile.value='';}};
 const clearButton=document.createElement('button');clearButton.type='button';clearButton.textContent='Lepas layer internal';clearButton.onclick=()=>{objects.clear();toast('Layer internal dilepas. File sumber tidak berubah.');};panel.append(note,importButton,importFile,clearButton);
 const detailButton=document.createElement('button');detailButton.id='harbour-detail';detailButton.type='button';detailButton.textContent='⚓ Detail area';
 const fitButton=document.getElementById('fit');fitButton.parentNode.insertBefore(detailButton,fitButton);
 detailButton.onclick=()=>{const p=typeof points!=='undefined'&&points[selected]||typeof points!=='undefined'&&points.find(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon));if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)){toast('Pilih waypoint dengan koordinat valid.');return;}map.setView([p.lat,p.lon],13,{animate:true});toast('Detail area dibuka · simbol mengikuti data chart terbuka yang tersedia.');};
 const NauticalScale=L.Control.extend({options:{position:'bottomleft'},onAdd(){this._line=L.DomUtil.create('div','chart-scale');return this._line;}}),scale=new NauticalScale().addTo(map);
 function updateScale(){const size=map.getSize(),latlng=map.containerPointToLatLng([size.x/2,size.y/2]),next=map.containerPointToLatLng([size.x/2+100,size.y/2]),nm=map.distance(latlng,next)/1852,power=10**Math.floor(Math.log10(nm)),nice=[1,2,5,10].map(n=>n*power).filter(n=>n<=nm).pop()||power;scale._line.style.width=Math.max(20,100*nice/nm)+'px';scale._line.textContent=nice.toLocaleString('id-ID',{maximumFractionDigits:3})+' NM';}
 map.on('moveend resize',updateScale);updateScale();
 const cursor=document.createElement('div');cursor.className='chart-cursor';cursor.textContent='WGS 84 · kedalaman ≈ meter';document.querySelector('.mapwrap').append(cursor);
 let cursorFrame;map.on('mousemove',e=>{cancelAnimationFrame(cursorFrame);cursorFrame=requestAnimationFrame(()=>{cursor.textContent=ddm(e.latlng.lat,true)+'  ·  '+ddm(e.latlng.lng,false)+'  |  WGS 84';});});
 const compass=document.createElement('div');compass.className='chart-compass';compass.setAttribute('aria-label','Utara di atas');compass.innerHTML='<span>N</span><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3l8 30-8-6-8 6z" fill="#264b68"/><path d="M20 3v24l-8 6z" fill="#fff" stroke="#264b68" stroke-width=".7"/></svg>';document.querySelector('.mapwrap').append(compass);
 const credit='Simbol © <a href="https://openwaters.io/charts/seamap/">Open Waters: Seamap · CC BY 4.0</a> / <a href="https://www.openstreetmap.org/copyright">OSM contributors · ODbL</a> · Natural Earth · bukan navigasi';
 function draw(){}
 function refresh(){if(active&&selector.value==='nautical'&&!map.hasLayer(vectorDepth))vectorDepth.addTo(map);}
 function moved(){objects.redraw();if(!active)return;renderMarks();if(selector.value==='nautical'&&flags.buoySnapshot&&map.getZoom()>=buoyMinZoom)loadBuoySnapshot();clearTimeout(timer);timer=setTimeout(()=>{refresh();loadMarks();loadPlaces();},700);}
 map.on('movestart',()=>{++symbolRequest;symbolController?.abort();clearTimeout(timer);});
 map.on('moveend resize',moved);
 map.on('click',e=>{if(mapTool||depthMode||editing||adding||map.pmlInspectsCurrent?.()||selector.value!=='nautical'||!flags.numbers)return;const d=vectorDepth.inspect(e.latlng);if(d&&d.value>0)L.popup().setLatLng(e.latlng).setContent('<div class="chart-popup"><small>KEDALAMAN MODEL</small><h4>≈ '+d.value.toFixed(1)+' m</h4><p>Seascape · mosaik BATNAS / GEBCO<br>Bukan sounding survei / chart datum.<br>Tanggal survei objek tidak tersedia.</p>'+coordinatePopupDetails(e.latlng)+'<a target="_blank" rel="noopener" href="https://openwaters.io/charts/seascape/">Sumber dan batas data ↗</a></div>').openOn(map);});
 selector.onchange=event=>{
  active=true;const isBarito=selector.value==='barito',isSatellite=selector.value==='satellite',isOsm=selector.value==='osm';++serial;controller?.abort();clearTimeout(timer);canvas.hidden=isSatellite||isOsm||isBarito;panel.hidden=false;
  panel.querySelectorAll('input[data-layer="numbers"],input[data-layer="contours"]').forEach(input=>input.disabled=isSatellite||isOsm||isBarito);
  document.querySelector('.maplegend').textContent=isBarito?PMLBarito.credit:isSatellite?'Esri World Imagery · citra satelit · bukan navigasi':isOsm?'Peta Ringan · OpenStreetMap · bukan navigasi':'≈ Kedalaman model Seascape (m) · objek OSM · bukan navigasi';
  detail.textContent=isBarito?'Citra JPG offline · zoom 10–18 · area kosong menampilkan peta dasar.':isSatellite?'Citra Esri World Imagery · tahun perekaman berbeda menurut lokasi · bukan foto langsung.':isOsm?'Peta dasar OpenStreetMap · nama lokasi mengikuti tingkat zoom.':'Memuat tile kedalaman…';
  document.querySelector('.mapwrap').classList.toggle('satellite-mode',isSatellite||isBarito);
  barito.deactivate();map.removeLayer(base);map.removeLayer(chartLand);map.removeLayer(osmBase);map.removeLayer(satellite);map.removeLayer(vectorDepth);
  landFallback?.setStyle({fillColor:landFill()});
  if(isBarito){base.addTo(map);marks.addTo(map);barito.activate();renderMarks();loadMarks();loadPlaces();return;}
  if(isSatellite){satellite.addTo(map);marks.addTo(map);status.textContent='Esri World Imagery · memuat citra';renderMarks();loadMarks();return;}
  if(isOsm){osmBase.addTo(map);marks.addTo(map);status.textContent='Peta Ringan · OpenStreetMap';renderMarks();loadMarks();loadPlaces();return;}
  if(!active)return;
  base.addTo(map);chartLand.addTo(map);marks.addTo(map);map.attributionControl.addAttribution(credit);
  status.textContent='Chart nautik · simbol OSM';draw();moved();
 };
 const legend=document.querySelector('.maplegend');legend.textContent='≈ Kedalaman model Seascape (m) · objek OSM · bukan navigasi';
 selector.onchange({target:selector});
};
