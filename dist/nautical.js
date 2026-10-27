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
setupBathymetry=function(){
 // No relief WMS is mounted: zooming must never reveal the old bathymetry.
 const selector=document.getElementById('maplayer'),status=document.getElementById('mapstatus');
 selector.replaceChildren(new Option('Chart nautik','nautical',true,true),new Option('Satelit · Esri World Imagery','satellite'));
 selector.hidden=false;document.getElementById('depthlegend').hidden=true;
 let esriKey='',satellite=null;
 const esriDialog=document.createElement('dialog');esriDialog.className='route-dialog';esriDialog.style.maxWidth='560px';
 esriDialog.innerHTML='<div class="dialog-head"><h2>Aktifkan satelit Esri</h2><button type="button" data-esri-close aria-label="Tutup pengaturan Esri">×</button></div><p>Gunakan API key ArcGIS untuk aplikasi web, dengan akses basemap. World Imagery memakai layanan terkini Esri; tanggal pengambilan dan resolusi citra berbeda tiap lokasi.</p><p><a href="https://developers.arcgis.com/" target="_blank" rel="noopener">Buka ArcGIS Developer ↗</a></p><label for="esri-key">API key basemap Esri</label><input id="esri-key" type="password" autocomplete="off" spellcheck="false" placeholder="Tempel key aplikasi web"><p class="help">Key hanya disimpan di memori tab ini, tidak disimpan ke Sheets atau kode website. Batasi domain/referrer key ke domain editor PML. Gunakan key untuk aplikasi browser, bukan client secret. Pemakaian mengikuti kuota akun Esri.</p><div role="status" class="error" id="esri-key-error"></div><div class="dialog-actions"><button type="button" data-esri-close>Batal</button><button type="button" class="primary" id="esri-activate">Aktifkan untuk tab ini</button></div>';
 document.body.append(esriDialog);esriDialog.querySelectorAll('[data-esri-close]').forEach(b=>b.onclick=()=>esriDialog.close());
 const configure=document.createElement('button');configure.textContent='Atur Esri';configure.className='esri-settings';configure.onclick=()=>esriDialog.showModal();document.querySelector('.maptag').append(configure);
 esriDialog.querySelector('#esri-activate').onclick=()=>{
  const input=esriDialog.querySelector('#esri-key'),key=input.value.trim();
  if(!key||/\s/.test(key)){esriDialog.querySelector('#esri-key-error').textContent='Masukkan API key ArcGIS yang valid.';return;}
  esriKey=key;input.value='';esriDialog.querySelector('#esri-key-error').textContent='';
  if(satellite)map.removeLayer(satellite);
  satellite=L.tileLayer('https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token='+encodeURIComponent(esriKey),{maxNativeZoom:19,maxZoom:21,updateWhenIdle:true,keepBuffer:1,attribution:'Powered by <a href="https://www.esri.com/">Esri</a> · Esri, Vantor, Earthstar Geographics, and the GIS User Community'});
  let tileFailures=0;
  satellite.on('tileerror',()=>{if(selector.value==='satellite'){tileFailures++;status.textContent='Citra gagal dimuat · periksa key / kuota / domain';if(tileFailures>=3){selector.value='nautical';selector.onchange();toast('Esri belum dapat dimuat. Chart nautik dipulihkan. Periksa pengaturan Esri.');}}});
  satellite.on('load',()=>{if(selector.value==='satellite'&&!tileFailures)status.textContent='Esri World Imagery · tanggal citra berbeda tiap lokasi';});
  esriDialog.close();selector.value='satellite';selector.onchange();
 };
 document.getElementById('depthtool').onclick=()=>{depthMode=!depthMode;adding=false;document.getElementById('depthtool').classList.toggle('primary',depthMode);toast(depthMode?'Klik peta untuk estimasi kedalaman GEBCO.':'Mode kedalaman dinonaktifkan');};
 const base=L.layerGroup().addTo(map);
 fetch('land.json').then(r=>r.json()).then(data=>L.geoJSON(data,{style:{color:'#b7b29e',weight:.7,fillColor:'#efe8cf',fillOpacity:1},interactive:false}).addTo(base)).catch(()=>{status.textContent='Garis pantai belum termuat';});
 const marks=L.layerGroup();let seamarkData=[];
 const seamarkPane=map.createPane('seamarkPoints');seamarkPane.style.zIndex=450;
 function renderMarks(){
  marks.clearLayers();if(!flags.marks||!active)return;
  const visible=seamarkData.filter(p=>map.getBounds().pad(.05).contains([p.lat,p.lon]));
  for(const p of visible.slice(0,650)){
   const type=p.tags['seamark:type']||(p.tags.man_made==='lighthouse'?'light_major':'unknown');
   const buoy=type.startsWith('buoy'),beacon=type.startsWith('beacon'),light=type.startsWith('light');
   const c=p.tags['seamark:'+type+':colour']?.split(';')[0],colors={red:'#d7353d',green:'#12814e',yellow:'#eabf22',black:'#242c33',white:'#ffffff'},color=colors[c]||'#f5f3e5';
   const glyph=buoy?'<path d="M8 21h16l-3-5h-10zM16 4v12M12 9h8"/>':beacon?'<path d="M10 24l4-16h4l4 16zM11 4h10v5h-10z"/>':light?'<path d="M10 25l3-15h6l3 15zM11 6h10v5h-10zM16 1v3M5 6h4M23 6h4"/>':'<path d="M16 3v21M10 9a6 6 0 1 0 12 0M7 20q9 10 18 0M4 20h6M22 20h6"/>';
   const svg='<svg viewBox="0 0 32 32" width="27" height="27" aria-hidden="true"><g fill="'+color+'" stroke="#263a44" stroke-width="1.8" stroke-linejoin="round">'+glyph+'</g></svg>';
   const name=p.tags['seamark:name']||p.tags.name||type.replaceAll('_',' ');
   const marker=L.marker([p.lat,p.lon],{pane:'seamarkPoints',icon:L.divIcon({className:'seamark-symbol',html:svg,iconSize:[28,28],iconAnchor:[14,14]}),title:name,keyboard:true});
   marker.bindPopup('<b>'+esc(name)+'</b><br>'+esc(type.replaceAll('_',' '))+'<br><small>'+ddm(p.lat,true)+' / '+ddm(p.lon,false)+'<br>Open Waters / OpenStreetMap<br>Data komunitas, bukan daftar SBNP resmi.</small>');
   marker.addTo(marks);
  }
  symbolStatus.textContent=visible.length?'Simbol dalam area: '+visible.length+(visible.length>650?' · 650 ditampilkan; zoom untuk detail':''):'Belum ada simbol pada area ini di snapshot OSM.';
 }
 let symbolRequest=0;const symbolCache=new Map();
 async function loadMarks(){
  if(!active||!flags.marks)return;const id=++symbolRequest,b=map.getBounds(),z=Math.min(12,Math.max(3,Math.floor(map.getZoom()))),n=2**z;
  const tileX=lon=>Math.floor((lon+180)/360*n),tileY=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n),jobs=[];
  for(let x=Math.max(0,tileX(b.getWest()));x<=Math.min(n-1,tileX(b.getEast()));x++)for(let y=Math.max(0,tileY(b.getNorth()));y<=Math.min(n-1,tileY(b.getSouth()));y++)jobs.push([x,y]);
  if(jobs.length>36){symbolStatus.textContent='Zoom lebih dekat untuk memuat simbol.';return;}
  symbolStatus.textContent='Memuat buoy / beacon…';let cursor=0,failed=0;const result=[];
  async function worker(){while(cursor<jobs.length&&id===symbolRequest){const [x,y]=jobs[cursor++],key=z+'/'+x+'/'+y;try{let data=symbolCache.get(key);if(!data){const response=await fetch('https://tiles.openwaters.io/seamap/'+key+'.pbf',{signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('HTTP '+response.status);data=decodeSeamarks(await response.arrayBuffer(),z,x,y);symbolCache.set(key,data);if(symbolCache.size>80)symbolCache.delete(symbolCache.keys().next().value);}result.push(...data);}catch{failed++;}}}
  await Promise.all([worker(),worker(),worker()]);if(id!==symbolRequest||!active)return;
  const unique=new Map();result.forEach(p=>unique.set(p.id||p.lat+','+p.lon,p));seamarkData=[...unique.values()];renderMarks();
  if(failed)symbolStatus.textContent+=' · '+failed+' tile gagal; geser untuk mencoba lagi.';
  else if(!seamarkData.length)symbolStatus.textContent=map.getZoom()<9?'Zoom ke pelabuhan (level 9+) untuk melihat buoy / beacon yang tersedia.':'Belum ada buoy / beacon pada area ini di sumber OSM.';
 }
 const depthPane=map.createPane('depthPreview');depthPane.style.zIndex=230;depthPane.style.pointerEvents='none';
 const canvas=document.createElement('canvas');canvas.className='nautical-canvas';canvas.setAttribute('aria-label','Warna, kontur, dan angka estimasi kedalaman GMRT');depthPane.append(canvas);
 let active=false,grid=null,controller=null,timer=null,serial=0,cache=[],flags={numbers:true,contours:true,marks:true};
 const panel=document.createElement('details');panel.className='nautical-options';panel.innerHTML='<summary>Layer chart <span>m</span></summary><label><input type="checkbox" data-layer="numbers" checked> Angka estimasi kedalaman</label><label><input type="checkbox" data-layer="contours" checked> Kontur kedalaman</label><label><input type="checkbox" data-layer="marks" checked> Buoy, beacon & pelabuhan</label><p>≈ meter · model GMRT / GEBCO<br>Bukan sounding resmi / acuan UKC.</p><div class="nautical-data-status" role="status"></div>';
 document.querySelector('.mapwrap').append(panel);L.DomEvent.disableClickPropagation(panel);L.DomEvent.disableScrollPropagation(panel);
 const detail=panel.querySelector('.nautical-data-status');
 const symbolStatus=document.createElement('div');symbolStatus.className='nautical-data-status';panel.append(symbolStatus);
 panel.querySelectorAll('input').forEach(input=>input.onchange=()=>{flags[input.dataset.layer]=input.checked;if(input.dataset.layer==='marks'){if(input.checked&&active){marks.addTo(map);loadMarks();}else{map.removeLayer(marks);++symbolRequest;}renderMarks();}draw();});
 const credit='Kedalaman © <a href="https://www.gmrt.org/about/terms_of_use.php">GMRT · CC BY 4.0</a> / GEBCO · Simbol © <a href="https://openwaters.io/charts/seamap/">Open Waters: Seamap · CC BY 4.0</a> / <a href="https://www.openstreetmap.org/copyright">OSM contributors · ODbL</a> · Natural Earth · bukan navigasi';
 function color(d){return d<10?'#9ed3dd':d<20?'#b5e0e6':d<50?'#cde9ec':d<100?'#e1f0ef':d<200?'#edf4ee':'#f5f7ed';}
 function draw(){
  if(!active||selector.value==='satellite')return;
  const size=map.getSize(),ratio=Math.min(window.devicePixelRatio||1,2);
  L.DomUtil.setPosition(depthPane,map.containerPointToLayerPoint([0,0]));
  canvas.width=size.x*ratio;canvas.height=size.y*ratio;canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';
  const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
  if(!grid)return;
  const step=8,cols=Math.ceil(size.x/step)+1,rows=Math.ceil(size.y/step)+1,field=[];
  for(let y=0;y<=rows;y++){field[y]=[];for(let x=0;x<=cols;x++){const ll=map.containerPointToLatLng([x*step,y*step]);field[y][x]=nauticalSample(grid,ll.lat,ll.lng);}}
  ctx.globalAlpha=1;let wet=0;
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const v=field[y][x];if(v!==null){if(v<0)wet++;ctx.fillStyle=v<0?color(-v):'#efe8cf';ctx.fillRect(x*step,y*step,step+1,step+1);}}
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
   const spacing=size.x<600?102:112,routePoints=typeof points!=='undefined'?points:[];
   const reserved=routePoints.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).map(p=>map.latLngToContainerPoint([p.lat,p.lon]));
   for(let y=190;y<size.y-80;y+=84)for(let x=45;x<size.x-35;x+=spacing){
    if(reserved.some(p=>Math.abs(p.x-x)<42&&Math.abs(p.y-y)<30))continue;
    const ll=map.containerPointToLatLng([x,y]),v=nauticalSample(grid,ll.lat,ll.lng);if(v===null||v>=0)continue;
    const d=-v;if(d>0&&d<12000){const label='≈'+(d<10?d.toFixed(1):Math.round(d).toLocaleString('id-ID'));ctx.lineWidth=3;ctx.strokeStyle='#ffffffdd';ctx.strokeText(label,x,y);ctx.fillStyle=d<20?'#17566e':'#48636a';ctx.fillText(label,x,y);}
   }
  }
 }
 async function refresh(){
  if(!active||selector.value==='satellite')return;
  const id=++serial,b=map.getBounds();
  const found=cache.find(g=>b.getWest()>=g.xllcorner&&b.getEast()<g.xllcorner+g.ncols*g.cellsize&&b.getSouth()>=g.yllcorner&&b.getNorth()<g.yllcorner+g.nrows*g.cellsize);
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
 function moved(){if(!active)return;draw();renderMarks();clearTimeout(timer);timer=setTimeout(()=>{refresh();loadMarks();},1000);}
 map.on('moveend resize',moved);map.on('zoomstart',()=>{canvas.style.visibility='hidden';});map.on('zoomend',()=>{canvas.style.visibility='';});
 selector.onchange=event=>{
  if(selector.value==='satellite'&&!satellite){selector.value='nautical';esriDialog.showModal();return;}
  active=true;const isSatellite=selector.value==='satellite';++serial;controller?.abort();clearTimeout(timer);canvas.hidden=isSatellite;panel.hidden=false;
  panel.querySelectorAll('input:not([data-layer="marks"])').forEach(input=>input.disabled=isSatellite);
  document.querySelector('.maplegend').textContent=isSatellite?'Esri World Imagery · bukan live · tanggal citra bervariasi':'≈ Kedalaman model (m) · simbol OpenSeaMap · bukan ENC / navigasi';
  detail.textContent=isSatellite?'Layanan World Imagery terkini; bukan jaminan citra diambil tahun ini.':'Memuat grid kedalaman…';
  document.querySelector('.mapwrap').classList.toggle('satellite-mode',isSatellite);
  if(isSatellite){map.removeLayer(base);satellite.addTo(map);if(flags.marks)marks.addTo(map);status.textContent='Esri · memuat World Imagery';loadMarks();return;}
  if(satellite)map.removeLayer(satellite);
  if(!active)return;
  base.addTo(map);if(flags.marks)marks.addTo(map);map.attributionControl.addAttribution(credit);
  status.textContent='Chart nautik · simbol OSM';draw();moved();
 };
 const legend=document.querySelector('.maplegend');legend.textContent='≈ Kedalaman model (m) · simbol OpenSeaMap · bukan ENC / navigasi';
 selector.onchange({target:selector});
};
