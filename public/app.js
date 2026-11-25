const $=s=>document.querySelector(s),SOURCE='https://docs.google.com/spreadsheets/d/1eQPn2Daknkxauw-XNrh6ovVEHYLg53ksOfWDwFusrDQ/edit';let all=[],route,points=[],selected=0,editing=false,adding=false,history=[],markers=[],lines=[],filter='all';const valid=p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180,clone=x=>JSON.parse(JSON.stringify(x));let map;
function toast(t){$('#toast').textContent=t;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',3500)}function esc(s){return String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')}function ddm(n,lat){if(!Number.isFinite(n))return 'Koordinat perlu koreksi';let v=Math.abs(n),d=Math.floor(v);return `${d}° ${((v-d)*60).toFixed(3)}′ ${lat?(n<0?'S':'N'):(n<0?'W':'E')}`}
function leg(a,b){if(!valid(a)||!valid(b))return null;let r=Math.PI/180,p1=a.lat*r,p2=b.lat*r,dp=p2-p1,dl=(b.lon-a.lon)*r;dl=(dl+3*Math.PI)%(2*Math.PI)-Math.PI;let psi=Math.log(Math.tan(Math.PI/4+p2/2)/Math.tan(Math.PI/4+p1/2)),q=Math.abs(psi)>1e-12?dp/psi:Math.cos(p1);return {dist:Math.hypot(dp,q*dl)*3437.74677,course:(Math.atan2(dl,psi)/r+360)%360}}
function stats(){let legs=points.map((p,i)=>i?leg(points[i-1],p):null),total=legs.slice(1).reduce((a,b)=>a+(b?.dist||0),0);return {legs,total,complete:points.every(valid)}}
function listing(){const q=$('#search').value.toLowerCase(),shown=all.filter(r=>(r.from+' '+r.to+' '+r.vessel+' '+r.title).toLowerCase().includes(q)&&(filter!=='review'||r.status==='PERLU VERIFIKASI'));$('#count').textContent=shown.length;$('#routes').innerHTML=shown.map(r=>`<button class="route ${route?.id===r.id?'selected':''}" data-id="${r.id}"><div class="code"><span>${esc(routeLabel(r))}</span>${r.status==='PERLU VERIFIKASI'?'<span class="dot" title="Perlu verifikasi"></span>':''}</div><strong>${esc(r.from)} <span style="color:#a1b1cb">→</span><br>${esc(r.to)}</strong><small><span>${esc(r.distance)} NM · ${r.points.length} WP</span><span>${esc(r.vessel.replace(/^TB[. ]*/,'').slice(0,15))}</span></small></button>`).join('')||'<p class="help">Tidak ada rute yang cocok.</p>';$('#routes').querySelectorAll('button').forEach(b=>b.onclick=()=>load(all.find(r=>String(r.id)===b.dataset.id).id))}
function load(id){stopMapTool();['delete-route','add','edit','reset'].forEach(id=>document.getElementById(id).disabled=false);route=all.find(r=>r.id===id);let saved;try{if(!route.shared)saved=JSON.parse(localStorage.getItem('pml-route-'+id))}catch{}points=Array.isArray(saved?.points)&&saved.points.length>=2?saved.points:clone(route.points);selected=0;editing=false;adding=false;history=[];$('#routetitle').textContent=route.from+' → '+route.to;$('#routecode').textContent=String(route.title).split(' ')[0];$('#vessel').textContent=route.vessel+' · '+(typeof route.id==='string'?'Draft lokal':sheetLastRead?'Data Google Sheets':'Salinan Google Sheets · 27 Okt 2026')+(saved?' · Draft lokal dipulihkan':'');$('#sheetlink').href=typeof id==='number'?SOURCE+'#gid='+id:SOURCE;$('#sheetlink').textContent=typeof id==='number'?'Buka sheet ↗':'Rute lokal';updateSheetStatus();if(route.autoPassage){$('#speed').value=route.autoPassage.profile.speed;const date=new Date(route.autoPassage.profile.departure);$('#departure').value=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);}listing();render(true)}
function remember(){history.push(clone(points));if(history.length>50)history.shift()}
function render(fit=false){const st=stats();$('#distance').innerHTML=st.total.toFixed(1)+' <small>NM'+(!st.complete?' · parsial':'')+'</small>';$('#wpcount').innerHTML=points.length+' <small>titik</small>';updateVoyage();$('#notice').textContent=(!st.complete?'Rute tidak lengkap: koordinat bermasalah tidak diplot dan jalur diputus di titik tersebut. ':'')+(route.autoPassage&&!autoDraftGeometryUnchanged(route,points)?'Geometri draft berubah. Semua segmen perlu diperiksa ulang.':route.note||'Transkripsi dari sumber. Periksa jalur sebelum digunakan.')+' Jarak di preview dihitung ulang dari koordinat.';$('#edit').textContent=editing?'✓ Mode edit aktif':'✎ Edit rute';$('#edit').classList.toggle('primary',editing);$('#draftstatus').textContent=editing?'EDIT DRAFT':'READ ONLY';['#wpname','#lat','#lon','#apply','#delete'].forEach(s=>$(s).disabled=!editing);$('#undo').disabled=!history.length;$('#save').disabled=!editing||points.length<2||!st.complete;$('#manual-sheets').hidden=!route.manual;$('#manual-sheets').disabled=!st.complete||points.length<2;$('#export').disabled=!st.complete||points.length<2;renderWaypointTable();draw(fit);details();if(window.PMLIntegrity)PMLIntegrity.update();window.dispatchEvent(new Event('pml:route-view-change'))}
function draw(fit){markers.forEach(m=>m.remove());lines.forEach(l=>l.remove());markers=[];lines=[];let coords=[];points.forEach((p,i)=>{if(!valid(p))return;coords.push([p.lat,p.lon]);const icon=L.divIcon({className:'wpmarker'+(selected===i?' chosen':''),html:String(i+1),iconSize:[27,27],iconAnchor:[13,13]});const m=L.marker([p.lat,p.lon],{icon,draggable:editing&&mapTool!=='measure'}).addTo(map).bindTooltip(esc(p.name),{direction:'top'});registerMeasureTarget(m,()=>p);m.on('click',()=>{selected=i;render();map.pmlBmkg?.waypoint({lat:p.lat,lng:p.lon})});m.on('dragend',e=>{remember();let v=e.target.getLatLng();points[i].lat=v.lat;points[i].lon=v.lng;selected=i;render()});markers.push(m);if(i&&valid(points[i-1])){let l=L.polyline([[points[i-1].lat,points[i-1].lon],[p.lat,p.lon]],{className:'pml-route-line',...autoLegStyle(i),weight:3,opacity:.85}).addTo(map);l.on('click',e=>{if(mapTool==='manual'&&editing){L.DomEvent.stopPropagation(e);addManualPoint(e.latlng,i);return}if(editing&&adding){L.DomEvent.stopPropagation(e);insertionIndex=i;insertAt(e.latlng.lat,e.latlng.lng)}});lines.push(l)}});if(fit&&coords.length)map.fitBounds(coords,{padding:[65,65],maxZoom:12});}
function details(){let p=points[selected];if(!p){for(const id of ['wpname','lat','lon','ddm','course','dtg','apply','delete','prev','next']){const el=$('#'+id);if('value'in el)el.value='';else if(!('disabled'in el))el.textContent='—';el.disabled=true}return}$('#wpname').value=p.name;$('#lat').value=Number.isFinite(p.lat)?p.lat:'';$('#lon').value=Number.isFinite(p.lon)?p.lon:'';$('#ddm').textContent=valid(p)?ddm(p.lat,true)+' / '+ddm(p.lon,false):'Sumber: '+p.rawLat+' / '+p.rawLon;let st=stats();$('#course').textContent=st.legs[selected]?st.legs[selected].course.toFixed(1)+'°':'—';let remain=st.legs.slice(selected+1);$('#dtg').textContent=remain.some(x=>x===null)?'Belum valid':remain.reduce((a,b)=>a+b.dist,0).toFixed(1)+' NM';$('#prev').disabled=selected===0;$('#next').disabled=selected>=points.length-1}
$('#source').href=SOURCE;$('#search').oninput=listing;document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));listing()});$('#edit').onclick=()=>{stopMapTool();editing=!editing;adding=false;render()};$('#add').onclick=()=>{stopMapTool();openInsert()};$('#prev').onclick=()=>{selected--;render()};$('#next').onclick=()=>{selected++;render()};$('#apply').onclick=()=>{const lat=axisCoordinate($('#lat').value,true),lon=axisCoordinate($('#lon').value,false);if(!$('#lat').value||!$('#lon').value||!valid({lat,lon})||!$('#wpname').value.trim())return toast('Isi nama dan koordinat valid (latitude ±90°, longitude ±180°).');remember();Object.assign(points[selected],{name:$('#wpname').value.trim(),lat,lon});render();toast('Waypoint diperbarui di draft')};$('#undo').onclick=()=>{if(history.length){points=history.pop();selected=Math.max(0,Math.min(selected,points.length-1));render()}};$('#delete').onclick=()=>{if(!points.length||(points.length<=2&&mapTool!=='manual'))return toast('Rute membutuhkan minimal dua waypoint.');remember();points.splice(selected,1);selected=Math.max(0,Math.min(selected,points.length-1));render()};$('#reset').onclick=()=>{if(confirm('Kembalikan rute ini ke data impor spreadsheet?')){remember();points=clone(route.points);selected=0;localStorage.removeItem('pml-route-'+route.id);render(true);toast('Kembali ke versi spreadsheet')}};$('#save').onclick=()=>{if(points.length<2||!stats().complete)return;stopMapTool();render();try{localStorage.setItem('pml-route-'+route.id,JSON.stringify({points,saved:new Date().toISOString()}));if(typeof route.id==='string'){route.points=clone(points);route.distance=stats().total.toFixed(1);persistCustomRoutes();}listing();toast('Draft tersimpan; tetap sama setelah refresh di browser ini');if(window.PMLIntegrity)PMLIntegrity.update()}catch{toast('Browser tidak mengizinkan penyimpanan lokal. Ekspor GPX untuk menyimpan.')}};$('#export').onclick=()=>{if(!stats().complete)return;let xml=`<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Bank Passage Plan PML" xmlns="http://www.topografix.com/GPX/1/1"><rte><name>${esc(route.title)} DRAFT</name><desc>Draft editor PML; perlu validasi Master.</desc>${points.map(p=>`<rtept lat="${p.lat}" lon="${p.lon}"><name>${esc(p.name)}</name></rtept>`).join('')}</rte></gpx>`,a=document.createElement('a'),url=URL.createObjectURL(new Blob([xml],{type:'application/gpx+xml'}));a.href=url;a.download=route.title.replace(/[^a-z0-9 -]/gi,'')+' DRAFT.gpx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
async function init(){try{all=await (await fetch('routes.json')).json();all=restoreRouteBank(all);await refreshSharedBank(true);map=L.map('map',{zoomControl:false,trackResize:false}).setView([-3,115],5);L.control.zoom({position:'bottomright'}).addTo(map);setupBathymetry(); map.on('mousemove',e=>{if(mapTool!=='measure'||!measurePoints.length)return;const last=measurePoints.at(-1),from=[last.lat,last.lon];measurePreviewLine||=L.polyline([], {color:'#098067',weight:2,dashArray:'3 7',opacity:.65,interactive:false}).addTo(map);measurePreviewLine.setLatLngs([from,e.latlng]);const nm=map.distance(from,e.latlng)/1852;$('#measure-preview').textContent=`Preview segmen ${measurePoints.length} → ${measurePoints.length+1}: ${nm.toFixed(2)} NM`;});map.on('click',e=>{if(mapTool==='measure')return;if(mapTool==='manual'&&editing){addManualPoint(e.latlng);return;}if(depthMode&&!adding){sampleDepth(e.latlng);return;}if(editing&&adding){insertAt(e.latlng.lat,e.latlng.lng)}});if(all.length)load(all.find(r=>r.title.startsWith('R49'))?.id||all[0].id);else showEmptyBank();window.dispatchEvent(new Event('pml-ready'))}catch(e){$('#routetitle').textContent='Peta belum dapat dimuat';$('#notice').textContent='Muat ulang halaman atau periksa koneksi. '+e.message}}
init();

let mapTool = '', measurePoints = [], measureLayer, measurePreviewLine;
const measureTargets = new WeakMap();
const measureTimeWib = new Intl.DateTimeFormat('id-ID', {
  timeZone:'Asia/Jakarta', day:'numeric', month:'short', year:'numeric',
  hour:'2-digit', minute:'2-digit', hour12:false
});

function registerMeasureTarget(marker, getPoint) {
  const icon = marker.getElement();
  if (icon) measureTargets.set(icon, getPoint);
}

function registerVesselMeasureTarget(marker, getPoint) {
  registerMeasureTarget(marker, getPoint);
  const label = marker.getTooltip()?.getElement();
  if (label) measureTargets.set(label, getPoint);
}

function captureMeasureClick(event) {
  if (mapTool !== 'measure' || !map) return;
  const target = event.target;
  if (target.closest('#measure-panel, .leaflet-control-zoom, #mapfull, #passage-route-toggle')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const container = map.getContainer();
  if (!container.contains(target) || event.type === 'contextmenu' || event.type === 'dblclick') return;
  const readPoint = measureTargets.get(target.closest('.leaflet-marker-icon, .cls-vessel-label, .ais-vessel-label'));
  if (event.type === 'keypress' && (event.key !== 'Enter' || !readPoint)) return;
  if (event.type === 'click' && event.detail !== 0 && (map.dragging?.moved() || map.boxZoom?.moved())) return;
  const point = readPoint?.();
  if (point) return measurePoint(point);
  const position = map.mouseEventToLatLng(event).wrap();
  measurePoint({lat:position.lat, lon:position.lng});
}

for (const type of ['click','dblclick','contextmenu','keypress']) {
  $('.mapwrap').addEventListener(type, captureMeasureClick, true);
}

function vesselMeasurement(distance, vessel, now = Date.now()) {
  const {speed} = vessel;
  if (!Number.isFinite(speed) || speed < 0) return 'SOG tidak tersedia · ETA belum tersedia.';
  if (speed === 0) return 'SOG 0 kn · ETA belum tersedia karena kapal berhenti.';
  const duration = distance / speed;
  const arrival = new Date(now + duration * 3600000);
  if (!Number.isFinite(arrival.getTime())) return `SOG ${speed} kn · ETA di luar rentang waktu.`;
  const minutes = Math.round(duration * 60);
  return `SOG ${speed} kn · Durasi ${Math.floor(minutes / 60)} jam ${minutes % 60} menit · ETA ${measureTimeWib.format(arrival)} WIB`;
}
function stopMapTool() {
  const wasMeasuring = mapTool === 'measure';
  mapTool = '';
  measurePoints = [];
  measureLayer?.clearLayers();
  measurePreviewLine?.remove(); measurePreviewLine = null;
  $('#measure-panel').hidden = true;
  $('#measure-map').setAttribute('aria-pressed', 'false');
  $('#manual-route').setAttribute('aria-pressed', 'false');
  if (map) map.getContainer().style.cursor = '';
  $('.mapwrap').classList.remove('measure-locked');
  if (wasMeasuring && route) draw(false);
}

function startMapTool(tool) {
  stopMapTool();
  adding = false;
  depthMode = false;
  $('#depthtool').classList.remove('primary');
  mapTool = tool;
  if (tool === 'measure') {
    map.closePopup();
    $('.mapwrap').classList.add('measure-locked');
  }
  map.getContainer().style.cursor = 'crosshair';
  $(tool === 'measure' ? '#measure-map' : '#manual-route').setAttribute('aria-pressed', 'true');
}

function renderMeasurement() {
  measureLayer ||= L.layerGroup().addTo(map);
  measureLayer.clearLayers();
  const coords = measurePoints.map(p => [p.lat, p.lon]);
  const vessel = measurePoints[0]?.vessel;
  for (const [index, point] of coords.entries()) {
    const marker = L.circleMarker(point, { radius: 5, color: '#098067', interactive: false }).addTo(measureLayer);
    if (vessel && index) {
      marker.bindTooltip(String(index), { permanent:true, direction:'right', className:'measure-point-label' });
    }
  }
  if (coords.length > 1) L.polyline(coords, { color: '#098067', dashArray: '5 5', interactive: false }).addTo(measureLayer);
  const distances = measurePoints.slice(1).map((p, i) =>
    map.distance([measurePoints[i].lat, measurePoints[i].lon], [p.lat, p.lon]) / 1852);
  const total = distances.reduce((sum, distance) => sum + distance, 0);
  const result = $('#measure-result'); result.replaceChildren();
  $('#measure-panel').classList.toggle('measuring-from-vessel', Boolean(vessel));
  if (vessel) {
    const name = document.createElement('strong');
    name.textContent = vessel.name;
    result.append(name);
    if (distances.length) {
      const distanceRow = document.createElement('strong');
      distanceRow.textContent = `Total jarak ${total.toFixed(2)} NM`;
      const eta = document.createElement('div');
      eta.textContent = vesselMeasurement(total, vessel);
      const destination = measurePoints.at(-1);
      const waypoint = 'Titik ' + distances.length;
      const from = distances.length === 1 ? 'Kapal' : 'Titik ' + (distances.length - 1);
      const lastLeg = document.createElement('div');
      const destinationLabel = destination.name ? waypoint + ' · ' + destination.name : waypoint;
      lastLeg.textContent = `${from} → ${destinationLabel}: ${distances.at(-1).toFixed(2)} NM`;
      result.append(lastLeg);
      result.append(distanceRow, eta);
    }
  } else if (distances.length) {
    for (const [i, d] of distances.entries()) { const row = document.createElement('span'); row.textContent = `${i+1} → ${i+2}  ${d.toFixed(2)} NM`; result.append(row); }
    const sum = document.createElement('strong'); sum.textContent = `Total  ${total.toFixed(2)} NM`; result.append(sum);
  } else result.textContent = coords.length ? 'Belum ada segmen. Gerakkan kursor untuk melihat preview.' : 'Pilih waypoint atau titik bebas di peta.';
  $('#measure-preview').textContent = vessel
    ? (distances.length ? 'Ketuk peta untuk tambah titik. ETA mengikuti total jarak dengan SOG tetap.' : 'Ketuk peta atau waypoint di daftar untuk menambah titik 1.')
    : (coords.length ? 'Preview segmen berikutnya muncul saat kursor digerakkan.' : 'Pilih kapal, waypoint, atau titik bebas sebagai titik awal.');
  $('#measure-undo').disabled = !coords.length;
}

function measurePoint(point) {
  const selected = {lat:point.lat, lon:point.lon, name:point.name};
  if (!measurePoints.length && point.vessel) selected.vessel = point.vessel;
  measurePoints.push(selected);
  measurePreviewLine?.remove(); measurePreviewLine = null;
  renderMeasurement();
}

function addManualPoint(latlng, index = points.length) {
  remember();
  let number = points.length + 1;
  while (points.some(p => p.name === 'WP ' + number)) number++;
  points.splice(index, 0, { name: 'WP ' + number, lat: latlng.lat, lon: latlng.lng });
  selected = index;
  render();
}

$('#measure-map').onclick = () => {
  if (!map) return;
  if (mapTool === 'measure') return;
  startMapTool('measure');
  $('#measure-panel').hidden = false;
  if (route) draw(false);
  renderMeasurement();
};
$('#measure-undo').onclick = () => { measurePoints.pop(); measurePreviewLine?.remove(); measurePreviewLine = null; renderMeasurement(); };
$('#measure-reset').onclick = () => { measurePoints = []; measurePreviewLine?.remove(); measurePreviewLine = null; renderMeasurement(); };
$('#measure-close').onclick = stopMapTool;
$('#measure-done').onclick = stopMapTool;
$('#manual-route').onclick = () => {
  if (!map) return;
  if (mapTool === 'manual') return stopMapTool();
  if (route?.manual && editing) return startMapTool('manual');
  $('#manual-dialog').showModal();
};
$('#manual-sheets').onclick = () => {
  if (!route?.manual || points.length < 2 || !stats().complete) return;
  if (editing) $('#save').click();
  beginSheetImport({ ...route, points: clone(points), distance: stats().total.toFixed(1) });
};
$('#manual-cancel').onclick = () => $('#manual-dialog').close();
$('#manual-form').onsubmit = event => {
  event.preventDefault();
  const from = $('#manual-from').value.trim(), to = $('#manual-to').value.trim();
  if (!from || !to) return toast('Isi asal dan tujuan.');
  const id = 'local-' + pmlUUID();
  all.push({ id, from, to, title: 'LOKAL ' + from + ' - ' + to,
    vessel: $('#manual-vessel').value.trim() || 'Belum diisi', distance: '0.0',
    status: 'PERLU VERIFIKASI', note: 'Draft manual. Periksa rute sebelum digunakan.',
    points: [], local: true, manual: true });
  $('#manual-dialog').close();
  event.target.reset();
  load(id);
  editing = true;
  startMapTool('manual');
  render();
  toast('Klik peta untuk menambah titik. Klik garis rute untuk menyisipkan waypoint.');
};

function persistAutoDraft(draft) {
  const custom = all.filter(item => typeof item.id === 'string' && item.id !== draft.id);
  try {
    localStorage.setItem('pml-custom-routes', JSON.stringify([...custom,draft]));
  } catch {
    throw Error('Draft belum tersimpan. Periksa izin dan kapasitas penyimpanan browser.');
  }
}

function saveAutoDraftEdits() {
  const draft = {...route,points:clone(points),distance:stats().total.toFixed(1)};
  if (!autoDraftGeometryUnchanged(draft)) {
    draft.autoPassage = {...draft.autoPassage,needsRecheck:true};
    draft.note = 'Draft Auto Passage Plan diubah. Semua segmen perlu diperiksa ulang sebelum review Nakhoda.';
  }
  try {
    persistAutoDraft(draft);
    all[all.findIndex(item => item.id === draft.id)] = draft;
    route = draft;
    render();
    listing();
    toast('Perubahan waypoint tersimpan di browser ini.');
  } catch (error) { toast(error.message); }
}

function autoDraftGeometryUnchanged(draft, waypointList = draft.points) {
  const original = draft.autoPassage.geometry;
  return !draft.autoPassage.needsRecheck && original.length === waypointList.length &&
    original.every(([lat,lon],index) => lat === waypointList[index].lat && lon === waypointList[index].lon);
}

function autoLegStyle(index) {
  if (!route.autoPassage) return {color:'#3045f4'};
  const flags = autoDraftGeometryUnchanged(route,points) ? route.autoPassage.flags[index-1] : ['Geometri berubah'];
  return flags?.length ? {color:'#a76200',dashArray:'6 5'} : {color:'#3045f4'};
}

window.PMLAutoPassage = {
  routes:() => all,
  etaSettings() {
    const speed = Number($('#speed').value);
    const departure = new Date($('#departure').value).getTime();
    return {speed:speed >= 0.1 && speed <= 60 ? speed : 3,departure:Number.isFinite(departure) ? departure : Date.now()};
  },
  save({from,to,candidate,profile,mode,chart}) {
    const {points:waypoints,legs,total} = candidate;
    const draft = {
      id:'auto-' + pmlUUID(), title:'AUTO ' + from + ' - ' + to, from,to,
      vessel:'Tug & barge', status:'PERLU VERIFIKASI', distance:total.toFixed(1),
      note:'Draft Auto Passage Plan untuk review Nakhoda. ' +
        (candidate.review ? candidate.review + ' segmen bergaris putus-putus perlu verifikasi data.' : 'Pemeriksaan awal selesai.'),
      points:waypoints, local:true,
      autoPassage:{mode,profile,source:chart ? {source:chart.source,edition:chart.edition,datum:chart.datum} : null,
        eta:candidate.eta,geometry:waypoints.map(p => [p.lat,p.lon]),flags:legs.map(leg => leg.unknown),
        legs:legs.map(({start,end,ukc,weather}) => ({start,end,ukc,weather}))},
    };
    persistAutoDraft(draft);
    all.push(draft);
    load(draft.id);
    editing = true;
    render();
    toast('Draft tersimpan di browser ini. Waypoint siap diedit untuk review Nakhoda.');
  },
};
function enableAutoPassage() { $('#auto-passage-open').disabled = false; }
if (map) enableAutoPassage();
else window.addEventListener('pml-ready',enableAutoPassage,{once:true});
