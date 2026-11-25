import {playbackButton} from './pandu-playback.js?v=2';
import {workbook} from './pml-xlsx.js?v=1';
import {actualSog} from './pml-passage-speed-loss.js?v=2';

const storageKey='pml-pandu-job-history-v1';
const endpoint='/api/pandu-jobs';
const labels={queued:'Masuk antrean',running:'Sedang dihitung',partial:'Parsial',complete:'Selesai',failed:'Gagal',cancelled:'Dibatalkan'};
const kinds={passage:'Passage Plan',voyage:'Penugasan Voyage',ais:'Riwayat AIS'};
const ongoing=status=>status==='queued'||status==='running';
const newestFirst=(a,b)=>b.created-a.created||a.id.localeCompare(b.id);
const activeFirst=(a,b)=>Number(ongoing(b.status))-Number(ongoing(a.status))||newestFirst(a,b);
const duration=ms=>(ms/1000).toLocaleString('id-ID',{maximumFractionDigits:1})+' dtk';
const date=value=>{
 const time=value instanceof Date?value:new Date(value);
 return value!=null&&Number.isFinite(time.getTime())?time.toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'';
};
const providerName=provider=>provider==='open-meteo'?'Open-Meteo':'PML Weather';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const el=(tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;};
function button(label,action){const node=el('button',label);node.type='button';node.onclick=action;return node;}
let memory=[];
function history(){
 try {const saved=JSON.parse(localStorage.getItem(storageKey));if(Array.isArray(saved))return saved;}catch{}
 return memory;
}
function remember(job){
 memory=[job,...history().filter(item=>item.id!==job.id)].sort(activeFirst).slice(0,50);
 try{localStorage.setItem(storageKey,JSON.stringify(memory));}catch{}
}
function forget(...ids){
 const removed=new Set(ids);
 memory=history().filter(item=>!removed.has(item.id));
 try{localStorage.setItem(storageKey,JSON.stringify(memory));}catch{}
}
async function read(id,result=false,signal){
 const response=await fetch(endpoint+(result?'?result=1':''),{headers:{Authorization:'Bearer '+id},signal,cache:'no-store'});
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(data.message||'Status belum dapat dimuat.'),{status:response.status});
 return data;
}

export async function runPanduJob(input,signal,onProgress){
 const id=Array.from(crypto.getRandomValues(new Uint8Array(32)),value=>value.toString(16).padStart(2,'0')).join('');
 const pending={id,kind:input.kind,title:input.title,routeKey:input.routeKey,provider:input.provider,created:Date.now(),status:'queued'};
 remember(pending);
 // Once sent, the submission lives independently of the form or map panel.
 let job;
 try{
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,id})});
  job=await response.json();
  if(!response.ok){forget(id);throw Error(job.message||'Perhitungan gagal masuk antrean.');}
 }catch(error){
  if(!history().some(item=>item.id===id))throw error;
  try{job=await read(id);}catch{throw Error('Sambungan terputus. Buka Riwayat Perhitungan untuk memeriksa apakah run sudah diterima.');}
 }
 remember(job);
 window.dispatchEvent(new Event('pml:pandu-job'));
 let failures=0;
 while(ongoing(job.status)){
  if(signal?.aborted)throw new DOMException('Tampilan perhitungan ditutup.','AbortError');
  onProgress(job.done,job.total,labels[job.status]);
  await sleep(3000);
  while(document.hidden&&!signal?.aborted)await sleep(1500);
  signal?.throwIfAborted();
  try{job=await read(id,false,signal);failures=0;}
  catch(error){if(signal?.aborted||++failures>=3||error.status===404)throw error;continue;}
 }
 job=await read(id,true,signal);
 if(history().some(item=>item.id===id)){const {output,...status}=job;remember(status);}
 if(!job.output || job.status==='cancelled')throw Error(job.reason||labels[job.status]);
 return job.output;
}

