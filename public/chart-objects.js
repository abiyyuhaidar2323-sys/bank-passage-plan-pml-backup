/* Geographic objects only: no inferred fairways, buoy numbers or anchorage buffers. */
const osmAreaMinZoom = 10;
function chartObjectType(p){return String(p['seamark:type']||p.subtype||p.type||'');}
function chartObjectGroup(type){return /anchorage|anchor_berth/.test(type)?'anchorage':/buoy|beacon|light/.test(type)?'marks':'areas';}
function chartFeatureGeoJSON(f,z,x,y){
 const convert=r=>r.map(([a,b])=>{const ll=chartLatLon(a,b,f.extent,z,x,y);return [ll.lon,ll.lat];});
 if(f.type===2)return {type:'Feature',properties:{...f.tags},geometry:{type:'MultiLineString',coordinates:f.geometry.map(convert)}};
 const polygons=[],outline=[];let exteriorSign=0;
 for(const ring of f.geometry){
  let area=0;for(let i=1;i<ring.length;i++)area+=ring[i-1][0]*ring[i][1]-ring[i][0]*ring[i-1][1];
  if(!area)continue;const sign=Math.sign(area);if(!exteriorSign)exteriorSign=sign;
  if(sign===exteriorSign)polygons.push([convert(ring)]);else if(polygons.length)polygons.at(-1).push(convert(ring));
  for(let i=1;i<ring.length;i++){const [a,b]=[ring[i-1],ring[i]],e=f.extent;
   // Never portray a vector-tile clipping edge as a real chart boundary.
   if((a[0]<=0&&b[0]<=0)||(a[0]>=e&&b[0]>=e)||(a[1]<=0&&b[1]<=0)||(a[1]>=e&&b[1]>=e))continue;
   outline.push(convert([a,b]));
  }
 }
 return {type:'Feature',properties:{...f.tags,_chart_outline:outline},geometry:{type:'MultiPolygon',coordinates:polygons}};
}
function validateChartImport(data){
 if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||data.features.length>2000)throw Error('Gunakan FeatureCollection, maksimum 2.000 objek.');
 let count=0;
 function position(c){if(!Array.isArray(c)||c.length<2||!c.every(Number.isFinite)||c[0]<94||c[0]>142||c[1]<-12||c[1]>7)throw Error('Koordinat [longitude, latitude] harus dalam cakupan Indonesia.');if(++count>100000)throw Error('Maksimum 100.000 vertex.');}
 function list(c,min,fn){if(!Array.isArray(c)||c.length<min)throw Error('Struktur atau jumlah koordinat tidak valid.');c.forEach(fn);}
 const line=c=>list(c,2,position),ring=c=>{list(c,4,position);if(c[0][0]!==c.at(-1)[0]||c[0][1]!==c.at(-1)[1])throw Error('Ring polygon harus tertutup.');};
 const polygon=c=>list(c,1,ring),validators={Point:position,MultiPoint:c=>list(c,1,position),LineString:line,MultiLineString:c=>list(c,1,line),Polygon:polygon,MultiPolygon:c=>list(c,1,polygon)};
 for(const f of data.features){
  const p=f?.properties,g=f?.geometry;if(f?.type!=='Feature'||!g||!Object.hasOwn(validators,g.type)||!p||!chartObjectType(p))throw Error('Objek wajib memiliki geometry dan properties.type.');
  if(!['source','source_date','permission'].every(k=>typeof p[k]==='string'&&p[k].trim())||!['verified','unverified'].includes(p.verification)||p.datum!=='WGS84')throw Error('Wajib: source, source_date, permission, verification (verified/unverified), datum WGS84.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(p.source_date)||!Number.isFinite(Date.parse(p.source_date))||new Date(p.source_date).toISOString().slice(0,10)!==p.source_date)throw Error('source_date harus tanggal valid YYYY-MM-DD.');
  validators[g.type](g.coordinates);
 }
 return data;
}
function chartObjectStyle(type,local=false){return {color:local?'#9255bd':/fairway|dredged/.test(type)?'#437e92':/cable|restricted|anchorage|tss|separation|pipeline|recommended|navigation_line/.test(type)?'#c42cba':'#535e67',weight:1.5,dashArray:/restricted|anchorage|cable|pipeline|recommended|navigation/.test(type)?'7 5':null,fillOpacity:.05};}
function chartPopupOptions(map){const size=map.getSize();return {maxWidth:280,maxHeight:Math.min(260,Math.round(size.y*.35)),autoPanPaddingTopLeft:L.point(12,size.x<700?200:90),autoPanPaddingBottomRight:L.point(12,100)};}
function createChartObjects(map,getFlags){
 const group=L.layerGroup().addTo(map);let source=[],internal={type:'FeatureCollection',features:[]};
 const esc=s=>String(s??'belum tersedia').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 try{internal=validateChartImport(JSON.parse(localStorage.getItem('pml-internal-chart-v1')||'null'));}catch{}
 function popup(p,type,local,ll){return '<div class="chart-popup"><small>'+ (local?'DATA INTERNAL PML':'OBJEK OSM · KOMUNITAS')+'</small><h4>'+esc(p['seamark:name']||p.name||type)+'</h4><p>Jenis: '+esc(type)+'<br>Nomor: '+esc(p['seamark:ref']||p.ref)+'<br>Koordinat titik klik: '+ll.lat.toFixed(6)+', '+ll.lng.toFixed(6)+'<br>Lampu: '+esc(chartLightDescription(p)||null)+'<br>Sumber: '+esc(p.source||'Open Waters / OpenStreetMap')+'<br>Tanggal sumber: '+esc(p.source_date||p['source:date']||null)+'<br>Status: '+esc(local?p.verification:'belum diverifikasi otoritas')+'<br>Kategori: '+esc(p.category||p['seamark:'+type+':category']||null)+'<br>Pembatasan: '+esc(p.restriction||p['seamark:restricted_area:restriction']||null)+'</p><small>Bukan penetapan alur aman. Status verifikasi tidak menjadikan data sebagai chart resmi.</small></div>';}
 let internalFeatures = new Set(internal.features);
 const layers = new WeakMap();
 const visible = new Set();
 function draw(){
  const flags=getFlags(), viewport=map.getBounds(), wanted=new Set(), labelBoxes=[];
  const showOsmAreas=map.getZoom()>=osmAreaMinZoom;
  let shown=0;
  for(const f of flags.active?[...source,...internal.features]:[]){
   const local=internalFeatures.has(f);
   const p=f.properties,type=chartObjectType(p),category=chartObjectGroup(type);if(!flags[category])continue;
   if(!local&&category==='areas'&&!showOsmAreas)continue;
   if(!local&&f.geometry.type==='Point')continue; // native point renderer owns OSM symbols
   let layer=layers.get(f);
   if(!layer){
   layer=L.geoJSON(f,{bubblingMouseEvents:false,style:()=>({...chartObjectStyle(type,local),stroke:!p._chart_outline}),pointToLayer:(feature,ll)=>L.marker(ll,{icon:L.divIcon({className:'seamark-symbol chart-internal-symbol',html:chartSymbol({...p,'seamark:type':type})||'<span>◇</span>',iconSize:[30,30]})})});
   if(!local&&p._chart_outline?.length)L.geoJSON({type:'Feature',properties:{},geometry:{type:'MultiLineString',coordinates:p._chart_outline}},{bubblingMouseEvents:false,style:chartObjectStyle(type)}).addTo(layer);
   layer.on('click', event => {
    if (typeof mapTool !== 'undefined' && mapTool === 'measure') {
     const point = event.latlng.wrap();
     measurePoint({lat:point.lat, lon:point.lng});
     return;
    }
    L.popup(chartPopupOptions(map)).setLatLng(event.latlng).setContent(popup(p,type,!!local,event.latlng)).openOn(map);
   });
   layers.set(f,layer);
   }
   const bounds=layer.getBounds();
   if(bounds.isValid()&&!viewport.intersects(bounds))continue;
   if(shown>=400)break;
   shown++;
   if(local){
    const name=p['seamark:name']||p.name,ref=p['seamark:ref']||p.ref;
    const label=[name,ref&&ref!==name?ref:null].filter(Boolean).join(' · ');
    layer.eachLayer(child=>{
     if(!child.getLatLng)return;
     const pos=map.latLngToContainerPoint(child.getLatLng()), width=Math.min(220,label.length*6+16);
     const show=flags.numbersNames&&map.getZoom()>=10&&label&&!labelBoxes.some(b=>Math.abs(b.x-pos.x)<Math.max(b.w,width)&&Math.abs(b.y-pos.y)<22);
     if(show){
      labelBoxes.push({x:pos.x,y:pos.y,w:width});
      if(!child.getTooltip())child.bindTooltip(esc(label),{permanent:true,direction:'right',className:'chart-internal-label'});
     }else if(child.getTooltip())child.unbindTooltip();
    });
   }
   wanted.add(layer);
   if(!visible.has(layer))group.addLayer(layer);
  }
  for(const layer of visible)if(!wanted.has(layer))group.removeLayer(layer);
  visible.clear();
  for(const layer of wanted)visible.add(layer);
  return shown;
 }
 return {setTiles(list){source=list;draw();},redraw:draw,import(data){const next=validateChartImport(data);localStorage.setItem('pml-internal-chart-v1',JSON.stringify(next));internal=next;internalFeatures=new Set(next.features);draw();return internal.features.length;},clear(){internal={type:'FeatureCollection',features:[]};internalFeatures.clear();localStorage.removeItem('pml-internal-chart-v1');draw();}};
}
