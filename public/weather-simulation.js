import {actualSog,passageSpeedLoss} from './pml-passage-speed-loss.js?v=2';
import {routeWeather} from './pml-weather-route.js?v=6';
import {profile,segmentSpeed,MODEL} from './weather-eta-core.js?v=8';
import {toSimulationWeather,describeWaveEstimate} from './weather-eta-api.js?v=20';
import {renderForceBreakdown} from './weather-eta-ui.js?v=20';
import {runServerSimulation} from './pml-simulation-client.js?v=2';
import {orderedPoints,prepareSimulation,snapshotKey,inspectSimulation,toWibInput,parseWibInput} from './weather-simulation-core.js?v=1';
const el=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
const fmt=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}),date=t=>t==null?'Tidak tersedia':fmt.format(new Date(t))+' WIB';
const weatherLabels={windSpeed:'Kecepatan angin',windDirection:'Arah angin',waveHeight:'Tinggi gelombang',waveDirection:'Arah gelombang',currentSpeed:'Kecepatan arus',currentDirection:'Arah arus'};
const sn=x=>Number.isFinite(x)?x.toFixed(2)+' kn':'Tidak tersedia';
const dialog=el('dialog');dialog.id='simulation-dialog';dialog.className='voyage-dialog';dialog.setAttribute('aria-label','Simulasi Passage Plan');
const header=el('header'),title=el('strong','SIMULASI · ETA Pandu Cuaca'),headActions=el('div'),body=el('div');
const minimize=button('−',()=>{const on=dialog.classList.toggle('simulation-minimized');body.hidden=on;minimize.textContent=on?'+':'−';minimize.setAttribute('aria-label',on?'Perluas simulasi':'Minimize simulasi');});minimize.setAttribute('aria-label','Minimize simulasi');
const close=button('×',()=>dialog.close());close.setAttribute('aria-label','Tutup simulasi');const expand=button('⛶',()=>{const on=dialog.classList.toggle('simulation-expanded');expand.textContent=on?'↙':'⛶';expand.setAttribute('aria-pressed',String(on));});expand.setAttribute('aria-label','Perbesar simulasi');headActions.append(minimize,expand,close);header.append(title,headActions);dialog.append(header,body);document.querySelector('.mapwrap').append(dialog);
let dispose=null, aisVessels=[];
window.addEventListener('pml:fleet-update',event=>{aisVessels=event.detail.vessels??[];});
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
 form.append(el('p','Parameter mengikuti PANDU CUACA 1.9: tabel Beaufort, Sea State, faktor arah, arus, dan bobot kondisi. Seluruh proses Pandu Cuaca memakai API PML dengan pemilihan sumber sesuai waktu segmen.'));
 const aisVessel=field('Kapal untuk pembanding AIS','select');
 const none=el('option','Pilih kapal (opsional)');none.value='';aisVessel.append(none);
 for(const ship of aisVessels){const option=el('option',ship.name);option.value=ship.id;aisVessel.append(option);}
 const actions=el('div');actions.className='voyage-actions';const run=el('button','Hitung ETA dinamis');run.type='submit';const loss=button('Hitung speed loss rencana',checkSpeedLoss);actions.append(loss,run,button('Cek cuaca sepanjang rute',checkRouteWeather),button('Batalkan',()=>invalidate('Perhitungan dibatalkan.')));form.append(actions);body.append(form);
 const coverage=el('p','Cakupan PML Weather diperiksa saat Hitung simulasi.'),output=el('section');coverage.className='simulation-coverage';output.className='weather-eta-output';output.setAttribute('aria-live','polite');body.append(el('small','Hitung ETA memakai API PML. Tanggal lampau mengutamakan ERA5/ERA5T dan memakai Copernicus Marine untuk arus. Bila angin atau gelombang ERA5 kosong, API PML mencoba model yang mencakup jam sampel. Mulai 00.00 WIB hari ini memakai prakiraan PML.'),coverage,button('Gunakan waktu sekarang',()=>{departure.value=toWibInput(Date.now());invalidate();}),output);
 function invalidate(message='Parameter berubah. Hasil perlu dihitung ulang.'){
  updateSummary=null;
  window.dispatchEvent(new CustomEvent('pml:weather-fuel',{detail:null}));serial++;controller?.abort();controller=null;result=null;forecastMetadata=null;trip=null;p=null;start=null;marker=null;currentInspection=null;layer.clearLayers();run.disabled=false;loss.disabled=false;output.replaceChildren(el('p',message));
 }
 function metadata(){const m=forecastMetadata;if(!m?.range)return;coverage.textContent='Slot PML Weather yang dipakai: '+date(m.range.from)+' — '+date(m.range.to)+' · '+m.locations+' sampel cuaca. Kelengkapan diperiksa pada setiap langkah.';}
 function parameters(){return prepareSimulation(source.points,{direction:direction.value,startIndex:Number(waypoint.value)});}
 direction.onchange=()=>{choices();invalidate();};waypoint.onchange=()=>{invalidate();};
 condition.onchange=()=>invalidate();aisVessel.onchange=()=>invalidate();for(const x of [routeSpeed,vessel,method])x.onchange=x.oninput=()=>invalidate();departure.oninput=()=>{invalidate();};
 const routeChanged=()=>{if(snapshotKey(route,points)!==signature)invalidate('Passage plan atau draft di layar berubah. Muat ulang rute aktif sebelum menghitung lagi.');};
 window.addEventListener('pml:route-view-change',routeChanged);
 form.onsubmit=async e=>{
  e.preventDefault();invalidate('Menyiapkan simulasi…');controller=new AbortController();const token=++serial,{signal}=controller;run.disabled=true;
  try{
   if(snapshotKey(route,points)!==signature)throw Error('Rute aktif berubah. Klik Muat ulang rute aktif.');
   trip=parameters();p=profile(condition.value,Number(routeSpeed.value),vessel.value,method.value);start=parseWibInput(departure.value);
   output.textContent='Memuat PML Weather dan menghitung segmen 0/'+trip.segments.length+'…';
   const simulation=await runServerSimulation(trip.segments,p,start,signal,(done,total,state)=>{if(token===serial)output.textContent=(state==='retry'?'Mengulang sambungan cuaca · segmen ':'Menghitung Pandu Cuaca · segmen ')+done+'/'+total+'…';},'passage-plan');
   if(token!==serial||signal.aborted)return;result=simulation.result;forecastMetadata=simulation.metadata;metadata();showResult(token,signal);
  }catch(error){if(token===serial&&!signal.aborted){metadata();output.replaceChildren(el('p',error.message));}}
  finally{if(token===serial)run.disabled=false;}
 };
 async function checkSpeedLoss(){
  if(!form.reportValidity())return;
  invalidate('Menyiapkan speed loss rencana…');
  controller=new AbortController();const token=++serial,{signal}=controller;loss.disabled=true;
  try{
   if(snapshotKey(route,points)!==signature)throw Error('Rute aktif berubah. Klik Muat ulang rute aktif.');
   const vesselProfile=profile(condition.value,Number(routeSpeed.value),vessel.value,method.value);
   const reports=aisVessels.find(ship=>ship.id===aisVessel.value)?.track??[];
   const rows=await passageSpeedLoss(parameters(),parseWibInput(departure.value),vesselProfile,signal,(done,total)=>{
    if(token===serial)output.textContent='Menghitung speed loss '+done+'/'+total+' titik…';
   });
   if(token!==serial||signal.aborted)return;
   const table=el('table'),head=table.createTHead().insertRow(),tbody=table.createTBody();
   for(const label of ['Titik / NM','Koordinat','ETA rencana (WIB)','SOG Plan','SOG Estimasi Cuaca','Speed loss (kn)','Speed loss (%)',...(aisVessel.value?['SOG Aktual AIS']:[]),'Sumber cuaca','Status'])head.append(el('th',label));
   for(const row of rows){
    const m=row.model, source=(label,data)=>{
     if(!data?.source)return null;
     const estimate=describeWaveEstimate(data);
     return label+' · '+data.source+(estimate?' · '+estimate:'');
    };
    const provenance=[source('Angin',row.weather.windSource),source('Gelombang',row.weather.waveSource),source('Arus',row.weather.currentSource)].filter(Boolean);
    const status=[row.missing.length?'Belum tersedia: '+row.missing.map(key=>weatherLabels[key]).join(', '):null,m?.blocked?m.reason:null,...row.warnings].filter(Boolean).join(' · ');
    const fields=[row.name+' · '+row.distance.toFixed(1),row.lat.toFixed(5)+', '+row.lon.toFixed(5),date(Date.parse(row.timestamp)),sn(vesselProfile.baseline),
     sn(m?.sog),sn(m?.lossKn),m&&!m.blocked?m.totalPct.toFixed(1)+'%':'—',
     ...(aisVessel.value?[sn(actualSog(row,reports))]:[]),provenance.join(' / ')||'—',status||'OK'];
    const tr=tbody.insertRow();for(const field of fields)tr.insertCell().textContent=field;
   }
   const scroll=el('div');scroll.style.overflowX='auto';table.style.minWidth='48rem';scroll.append(table);
   output.replaceChildren(el('h3','Pandu Cuaca · Speed loss rencana'),
    el('p',MODEL.version+' · '+vesselProfile.method+' · '+rows.filter(row=>row.model&&!row.model.blocked).length+'/'+rows.length+' titik dihitung pada ETA rencana.'),
    ...(aisVessel.value?[el('p','SOG Aktual AIS tampil jika laporan kapal cocok dengan koordinat dan waktu titik rencana.')]:[]),scroll);
  }catch(error){if(token===serial&&!signal.aborted)output.replaceChildren(el('p',error.message));}
  finally{if(token===serial)loss.disabled=false;}
 }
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
   output.replaceChildren(el('h3','Cuaca sepanjang rute'),el('p',
    'ETA memakai kecepatan rencana '+routeSpeed.value+' kn. Cuaca PML dicocokkan dengan waktu di setiap titik.'));
   const table=el('table'),head=el('thead'),header=el('tr'),body=el('tbody');
   for(const text of ['Titik / NM','ETA (WIB)','Wind (kt)','Wave (m)','Current (kt)','Perhatian'])header.append(el('th',text));
   head.append(header);table.append(head,body);
   for(const row of rows){
    const w=row.weather,tr=el('tr'),flags=[...row.warnings];
    if(row.missing.length)flags.unshift('Belum tersedia: '+row.missing.map(key=>weatherLabels[key]).join(', '));
    tr.append(el('td',row.name+' · '+row.distance.toFixed(1)),el('td',date(Date.parse(row.timestamp))));
    [
     ['Wind',w.windSpeed,w.windDirection,w.windSource],
     ['Wave',w.waveHeight,w.waveDirection,w.waveSource],
     ['Current',w.currentSpeed,w.currentDirection,w.currentSource]
    ].forEach(([name,magnitude,direction,source],i)=>{
     if(Number(limits[i].value)>0&&magnitude>=Number(limits[i].value))flags.push(name+' mencapai batas');
     const parts=[];
     if(Number.isFinite(magnitude))parts.push(magnitude.toFixed(1));
     if(Number.isFinite(direction))parts.push((i===2?'menuju ':'dari ')+Math.round(direction)+'°');
     if(i===1&&Number.isFinite(w.wavePeriod))parts.push(w.wavePeriod.toFixed(1)+' s');
     const cell=el('td',parts.join(' · ')||'Tidak tersedia');
     if(source?.source){
      const estimate=describeWaveEstimate(source);
      cell.append(el('small',' · '+source.source+(estimate?' · '+estimate:'')));
     }
     tr.append(cell);
    });
    tr.append(el('td',flags.join(' · ')||'—'));body.append(tr);
   }
   const scroll=el('div');scroll.style.overflowX='auto';table.style.minWidth='48rem';scroll.append(table);output.append(scroll);
  }catch(error){if(token===serial&&!signal.aborted)output.replaceChildren(el('p',error.message));}
 }
 for(const input of [routeSpeed,routeInterval,...limits])input.oninput=()=>invalidate();
 function showResult(token,signal){
  window.dispatchEvent(new CustomEvent('pml:weather-fuel',{detail:{complete:result.complete,hours:result.complete?(result.eta-start)/3600000:null,routeKey:signature,label:trip.points[0].name+' → '+trip.points.at(-1).name}}));
  output.replaceChildren(el('h3',result.complete?'SIMULASI · Hasil ETA Pandu Cuaca':'SIMULASI · Hasil parsial'));
  output.append(el('p',source.title+' · mulai '+trip.points[0].name+' · '+date(start)+' · '+p.condition+' · '+p.vessel+' · KPI '+p.baseline+' kn · '+p.method),el('p','ETA KPI: '+date(result.standardEta)));
  if(forecastMetadata?.sources?.length)output.append(el('p','Sumber cuaca · '+forecastMetadata.sources.join(' · ')));
  const waveEstimates=[...result.rows,...result.hourly].map(row=>row.weather?.waveSource).filter(source=>source?.estimate);
  if(waveEstimates.length)output.append(el('p',describeWaveEstimate(waveEstimates.reduce((a,b)=>a.gridOffsetNm>=b.gridOffsetNm?a:b))+' (jarak maksimum dalam simulasi)'));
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
    if(view.state==='sailing'){
     const location={lat:view.position.lat,lon:view.position.lon,timestamp:new Date(time).toISOString()};
     const response=await fetch('/api/weather-batch',{method:'POST',signal,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({mode:'passage-plan',points:[location]})});
     const data=await response.json();
     if(check!==inspectionSerial||token!==serial||signal.aborted)return;
     const point=data.points?.[0];
     if(!response.ok||!point?.complete)throw Error(view.waypoint+' · '+date(time)+' · '+(data.message||[...(point?.missing??[]),...(point?.warnings??[])].join(' · ')||'Cuaca tidak tersedia'));
     weather=toSimulationWeather(point);
     speedResult=segmentSpeed(p,weather,view.course);
     if(point.weather.windSource?.source)inspectStatus.append(el('small','Sumber angin: '+point.weather.windSource.source));
    }
    else if(view.state==='before')inspectStatus.append(el('p','Kapal belum berangkat pada waktu ini.'));
    else inspectStatus.append(el('p','Simulasi sudah tiba di tujuan.'));
    if(check!==inspectionSerial||token!==serial||signal.aborted)return;
    const heading='SIMULASI · '+date(time),pos=view.position;marker=L.marker([pos.lat,pos.lon],{icon:L.divIcon({className:'simulation-marker',html:'◆',iconSize:[24,24],iconAnchor:[12,12]}),title:heading}).addTo(layer).bindTooltip(heading,{permanent:true,direction:'top',className:'simulation-label'});
    inspectStatus.append(el('strong',heading),el('p',pos.lat.toFixed(5)+', '+pos.lon.toFixed(5)));
    const popup=el('div');popup.append(el('strong',heading));
    if(weather){const text='Menuju '+view.waypoint+' · arah '+view.course.toFixed(0)+'° · laju '+sn(speedResult.blocked?null:speedResult.sog)+' · sisa '+view.remaining.toFixed(1)+' NM';inspectStatus.append(el('p',text),el('p','Angin '+sn(weather.wind)+' dari '+weather.windFrom.toFixed(0)+'° · arus '+sn(weather.current)+' ke '+weather.currentTo.toFixed(0)+'° · gelombang '+weather.wave.toFixed(2)+' m · periode '+(weather.period==null?'Tidak tersedia':weather.period.toFixed(1)+' s')),el('small','Posisi diinterpolasi dalam langkah perjalanan. Laju di atas memakai cuaca pada jam yang dipilih; rata-rata langkah '+sn(view.averageSog)+'. Titik API '+pos.lat.toFixed(4)+', '+pos.lon.toFixed(4)+'.'),renderForceBreakdown(p,weather,view.course));popup.append(el('p',text));}
    marker.bindPopup(popup,{maxWidth:260});
   }catch(error){if(token===serial&&!signal.aborted)inspectStatus.textContent=error.message;}
  }
  let inspectionSerial=0;inspect(clock.value);
  const timeline=el('details');timeline.append(el('summary','Proyeksi setiap jam dan tiba ('+result.hourly.length+' titik)'));const list=el('div');list.className='weather-hourly-list';
  for(const row of result.hourly){const w=row.weather,card=el('article');card.className='weather-hourly-row';card.append(el('strong',date(row.time)+(row.arrival?' · TIBA':'')),el('p',row.lat.toFixed(5)+', '+row.lon.toFixed(5)+' · '+sn(row.sog)+' · sisa '+row.remaining.toFixed(1)+' NM'),el('p','Angin '+sn(w.wind)+' dari '+w.windFrom.toFixed(0)+'° · arus '+sn(w.current)+' ke '+w.currentTo.toFixed(0)+'° · gelombang '+w.wave.toFixed(2)+' m'),button('Periksa titik ini',()=>{clock.value=toWibInput(row.time);inspect(clock.value,row.time);inspection.scrollIntoView({block:'nearest'});}),renderForceBreakdown(p,w,row.course));list.append(card);}timeline.append(list);output.append(timeline);
  const note=el('details');note.append(el('summary','Asumsi & sumber'),el('p','Sumber cuaca Pandu Cuaca: API PML · '+MODEL.version+'. Rumus speed loss mengikuti parameter sheet; bukan hasil pengukuran kecepatan aktual kapal. Periode gelombang tidak dipakai. Hasil adalah estimasi berbasis model, tidak mencakup waktu tunggu, hambatan lokal/tug/towline secara rinci, atau keputusan nakhoda. Titik prakiraan di tengah segmen ≤2 NM.'));output.append(note);
 }
 const ratesChanged=()=>updateSummary?.();document.getElementById('fuel-me')?.addEventListener('input',ratesChanged);document.getElementById('fuel-ae')?.addEventListener('input',ratesChanged);
 dispose=()=>{document.getElementById('fuel-me')?.removeEventListener('input',ratesChanged);document.getElementById('fuel-ae')?.removeEventListener('input',ratesChanged);serial++;controller?.abort();window.removeEventListener('pml:route-view-change',routeChanged);layer.clearLayers();map.removeLayer(layer);};
 if(!dialog.open)dialog.show();map.getContainer().scrollIntoView({block:'center'});
}
const openButton=button('ETA Pandu Cuaca',openSimulation);openButton.id='weather-simulation-open';openButton.className='weather-sim-button';document.querySelector('.voyage .arrival').append(openButton);
const mapButton=button('ETA Pandu Cuaca · Simulasi',openSimulation);document.querySelector('.maptools').append(mapButton);
