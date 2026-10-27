/* Open nautical preview. Depths are model estimates, never official soundings. */
const setupRasterBase=setupBathymetry;
function parseNauticalGrid(text){
 const lines=text.trim().split(/\r?\n/),h={};let start=0;
 for(;start<lines.length;start++){const m=lines[start].trim().match(/^(ncols|nrows|xllcorner|yllcorner|cellsize|nodata_value)\s+(.+)$/i);if(!m)break;h[m[1].toLowerCase()]=Number(m[2]);}
 const values=lines.slice(start).join(' ').trim().split(/\s+/).map(Number);
 if(!h.ncols||!h.nrows||!h.cellsize||values.length!==h.ncols*h.nrows)throw Error('Grid kedalaman tidak valid');
 return {...h,values};
}
function nauticalSample(grid,lat,lon){
 if(!grid)return null;
 const col=Math.floor((lon-grid.xllcorner)/grid.cellsize),row=grid.nrows-1-Math.floor((lat-grid.yllcorner)/grid.cellsize);
 if(col<0||row<0||col>=grid.ncols||row>=grid.nrows)return null;
 const v=grid.values[row*grid.ncols+col];return Number.isFinite(v)&&v!==grid.nodata_value&&Math.abs(v)<12000?v:null;
}
setupBathymetry=function(){
 setupRasterBase();
 const selector=document.getElementById('maplayer'),status=document.getElementById('mapstatus'),originalSwitch=selector.onchange;
 selector.prepend(new Option('PML · Chart nautik terbuka','nautical',true,true));
 const base=L.tileLayer.wms('https://wms.gebco.net/mapserv?',{layers:'GEBCO_LATEST_2',format:'image/png',transparent:false,version:'1.1.1',tileSize:512,maxZoom:19});
 const marks=L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png',{maxNativeZoom:18,maxZoom:19,pane:'overlayPane',attribution:'© <a href="https://www.openseamap.org/">OpenSeaMap</a> · ODbL / CC BY-SA'});
 const depthPane=map.createPane('depthPreview');depthPane.style.zIndex=230;depthPane.style.pointerEvents='none';
 const canvas=document.createElement('canvas');canvas.className='nautical-canvas';canvas.setAttribute('aria-label','Warna, kontur, dan angka estimasi kedalaman GMRT');depthPane.append(canvas);
 let active=false,grid=null,controller=null,timer=null,serial=0,cache=[],flags={numbers:true,contours:true,marks:true};
 const panel=document.createElement('details');panel.className='nautical-options';panel.innerHTML='<summary>Layer chart <span>m</span></summary><label><input type="checkbox" data-layer="numbers" checked> Angka estimasi kedalaman</label><label><input type="checkbox" data-layer="contours" checked> Kontur kedalaman</label><label><input type="checkbox" data-layer="marks" checked> Buoy, beacon & pelabuhan</label><p>≈ meter · model GMRT / GEBCO<br>Bukan sounding resmi / acuan UKC.</p><div class="nautical-data-status" role="status"></div>';
 document.querySelector('.mapwrap').append(panel);L.DomEvent.disableClickPropagation(panel);L.DomEvent.disableScrollPropagation(panel);
 const detail=panel.querySelector('.nautical-data-status');
 panel.querySelectorAll('input').forEach(input=>input.onchange=()=>{flags[input.dataset.layer]=input.checked;if(input.dataset.layer==='marks'){if(input.checked&&active)marks.addTo(map);else map.removeLayer(marks);}draw();});
 const credit='Kedalaman model © <a href="https://www.gmrt.org/about/terms_of_use.php">GMRT · CC BY 4.0</a> / GEBCO · bukan navigasi';
 function color(d){return d<10?'#9ed3dd':d<20?'#b5e0e6':d<50?'#cde9ec':d<100?'#e1f0ef':d<200?'#edf4ee':'#f5f7ed';}
 function draw(){
  if(!active)return;
  const size=map.getSize(),ratio=Math.min(window.devicePixelRatio||1,2);
  L.DomUtil.setPosition(depthPane,map.containerPointToLayerPoint([0,0]));
  canvas.width=size.x*ratio;canvas.height=size.y*ratio;canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';
  const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
  if(!grid)return;
  const step=4,cols=Math.ceil(size.x/step)+1,rows=Math.ceil(size.y/step)+1,field=[];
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
  if(!active)return;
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
   grid=loaded;cache.unshift(grid);cache=cache.slice(0,3);draw();
   detail.textContent='Grid model aktif · angka ≈ meter';status.textContent='Chart nautik · OpenSeaMap + GMRT';
  }catch(error){if(id!==serial||!active)return;detail.textContent='Grid belum tersedia. Peta dan simbol tetap tampil; geser peta untuk mencoba lagi.';}
  finally{clearTimeout(timeout);}
 }
 function moved(){if(!active)return;draw();clearTimeout(timer);timer=setTimeout(refresh,850);}
 map.on('moveend resize',moved);map.on('zoomstart',()=>{canvas.style.visibility='hidden';});map.on('zoomend',()=>{canvas.style.visibility='';draw();});
 marks.on('tileerror',()=>{if(active)detail.textContent='Sebagian simbol belum termuat; ketersediaan mengikuti OpenSeaMap.';});
 base.on('tileerror',()=>{if(active)status.textContent='Sebagian peta dasar belum termuat';});
 selector.onchange=event=>{
  active=selector.value==='nautical';++serial;controller?.abort();clearTimeout(timer);canvas.hidden=!active;panel.hidden=!active;
  if(!active){map.removeLayer(base);map.removeLayer(marks);map.attributionControl.removeAttribution(credit);return originalSwitch(event);}
  map.removeLayer(bathyLayer);if(landLayer)map.removeLayer(landLayer);document.getElementById('depthlegend').hidden=true;
  base.addTo(map);if(flags.marks)marks.addTo(map);map.attributionControl.addAttribution(credit);
  status.textContent='Chart nautik · simbol OpenSeaMap';draw();moved();
 };
 const legend=document.querySelector('.maplegend');legend.textContent='≈ Kedalaman model (m) · simbol OpenSeaMap · bukan ENC / navigasi';
 selector.onchange({target:selector});
};
