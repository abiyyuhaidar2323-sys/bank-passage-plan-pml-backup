let depthMode=false,bathyLayer,landLayer,depthRequest=0;
function setupBathymetry(){
 map.attributionControl.addAttribution('<a href="https://www.gebco.net/data-products/gridded-bathymetry/terms-of-use" target="_blank" rel="noopener">GEBCO_2026 Grid · GEBCO Compilation Group</a> · bukan navigasi');
 bathyLayer=L.tileLayer.wms('https://wms.gebco.net/mapserv?',{layers:'GEBCO_LATEST_2',format:'image/png',transparent:false,version:'1.1.1',tileSize:512,updateWhenIdle:true,maxZoom:18}).addTo(map);
 bathyLayer.on('load',()=>{$('#mapstatus').textContent='GEBCO · Batimetri aktif'});bathyLayer.on('tileerror',()=>{$('#mapstatus').textContent='GEBCO gagal dimuat · coba mode geografis'});
 $('#maplayer').onchange=async e=>{if(e.target.value==='gebco'){if(landLayer)map.removeLayer(landLayer);bathyLayer.addTo(map);$('#mapstatus').textContent='GEBCO · Memuat batimetri';$('#depthlegend').hidden=false;}else{map.removeLayer(bathyLayer);if(!landLayer)landLayer=L.geoJSON(await (await fetch('land.json')).json(),{style:{color:'#a6becb',weight:1,fillColor:'#faf8ed',fillOpacity:1},interactive:false});landLayer.addTo(map).bringToBack();$('#mapstatus').textContent='Peta geografis · tanpa kedalaman';$('#depthlegend').hidden=true;}};
 $('#depthtool').onclick=()=>{if(mapTool)stopMapTool();depthMode=!depthMode;adding=false;$('#depthtool').classList.toggle('primary',depthMode);map.getContainer().style.cursor=depthMode?'crosshair':'';toast(depthMode?'Klik area peta untuk membaca kedalaman grid GEBCO.':'Mode kedalaman dinonaktifkan')};
}
async function sampleDepth(ll){
 const current=++depthRequest,popup=L.popup().setLatLng(ll).setContent('Mengambil kedalaman GEBCO…'+coordinatePopupDetails(ll)).openOn(map),delta=.01;
 const params=new URLSearchParams({service:'WMS',version:'1.1.1',request:'GetFeatureInfo',layers:'GEBCO_LATEST_2',query_layers:'GEBCO_LATEST_2',srs:'EPSG:4326',bbox:[ll.lng-delta,ll.lat-delta,ll.lng+delta,ll.lat+delta].join(','),width:'101',height:'101',x:'50',y:'50',info_format:'text/plain'});
 try{const res=await fetch('https://wms.gebco.net/mapserv?'+params,{signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('HTTP '+res.status);const text=await res.text(),match=text.match(/value_list\s*=\s*['"](-?\d+(?:\.\d+)?)/);if(!match)throw Error('Data kedalaman tidak tersedia');const value=Number(match[1]);if(!Number.isFinite(value)||Math.abs(value)>12000)throw Error('No data');if(current!==depthRequest)return;popup.setContent(`<b>${value<0?'Kedalaman grid ≈ '+Math.abs(value).toLocaleString('id-ID')+' m':'Elevasi grid ≈ '+value.toLocaleString('id-ID')+' m'}</b><br><small>${ddm(ll.lat,true)} / ${ddm(ll.lng,false)}<br>GEBCO_2026 · grid 15 arc-second<br>${value>=0?'Titik diklasifikasikan sebagai daratan oleh grid.':'Bukan sounding aktual atau kedalaman terkoreksi pasut.'}<br>Tidak untuk navigasi / keputusan UKC.</small>`)}catch(e){popup.setContent('<b>Kedalaman belum tersedia</b><br>Permintaan ke GEBCO gagal atau area tidak memiliki data. Coba lagi saat koneksi tersedia.');}
}
function renderWaypointTable(){
 const box=$('#wplist'), legs=route?.manual?stats().legs:null;box.innerHTML=`<table class="coordinate-table"><thead><tr><th>No / Waypoint</th><th>Latitude</th><th>Longitude</th>${legs?'<th>Leg</th>':''}</tr></thead><tbody>${points.map((p,i)=>`<tr class="${i===selected?'on':''}"><td><button data-wp="${i}" title="Edit waypoint ${i+1}"><span class="waypoint-number">${String(i+1).padStart(2,'0')}</span><span class="waypoint-name">${esc(p.name)}</span></button></td><td class="${!Number.isFinite(p.lat)?'invalid':''}">${esc(Number.isFinite(p.lat)?ddm(p.lat,true):p.rawLat||'Belum valid')}</td><td class="${!Number.isFinite(p.lon)?'invalid':''}">${esc(Number.isFinite(p.lon)?ddm(p.lon,false):p.rawLon||'Belum valid')}</td>${legs?'<td>'+(legs[i]?legs[i].course.toFixed(1)+'° · '+legs[i].dist.toFixed(2)+' NM':'—')+'</td>':''}</tr>`).join('')}</tbody></table>`;
 box.querySelectorAll('[data-wp]').forEach(button => {
  button.onclick = () => {
   const index = Number(button.dataset.wp);
   const waypoint = points[index];
   if (mapTool === 'measure') {
    if (!valid(waypoint)) return toast('Koordinat waypoint belum valid.');
    measurePoint(waypoint);
    return;
   }
   selected = index;
   render();
   if (valid(waypoint)) map.panTo([waypoint.lat, waypoint.lon]);
  };
 });
}
