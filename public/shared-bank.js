/* Shared records live in D1; local drafts remain a recovery copy only. */
let sharedBank = new Map(), sharedReady = false, sharedSaving = false;
function mergeSharedBank(){
 for(const r of sharedBank.values()){
  const index=all.findIndex(x=>String(x.id)===String(r.id));
  if(r.archived){if(index>=0)all.splice(index,1);continue;}
  if(index<0)all.push(r);else all[index]=r;
 }
}
async function refreshSharedBank(initial=false){
 try{
  const response=await fetch('/api/shared-routes',{cache:'no-store',signal:AbortSignal.timeout(15000)}),data=await response.json();
  if(!response.ok||!data.ok)throw Error(data.message||'Bank bersama gagal dimuat.');
  sharedBank=new Map(data.routes.map(r=>[String(r.id),r]));sharedReady=true;mergeSharedBank();
  if(!initial){if(route&&!all.some(r=>String(r.id)===String(route.id))){if(all.length)load(all[0].id);else showEmptyBank();}listing();toast('Bank bersama diperbarui. Pilih rute untuk memuat versi terakhir.');}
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
 const refresh=document.createElement('button');refresh.textContent='Muat bank bersama';refresh.onclick=()=>refreshSharedBank();bar.append(refresh);actions.append(bar);
 document.querySelector('#save').textContent='Simpan ke bank bersama';
 document.querySelector('#save').onclick=async()=>{
  if(!route||points.length<2||!stats().complete)return;
  if(route.autoPassage){saveAutoDraftEdits();return;}
  const snapshot={...route,points:clone(points),distance:stats().total.toFixed(1)};
  try{localStorage.setItem('pml-route-'+route.id,JSON.stringify({points:clone(points),saved:new Date().toISOString()}));}catch{}
  const button=document.querySelector('#save');button.disabled=true;
  try{const saved=await saveSharedRoute(snapshot);route=saved;editing=false;stopMapTool();render();listing();toast('Tersimpan di bank bersama. Tersedia untuk semua pengguna.');}
  catch(e){toast(e.message);document.querySelector('#savehint').textContent=e.message;}
  finally{button.disabled=false;}
 };
 const oldLoad=load;load=function(id){oldLoad(id);document.querySelector('#route-rename').hidden=!route?.shared;document.querySelector('#save').textContent=route?.autoPassage?'Simpan perubahan draft lokal':'Simpan ke bank bersama';if(route?.autoPassage)document.querySelector('#savehint').textContent='Draft Auto Passage Plan untuk review Nakhoda · penyimpanan di browser ini.';else if(!route?.shared)document.querySelector('#savehint').textContent='Klik Simpan ke bank bersama untuk membagikan perubahan ke semua pengguna.';if(route?.shared){document.querySelector('#vessel').textContent=routeVesselLabel(route)+' · Bank bersama · versi '+route.revision;document.querySelector('#savehint').textContent='Tersimpan bersama · '+new Date(route.updatedAt).toLocaleString('id-ID');}const prev=document.querySelector('#source-photo');prev?.remove();if(route?.photoKey){const a=document.createElement('a');a.id='source-photo';a.textContent='Lihat foto passage plan ↗';a.href='/api/passage-photo?key='+encodeURIComponent(route.photoKey);a.target='_blank';a.rel='noopener';document.querySelector('#savehint').after(a);}};
 setupRouteDeletion();
 setupRouteRename();
}
function setupRouteRename(){
 const dialog=document.querySelector('#route-rename-dialog');
 const form=document.querySelector('#route-rename-form');
 const status=document.querySelector('#route-rename-status');
 const submit=form.querySelector('[type="submit"]');
 const cancel=form.querySelector('[data-close]');
 const nameInput=form.elements.namedItem('routeName');
 const vesselInput=form.elements.namedItem('vessel');
 const voyageInput=form.elements.namedItem('voyageNo');
 let target;
 document.querySelector('#route-rename').onclick=()=>{
  if(!route?.shared)return;
  target=route;
  nameInput.value=routeName(route);
  vesselInput.value=route.vessel;
  voyageInput.value=route.voyageNo||'';
  status.hidden=true;
  dialog.showModal();
 };
 dialog.addEventListener('cancel',event=>{
  if(submit.disabled)event.preventDefault();
 });
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  const names={routeName:nameInput.value.trim(),vessel:vesselInput.value.trim(),voyageNo:voyageInput.value.trim()};
  if(!names.routeName||!names.vessel){
   status.textContent='Isi nama rute dan nama kapal.';
   status.hidden=false;
   return;
  }
  if(names.routeName===routeName(target)&&names.vessel===target.vessel&&names.voyageNo===(target.voyageNo||'')){
   dialog.close();
   return;
  }
  for(const input of [submit,cancel,nameInput,vesselInput,voyageInput])input.disabled=true;
  status.textContent='Menyimpan…';
  status.hidden=false;
  try{
   const response=await fetch('/api/shared-routes',{
    method:'PATCH',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:target.id,revision:target.revision,names}),
    signal:AbortSignal.timeout(20000)
   });
   const data=await response.json();
   if(!response.ok||!data.ok)throw Error(data.message||'Nama belum tersimpan.');
   const saved=data.route;
   sharedBank.set(String(saved.id),saved);
   mergeSharedBank();
   if(route?.id===saved.id){
    route=saved;
    document.querySelector('#routetitle').textContent=routeName(saved);
    document.querySelector('#vessel').textContent=routeVesselLabel(saved)+' · Bank bersama · versi '+saved.revision;
    if(window.PMLIntegrity)PMLIntegrity.update();
    window.dispatchEvent(new Event('pml:route-view-change'));
   }
   listing();
   dialog.close();
   toast('Identitas rute tersimpan di Bank Bersama.');
  }catch(error){status.textContent=error.message||'Nama belum tersimpan. Coba lagi.';}
  finally{for(const input of [submit,cancel,nameInput,vesselInput,voyageInput])input.disabled=false;}
 };
}
function setupRouteDeletion(){
 const dialog=document.querySelector('#route-delete-dialog'),yes=document.querySelector('#route-delete-confirm');let target=null,busy=false;
 document.querySelector('#delete-route').onclick=()=>{
  if(!route||busy)return;
  if(route.autoPassage){
   if(!confirm('Hapus draft Auto Passage Plan dari browser ini?'))return;
   try{
    localStorage.setItem('pml-custom-routes',JSON.stringify(all.filter(r=>typeof r.id==='string'&&!r.shared&&r.id!==route.id)));
    all=all.filter(r=>r.id!==route.id);
    if(all.length)load(all[0].id);else showEmptyBank();
    toast('Draft lokal dihapus.');
   }catch{toast('Draft lokal belum dapat dihapus.');}
   return;
  }
  target=JSON.parse(JSON.stringify(route));
  document.querySelector('#route-delete-name').textContent=routeName(route);
  document.querySelector('#route-delete-description').textContent='Hapus rute ini dari bank rute untuk semua pengguna? Riwayat dan snapshot voyage tetap disimpan.';
  yes.textContent='Ya';dialog.showModal();
 };
 yes.onclick=async()=>{
  if(!target||busy)return;busy=true;yes.disabled=true;yes.textContent='Menghapus…';
  const snapshot=target;
  try{
   const response=await fetch('/api/shared-routes',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({route:snapshot,revision:snapshot.revision||0}),signal:AbortSignal.timeout(20000)});
   const data=await response.json();if(!response.ok||!data.ok)throw Error(data.message||'Hapus gagal.');
   sharedBank.set(String(snapshot.id),data.route);mergeSharedBank();
   try{localStorage.removeItem('pml-route-'+snapshot.id);}catch{}
   persistCustomRoutes();dialog.close();
   if(route&&String(route.id)===String(snapshot.id)){if(all.length)load(all[0].id);else showEmptyBank();}else listing();
   toast('Rute dihapus dari bank rute.');
  }catch(e){document.querySelector('#route-delete-description').textContent=e.message||'Hapus gagal. Coba lagi.';}
  finally{busy=false;yes.disabled=false;yes.textContent='Ya';}
 };
}
function setupRouteArchive(){
 const open=document.createElement('button');open.textContent='Arsip rute';open.style.cssText='font-size:12px;padding:6px 10px;margin:8px 15px';
 document.querySelector('.sidefoot').before(open);
 const dialog=document.createElement('dialog');dialog.style.cssText='width:min(480px,90vw);max-height:75vh;overflow:auto';
 const header=document.createElement('div');header.style.cssText='position:sticky;top:-16px;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:16px;background:#fff;padding:12px 0;border-bottom:1px solid #dce5ef';
 const title=document.createElement('h3');title.id='route-archive-title';title.textContent='Arsip rute';title.style.margin='0';dialog.setAttribute('aria-labelledby',title.id);
 const body=document.createElement('div'),close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Tutup arsip rute');close.title='Tutup arsip rute';close.style.cssText='flex:0 0 44px;width:44px;height:44px;padding:0;font-size:26px;line-height:1';close.onclick=()=>dialog.close();header.append(title,close);dialog.append(header,body);document.body.append(dialog);
 async function renderArchive(){
 body.replaceChildren();const rows=[...sharedBank.values()].filter(r=>r.archived);
 if(!rows.length){body.textContent='Belum ada rute yang diarsipkan.';return;}
 for(const r of rows){const item=document.createElement('div');item.style.cssText='display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #dce5ef';const label=document.createElement('span');label.style.flex='1';label.textContent=routeName(r);const restore=document.createElement('button');restore.textContent='Pulihkan';restore.onclick=async()=>{restore.disabled=true;try{const res=await fetch('/api/shared-routes',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,revision:r.revision})});const data=await res.json();if(!res.ok)throw Error(data.message);sharedBank.set(String(r.id),data.route);mergeSharedBank();persistCustomRoutes();load(data.route.id);await renderArchive();toast('Rute dipulihkan ke bank rute.');}catch(e){toast(e.message);restore.disabled=false;}};item.append(label,restore);body.append(item);}
 }
 open.onclick=async()=>{dialog.showModal();body.textContent='Memuat arsip…';await refreshSharedBank(true);await renderArchive();};
}
setupRouteArchive();
