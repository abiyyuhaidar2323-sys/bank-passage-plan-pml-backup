/**
 * PML Bank Passage Plan — penghubung pribadi Google Apps Script.
 * Pasang di Extensions > Apps Script pada spreadsheet sumber.
 * Deploy Web app: Execute as Me; Who has access: Only myself.
 * Tidak memerlukan API key; jangan deploy dengan akses publik.
 * Perubahan: arsipkan rute aktif, backup Master, sembunyikan sheet rute.
 * Website tidak bisa menulis otomatis: tombol konfirmasi Google wajib diklik.
 */
const PML_SHEET_ID = '1eQPn2Daknkxauw-XNrh6ovVEHYLg53ksOfWDwFusrDQ';
const PML_SITE_ORIGIN = 'https://bank-passage-plan-pml-abi.divinestoat17.chatgpt.site';
function PML_owner_() {
 const ss=SpreadsheetApp.openById(PML_SHEET_ID),owner=ss.getOwner(),email=Session.getActiveUser().getEmail();
 if(!owner||!email||email.toLowerCase()!==owner.getEmail().toLowerCase())throw new Error('Akses hanya untuk akun pemilik spreadsheet. Gunakan akun pemilik dan deploy Only myself.');
 return ss;
}
function PML_context_(e) {
 const p=e&&e.parameter||{},mode=p.mode==='archive'?'archive':'read',nonce=String(p.nonce||''),id=Number(p.gid);
 if(!/^[a-f0-9-]{36}$/.test(nonce))throw new Error('Buka penghubung melalui tombol website PML.');
 if(mode==='archive'&&(!Number.isInteger(id)||id<=0))throw new Error('ID rute tidak valid.');
 return {mode:mode,nonce:nonce,id:mode==='archive'?id:null};
}
function doGet(e) {
 try {
  PML_owner_();const ctx=PML_context_(e),token=Utilities.getUuid();
  CacheService.getUserCache().put('pml-token-'+token,JSON.stringify(ctx),600);
  const settings=JSON.stringify({context:ctx,token:token,origin:PML_SITE_ORIGIN}).replace(/</g,'\\u003c');
  const page=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_top"><style>body{font:14px Arial;color:#183055;background:#f3f6fb;margin:0;padding:30px}main{max-width:680px;margin:auto;background:white;padding:25px;border-radius:14px}h1{font-size:23px}p{line-height:1.7}button{padding:12px 18px;background:#3045f4;color:white;border:0;border-radius:8px;cursor:pointer;margin:8px 8px 8px 0}button:disabled{opacity:.4}#error{color:#a33b1b;white-space:pre-line}#download{display:none}small{color:#78879b}</style></head><body><main><h1>Bank Passage Plan PML</h1><h2 id="heading">Mengambil data Google Sheets…</h2><p id="description"></p><p id="error" role="status"></p><button id="action" disabled>Lanjutkan</button><button id="download">Download hasil Google</button><p id="status"></p><small>File PDF dan GPX sumber tidak dihapus. Saat arsip, sheet rute tetap disimpan dan salinan Master dibuat untuk pemulihan.</small></main><script>
  const settings=${settings};let result=null,busy=false;
  const el=id=>document.getElementById(id);
  function failed(err){busy=false;el('error').textContent=err.message||String(err);el('action').disabled=false;el('status').textContent='Belum ada konfirmasi berhasil. Jangan ulangi operasi jika status perubahan belum diperiksa.';}
  google.script.run.withSuccessHandler(info=>{el('heading').textContent=settings.context.mode==='archive'?'Arsipkan rute di Google Sheets?':'Muat rute dari Google Sheets';el('description').textContent=settings.context.mode==='archive'?info.title+' — baris pada Master Route akan dikeluarkan dari daftar aktif. Sheet rute disembunyikan, dengan salinan Master sebagai cadangan.':info.count+' rute aktif akan dikirim ke website PML di browser ini.';el('action').textContent=settings.context.mode==='archive'?'Ya, arsipkan rute ini':'Muat rute ke website';el('action').disabled=false;}).withFailureHandler(failed).pmlPreview(settings.token);
  el('action').onclick=()=>{if(busy)return;busy=true;el('action').disabled=true;el('error').textContent='';el('status').textContent='Memproses di Google Sheets…';google.script.run.withSuccessHandler(data=>{result=data;busy=false;el('status').textContent=data.archivedId?'Berhasil: rute diarsipkan di Sheets.':'Daftar rute berhasil dibaca.';el('action').style.display='none';el('download').style.display='inline-block';try{const target=window.opener||window.top.opener;if(target)target.postMessage(Object.assign({type:'pml-sheets-result',nonce:settings.context.nonce},data),settings.origin);}catch(e){}el('status').textContent+=' Kembali ke website. Jika daftar belum berubah, download hasil lalu impor di Koneksi Google Sheets.';}).withFailureHandler(failed).pmlExecute(settings.token);};
  el('download').onclick=()=>{if(!result)return;const blob=new Blob([JSON.stringify(result,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='PML-hasil-Google-Sheets.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);};
  </script></body></html>`;
  return HtmlService.createHtmlOutput(page).setTitle('PML · Konfirmasi Google Sheets');
 } catch(err) { return HtmlService.createHtmlOutput('<h2>Penghubung belum siap</h2><p>'+String(err.message).replace(/[<>&]/g,' ')+'</p>'); }
}
function PML_token_(token) {
 if(typeof token!=='string'||!/^[a-f0-9-]{36}$/.test(token))throw new Error('Token permintaan tidak valid.');
 const data=CacheService.getUserCache().get('pml-token-'+token);if(!data)throw new Error('Permintaan kedaluwarsa. Tutup halaman ini dan buka kembali dari website.');
 return JSON.parse(data);
}
function PML_master_(ss) {
 const master=ss.getSheetByName('Master Route');if(!master||master.getLastRow()>2000)throw new Error('Master Route tidak ditemukan atau melebihi batas 2.000 baris.');
 const n=master.getLastRow()-3;if(n<=0)return {sheet:master,rows:[]};
 const values=master.getRange(4,1,n,11).getValues(),formulas=master.getRange(4,5,n,1).getFormulas(),rich=master.getRange(4,5,n,1).getRichTextValues();
 return {sheet:master,rows:values.map((v,i)=>{const link=formulas[i][0]||(rich[i][0]&&rich[i][0].getLinkUrl())||String(v[4]),m=link.match(/(?:#|[?&])gid=(\d+)/);return {row:i+4,v:v,id:m?Number(m[1]):null};}).filter(r=>r.id&&r.v[1]&&r.v[2])};
}
function pmlPreview(token) {
 const ss=PML_owner_(),ctx=PML_token_(token),master=PML_master_(ss);
 if(ctx.mode==='archive'){const r=master.rows.find(r=>r.id===ctx.id);if(!r)throw new Error('Rute tidak ditemukan pada Master Route aktif. Muat ulang daftar.');return {title:String(r.v[1])+' → '+String(r.v[2]),count:master.rows.length};}
 return {count:master.rows.length};
}
function PML_coordinate_(s,lat) {
 if(typeof s==='number')return isFinite(s)&&Math.abs(s)<=(lat?90:180)?s:null;
 const text=String(s||'').trim().toUpperCase().replace(/,/g,'.'),nums=text.match(/-?\d+(?:\.\d+)?/g);if(!nums||nums.length>3)return null;
 const n=nums.map(Number),h=text.match(/[NSEW]/);if(h&&(lat?!/[NS]/.test(h[0]):!/[EW]/.test(h[0])))return null;
 if(n.length>1&&(n[1]<0||n[1]>=60)||n.length===3&&(n[2]<0||n[2]>=60))return null;
 let value=Math.abs(n[0])+(n[1]||0)/60+(n[2]||0)/3600;if(h?/[SW]/.test(h[0]):n[0]<0)value=-value;return isFinite(value)&&Math.abs(value)<=(lat?90:180)?value:null;
}
function PML_snapshot_(ss) {
 const master=PML_master_(ss),routes=[];
 if(master.rows.length>300)throw new Error('Jumlah rute melebihi batas 300.');
 master.rows.forEach(r=>{const sheet=ss.getSheetById(r.id);if(!sheet)throw new Error('Sheet rute hilang: gid '+r.id);const n=Math.min(1000,sheet.getLastRow()-4);if(n<2)throw new Error('Waypoint belum lengkap di '+sheet.getName());
  const rows=sheet.getRange(5,1,n,10).getValues().filter(v=>v[1]),points=rows.map(v=>({name:String(v[1]),lat:PML_coordinate_(v[8]===''?v[2]:v[8],true),lon:PML_coordinate_(v[9]===''?v[3]:v[9],false),rawLat:String(v[2]),rawLon:String(v[3])}));
  if(points.length<2)throw new Error('Rute kurang dari 2 waypoint: '+sheet.getName());
  routes.push({id:r.id,from:String(r.v[1]),to:String(r.v[2]),title:sheet.getName(),distance:String(r.v[3]),vessel:String(r.v[5]||''),status:String(r.v[8]||'PERLU VERIFIKASI'),note:String(r.v[9]||''),points:points});
 });return {spreadsheetId:PML_SHEET_ID,routes:routes,at:new Date().toISOString()};
}
function pmlExecute(token) {
 const ss=PML_owner_(),ctx=PML_token_(token),lock=LockService.getScriptLock();if(!lock.tryLock(10000))throw new Error('Operasi lain sedang berjalan. Coba lagi nanti.');
 try {
  let archivedId=null;
  if(ctx.mode==='archive'){
   const props=PropertiesService.getUserProperties(),key='pml-receipt-'+token,done=props.getProperty(key);
   if(done){archivedId=Number(done);}else{
    const master=PML_master_(ss),matches=master.rows.filter(r=>r.id===ctx.id),sheet=ss.getSheetById(ctx.id);
    if(!matches.length||!sheet||sheet.getName().indexOf('ARSIP_')===0)throw new Error('Rute tidak aktif atau sudah diarsipkan. Muat ulang daftar sebelum mencoba lagi.');
    const stamp=Utilities.formatDate(new Date(),'Asia/Jakarta','yyyyMMdd_HHmmss'),backup=master.sheet.copyTo(ss);backup.setName('BAK_MASTER_'+stamp+'_'+Utilities.getUuid().slice(0,6));backup.hideSheet();
    let log=ss.getSheetByName('Arsip Route');if(!log){log=ss.insertSheet('Arsip Route');log.appendRow(['Waktu arsip','Sheet ID','Nama sheet awal','Backup Master','Baris Master awal','Data Master (JSON)','Status']);}
    const oldName=sheet.getName(),logRow=log.getLastRow()+1;log.getRange(logRow,1,1,7).setValues([[new Date(),ctx.id,oldName,backup.getName(),matches.map(r=>r.row).join(','),JSON.stringify(matches.map(r=>r.v)),'PROSES']]);
    try{sheet.setName(('ARSIP_'+ctx.id+'_'+oldName).slice(0,100));sheet.hideSheet();matches.sort((a,b)=>b.row-a.row).forEach(r=>master.sheet.deleteRow(r.row));props.setProperty(key,String(ctx.id));log.getRange(logRow,7).setValue('BERHASIL');archivedId=ctx.id;SpreadsheetApp.flush();}
    catch(err){log.getRange(logRow,7).setValue('PERLU PEMULIHAN: '+err.message);throw new Error('Pengarsipan tidak selesai. Periksa tab Arsip Route dan backup '+backup.getName()+'. Jangan ulangi sebelum memeriksa perubahan.');}
   }
  }
  try{const result=PML_snapshot_(ss);result.archivedId=archivedId;return result;}catch(err){if(archivedId)return {spreadsheetId:PML_SHEET_ID,archivedId:archivedId,archiveConfirmed:true,routes:null,warning:'Rute diarsipkan, tetapi daftar lengkap belum dimuat: '+err.message};throw err;}
 } finally {lock.releaseLock();}
}
