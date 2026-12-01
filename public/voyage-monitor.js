import {mountWeatherETA} from './weather-eta-ui.js?v=off-route-2';
import {evaluate,summarizePosition} from './voyage-core.js?v=off-route-2';
const records=new Map(),fleet=new Map();
let canEdit=false,canAssign=false,activeId=null,group,loaded=false,fetching,selectedDetail=null,busy=false;
const $=s=>document.querySelector(s),node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const fmt=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});
const wib=x=>x?fmt.format(new Date(x))+' WIB':'Tidak tersedia';
const distanceFormat=new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
const nm=x=>Number.isFinite(x)?distanceFormat.format(x)+' NM':'—';
const degrees=x=>Number.isFinite(x)?Math.round(x)%360+'°':'—';
const cogLabel=p=>p.cogSource==='derived'?'COG dari jejak AIS':'COG AIS';
const button=(t,fn)=>{const b=node('button',t);b.type='button';b.onclick=fn;return b;};
const dialog=node('dialog');dialog.id='voyage-dialog';dialog.className='voyage-dialog';
const head=node('header'),title=node('strong','Monitoring Voyage PML'),close=button('×',()=>dialog.close());close.setAttribute('aria-label','Tutup monitoring voyage');head.append(title,close);
const body=node('div'),message=node('p');message.className='voyage-message';message.setAttribute('role','status');dialog.append(head,message,body);
document.querySelector('.mapwrap').append(dialog);
let dialogId=null,disposeWeather=null;
dialog.addEventListener('close',()=>{disposeWeather?.();disposeWeather=null;});
async function load(){
 if(fetching)return fetching;
 fetching=(async()=>{const r=await fetch('/api/voyages',{cache:'no-store'});const d=await r.json();if(!r.ok){const error=Error(d.message||'Gagal memuat voyage');error.accessDenied=r.status===401||r.status===403;throw error;}canEdit=!!d.canEdit;canAssign=!!d.canAssign;d.voyages.forEach(v=>{if(v.revision>=(records.get(v.vesselId)?.revision||0))records.set(v.vesselId,v);});loaded=true;return d;})().finally(()=>fetching=null);
 return fetching;
}
function view(id){
 const v=records.get(id);if(!v||v.state!=='active')return null;
 return {...v,progress:evaluate(v,reports(id))};
}
function draw(){
 if(!map)return;group ||= L.layerGroup().addTo(map);group.clearLayers();
 const v=view(activeId),p=v?.progress;if(!p?.position||!Number.isInteger(p.nextIndex))return;
 const pts=v.route.points,xy=ps=>ps.map(q=>[q.lat,q.lon]);
 const from=pts[p.nextIndex-1],to=pts[p.nextIndex];
 const line=(ps,opt)=>{if(ps.length>=2)L.polyline(xy(ps),{interactive:false,...opt}).addTo(group);};
 line(pts.slice(0,p.nextIndex),{color:'#64748b',opacity:0.45,weight:3});
 line(pts.slice(p.nextIndex-1),{color:'#2563eb',opacity:0.75,weight:3});
 line([from,to],{color:'#fff',weight:9});
 line([from,to],{color:p.needsConfirmation?'#a16207':'#0369a1',dashArray:p.needsConfirmation?'7 4':null,weight:5});
 if(!p.needsConfirmation)line([p.position,to],{color:p.routeStatus==='Keluar rute'?'#dc2626':'#0891b2',dashArray:'5 7',weight:2});
 L.circleMarker([to.lat,to.lon],{radius:6,color:'#0891b2',fillOpacity:0.7,interactive:false}).addTo(group);
}
function focusSegment(id){
 const v=view(id),p=v?.progress;
 if(!p?.position||!p.nextIndex)return;
 if(dialog.open)dialog.close();
 if(activeId!==id)selectedDetail=null;
 activeId=id;draw();
 const [a,b]=v.route.points.slice(p.nextIndex-1,p.nextIndex+1);
 map.fitBounds([[a.lat,a.lon],[b.lat,b.lon],[p.position.lat,p.position.lon]],{padding:[35,45],maxZoom:14});
}
function positionCard(id,v,p){
 const card=node('section');card.className='voyage-position-card';
 const tentative=p.needsConfirmation?' (tentatif)':'';
 const waypoint=v.route.points[p.nextIndex]?.name||'—';
 const courseLabel='Arah rute / '+cogLabel(p);
 const status=node('strong',p.status==='Searah rute'?'Ke arah rute':p.status);status.className='voyage-position-status';
 const metrics=node('dl');
 for(const [label,value] of [
  ['Waypoint berikutnya'+tentative,waypoint],
  ['Jarak langsung ke waypoint',nm(p.eta?.[0]?.distanceNm)],
  ['XTE'+tentative,nm(Number.isFinite(p.xteNm)?Math.abs(p.xteNm):null)],
  [courseLabel,degrees(p.routeCourse)+' / '+degrees(p.courseOverGround)],
 ]){
  const entry=node('div');entry.append(node('dt',label),node('dd',value));metrics.append(entry);
 }
 card.append(status);
 if(p.directionReason)card.append(node('div',p.directionReason));
 const routeStatus=p.routeStatus+' · ';
 card.append(node('small',routeStatus+'AIS '+wib(p.position.timestamp)+' · '+Math.floor(p.ageMinutes)+' mnt lalu'),metrics);
 const actions=node('div');actions.className='voyage-actions';
 actions.append(button('Lihat Segmen',()=>focusSegment(id)));
 if(canEdit)actions.append(button('Koreksi Segmen',async()=>{
  if(!dialog.open||dialogId!==id)await open(id);
  if(dialog.open&&dialogId===id)correctSegment(id);
 }));
 card.append(actions);return card;
}
function correctSegment(id){
 const v=view(id);if(!canEdit||!v)return;
 disposeWeather?.();disposeWeather=null;
 body.replaceChildren();
 body.append(button('Kembali ke voyage',()=>render(id)),node('h3','Koreksi Segmen'));
 const form=node('form');form.className='voyage-manual';
 const select=field(form,'Segmen aktif menuju waypoint berikutnya','select');
 const points=v.route.points;
 for(let next=1;next<points.length;next++){
  const option=node('option',next+'. '+points[next-1].name+' → '+points[next].name);
  option.value=next;select.append(option);
 }
 select.value=v.progress?.nextIndex??1;
 const save=node('button','Simpan koreksi');save.type='submit';form.append(save);
 form.onsubmit=async e=>{e.preventDefault();try{
  await mutate(id,'manual',{nextIndex:Number(select.value),track:reports(id)});
 }catch{}};
 body.append(form);
}
function summaryCard(id,summary,voyageNo){
 const card=node('section');card.className='voyage-position-card';
 const status=node('strong',summary.routeStatus);status.className='voyage-position-status';
 const header=node('div');header.className='voyage-summary-header';header.append(status);
 if(voyageNo){
  const number=node('span',voyageNo);number.className='voyage-summary-number';
  number.title='No Voyage '+voyageNo;
  header.append(number);
 }
 const metrics=node('dl');
 for(const [label,value] of [['Sisa jarak passage plan',nm(summary.remainingNm)],['ETA aktual',wib(summary.eta)]]){
  const entry=node('div');entry.append(node('dt',label),node('dd',value));metrics.append(entry);
 }
 const speed=summary.averageSog;
 const basis=speed===null?'ETA memerlukan SOG dari 3 laporan AIS terakhir'
  :speed===0?'Rata-rata SOG 3 AIS terakhir 0 kn'
  :'Rata-rata SOG 3 AIS terakhir '+distanceFormat.format(speed)+' kn';
 const actions=node('div');actions.className='voyage-actions';
 actions.append(button('Detail Voyage',()=>open(id)));
 card.append(header,node('small','AIS '+wib(summary.position.timestamp)+' · '+Math.floor(summary.ageMinutes)+' mnt lalu'),
  metrics,node('small',basis),actions);
 return card;
}
function mini(){
 if(!selectedDetail||selectedDetail.hidden)return;
 selectedDetail.querySelector('.voyage-mini')?.remove();
 const box=node('section');box.className='voyage-mini';const v=records.get(activeId),active=v?.state==='active';
 const summary=active?summarizePosition(v,reports(activeId)):null;
 if(summary){
  const bankRoute=typeof sharedBank==='undefined'?undefined:sharedBank.get(String(v.route.id));
  const voyageNo=bankRoute?bankRoute.voyageNo:v.route.voyageNo;
  box.append(summaryCard(activeId,summary,voyageNo));
 }else{
  box.append(node('small',active?'Menunggu posisi CLS':'Belum ada voyage aktif'),
   button(active?'Voyage · ETA semua WP':'Voyage · riwayat',()=>open(activeId)));
 }
 const heading=selectedDetail.querySelector('.fleet-detail-heading');if(heading)heading.after(box);else selectedDetail.append(box);
}
async function mutate(id,action,extra={}){
 if(busy)return;busy=true;message.textContent='Menyimpan…';dialog.querySelectorAll('button,input,select').forEach(e=>e.disabled=true);
 try{
  const v=records.get(id),r=await fetch('/api/voyages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({vesselId:id,revision:v?.revision??0,action,...extra})});
  const d=await r.json();if(!r.ok){if(r.status===409)await load();throw Error(d.message||'Simpan gagal');}
  records.set(id,d.voyage);message.textContent='Tersimpan bersama · '+wib(d.voyage.updatedAt||new Date().toISOString());draw();mini();if(dialog.open&&dialogId===id)render(id);
 }catch(e){message.textContent=e.message;throw e;}
 finally{busy=false;dialog.querySelectorAll('button,input,select').forEach(e=>e.disabled=false);}
}
function field(form,label,type,value){const l=node('label',label),input=node(type==='select'?'select':'input');if(type!=='select')input.type=type;input.value=value??'';l.append(input);form.append(l);return input;}
function config(id){
 if(!canAssign)return;body.replaceChildren();const old=records.get(id);const form=node('form');form.className='voyage-form';
 const routes=all.filter(r=>r.points?.length>=2),routeSelect=field(form,'Passage plan','select');
 const auto=typeof route!=='undefined'&&route?.points?.length>=2?JSON.parse(JSON.stringify({...route,points:typeof points!=='undefined'?points:route.points})):null;
 const search=field(form,'Cari passage plan','search');search.placeholder='Nama rute, pelabuhan atau kapal';routeSelect.parentElement.before(search.parentElement);
 function choices(){const previous=routeSelect.value;routeSelect.replaceChildren();if(auto){const o=node('option','Auto · rute terbuka: '+auto.title);o.value='auto';routeSelect.append(o);}routes.forEach((r,i)=>{if(!(r.title+' '+r.vessel).toLowerCase().includes(search.value.toLowerCase()))return;const o=node('option',r.title+' · '+r.vessel);o.value=i;routeSelect.append(o);});if([...routeSelect.options].some(o=>o.value===previous))routeSelect.value=previous;}
 search.oninput=choices;choices();if(auto)routeSelect.value='auto';
 form.append(node('p','Auto memakai snapshot passage plan yang sedang dibuka. Waypoint berurutan dengan koordinat identik digabung untuk monitoring; bank rute asli tetap tersimpan.'));
 const direction=field(form,'Arah perjalanan','select');[['forward','Sesuai urutan waypoint'],['reverse','Balik urutan waypoint']].forEach(([value,text])=>{const o=node('option',text);o.value=value;direction.append(o);});
 const grid=node('div');grid.className='voyage-grid';form.append(grid);
 const speed=field(grid,'Kecepatan rencana (kn)','number',old?.plannedSpeed||3.5);speed.min='.1';speed.max='100';speed.step='.1';
 const corridor=field(grid,'Batas penyimpangan (NM)','number',old?.corridorNm||.5);corridor.min='.01';corridor.max='20';corridor.step='.01';
 const radius=field(grid,'Radius waypoint (NM)','number',old?.radiusNm||.15);radius.min='.01';radius.max='5';radius.step='.01';
 const stale=field(grid,'Batas umur posisi (menit)','number',old?.staleMinutes||360);stale.min='5';stale.max='1440';
 const departure=field(form,'Keberangkatan WIB','datetime-local',new Date(Date.now()+7*3600000).toISOString().slice(0,16));departure.required=true;
 const target=field(form,'Target tiba WIB (opsional)','datetime-local');
 const submit=node('button',old?.state==='active'?'Simpan penggantian rute':'Mulai voyage');submit.type='submit';submit.disabled=!routes.length;form.append(submit);
 form.onsubmit=async e=>{e.preventDefault();try{await mutate(id,old?.state==='active'?'replace':'start',{config:{route:routeSelect.value==='auto'?auto:routes[+routeSelect.value],direction:direction.value,plannedSpeed:+speed.value,corridorNm:+corridor.value,radiusNm:+radius.value,staleMinutes:+stale.value,departure:new Date(departure.value+':00+07:00').toISOString(),targetArrival:target.value?new Date(target.value+':00+07:00').toISOString():null},track:reports(id)});}catch{}};
 body.append(form,node('p','Snapshot waypoint disimpan untuk voyage ini. Batas rute adalah pengaturan monitoring, bukan jaminan keselamatan navigasi.'));
}
function reports(id){return (fleet.get(id)?.track||[]).slice(-200).map(p=>({lat:p.lat,lon:p.lon,speed:p.speed??null,cog:p.cog??null,timestamp:p.timestamp}));}
function render(id){
 disposeWeather?.();disposeWeather=null;body.replaceChildren();const v=view(id),raw=records.get(id);title.textContent=(fleet.get(id)?.name||'Kapal '+id)+' · Voyage';
 if(!v){if(raw)body.append(node('p',raw.state==='completed'?'Voyage selesai':'Voyage dibatalkan'));if(canAssign)body.append(button('Tugaskan passage plan',()=>config(id)));body.append(button('Riwayat penugasan',()=>showHistory(id)));return;}
 const p=v.progress;
 body.append(button('ETA Pandu Cuaca',()=>{disposeWeather?.();disposeWeather=mountWeatherETA(body,{voyage:records.get(id),track:fleet.get(id)?.track||[],canEdit,onSave:weatherConfig=>mutate(id,'weather',{weatherConfig}),back:()=>render(id)});}));
 body.append(node('h3',v.route.title),node('p',v.duplicatesRemoved? v.duplicatesRemoved+' waypoint duplikat berurutan digabung dalam snapshot monitoring.':''),node('p','Snapshot '+wib(v.route.snapshotAt)+' · '+(v.direction==='reverse'?'Arah terbalik':'Arah sesuai rute')),
 node('p','Berangkat '+wib(v.departure)+' · Target '+wib(v.targetArrival)));
 if(p?.position){
  body.append(positionCard(id,v,p),node('p','Batas koridor segmen '+nm(p.limitNm)),
   node('p','Kecepatan rencana '+v.plannedSpeed+' kn · Aktual '+(p.speed==null?'Tidak tersedia (perlu ≥2 laporan bergerak dalam 3 jam)':p.speed.toFixed(2)+' kn · '+p.speedSamples+' laporan')));
  const table=node('table');const h=node('tr');['Waypoint','Sisa NM','ETA rencana','ETA aktual'].forEach(t=>h.append(node('th',t)));table.append(h);
  for(const x of p.eta||[]){const tr=node('tr');[x.name,x.distanceNm.toFixed(2),wib(x.planned),wib(x.actual)].forEach(t=>tr.append(node('td',t)));table.append(tr);}body.append(table);
  if(p.requiresRejoin)body.append(node('p','Kapal keluar rute. ETA Pandu Cuaca memakai skenario dari posisi AIS terakhir langsung ke waypoint berikutnya.'));
  if(p.stopped&&p.eta?.[0]?.planned)body.append(node('p','ETA rencana mengasumsikan kapal kembali bergerak dengan kecepatan rencana.'));
 }else body.append(node('p','Belum ada posisi. Muat posisi kapal melalui Fleet Tracking.'));
 body.append(button('Riwayat penugasan',()=>showHistory(id)));
 if(canAssign||canEdit){
 const actions=node('div');actions.className='voyage-actions';
 if(canAssign)actions.append(button('Ganti rute',()=>config(id)));
 if(canEdit)actions.append(button('Selesaikan',()=>mutate(id,'finish').catch(()=>{})),button('Batalkan voyage',()=>mutate(id,'cancel').catch(()=>{})));
 body.append(actions); }
 body.append(node('p','Sumber posisi: CLS · ETA dihitung dari waktu laporan, jarak ke next WP lalu sisa passage plan. Belum termasuk cuaca, arus, antrean atau waktu tunggu. Garis putus-putus bukan rekomendasi jalur aman atau pemeriksaan kedalaman.'));
}
let historyRequest=0;
async function showHistory(id,before=null){
 const token=++historyRequest;body.replaceChildren();body.append(button('‹ Kembali ke voyage',()=>{historyRequest++;render(id);}));const list=node('section');body.append(node('h3','Riwayat penugasan bersama'),list);message.textContent='Memuat riwayat…';
 try{const q=new URLSearchParams({vesselId:id});if(before)q.set('before',before);const response=await fetch('/api/voyages?'+q,{cache:'no-store'}),data=await response.json();if(token!==historyRequest||dialogId!==id)return;if(!response.ok)throw Error(data.message||'Riwayat gagal dimuat');message.textContent='';
 if(!data.history.length)list.append(node('p','Belum ada riwayat penugasan yang tersimpan.'));
 for(const item of data.history){const v=item.voyage,card=node('details'),summary=node('summary',wib(item.savedAt)+' · '+({start:'Mulai',replace:'Ganti rute',finish:'Selesai',cancel:'Dibatalkan'}[item.action]||item.action)+' · '+v.route.title);card.append(summary,node('p','Berangkat '+wib(v.departure)+' · '+v.plannedSpeed+' kn · '+(v.direction==='reverse'?'Arah terbalik':'Sesuai urutan rute')));const points=node('ol');v.route.points.forEach(p=>points.append(node('li',p.name+' · '+p.lat+', '+p.lon)));card.append(node('p','Snapshot waypoint saat penugasan'),points);list.append(card);}
 if(data.nextBefore)list.append(button('Riwayat lebih lama',()=>showHistory(id,data.nextBefore)));
 }catch(e){if(token===historyRequest)message.textContent=e.message;}
}
async function open(id){disposeWeather?.();disposeWeather=null;historyRequest++;dialogId=id;message.textContent='Memuat voyage…';body.replaceChildren();if(!dialog.open)dialog.showModal();try{await load();if(dialogId!==id)return;message.textContent='';render(id);draw();mini();}catch(e){message.textContent=e.message;body.append(button('Coba lagi',()=>open(id)));}}
window.PMLVoyage={open(v){if(!fleet.has(v.id))fleet.set(v.id,v);open(v.id);},select(v,index,detail){fleet.set(v.id,v);activeId=v.id;selectedDetail=detail;draw();mini();if(!loaded)load().then(()=>{draw();mini();}).catch(()=>{});},clear(){activeId=null;selectedDetail=null;group?.clearLayers();}};
window.addEventListener('pml:fleet-update',async e=>{
 e.detail.vessels.forEach(v=>fleet.set(v.id,v));
 try{await load();for(const v of e.detail.vessels){while(busy)await new Promise(resolve=>setTimeout(resolve,100));if(canEdit&&records.get(v.id)?.state==='active')await mutate(v.id,'progress',{track:reports(v.id)});}draw();mini();}catch(e){if(!e.accessDenied&&typeof toast==='function')toast('Voyage: '+e.message);}
});
// Only re-evaluate age locally; no additional position polling.
setInterval(()=>{draw();mini();},60000);
