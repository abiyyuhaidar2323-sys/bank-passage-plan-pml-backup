/* Shared records live in D1; local drafts remain a recovery copy only. */
let sharedBank = new Map(), sharedReady = false, sharedSaving = false;
function mergeSharedBank(){
 for(const r of sharedBank.values()){
  const index=all.findIndex(x=>String(x.id)===String(r.id));
  if(index<0)all.push(r);else all[index]=r;
 }
}
async function refreshSharedBank(initial=false){
 try{
  const response=await fetch('/api/shared-routes',{cache:'no-store',signal:AbortSignal.timeout(15000)}),data=await response.json();
  if(!response.ok||!data.ok)throw Error(data.message||'Bank bersama gagal dimuat.');
  sharedBank=new Map(data.routes.map(r=>[String(r.id),r]));sharedReady=true;mergeSharedBank();
  if(!initial){listing();toast('Bank bersama diperbarui. Pilih rute untuk memuat versi terakhir.');}
 }catch(e){sharedReady=false;if(!initial)toast(e.message);else setTimeout(()=>toast('Bank bersama belum terhubung. Muat ulang sebelum menyimpan.'),500);}
}
async function saveSharedRoute(r,photo){
 if(sharedSaving)throw Error('Tunggu proses simpan yang sedang berjalan.');
 sharedSaving=true;
 try{
  if(!sharedReady)throw Error('Bank bersama belum terhubung. Klik Muat bank bersama, lalu coba lagi.');
  let photoKey=r.photoKey;
  if(photo){const res=await fetch('/api/passage-photo',{method:'POST',headers:{'Content-Type':photo.type},body:photo});const p=await res.json();if(!res.ok)throw Error(p.message||'Upload foto gagal.');photoKey=p.key;}
  const res=await fetch('/api/shared-routes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({route:{...r,photoKey},revision:r.revision||0})});
  const data=await res.json();if(!res.ok)throw Error(data.message||'Simpan gagal.');
  sharedBank.set(String(r.id),data.route);mergeSharedBank();
  try{localStorage.removeItem('pml-route-'+r.id);}catch{}
  persistCustomRoutes();return data.route;
 }finally{sharedSaving=false;}
}
function setupSharedBank(){
 const actions=document.querySelector('.sideactions')||document.querySelector('.sidehead');
 const bar=document.createElement('div');bar.style.cssText='display:flex;gap:6px;flex-wrap:wrap;padding:8px;font-size:11px';
 const login=document.createElement('a');login.href='/signin-with-chatgpt?return_to=%2F';login.target='_top';login.textContent='Masuk untuk menyimpan';
 const refresh=document.createElement('button');refresh.textContent='Muat bank bersama';refresh.onclick=()=>refreshSharedBank();bar.append(login,refresh);actions.append(bar);
 document.querySelector('#save').textContent='Simpan ke bank bersama';
 document.querySelector('#save').onclick=async()=>{
  if(!route||points.length<2||!stats().complete)return;
  const snapshot={...route,points:clone(points),distance:stats().total.toFixed(1)};
  try{localStorage.setItem('pml-route-'+route.id,JSON.stringify({points:clone(points),saved:new Date().toISOString()}));}catch{}
  const button=document.querySelector('#save');button.disabled=true;
  try{const saved=await saveSharedRoute(snapshot);route=saved;editing=false;stopMapTool();render();listing();toast('Tersimpan di bank bersama. Tersedia untuk semua pengguna.');}
  catch(e){toast(e.message);document.querySelector('#savehint').textContent=e.message;}
  finally{button.disabled=false;}
 };
 const oldLoad=load;load=function(id){oldLoad(id);if(route?.shared){document.querySelector('#vessel').textContent=route.vessel+' · Bank bersama · versi '+route.revision;document.querySelector('#savehint').textContent='Tersimpan bersama · '+new Date(route.updatedAt).toLocaleString('id-ID');}const prev=document.querySelector('#source-photo');prev?.remove();if(route?.photoKey){const a=document.createElement('a');a.id='source-photo';a.textContent='Lihat foto passage plan ↗';a.href='/api/passage-photo?key='+encodeURIComponent(route.photoKey);a.target='_blank';a.rel='noopener';document.querySelector('#savehint').after(a);}};
 // Shared route removal cannot be a misleading browser-only delete.
 const originalDelete=document.querySelector('#delete-route').onclick;
 document.querySelector('#delete-route').onclick=()=>{if(route?.shared)return toast('Rute bank bersama tetap disimpan beserta riwayatnya.');originalDelete?.();};
}
