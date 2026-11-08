import {fetchVoyageWeather} from './weather-eta-api.js?v=2';
import {profile,splitRoute,weatherAt,integrate,MODEL,speedBreakdown} from './weather-eta-core.js?v=3';
import {evaluate} from './voyage-core.js';
const cache=new Map(),fmt=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});
const date=x=>x==null?'Tidak tersedia':fmt.format(new Date(x))+' WIB';
const el=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const button=(text,fn)=>{const e=el('button',text);e.type='button';e.onclick=fn;return e;};
const speed=x=>x==null?'Tidak tersedia':x.toFixed(2)+' kn';
const signed=x=>(x>=0?'+':'−')+Math.abs(x).toFixed(2)+' kn';
const percent=x=>(x>=0?'+':'−')+Math.abs(x).toFixed(1)+'%';
export function renderForceBreakdown(p,w,course){
 const box=el('details');box.className='weather-force-detail';box.append(el('summary','Pengaruh cuaca · rincian speed'));
 const b=speedBreakdown(p,w,course);if(b.blocked){box.append(el('p',b.reason));return box;}
 box.append(el('p','Angin + gelombang dihitung bersama. Arus dihitung sebagai vektor, bukan pengali persen.'));
 const table=el('table'),body=el('tbody');
 for(const [label,value]of [['Acuan KPI',speed(b.baseline)],['Hasil beban angin + gelombang · STW',speed(b.stw)+' ('+signed(b.weatherDelta)+')'],['Koreksi mempertahankan arah · arus samping',signed(b.crossDelta)],['Arus sepanjang perjalanan',signed(b.alongDelta)],['Laju akhir terhadap daratan · SOG',speed(b.sog)],['Perubahan terhadap KPI',signed(b.totalDelta)+' · '+percent(b.totalPercent)]]){const tr=el('tr');tr.append(el('th',label),el('td',value));body.append(tr);}table.append(body);box.append(table);
 box.append(el('p','STW: laju melalui air. SOG: laju terhadap daratan untuk ETA. STW juga menyesuaikan angin relatif ketika arus mengubah SOG; efeknya saling berkaitan. Arus samping tidak seluruhnya dikurangkan dari speed.'));
 const examples=el('details');examples.append(el('summary','Pembanding tiap faktor'));
 for(const [label,value]of [['Angin saja, arus dan gelombang nol',b.scenarios.windOnly],['Gelombang saja, angin dan arus nol',b.scenarios.waveOnly],['Angin + gelombang, arus nol',b.scenarios.jointNoCurrent]])examples.append(el('p',label+': '+speed(value)+(value==null?'':' · '+percent((value/p.baseline-1)*100))));
 examples.append(el('p','Ini skenario pembanding pada jam dan arah yang sama. Persentasenya tidak dijumlahkan atau dikalikan untuk menghasilkan ETA.'));
 const f=b.forces;examples.append(el('p','Anggaran gaya model (ton-force): air '+f.water.toFixed(3)+' · angin memanjang '+f.windLong.toFixed(3)+' · angin samping '+f.windSide.toFixed(3)+' · gelombang '+f.wave.toFixed(3)+' · resultan '+f.combined.toFixed(3)+' / acuan '+f.reference.toFixed(3)+'. Angin memanjang positif berarti melawan. Ini gaya model, bukan pengukuran bollard pull.'));box.append(examples);return box;
}
export function mountWeatherETA(container,{voyage,track=[],canEdit=false,onSave,back}){
 let controller=null,serial=0;container.replaceChildren();
 const heading=el('div');heading.className='voyage-actions';heading.append(button('‹ Kembali',back),el('strong','ETA Pandu Cuaca'));container.append(heading);
 container.append(el('p','Estimasi eksperimental berbasis KPI · proyeksi posisi setiap jam dan saat tiba, berdasarkan prakiraan di lokasi serta waktu perjalanan.'));
 const form=el('form'),grid=el('div');grid.className='voyage-grid';form.append(grid);
 const input=(name,type,value)=>{const label=el('label',name),e=el(type==='select'?'select':'input');if(type!=='select')e.type=type;e.value=value;label.append(e);if(type==='select')label.style.gridColumn='1 / -1';grid.append(label);return e;};
 const condition=input('Kondisi tongkang','select','');for(const [value,label]of [['loaded','Loaded / isi · 3,4 kn'],['ballast','Ballast / kosong · 4,4 kn']]){const o=el('option',label);o.value=value;condition.append(o);}condition.value=voyage.weatherConfig?.condition||'loaded';
 const draft=input('Draft aktual (m)','number',voyage.weatherConfig?.draft??(condition.value==='loaded'?4.5:.8));draft.min='.1';draft.max='6';draft.step='.01';draft.required=true;
 condition.onchange=()=>{draft.value=condition.value==='loaded'?'4.5':'.8';invalidate();};draft.oninput=()=>invalidate();
 const method=el('p','Metode: beban angin + gelombang bersama → koreksi arus vektor → speed terhadap daratan → ETA. Tidak memakai bobot persen tetap.');form.append(method);
 const summary=el('p','Tongkang 93 × 27,43 × 6,10 m · raked bow · tanpa tinggi muatan, histori atau mesin.');form.append(summary);
 const actions=el('div');actions.className='voyage-actions';const run=el('button','Hitung ETA Pandu Cuaca');run.type='submit';actions.append(run,button('Batalkan hitung',()=>{invalidate();output.textContent='Perhitungan dibatalkan.';}));
 if(canEdit)actions.append(button('Simpan profil voyage',async()=>{try{const p=profile(condition.value,+draft.value);await onSave({condition:p.condition,draft:p.draft,model:MODEL.version});}catch(e){output.textContent=e.message;}}));form.append(actions);container.append(form);
 const output=el('section');output.className='weather-eta-output';output.setAttribute('aria-live','polite');container.append(output);
 const assumptions=el('details'),caption=el('summary','Asumsi model & sumber');assumptions.append(caption,
 el('p','KPI dianggap sebagai kecepatan melalui air pada kondisi referensi tenang. Gaya tarik virtual disetarakan ke KPI dan dianggap tetap; bukan bollard pull aktual.'),
 el('p','KR2010: F1=0,8; Cs=1; CH=1. Adaptasi awal: C=1 untuk air tenang; F2=0,2 dipilih sebagai asumsi haluan raked, bukan hasil pengukuran bentuk haluan PML. Luas lambung pendekatan kotak.'),
 el('p','Gelombang: pendekatan wave drift nol-kecepatan DNV, R=0,67; diterapkan untuk screening saat bergerak. Bobot arah asumsi: cos² untuk gelombang depan + 0,25 sin² untuk gelombang samping. Ini bukan model respons gelombang tervalidasi. Periode ditampilkan, belum memengaruhi speed.'),
 el('p','Angin: bidang depan/samping dan kecepatan relatif. Beban samping mengurangi anggaran gaya tarik melalui pendekatan resultan gaya; yaw/leeway dinamis belum dimodelkan. Tidak termasuk bentuk muatan, hambatan tug, towline, dangkal, sungai, waktu tunggu atau penurunan operasi oleh nakhoda.'),
 el('p','Rincian pengaruh menampilkan hasil rumus yang sama, bukan perubahan koefisien atau peningkatan validasi model. Sumber cuaca: Open-Meteo Weather / Marine. Ketelitian arus pesisir terbatas. Titik prakiraan di tengah segmen ≤2 NM (hingga 1 NM sepanjang rute dari posisi proyeksi), integrasi dibatasi tiap jam; interpolasi antarjam sesuai cakupan data; segmen rapat tidak menambah resolusi model cuaca. Tidak ada penggantian data kosong dengan nol.'));
 for(const [title,url]of [['Rujukan KR2010','https://eclass.krs.co.kr/KRRules/KRRules2011/data/DATA_OTHER/ENGLISH/rb12e000.pdf'],['Rujukan DNV-RP-H103 (salinan)','https://armcol.org/wp-content/uploads/2024/08/3219.-DNV-Modelling-ans-Analysis-of-Marine-Operations.pdf'],['Dokumentasi Open-Meteo Marine','https://open-meteo.com/en/docs/marine-weather-api']]){const a=el('a',title);a.href=url;a.target='_blank';a.rel='noopener';assumptions.append(a,el('br'));}container.append(assumptions);
 function invalidate(){serial++;controller?.abort();run.disabled=false;output.replaceChildren(el('p','Parameter berubah. Hitung ulang untuk melihat hasil terbaru.'));}
 form.onsubmit=async event=>{
 event.preventDefault();controller?.abort();controller=new AbortController();const {signal}=controller,token=++serial;run.disabled=true;output.textContent='Menyiapkan sisa passage plan…';
 try{
  const p=profile(condition.value,+draft.value),v={...voyage,progress:track.length?evaluate(voyage,track):voyage.progress},progress=v.progress;
  if(!progress?.position)throw Error('Muat posisi kapal melalui Fleet Tracking terlebih dahulu.');
  const start=Date.parse(progress.position.timestamp),age=(Date.now()-start)/60000;
  if(age>v.staleMinutes||age< -1)throw Error('Posisi kapal kedaluwarsa atau waktu laporan tidak valid. Muat posisi terbaru.');
  if(progress.needsConfirmation||progress.reverse)throw Error('Konfirmasi segmen dan arah voyage sebelum menghitung ETA cuaca.');
  if(progress.requiresRejoin)throw Error('Kapal keluar rute. Konfirmasi jalur kembali sebelum memakai ETA cuaca.');
  const points=[{...progress.position,name:'Posisi laporan'},...v.route.points.slice(progress.nextIndex)],segments=splitRoute(points);
  if(!segments.length)throw Error('Kapal sudah berada di waypoint akhir.');
  const indices=new Map(segments.map((s,i)=>[s,i])),responses=new Map();let fetchedAt=null;
  async function sample(segment,time){
   if(signal.aborted)throw Error('Dibatalkan');const i=indices.get(segment),first=Math.floor(i/8)*8;
   if(!responses.has(first)){
    const batch=segments.slice(first,first+8),keys=batch.map(s=>s.lat.toFixed(5)+','+s.lon.toFixed(5));
    if(!keys.every(k=>cache.has(k)&&Date.now()-cache.get(k).cachedAt<300000)){
     if(token!==serial)throw Error('Dibatalkan');output.textContent='Memuat prakiraan · segmen '+(i+1)+'/'+segments.length;
     const data=await fetchVoyageWeather(batch,signal);
     if(data.points?.length!==batch.length)throw Error('Respons lokasi prakiraan tidak lengkap.');data.points.forEach((point,j)=>cache.set(keys[j],{...point,cachedAt:Date.now(),fetchedAt:data.fetchedAt}));while(cache.size>512)cache.delete(cache.keys().next().value);
    }
    responses.set(first,keys.map(k=>cache.get(k)));
   }
   const point=responses.get(first)[i-first];fetchedAt=point.fetchedAt;return weatherAt(point,time);
  }
  const result=await integrate(segments,p,start,sample,signal);if(token!==serial||signal.aborted)return;
  output.replaceChildren(el('h3',result.complete?'Hasil ETA Pandu Cuaca':result.code?.startsWith('UPSTREAM')?'Koneksi API cuaca gagal':result.code==='FORECAST_HORIZON'?'Batas waktu prakiraan tercapai':result.code?.startsWith('MODEL')?'Proyeksi laju belum dapat dilanjutkan':'Data prakiraan belum lengkap'));
  output.append(el('p','Acuan posisi: '+date(start)+' · '+Math.floor(age)+' menit lalu. Perhitungan mulai dari lokasi laporan, tanpa memproyeksikan posisi kapal ke saat ini.'),el('p','Loaded/ballast: '+p.condition+' · KPI '+p.baseline+' kn · draft '+p.draft+' m'),el('p','ETA Standar KPI: '+date(result.standardEta)));
  if(result.complete){const hours=(result.eta-result.standardEta)/3600000;output.append(el('strong','ETA Pandu Cuaca: '+date(result.eta)),el('p',Math.abs(hours)<1/120?'Setara dengan KPI (selisih kurang dari 30 detik)':(Math.abs(hours)<1?Math.round(Math.abs(hours)*60)+' menit ':Math.abs(hours).toFixed(1)+' jam ')+(hours>=0?'lebih lambat':'lebih cepat')+' dari KPI'));}
  else output.append(el('p',result.reason+' · Selesai dihitung '+result.covered.toFixed(1)+' dari '+result.total.toFixed(1)+' NM. ETA akhir tidak diterbitkan.'));
  if(progress.stopped)output.append(el('p','Laporan kapal 0 kn. Skenario ini mengasumsikan kapal melanjutkan pelayaran; waktu berhenti tidak dimodelkan.'));
  output.append(el('p','Prakiraan diambil '+date(fetchedAt)+' · Open-Meteo / Marine · model '+MODEL.version));
  const table=el('table'),header=el('tr');['Waypoint','KPI (WIB)','Pandu Cuaca (WIB)'].forEach(t=>header.append(el('th',t)));table.append(header);for(const wp of result.waypoints){const tr=el('tr');[wp.name,date(wp.standardEta),date(wp.eta)].forEach(t=>tr.append(el('td',t)));table.append(tr);}output.append(table);
  if(result.hourly.length){const first=result.hourly[0];const intro=renderForceBreakdown(p,first.weather,first.course);intro.querySelector('summary').textContent='Pengaruh cuaca pada posisi awal';output.append(intro);}
  const timeline=el('details');timeline.open=true;timeline.append(el('summary','Proyeksi per jam sampai tujuan ('+result.hourly.length+' titik)'));
  timeline.append(el('p','Posisi berikut adalah proyeksi, bukan laporan GPS. Waktu dihitung setiap 1 jam dari laporan awal, ditambah waktu tiba. Cuaca memakai titik tengah segmen ≤2 NM; tidak menambah resolusi model API.'));
  const list=el('div');list.className='weather-hourly-list';
  for(const row of result.hourly){const w=row.weather,card=el('article');card.className='weather-hourly-row';card.append(el('strong',date(row.time)+(row.arrival?' · TIBA':'')),el('p',row.lat.toFixed(5)+', '+row.lon.toFixed(5)+' · '+(row.sog==null?'Laju tidak tersedia':row.sog.toFixed(2)+' kn')+' · sisa '+row.remaining.toFixed(1)+' NM'),el('p','Angin '+w.wind.toFixed(1)+' kn dari '+w.windFrom.toFixed(0)+'° · Arus '+w.current.toFixed(2)+' kn ke '+w.currentTo.toFixed(0)+'° · Gelombang '+w.wave.toFixed(2)+' m'),el('small','Menuju '+row.waypoint+' · titik API '+row.forecastLat.toFixed(4)+', '+row.forecastLon.toFixed(4)));card.append(renderForceBreakdown(p,w,row.course));list.append(card);}timeline.append(list);output.append(timeline);
  const detail=el('details');detail.append(el('summary','Cuaca dan speed per segmen ('+result.rows.length+')'));
  for(const row of result.rows){const w=row.weather;detail.append(el('p',row.lat.toFixed(3)+', '+row.lon.toFixed(3)+' · lewat '+date(row.weatherTime)+' · '+row.sog.toFixed(2)+' kn · angin '+w.wind.toFixed(1)+' kn dari '+w.windFrom.toFixed(0)+'° · arus '+w.current.toFixed(2)+' kn ke '+w.currentTo.toFixed(0)+'° · Hs '+w.wave.toFixed(2)+' m dari '+w.waveFrom.toFixed(0)+'° · periode '+(w.period==null?'tidak tersedia':w.period.toFixed(1)+' s')+' · slot '+date(w.slotFrom)+' — '+date(w.slotTo)));}output.append(detail);
 }catch(e){if(token===serial&&!signal.aborted)output.textContent=e.message;}
 finally{if(token===serial)run.disabled=false;}
 };
 return ()=>{serial++;controller?.abort();};
}
