/* Leaflet routes above a synchronized chart canvas. */
const setupOriginalBathymetry=setupBathymetry;
setupBathymetry=function(){
 setupOriginalBathymetry();
 const selector=document.getElementById('maplayer'),status=document.getElementById('mapstatus');
 selector.prepend(new Option('Open Waters · Chart nautik','seamap',true,true));
 const originalSwitch=selector.onchange;
 let chart=null,timer=null,generation=0;
 const pane=map.createPane('nauticalChart');pane.style.zIndex='210';pane.style.pointerEvents='none';
 const attribution='© <a href="https://openwaters.io/charts/seamap/" target="_blank" rel="noopener">Open Waters: Seamap</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · bukan navigasi';
 function dispose(){
  clearTimeout(timer);map.off('move zoom resize',sync);
  if(chart){chart.remove();chart=null;}pane.replaceChildren();
  map.attributionControl.removeAttribution(attribution);
 }
 function sync(){
  if(!chart)return;
  const center=map.getCenter(),size=map.getSize();
  L.DomUtil.setPosition(pane,map.containerPointToLayerPoint([0,0]));
  pane.style.width=size.x+'px';pane.style.height=size.y+'px';
  chart.resize();chart.jumpTo({center:[center.lng,center.lat],zoom:map.getZoom()-1,bearing:0,pitch:0});
 }
 selector.onchange=function(event){
  const current=++generation;dispose();
  if(selector.value!=='seamap'){originalSwitch(event);return;}
  if(landLayer&&map.hasLayer(landLayer))map.removeLayer(landLayer);
  bathyLayer.addTo(map);document.getElementById('depthlegend').hidden=true;
  status.textContent='Open Waters · Memuat chart (GEBCO sementara)';
  function fallback(message){
   if(current!==generation)return;
   ++generation;dispose();selector.value='gebco';originalSwitch({target:selector});
   status.textContent=message+' · GEBCO aktif';
  }
  try{
   const size=map.getSize(),center=map.getCenter(),container=document.createElement('div');
   container.style.cssText='position:absolute;inset:0;width:100%;height:100%;opacity:0';
   pane.style.width=size.x+'px';pane.style.height=size.y+'px';pane.append(container);
   L.DomUtil.setPosition(pane,map.containerPointToLayerPoint([0,0]));
   chart=new maplibregl.Map({container,style:'https://tiles.openwaters.io/seamap/style.json',center:[center.lng,center.lat],zoom:map.getZoom()-1,interactive:false,attributionControl:false,renderWorldCopies:true});
   map.on('move zoom resize',sync);
   timer=setTimeout(()=>fallback('Chart melewati batas waktu'),25000);
   chart.on('load',()=>{
    if(current!==generation||!chart)return;
    clearTimeout(timer);sync();container.style.opacity='1';
    map.removeLayer(bathyLayer);status.textContent='Open Waters · Chart nautik aktif';
    map.attributionControl.addAttribution(attribution);
    for(const source of Object.values(chart.getStyle().sources||{})){
     if(source.attribution)map.attributionControl.addAttribution(source.attribution);
     if(source.url)fetch(source.url).then(r=>r.json()).then(data=>{if(current===generation&&data.attribution)map.attributionControl.addAttribution(data.attribution);}).catch(()=>{});
    }
   });
   chart.on('error',event=>console.warn('Open Waters:',event.error?.message||'Chart resource unavailable'));
   chart.on('webglcontextlost',()=>fallback('Grafis chart terputus'));
  }catch(error){console.warn('Open Waters:',error.message);fallback('Chart tidak didukung browser');}
 };
 selector.onchange({target:selector});
};