function sheets(job){
 const output=job.output;
 const summary=[['Jenis',kinds[job.kind]],['Nama',job.title],['Penyedia',providerName(job.provider)],
  ['Dibuat',date(job.created)],['Status',labels[job.status]],['Selesai',job.done],['Total',job.total],['Alasan',job.reason]];
 if(job.kind==='ais'){
  const header=['Waktu WIB','Latitude','Longitude','Course °','Standar kn','SOG AIS kn','Estimasi kn','Loss aktual kn','Loss aktual %','Loss estimasi kn','Loss estimasi %','Selisih estimasi − aktual kn','Angin kn','Arah angin °','Sumber angin','Gelombang m','Arah gelombang °','Periode s','Sumber gelombang','Arus kn','Arah arus °','Sumber arus','RPM','Alasan'];
  const rows=output.rows.map(r=>{
   const w=r.item.weather,m=r.metrics;
   return [date(r.point.timestamp),r.point.lat,r.point.lon,r.course,m.baseline,r.actual,m.weatherSog,
    r.actual==null?null:m.baseline-r.actual,m.actualLossPct,r.model?.blocked?null:r.model?.lossKn,m.weatherLossPct,m.residualKn,
    w.windSpeed,w.windDirection,w.windSource?.source,w.waveHeight,w.waveDirection,w.wavePeriod,w.waveSource?.source,
    w.currentSpeed,w.currentDirection,w.currentSource?.source,(r.point.rpm||[]).join(' / '),r.reason];
  });
  return [['Ringkasan',summary],['Detail AIS',[header,...rows]]];
 }
 const {result,profile,start,comparison}=output;
 summary.push(['Keberangkatan',date(start)],['Kondisi',profile.condition],['Kategori',profile.vessel],['Metode',profile.method],
  ['ETA KPI',date(result.standardEta)],['ETA Pandu Cuaca',date(result.eta)],['Jarak dihitung NM',result.covered],
  ['Jarak rute NM',result.total],['Gagal pada',date(result.failedAt)],['Sumber data',output.metadata.sources.join(' · ')]);
 const header=['Waypoint','Sampel WIB','ETA dinamis WIB','Latitude','Longitude','Standar kn','SOG AIS kn','SOG Pandu Cuaca kn',
  'Loss kn','Loss %','Angin kn','Arah angin °','Sumber angin','Gelombang m','Arah gelombang °','Periode s','Sumber gelombang','Arus kn','Arah arus °','Sumber arus'];
 const rows=result.rows.map(r=>[r.waypoint,date(r.weatherTime),date(r.arrival),r.lat,r.lon,profile.baseline,
  actualSog({lat:r.lat,lon:r.lon,timestamp:new Date(r.weatherTime).toISOString()},comparison),r.sog,r.lossKn,r.totalPct,
  r.weather.wind,r.weather.windFrom,r.weather.windSource,r.weather.wave,r.weather.waveFrom,r.weather.period,
  r.weather.waveSource?.source,r.weather.current,r.weather.currentTo,r.weather.currentSource]);
 const waypoints=result.waypoints.map(w=>[w.name,w.distance,date(w.standardEta),date(w.eta)]);
 return [['Ringkasan',summary],['Waypoint',[['Waypoint','Jarak NM','ETA KPI WIB','ETA Pandu Cuaca WIB'],...waypoints]],['Detail Segmen',[header,...rows]]];
}
function download(job,data){
 const blob=new Blob([workbook(data)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const url=URL.createObjectURL(blob);
 const link=el('a');link.href=url;link.download='Pandu_Cuaca_'+job.kind+'_'+new Date(job.created).toISOString().slice(0,10)+'.xlsx';
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function mountPanduHistory(){
 const dialog=document.getElementById('pandu-history');
 const content=document.getElementById('pandu-history-content');
 const toggle=document.getElementById('pandu-history-open');
 if(!dialog||!content||!toggle)return;
 let timer,revision=0;
 const details=new Map(),deleting=new Set();
 const updateBadge=()=>{
  const count=history().filter(item=>ongoing(item.status)).length;
  toggle.textContent='Riwayat Perhitungan'+(count?' · '+count:'');
 };
 async function refresh(){
  if(document.hidden)return;
  const current=++revision;
  clearTimeout(timer);
  const saved=history();
  const jobs=await Promise.all(saved.map(async item=>{
   if(!ongoing(item.status))return item;
   try{return await read(item.id);}
   catch(error){return {...item,lookup:error.message,missing:error.status===404};}
  }));
  if(current!==revision)return;
  const updates=new Map(jobs.filter(job=>!job.lookup).map(job=>[job.id,job]));
  // Merge updates into current storage so polling cannot restore deleted runs.
  const currentJobs=history().map(item=>ongoing(item.status)?updates.get(item.id)??item:item).sort(activeFirst);
  memory=currentJobs.slice(0,50);
  try{localStorage.setItem(storageKey,JSON.stringify(memory));}catch{}
  const lookups=new Map(jobs.filter(job=>job.lookup).map(job=>[job.id,job]));
  const visibleJobs=currentJobs.map(job=>ongoing(job.status)?lookups.get(job.id)??job:job);
  updateBadge();
  if(!dialog.open){if(visibleJobs.some(job=>ongoing(job.status)&&!job.missing))timer=setTimeout(refresh,10000);return;}
  const visibleTop=dialog.getBoundingClientRect().top;
  const anchor=dialog.scrollTop>0&&Array.from(content.children).find(card=>
   card.dataset.jobId&&card.getBoundingClientRect().bottom>visibleTop);
  const anchorTop=anchor&&anchor.getBoundingClientRect().top;
  const scrollTop=dialog.scrollTop;
  const cards=document.createDocumentFragment();
  if(!visibleJobs.length)cards.append(el('p','Belum ada perhitungan di browser ini.'));
  const shown=new Set();
  let nextAnchor;
  for(const job of visibleJobs){
   const card=el('article');card.className='pandu-history-card';card.dataset.jobId=job.id;
   if(anchor&&anchor.dataset.jobId===job.id)nextAnchor=card;
   card.append(el('strong',job.title),el('small',kinds[job.kind]+' · '+providerName(job.provider)+' · '+date(job.created)));
   card.append(el('p',job.lookup||[labels[job.status],job.total?job.done+'/'+job.total+(job.kind==='ais'?' laporan':' segmen'):'',job.reason].filter(Boolean).join(' · ')));
   if(ongoing(job.status)&&!job.lookup){
    const progress=el('progress');progress.max=job.total;progress.value=job.done;card.append(progress,button('Batalkan run',async()=>{
     try{
      const response=await fetch(endpoint,{method:'DELETE',headers:{Authorization:'Bearer '+job.id}});
      const data=await response.json();
      if(!response.ok)throw Error(data.message);
      remember(data);refresh();
     }catch(error){card.append(el('p',error.message));}
    }));
   }
   if(Number.isFinite(job.queueMs))card.append(el('small','Antrean '+duration(job.queueMs)+' · Baca cuaca '+duration(job.weatherMs??0)));
   if(!ongoing(job.status)&&!job.lookup&&job.kind!=='ais'){
    const group=job.routeKey?'route:'+job.routeKey:job.id;
    if(!shown.has(group)){
     shown.add(group);
     const remove=button(job.routeKey?'Hapus Riwayat Rute Ini':'Hapus perhitungan ini',async()=>{
      const ids=history().filter(item=>!ongoing(item.status)&&(job.routeKey?item.routeKey===job.routeKey:item.id===job.id)).map(item=>item.id);
      if(!window.confirm('Hapus '+ids.length+' perhitungan dari riwayat '+job.title+'?'))return;
      deleting.add(group);remove.disabled=true;
      try{
       const response=await fetch(endpoint+'?clear-history=1',{method:'POST',
        headers:{Authorization:'Bearer '+job.id,'Content-Type':'application/json'},body:JSON.stringify({ids})});
       const data=await response.json();
       if(response.status===404){forget(job.id);details.delete(job.id);}
       else if(!response.ok)throw Error(data.message||'Riwayat gagal dihapus.');
       else{forget(...data.deleted);for(const id of data.deleted)details.delete(id);}
       refresh();
      }catch(error){card.append(el('p',error.message));}
      finally{deleting.delete(group);remove.disabled=false;}
     });
     remove.disabled=deleting.has(group);
     card.append(remove);
    }
   }
   if(job.missing)card.append(button('Hapus dari riwayat',()=>{forget(job.id);refresh();}));
   if(!ongoing(job.status)&&!job.lookup&&job.status!=='cancelled'){
    const result=el('div');
    card.append(button('Buka hasil',async()=>{
     result.textContent='Memuat hasil…';
     try{
      const full=await read(job.id,true);
      if(!full.output){result.textContent=full.reason||'Hasil belum tersedia.';return;}
      const data=sheets(full);
      details.set(job.id,{full,data});
      showResult(result,full,data);
     }catch(error){result.textContent=error.message;}
    }),result);
    const cached=details.get(job.id);
    if(cached)showResult(result,cached.full,cached.data);
   }
   cards.append(card);
  }
  content.replaceChildren(cards);
  dialog.scrollTop=scrollTop;
  if(nextAnchor)dialog.scrollTop+=nextAnchor.getBoundingClientRect().top-anchorTop;
  if(visibleJobs.some(job=>ongoing(job.status)&&!job.missing))timer=setTimeout(refresh,5000);
 }
 function showResult(container,job,data){
  const summary=el('dl');
  for(const [key,value] of data[0][1])summary.append(el('dt',key),el('dd',value??'—'));
  container.replaceChildren(summary,playbackButton(job.output,{ais:job.kind==='ais',title:job.title}),button('Unduh Excel (.xlsx)',()=>download(job,data)));
  if(job.kind==='ais'&&job.status!=='complete'){
   const reasons=[...new Set(job.output.rows.map(row=>row.reason).filter(Boolean))];
   const list=el('ul');for(const reason of reasons)list.append(el('li',reason));
   if(reasons.length)container.append(list);
  }
 }
 toggle.onclick=()=>{dialog.showModal();dialog.scrollTop=0;refresh();};
 document.getElementById('pandu-history-close').onclick=()=>dialog.close();
 dialog.onclose=()=>{++revision;clearTimeout(timer);};
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 window.addEventListener('pageshow',refresh);
 window.addEventListener('pml:pandu-job',refresh);
 refresh();
}
