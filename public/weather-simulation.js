import {routeWeather} from './pml-weather-route.js?v=4';
import {profile,segmentSpeed,integrate,MODEL} from './weather-eta-core.js?v=8';
import {toSimulationWeather} from './weather-eta-api.js?v=19';
import {createSimulationSampler} from './openmeteo-pandu.js?v=8';
import {renderForceBreakdown} from './weather-eta-ui.js?v=19';
import {orderedPoints,prepareSimulation,snapshotKey,inspectSimulation,toWibInput,parseWibInput} from './weather-simulation-core.js?v=1';
const el=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
const fmt=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}),date=t=>t==null?'Tidak tersedia':fmt.format(new Date(t))+' WIB';
const sn=x=>Number.isFinite(x)?x.toFixed(2)+' kn':'Tidak tersedia';
async function serverChunk(payload,signal,onProgress){
  let response;
  for(let attempt=0;attempt<2;attempt++){
   try{response=await fetch('/api/weather-simulation',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});}
   catch(error){if(attempt||signal.aborted)throw error;onProgress(payload.offset,payload.totalSegments,'retry');continue;}
   if(response.ok||attempt||![429,502,503,504].includes(response.status))break;
   await response.body?.cancel();onProgress(payload.offset,payload.totalSegments,'retry');
  }
  if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.message||'Simulasi Open-Meteo gagal dimulai.');}
  if(!response.body)throw Error('Browser tidak menyediakan aliran progres simulasi. Muat ulang halaman.');
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',part=null,metadata=null;
  function consume(line){if(!line.trim())return;const message=JSON.parse(line);
   if(message.type==='progress')onProgress(message.done,message.total,'progress');
   else if(message.type==='done'){part=message.result;metadata=message.metadata;}
   else if(message.type==='error')throw Error(message.message||'Simulasi Open-Meteo gagal.');
  }
  while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});
   const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines)consume(line);}
  buffer+=decoder.decode();if(buffer.trim())consume(buffer);
  if(!part)throw Error('Sambungan simulasi terputus sebelum hasil diterima.');
  return {part,metadata};
}
async function runServerSimulation(segments,p,start,signal,onProgress){
 // Open-Meteo menerima banyak koordinat dalam satu panggilan. Seluruh titik
 // analisis tetap diproses; batch besar hanya memangkas round-trip/rate limit.
 const chunkSize=64,rows=[],waypoints=[],hourly=[],sources=new Set(),totalDistance=segments.at(-1)?.total;let state=null,range=null,fetchedAt=null,last=null;
 for(let offset=0;offset<segments.length;offset+=chunkSize){
  const chunk=segments.slice(offset,offset+chunkSize),payload={segments:chunk,profile:{condition:p.condition,baseline:p.baseline,vessel:p.vessel,method:p.method},
   start:new Date(start).toISOString(),offset,totalSegments:segments.length,totalDistance,state};
  let part,metadata;
  try{
   const current=Number.isFinite(state?.time)?state.time:start,conservativeHours=chunk.reduce((sum,s)=>sum+s.dist,0)/Math.max(.5,p.baseline*.5)+12;
   const sampler=createSimulationSampler(chunk,{from:current-3600000,to:current+conservativeHours*3600000,signal});
   part=await integrate(chunk,p,start,async(segment,time)=>{
    const point=await sampler.sample(segment,time);if(!point.complete)throw Error('Cuaca belum lengkap: '+point.missing.join(', '));return toSimulationWeather(point);
   },signal,(done,total)=>onProgress(done,total,'progress'),{...state,total:totalDistance,progressOffset:offset,progressTotal:segments.length});
   metadata=sampler.metadata;
   if(!part.complete&&/Failed to fetch|Load failed|NetworkError|HTTP (429|5\d\d)/i.test(part.reason)){
    onProgress(offset,segments.length,'retry');
    try{({part,metadata}=await serverChunk(payload,signal,onProgress));}
    catch(error){if(signal.aborted)throw error;}
   }
  }catch(error){
   if(signal.aborted)throw error;onProgress(offset,segments.length,'retry');
   try{({part,metadata}=await serverChunk(payload,signal,onProgress));}
   catch(serverError){throw Error('Browser Open-Meteo: '+error.message+' · Server Open-Meteo: '+serverError.message);}
  }
  rows.push(...part.rows);waypoints.push(...part.waypoints);hourly.push(...part.hourly);state=part.state;last=part;
  for(const source of metadata?.sources||[])sources.add(source);
  if(metadata?.range)range=range?{from:Math.min(range.from,metadata.range.from),to:Math.max(range.to,metadata.range.to)}:metadata.range;
  fetchedAt=Math.max(fetchedAt||0,metadata?.fetchedAt||0);
  if(!part.complete)break;
 }
 if(!last)throw Error('Sambungan simulasi terputus sebelum hasil diterima.');
 return {result:{...last,rows,waypoints,hourly},metadata:{range,fetchedAt,locations:rows.length,sources:[...sources]}};
}
const dialog=el('dialog');dialog.id='simulation-dialog';dialog.className='voyage-dialog';dialog.setAttribute('aria-label','Simulasi Passage Plan');
const header=el('header'),title=el('strong','SIMULASI · ETA Pandu Cuaca'),headActions=el('div'),body=el('div');
const minimize=button('−',()=>{const on=dialog.classList.toggle('simulation-minimized');body.hidden=on;minimize.textContent=on?'+':'−';minimize.setAttribute('aria-label',on?'Perluas simulasi':'Minimize simulasi');});minimize.setAttribute('aria-label','Minimize simulasi');
const close=button('×',()=>dialog.close());close.setAttribute('aria-label','Tutup simulasi');const expand=button('⛶',()=>{const on=dialog.classList.toggle('simulation-expanded');expand.textContent=on?'↙':'⛶';expand.setAttribute('aria-pressed',String(on));});expand.setAttribute('aria-label','Perbesar simulasi');headActions.append(minimize,expand,close);header.append(title,headActions);dialog.append(header,body);document.querySelector('.mapwrap').append(dialog);
let dispose=null;
dialog.addEventListener('close',()=>{dispose?.();dispose=null;});
dialog.addEventListener('keydown',e=>{if(e.key==='Escape')dialog.close();});
function openSimulation(){
 dispose?.();dispose=null;body.hidden=false;dialog.classList.remove('simulation-minimized');minimize.textContent='−';minimize.setAttribute('aria-label','Minimize simulasi');body.replaceChildren();
 if(typeof route==='undefined'||!route||typeof map==='undefined'||!map||!Array.isArray(points)||points.length<2){body.append(el('p','Buka passage plan dengan minimal dua waypoint terlebih dahulu.'));if(!dialog.open)dialog.show();return;}
 const source={id:route.id,title:route.title,points:points.map(p=>({...p}))},signature=snapshotKey(route,points),layer=L.layerGroup().addTo(map);
 let controller=null,serial=0,result=null,forecastMetadata=null,trip=null,p=null,start=null,marker=null,currentInspection=null,updateSummary=null;
 body.append(el('p','SIMULASI · '+source.title),el('p','Snapshot waypoint yang sedang tampil, termasuk draft edit. Pilih waktu WIB; hasil adalah proyeksi, bukan posisi kapal aktual.'));
 const reload=button('Muat ulang rute aktif',openSimulation);body.append(reload);
 const form=el('form'),grid=el('div');grid.className='voyage-grid';form.append(grid);
 function field(label,type,value){const box=el('label',label),e=el(type==='select'?'select':'input');if(type!=='select')e.type=type;e.value=value??'';e.setAttribute('aria-label',label);box.append(e);grid.append(box);return e;}
 const direction=field('Arah perjalanan','select');for(const [v,t]of [['forward','Sesuai urutan waypoint'],['reverse','Urutan terbalik']]){const o=el('option',t);o.value=v;direction.append(o);}
 const waypoint=field('Waypoint awal','select');
 function choices(){waypoint.replaceChildren();orderedPoints(source.points,direction.value).slice(0,-1).forEach((wp,i)=>{const o=el('option','WP '+(wp.sourceIndex+1)+' · '+wp.name);o.value=i;waypoint.append(o);});}
 choices();const departure=field('Keberangkatan WIB','datetime-local');departure.required=true;departure.min='1940-01-01T00:00';
 const workspaceStart=Date.parse(document.getElementById('departure').value);departure.value=toWibInput(Number.isFinite(workspaceStart)?workspaceStart:Date.now());
 const condition=field('Kondisi tongkang','select');for(const [v,t]of [['loaded','Loaded / isi · 3,4 kn'],['ballast','Ballast / kosong · 4,4 kn']]){const o=el('option',t);o.value=v;condition.append(o);}
 const routeSpeed=field('Speed standar / KPI (kn)','number',document.getElementById('speed')?.value||'3.4');
 routeSpeed.min='0.1';routeSpeed.max='60';routeSpeed.step='0.1';routeSpeed.required=true;
 const routeInterval=field('Interval sampling (NM)','number','30');routeInterval.min='1';routeInterval.step='1';
 const limits=['Batas wind (kt)','Batas wave (m)','Batas current (kt)'].map(label=>{
  const input=field(label,'number','');input.min='0.1';input.step='0.1';return input;
 });
 const vessel=field('Kategori kapal','select','Tug-Barge');for(const v of ['Tug-Barge','General Cargo/Bulk','Tanker','Container']){const o=el('option',v);o.value=v;vessel.append(o);}
 const method=field('Metode speed loss','select','BERBOBOT');for(const [v,t]of [['BERBOBOT','Berbobot · default sheet'],['ADITIF','Aditif · hasil tersimpan lama']]){const o=el('option',t);o.value=v;method.append(o);}
 form.append(el('p','Parameter mengikuti PANDU CUACA 1.9: tabel Beaufort, Sea State, faktor arah, arus, dan bobot kondisi. Seluruh proses Pandu Cuaca memakai Open-Meteo Weather + Marine; backdate memakai reanalysis ERA5 / ERA5-Ocean melalui Open-Meteo.'));
 const actions=el('div');actions.className='voyage-actions';const run=el('button','Hitung simulasi');run.type='submit';actions.append(button('Cek cuaca sepanjang rute',checkRouteWeather),run,button('Batalkan',()=>invalidate('Perhitungan dibatalkan.')));form.append(actions);body.append(form);
 const coverage=el('p','Cakupan Open-Meteo diperiksa saat Hitung simulasi.'),output=el('section');coverage.className='simulation-coverage';output.className='weather-eta-output';output.setAttribute('aria-live','polite');body.append(el('small','Hitung ETA memakai Open-Meteo Weather + Marine. Tanggal lampau memakai ERA5 / ERA5-Ocean melalui Open-Meteo; data adalah keluaran model, bukan pengukuran kapal.'),coverage,button('Gunakan waktu sekarang',()=>{departure.value=toWibInput(Date.now());invalidate();}),output);
 function invalidate(message='Parameter berubah. Hasil perlu dihitung ulang.'){
  updateSummary=null;
  window.dispatchEvent(new CustomEvent('pml:weather-fuel',{detail:null}));serial++;controller?.abort();controller=null;result=null;forecastMetadata=null;trip=null;p=null;start=null;marker=null;currentInspection=null;layer.clearLayers();run.disabled=false;output.replaceChildren(el('p',message));
 }
 function metadata(){const m=forecastMetadata;if(!m?.range)return;coverage.textContent='Slot Open-Meteo yang dipakai: '+date(m.range.from)+' — '+date(m.range.to)+' · '+m.locations+' sampel cuaca. Kelengkapan diperiksa pada setiap langkah.';}
 function parameters(){return prepareSimulation(source.points,{direction:direction.value,startIndex:Number(waypoint.value)});}
 direction.onchange=()=>{choices();invalidate();};waypoint.onchange=()=>{invalidate();};
 condition.onchange=()=>invalidate();for(const x of [routeSpeed,vessel,method])x.onchange=x.oninput=()=>invalidate();departure.oninput=()=>{invalidate();};
 const routeChanged=()=>{if(snapshotKey(route,points)!==signature)invalidate('Passage plan atau draft di layar berubah. Muat ulang rute aktif sebelum menghitung lagi.');};
 window.addEventListener('pml:route-view-change',routeChanged);
 form.onsubmit=async e=>{
  e.preventDefault();invalidate('Menyiapkan simulasi…');controller=new AbortController();const token=++serial,{signal}=controller;run.disabled=true;
  try{
   if(snapshotKey(route,points)!==signature)throw Error('Rute aktif berubah. Klik Muat ulang rute aktif.');
   trip=parameters();p=profile(condition.value,Number(routeSpeed.value),vessel.value,method.value);start=parseWibInput(departure.value);
   output.textContent='Memuat Open-Meteo dan menghitung segmen 0/'+trip.segments.length+'…';
   const simulation=await runServerSimulation(trip.segments,p,start,signal,(done,total,state)=>{if(token===serial)output.textContent=(state==='retry'?'Mengulang sambungan cuaca · segmen ':'Menghitung Pandu Cuaca · segmen ')+done+'/'+total+'…';});
   if(token!==serial||signal.aborted)return;result=simulation.result;forecastMetadata=simulation.metadata;metadata();showResult(token,signal);
  }catch(error){if(token===serial&&!signal.aborted){metadata();output.replaceChildren(el('p',error.message));}}
  finally{if(token===serial)run.disabled=false;}
 };
 async function checkRouteWeather(){
  invalidate('Menyiapkan titik prakiraan…');controller=new AbortController();
  const token=++serial,{signal}=controller;
  try{
   if(snapshotKey(route,points)!==signature)throw Error('Rute aktif berubah. Klik Muat ulang rute aktif.');
   const departureTime=parseWibInput(departure.value);
   const rows=await routeWeather(parameters().points,{
    start:departureTime,speed:Number(routeSpeed.value),interval:Number(routeInterval.value),signal,
    onProgress:(done,total)=>{if(token===serial)output.textContent='Memeriksa cuaca '+done+'/'+total+' titik…';}
   });
   if(token!==serial||signal.aborted)return;
   output.replaceChildren(el('h3','Prakiraan sepanjang rute'),el('p',
    'ETA memakai kecepatan rencana '+routeSpeed.value+' kn. Data Wind, Wave, dan Current memakai Open-Meteo pada setiap titik.'));
   const table=el('table'),head=el('thead'),header=el('tr'),body=el('tbody');
   for(const text of ['Titik / NM','ETA (WIB)','Wind (kt)','Wave (m)','Current (kt)','Perhatian'])header.append(el('th',text));
   head.append(header);table.append(head,body);
   for(const row of rows){
    const tr=el('tr'),flags=[];
    tr.append(el('td',row.name+' · '+row.distance.toFixed(1)),el('td',date(row.eta)));
    row.data.forEach((entry,i)=>{
     const names=['Wind','Wave','Current'];
     if(!entry){flags.push(names[i]+' unavailable');tr.append(el('td','Unavailable'));return;}
     if(entry.state==='Stale')flags.push(names[i]+' stale');
     if(Number(limits[i].value)>0&&entry.magnitude>=Number(limits[i].value))flags.push(names[i]+' mencapai batas');
     const direction=entry.direction==null?'':(i===2?' menuju ':' dari ')+Math.round(entry.direction)+'°';
     const cell=el('td',entry.magnitude.toFixed(1)+direction+
      (i===1&&entry.period!==null?' · '+entry.period.toFixed(1)+' s':''));
     cell.append(el('small',' · '+entry.source+' · '+date(entry.at)+' · '+entry.state+
      (entry.ageHours==null?'':' · cache '+Math.max(0,Math.round(entry.ageHours*60))+' mnt')));
     tr.append(cell);
    });
    tr.append(el('td',flags.join(' · ')||'—'));body.append(tr);
   }
   const scroll=el('div');scroll.style.overflowX='auto';scroll.append(table);output.append(scroll);
  }catch(error){if(token===serial&&!signal.aborted)output.replaceChildren(el('p',error.message));}
 }
 for(const input of [routeSpeed,routeInterval,...limits])input.oninput=()=>invalidate();
 function showResult(token,signal){
  window.dispatchEvent(new CustomEvent('pml:weather-fuel',{detail:{complete:result.complete,hours:result.complete?(result.eta-start)/3600000:null,routeKey:signature,label:trip.points[0].name+' → '+trip.points.at(-1).name}}));
  output.replaceChildren(el('h3',result.complete?'SIMULASI · Hasil ETA Pandu Cuaca':'SIMULASI · Hasil parsial'));
  output.append(el('p',source.title+' · mulai '+trip.points[0].name+' · '+date(start)+' · '+p.condition+' · '+p.vessel+' · KPI '+p.baseline+' kn · '+p.method),el('p','ETA KPI: '+date(result.standardEta)));
  if(result.complete)output.append(el('strong','ETA Pandu Cuaca: '+date(result.eta)));
  else {const failed=trip.segments[result.failedIndex];output.append(el('p',(failed?'Berhenti menuju '+failed.waypoint+' · '+date(result.failedAt)+' · '+failed.lat.toFixed(4)+', '+failed.lon.toFixed(4)+' · ':'')+result.reason+' · tercakup '+result.covered.toFixed(1)+' / '+result.total.toFixed(1)+' NM. ETA akhir belum tersedia.'));}
  if(forecastMetadata?.recoveredSamples)output.append(el('small','Celah pendek data diinterpolasi dari dua jam valid pada titik yang sama (jarak maksimum 3 jam).'));
  const summary=el('section');summary.className='simulation-summary';output.append(summary);
  const renderSummary=()=>{const h=(result.standardEta-start)/3600000,c=result.complete?(result.eta-start)/3600000:null,read=id=>{const v=document.getElementById(id)?.value;return v?.trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;},me=read('fuel-me'),ae=read('fuel-ae'),n=v=>v.toLocaleString('id-ID',{maximumFractionDigits:2}),fuel=t=>t==null?'Belum tersedia':me==null||ae==null?'Isi total ME dan AE':n(t*(me+ae))+' L (ME '+n(t*me)+' · AE '+n(t*ae)+')';summary.replaceChildren(el('h3','Ringkasan sailing & fuel'),el('p','KPI: '+n(h)+' jam · Fuel '+fuel(h)),el('p','Pandu Cuaca: '+(c==null?'Parsial; durasi akhir belum tersedia':n(c)+' jam')+' · Fuel '+fuel(c)),el('strong',c==null?'Selisih akhir belum tersedia.':'Selisih: '+n(Math.abs(c-h))+' jam '+(c>=h?'lebih lama':'lebih cepat')+(me!=null&&ae!=null?' · Fuel '+n(Math.abs((c-h)*(me+ae)))+' L '+(c>=h?'lebih banyak':'lebih sedikit'):'')),el('small','Konsumsi ME/AE tetap sesuai input L/jam; hanya durasi sailing yang berubah.'));};updateSummary=renderSummary;renderSummary();
  const table=el('table'),thead=el('thead'),tr=el('tr');for(const label of ['Waypoint','KPI (WIB)','Pandu Cuaca (WIB)'])tr.append(el('th',label));thead.append(tr);table.append(thead);const tbody=el('tbody');
  const reached=new Map(result.waypoints.map(w=>[w.name+'|'+w.distance.toFixed(6),w]));
  for(const s of trip.segments.filter(s=>s.end)){const wp=reached.get(s.waypoint+'|'+s.total.toFixed(6)),row=el('tr');[s.waypoint,date(start+s.total/p.baseline*3600000),wp?date(wp.eta):result.complete?'Tidak tersedia':'Belum tercapai · simulasi parsial'].forEach(v=>row.append(el('td',v)));tbody.append(row);}table.append(tbody);output.append(table);
  const inspection=el('section');inspection.className='simulation-inspector';const label=el('label','Periksa waktu WIB'),clock=el('input');clock.type='datetime-local';clock.value=toWibInput(start);label.append(clock);const inspectStatus=el('div');inspectStatus.setAttribute('aria-live','polite');inspection.append(label,button('Periksa waktu',()=>inspect(clock.value)),button('Tunjukkan titik di peta',()=>{if(currentInspection?.position){map.panTo([currentInspection.position.lat,currentInspection.position.lon]);if(!dialog.classList.contains('simulation-minimized'))minimize.click();}}),inspectStatus);output.append(inspection);
  async function inspect(value,exactTime){
   const check=++inspectionSerial;try{
    const time=exactTime??parseWibInput(value),view=inspectSimulation(result,time,start,trip.points[0]);currentInspection=view;
    if(marker){layer.removeLayer(marker);marker=null;}inspectStatus.replaceChildren();
    if(view.state==='uncovered'){inspectStatus.textContent='Waktu ini di luar bagian perjalanan yang berhasil dihitung. Posisi dan cuaca tidak diterbitkan.';return;}
    let weather=null,speedResult=null;
    if(view.state==='sailing'){const location={lat:view.row.lat,lon:view.row.lon};const point=await createSimulationSampler([location],{from:time,to:time,signal}).sample(location,time);if(!point.complete)throw Error(view.waypoint+' · '+date(time)+' · '+point.missing.join(', '));weather=toSimulationWeather(point);if(check!==inspectionSerial||token!==serial||signal.aborted)return;speedResult=segmentSpeed(p,weather,view.course);}
    else if(view.state==='before')inspectStatus.append(el('p','Kapal belum berangkat pada waktu ini.'));
    else inspectStatus.append(el('p','Simulasi sudah tiba di tujuan.'));
    if(check!==inspectionSerial||token!==serial||signal.aborted)return;
    const heading='SIMULASI · '+date(time),pos=view.position;marker=L.marker([pos.lat,pos.lon],{icon:L.divIcon({className:'simulation-marker',html:'◆',iconSize:[24,24],iconAnchor:[12,12]}),title:heading}).addTo(layer).bindTooltip(heading,{permanent:true,direction:'top',className:'simulation-label'});
    inspectStatus.append(el('strong',heading),el('p',pos.lat.toFixed(5)+', '+pos.lon.toFixed(5)));
    const popup=el('div');popup.append(el('strong',heading));
    if(weather){const text='Menuju '+view.waypoint+' · arah '+view.course.toFixed(0)+'° · laju '+sn(speedResult.blocked?null:speedResult.sog)+' · sisa '+view.remaining.toFixed(1)+' NM';inspectStatus.append(el('p',text),el('p','Angin '+sn(weather.wind)+' dari '+weather.windFrom.toFixed(0)+'° · arus '+sn(weather.current)+' ke '+weather.currentTo.toFixed(0)+'° · gelombang '+weather.wave.toFixed(2)+' m · periode '+(weather.period==null?'Tidak tersedia':weather.period.toFixed(1)+' s')),el('small','Posisi diinterpolasi dalam langkah perjalanan. Laju di atas memakai cuaca pada jam yang dipilih; rata-rata langkah '+sn(view.averageSog)+'. Titik API '+view.row.lat.toFixed(4)+', '+view.row.lon.toFixed(4)+'.'),renderForceBreakdown(p,weather,view.course));popup.append(el('p',text));}
    marker.bindPopup(popup,{maxWidth:260});
   }catch(error){if(token===serial&&!signal.aborted)inspectStatus.textContent=error.message;}
  }
  let inspectionSerial=0;inspect(clock.value);
  const timeline=el('details');timeline.append(el('summary','Proyeksi setiap jam dan tiba ('+result.hourly.length+' titik)'));const list=el('div');list.className='weather-hourly-list';
  for(const row of result.hourly){const w=row.weather,card=el('article');card.className='weather-hourly-row';card.append(el('strong',date(row.time)+(row.arrival?' · TIBA':'')),el('p',row.lat.toFixed(5)+', '+row.lon.toFixed(5)+' · '+sn(row.sog)+' · sisa '+row.remaining.toFixed(1)+' NM'),el('p','Angin '+sn(w.wind)+' dari '+w.windFrom.toFixed(0)+'° · arus '+sn(w.current)+' ke '+w.currentTo.toFixed(0)+'° · gelombang '+w.wave.toFixed(2)+' m'),button('Periksa titik ini',()=>{clock.value=toWibInput(row.time);inspect(clock.value,row.time);inspection.scrollIntoView({block:'nearest'});}),renderForceBreakdown(p,w,row.course));list.append(card);}timeline.append(list);output.append(timeline);
  const note=el('details');note.append(el('summary','Asumsi & sumber'),el('p','Sumber cuaca Pandu Cuaca: Open-Meteo Weather + Marine · '+MODEL.version+'. Rumus speed loss mengikuti parameter sheet; bukan hasil pengukuran kecepatan aktual kapal. Periode gelombang tidak dipakai. Hasil adalah estimasi berbasis model, tidak mencakup waktu tunggu, hambatan lokal/tug/towline secara rinci, atau keputusan nakhoda. Titik prakiraan di tengah segmen ≤2 NM.'));output.append(note);
 }
 const ratesChanged=()=>updateSummary?.();document.getElementById('fuel-me')?.addEventListener('input',ratesChanged);document.getElementById('fuel-ae')?.addEventListener('input',ratesChanged);
 dispose=()=>{document.getElementById('fuel-me')?.removeEventListener('input',ratesChanged);document.getElementById('fuel-ae')?.removeEventListener('input',ratesChanged);serial++;controller?.abort();window.removeEventListener('pml:route-view-change',routeChanged);layer.clearLayers();map.removeLayer(layer);};
 if(!dialog.open)dialog.show();map.getContainer().scrollIntoView({block:'center'});
}
const openButton=button('ETA Pandu Cuaca',openSimulation);openButton.id='weather-simulation-open';openButton.className='weather-sim-button';document.querySelector('.voyage .arrival').append(openButton);
const mapButton=button('ETA Pandu Cuaca · Simulasi',openSimulation);document.querySelector('.maptools').append(mapButton);
