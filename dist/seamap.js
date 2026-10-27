/* Nautical preview; route editing remains on the Leaflet overlay. */
const setupOriginalBathymetry=setupBathymetry;
setupBathymetry=function(){
 setupOriginalBathymetry();
 const selector=document.getElementById('maplayer'),status=document.getElementById('mapstatus');
 const option=new Option('Open Waters · Chart nautik','seamap',true,true);selector.prepend(option);
 const switchOriginal=selector.onchange;let chart=null,request=0;
 const attribution='© <a href="https://openwaters.io/charts/seamap/" target="_blank" rel="noopener">Open Waters: Seamap</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · bukan navigasi';
 selector.onchange=async function(event){
  const current=++request;
  if(chart)map.removeLayer(chart);
  map.attributionControl.removeAttribution(attribution);
  if(selector.value!=='seamap'){switchOriginal(event);return;}
  if(map.hasLayer(bathyLayer))map.removeLayer(bathyLayer);
  if(landLayer&&map.hasLayer(landLayer))map.removeLayer(landLayer);
  document.getElementById('depthlegend').hidden=true;
  status.textContent='Open Waters · Memuat chart…';
  try{
   const probe=document.createElement('canvas');
   const context=probe.getContext('webgl2');
   if(!context)throw Error('WebGL2 tidak tersedia pada browser ini');
   context.getExtension('WEBGL_lose_context')?.loseContext();
   if(!chart){
    chart=L.maplibreGL({style:'https://tiles.openwaters.io/seamap/style.json',interactive:false,pane:'tilePane',attribution}).addTo(map);
    const gl=chart.getMaplibreMap();
    gl.on('load',()=>{if(selector.value==='seamap')status.textContent='Open Waters · Chart nautik aktif';});
    gl.on('error',()=>{if(selector.value==='seamap')status.textContent='Open Waters · sebagian chart belum termuat';});
    gl.on('styledata',()=>{const sources=gl.getStyle()?.sources||{};Object.values(sources).forEach(s=>{if(s.attribution)map.attributionControl.addAttribution(s.attribution);});});
   }else chart.addTo(map);
   if(current!==request)return;
   map.attributionControl.addAttribution(attribution);
  }catch(error){
   console.warn('Open Waters initialization:',error.message);
   if(chart&&map.hasLayer(chart))map.removeLayer(chart);
   bathyLayer.addTo(map);status.textContent='Chart tidak didukung / gagal dimuat · GEBCO aktif';
  }
 };
 selector.onchange({target:selector});
};
