import {playbackButton} from './pandu-playback.js?v=2';
import {workbook} from './pml-xlsx.js?v=1';
import {runServerSimulation} from './pml-simulation-client.js?v=playback-2';
import {describeWaveEstimate} from './weather-eta-api.js?v=20';
import {profile,splitRoute,MODEL,speedBreakdown} from './weather-eta-core.js?v=8';
import {evaluate} from './voyage-core.js?v=off-route-2';
const fmt=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});
const date=x=>x==null?'Tidak tersedia':fmt.format(new Date(x))+' WIB';
const el=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const button=(text,fn)=>{const e=el('button',text);e.type='button';e.onclick=fn;return e;};
const speed=x=>x==null?'Tidak tersedia':x.toFixed(2)+' kn';
const signed=x=>(x>=0?'+':'−')+Math.abs(x).toFixed(2)+' kn';
const percent=x=>(x>=0?'+':'−')+Math.abs(x).toFixed(1)+'%';
export function renderForceBreakdown(p,w,course){
 const box=el('details');box.className='weather-force-detail';box.append(el('summary','Pengaruh cuaca · rincian speed'));
 const estimate=describeWaveEstimate(w.waveSource);
 if(estimate)box.append(el('p',estimate));
 const b=speedBreakdown(p,w,course);if(b.blocked){box.append(el('p',b.reason));return box;}
 box.append(el('p','Referensi parameter: PANDU CUACA 1.9 · '+b.vessel+' · metode '+b.method+'.'));
 const table=el('table'),body=el('tbody'),weighted=b.windPct*b.weights.wind+b.wavePct*b.weights.wave+b.currentPct*b.weights.current;
 const total=b.method==='ADITIF'?b.windPct+b.wavePct+b.currentPct:weighted;
 const rows=[['Kecepatan standar',speed(b.baseline)],['Angin · BF loss × faktor arah',percent(b.windPct)+' · '+b.windAngle.toFixed(0)+'°'],['Gelombang · SS loss × faktor arah',percent(b.wavePct)+' · '+b.waveAngle.toFixed(0)+'°'],['Arus · −V cos(sudut) / speed',percent(b.currentPct)+' · '+b.currentAngle.toFixed(0)+'°'],...(b.method==='BERBOBOT'?[['Kontribusi bobot (angin/gelombang/arus)',percent(b.windPct*b.weights.wind)+' / '+percent(b.wavePct*b.weights.wave)+' / '+percent(b.currentPct*b.weights.current)]]:[]),['Total speed loss · '+b.method,percent(total)],['Kecepatan hasil',speed(b.sog)]];
 for(const [label,value]of rows){const tr=el('tr');tr.append(el('th',label),el('td',value));body.append(tr);}table.append(body);box.append(table);
 box.append(el('p','Rumus speed hasil = speed standar × (1 − total speed loss / 100). Sudut relatif memakai selisih terkecil arah cuaca terhadap course; angin/gelombang “dari”, arus “ke”.'));
 if(p.vessel==='Tug-Barge'&&w.wind>21&&w.wind<=27)box.append(el('p','Catatan: tabel spreadsheet menetapkan loss Tug-Barge BF6 = 0,80 (80%). Nilai dipertahankan apa adanya; cek apakah memang nilai yang dimaksud.'));
 return box;
}
export function mountWeatherETA(container,{voyage,track=[],canEdit=false,onSave,back}){
 let controller=null,serial=0;container.replaceChildren();
 const heading=el('div');heading.className='voyage-actions';heading.append(button('‹ Kembali',back),el('strong','ETA Pandu Cuaca'));container.append(heading);
 container.append(el('p','Proyeksi posisi per jam dan ETA memakai sumber cuaca terpilih serta parameter speed loss PANDU CUACA 1.9.'));
 const form=el('form'),grid=el('div');grid.className='voyage-grid';form.append(grid);
 const input=(name,type,value)=>{const label=el('label',name),e=el(type==='select'?'select':'input');if(type!=='select')e.type=type;e.value=value;label.append(e);if(type==='select')label.style.gridColumn='1 / -1';grid.append(label);return e;};
 const condition=input('Kondisi pelayaran','select','');for(const [value,label]of [['loaded','Sailing Loaded'],['ballast','Sailing Ballast']]){const o=el('option',label);o.value=value;condition.append(o);}condition.value=voyage.weatherConfig?.condition||'loaded';
 const baseline=input('Speed standar / KPI (kn)','number',voyage.weatherConfig?.baseline??document.querySelector('#speed')?.value??'3.4');baseline.min='.1';baseline.max='60';baseline.step='.1';baseline.required=true;
 const vessel=input('Kategori kapal','select','');for(const value of ['Tug-Barge','General Cargo/Bulk','Tanker','Container']){const o=el('option',value);o.value=value;vessel.append(o);}vessel.value=voyage.weatherConfig?.vessel||'Tug-Barge';
 const method=input('Metode total speed loss','select','');for(const [value,label]of [['BERBOBOT','Berbobot · default sheet'],['ADITIF','Aditif · hasil tersimpan lama']]){const o=el('option',label);o.value=value;method.append(o);}method.value=voyage.weatherConfig?.method||'BERBOBOT';
 const sourceSelect=input('Sumber Cuaca','select','');for(const [value,label] of [['pml','PML Weather'],['open-meteo','Open-Meteo']]){const option=new Option(label,value);sourceSelect.append(option);}
 for(const x of [condition,baseline,vessel,method,sourceSelect])x.onchange=x.oninput=()=>invalidate();
 form.append(el('p','Bobot kondisi: Loaded angin 20% / gelombang 30% / arus 50%; Ballast 50% / 30% / 20%. Spreadsheet saat ini memilih BERBOBOT, sementara hasil tersimpan masih berlabel ADITIF.'));
 const actions=el('div');actions.className='voyage-actions';const run=el('button','Hitung ETA Pandu Cuaca');run.type='submit';actions.append(run,button('Tutup hasil',()=>{invalidate();output.textContent='Run yang sudah diterima tersedia di Riwayat Perhitungan.';}));
 if(canEdit)actions.append(button('Simpan profil voyage',async()=>{try{const p=profile(condition.value,+baseline.value,vessel.value,method.value);await onSave({condition:p.condition,baseline:p.baseline,vessel:p.vessel,method:p.method,model:MODEL.version});}catch(e){output.textContent=e.message;}}));form.append(actions);container.append(form);
 const output=el('section');output.className='weather-eta-output';output.setAttribute('aria-live','polite');container.append(output);
 const assumptions=el('details'),caption=el('summary','Parameter & sumber');assumptions.append(caption,
 el('p','Tabel lookup speed loss: Beaufort untuk angin, Sea State dari Hs untuk gelombang, faktor sudut relatif, serta komponen arus sepanjang course. Metode ADITIF menjumlahkan tiga komponen; BERBOBOT mengalikan komponen dengan bobot kondisi Loaded/Ballast.'),
 el('p','Nilai lookup berasal dari PANDU CUACA 1.9. Data cuaca diambil dari penyedia terpilih; angin dan gelombang memakai arah “dari”, arus memakai arah “ke”. Periode gelombang hanya ditampilkan dan tidak masuk rumus sheet.'),
 el('p','Hasil merupakan estimasi berbasis prakiraan, bukan jaminan speed aktual. Waktu tunggu, hambatan lokal/tug/towline terperinci, keputusan nakhoda, dan kekurangan resolusi data API tidak dimodelkan. Titik prakiraan di tengah segmen ≤2 NM; interpolasi antarjam mengikuti data yang tersedia.'));
 const a=el('a','Dokumentasi Copernicus Marine');a.href='https://marine.copernicus.eu/';a.target='_blank';a.rel='noopener';assumptions.append(a);container.append(assumptions);
 function invalidate(){serial++;controller?.abort();run.disabled=false;sourceSelect.disabled=false;output.replaceChildren(el('p','Parameter berubah. Hitung ulang untuk melihat hasil terbaru.'));}
 form.onsubmit=async event=>{
 event.preventDefault();controller?.abort();controller=new AbortController();const {signal}=controller,token=++serial;run.disabled=true;sourceSelect.disabled=true;const provider=sourceSelect.value,providerLabel=sourceSelect.selectedOptions[0].text;output.textContent='Menyiapkan sisa passage plan…';
 try{
  const p=profile(condition.value,+baseline.value,vessel.value,method.value),v={...voyage,progress:evaluate(voyage,track)},progress=v.progress;
  if(!progress?.position||!Number.isInteger(progress.nextIndex))throw Error('Muat posisi kapal melalui Fleet Tracking terlebih dahulu.');
  const start=Date.parse(progress.position.timestamp),age=(Date.now()-start)/60000;
  if(age>v.staleMinutes||age< -1)throw Error('Posisi kapal kedaluwarsa atau waktu laporan tidak valid. Muat posisi terbaru.');
  if(!progress.requiresRejoin&&(progress.needsConfirmation||progress.reverse))throw Error('Konfirmasi segmen dan arah voyage sebelum menghitung ETA cuaca.');
  const points=[{...progress.position,name:'Posisi laporan'},...v.route.points.slice(progress.nextIndex)],segments=splitRoute(points);
  if(!segments.length)throw Error('Kapal sudah berada di waypoint akhir.');
  const scenario=progress.requiresRejoin
   ? 'Skenario keluar rute · posisi AIS terakhir → '+(points[1].name||'waypoint berikutnya')+
     ' → sisa passage plan.'+(progress.needsConfirmation?' Waypoint awal masih tentatif.':'')+' Segmen pertama memakai garis langsung dan perlu verifikasi untuk navigasi.'
   : null;
  const {result,metadata}=await runServerSimulation(segments,p,start,signal,(done,total,status)=>{if(token===serial)output.textContent=status+' · '+done+'/'+total+' segmen';},undefined,provider,v.route.title,[],String(v.route.id));
  if(token!==serial||signal.aborted)return;
  output.replaceChildren(el('h3',result.complete?'Hasil ETA Pandu Cuaca':result.code?.startsWith('UPSTREAM')?'Koneksi API cuaca gagal':result.code==='FORECAST_HORIZON'?'Batas waktu prakiraan tercapai':result.code?.startsWith('MODEL')?'Proyeksi laju belum dapat dilanjutkan':'Data prakiraan belum lengkap'));
  if(scenario)output.append(el('p',scenario));
  output.append(el('p','Acuan posisi: '+date(start)+' · '+Math.floor(age)+' menit lalu. Perhitungan mulai dari lokasi laporan, tanpa memproyeksikan posisi kapal ke saat ini.'),el('p','Kondisi '+p.condition+' · '+p.vessel+' · speed standar '+p.baseline+' kn · metode '+p.method),el('p','ETA Standar KPI: '+date(result.standardEta)));
  output.append(playbackButton({result,profile:p},{title:v.route.title}));
  if(result.complete){const hours=(result.eta-result.standardEta)/3600000;output.append(el('strong','ETA Pandu Cuaca: '+date(result.eta)),el('p',Math.abs(hours)<1/120?'Setara dengan KPI (selisih kurang dari 30 detik)':(Math.abs(hours)<1?Math.round(Math.abs(hours)*60)+' menit ':Math.abs(hours).toFixed(1)+' jam ')+(hours>=0?'lebih lambat':'lebih cepat')+' dari KPI'));}
  else output.append(el('p','Segmen menuju '+(segments[result.failedIndex]?.waypoint??'—')+' · '+date(result.failedAt)+' · '+result.reason+' · Selesai dihitung '+result.covered.toFixed(1)+' dari '+result.total.toFixed(1)+' NM. ETA akhir tidak diterbitkan.'));
  if(progress.stopped)output.append(el('p','Laporan kapal 0 kn. Skenario ini mengasumsikan kapal melanjutkan pelayaran; waktu berhenti tidak dimodelkan.'));
  output.append(el('p','Penyedia cuaca · '+providerLabel),el('p','Cuaca diambil '+date(metadata.fetchedAt)+' · '+(metadata.sources.join(', ')||providerLabel)+' · model '+MODEL.version));
  output.append(button('Unduh Excel (.xlsx)',()=>{
   const data=workbook([
    ['Ringkasan',[['Penyedia cuaca',providerLabel],['Rute',v.route.title],...(scenario?[['Skenario',scenario]]:[]),['Status',result.complete?'Lengkap':'Parsial'],['Alasan',result.reason],['ETA KPI (WIB)',date(result.standardEta)],['ETA Pandu Cuaca (WIB)',date(result.eta)]]],
    ['Detail Segmen',[['Waktu sampel (WIB)','Latitude','Longitude','Angin (kn)','Gelombang (m)','Arus (kn)','SOG (kn)','Speed loss (%)','Sumber angin','Sumber gelombang','Sumber arus'],
     ...result.rows.map(r=>[date(r.weatherTime),r.lat,r.lon,r.weather.wind,r.weather.wave,r.weather.current,r.sog,r.totalPct,r.weather.windSource,r.weather.waveSource?.source,r.weather.currentSource])]],
   ]);
   const link=el('a');link.href=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
   link.download='Pandu_Cuaca_Voyage.xlsx';document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }));
  const table=el('table'),header=el('tr');['Waypoint','KPI (WIB)','Pandu Cuaca (WIB)'].forEach(t=>header.append(el('th',t)));table.append(header);for(const wp of result.waypoints){const tr=el('tr');[wp.name,date(wp.standardEta),date(wp.eta)].forEach(t=>tr.append(el('td',t)));table.append(tr);}output.append(table);
  if(result.hourly.length){const first=result.hourly[0];const intro=renderForceBreakdown(p,first.weather,first.course);intro.querySelector('summary').textContent='Pengaruh cuaca pada posisi awal';output.append(intro);}
  const timeline=el('details');timeline.open=true;timeline.append(el('summary','Proyeksi per jam sampai tujuan ('+result.hourly.length+' titik)'));
  timeline.append(el('p','Posisi berikut adalah proyeksi, bukan laporan GPS. Waktu dihitung setiap 1 jam dari laporan awal, ditambah waktu tiba. Cuaca memakai titik tengah segmen ≤2 NM; tidak menambah resolusi model API.'));
  const list=el('div');list.className='weather-hourly-list';
  for(const row of result.hourly){const w=row.weather,card=el('article');card.className='weather-hourly-row';card.append(el('strong',date(row.time)+(row.arrival?' · TIBA':'')),el('p',row.lat.toFixed(5)+', '+row.lon.toFixed(5)+' · '+(row.sog==null?'Laju tidak tersedia':row.sog.toFixed(2)+' kn')+' · sisa '+row.remaining.toFixed(1)+' NM'),el('p','Angin '+w.wind.toFixed(1)+' kn dari '+w.windFrom.toFixed(0)+'° · Arus '+w.current.toFixed(2)+' kn ke '+w.currentTo.toFixed(0)+'° · Gelombang '+w.wave.toFixed(2)+' m'),el('small','Menuju '+row.waypoint+' · titik API '+row.forecastLat.toFixed(4)+', '+row.forecastLon.toFixed(4)));card.append(renderForceBreakdown(p,w,row.course));list.append(card);}timeline.append(list);output.append(timeline);
  const detail=el('details');detail.append(el('summary','Cuaca dan speed per segmen ('+result.rows.length+')'));
  for(const row of result.rows){const w=row.weather;detail.append(el('p',row.lat.toFixed(3)+', '+row.lon.toFixed(3)+' · lewat '+date(row.weatherTime)+' · '+row.sog.toFixed(2)+' kn · angin '+w.wind.toFixed(1)+' kn dari '+w.windFrom.toFixed(0)+'° · arus '+w.current.toFixed(2)+' kn ke '+w.currentTo.toFixed(0)+'° · Hs '+w.wave.toFixed(2)+' m dari '+w.waveFrom.toFixed(0)+'° · periode '+(w.period==null?'tidak tersedia':w.period.toFixed(1)+' s')+' · slot '+date(w.slotFrom)+' — '+date(w.slotTo)));}output.append(detail);
 }catch(e){if(token===serial&&!signal.aborted)output.textContent=e.message;}
 finally{if(token===serial){run.disabled=false;sourceSelect.disabled=false;}}
 };
 return ()=>{serial++;controller?.abort();};
}
