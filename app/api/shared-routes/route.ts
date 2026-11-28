import { env } from 'cloudflare:workers';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
function setVoyageNo(route: Record<string, unknown>, value: unknown) {
 if(value===undefined)return;
 if(typeof value!=='string'||value.trim().length>80)throw Error('No Voyage maksimal 80 karakter.');
 if(value.trim())route.voyageNo=value.trim();
 else delete route.voyageNo;
}
export async function GET(){
 try {const rows=await env.DB!.prepare('SELECT payload, revision, updated_at FROM shared_routes ORDER BY updated_at').all<{payload:string,revision:number,updated_at:string}>();
 return json({ok:true,routes:rows.results.map(x=>({...JSON.parse(x.payload),shared:true,revision:x.revision,updatedAt:x.updated_at}))});
 }catch{return json({ok:false,message:'Bank bersama belum dapat dimuat. Coba lagi.'},503);}
}
export async function POST(req:Request){
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({ok:false,message:'Origin tidak diizinkan.'},403);
 try{
 const raw=await req.text();if(raw.length>500000)return json({ok:false,message:'Rute terlalu besar.'},413);
 const input=JSON.parse(raw),r=input.route,rev=input.revision??0;
 if(!r||!['string','number'].includes(typeof r.id)||!String(r.id).match(/^[a-zA-Z0-9-]{1,100}$/)||!Number.isInteger(rev)||rev<0||!Array.isArray(r.points)||r.points.length<2||r.points.length>1000)throw Error('Rute harus memiliki 2–1.000 waypoint.');
 for(const p of r.points)if(typeof p.name!=='string'||!p.name.trim()||p.name.length>200||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180)throw Error('Waypoint tidak valid.');
 for(const key of ['title','from','to','vessel'])if(typeof r[key]!=='string'||!r[key].trim()||r[key].length>300)throw Error('Lengkapi identitas rute.');
 const data={id:r.id,title:r.title,from:r.from,to:r.to,vessel:r.vessel,distance:String(r.distance).slice(0,30),status:'PERLU VERIFIKASI',note:String(r.note||'').slice(0,2000),points:r.points.map((p:any)=>({name:p.name,lat:p.lat,lon:p.lon})),manual:!!r.manual,photoKey:/^[a-f0-9-]+\.(jpg|png|webp)$/.test(r.photoKey||'')?r.photoKey:null};
 if(r.photoReview){if(r.photoReview.version!==3||!Array.isArray(r.photoReview.rows)||r.photoReview.rows.length>300||JSON.stringify(r.photoReview).length>180000)throw Error('Bukti review foto tidak valid / terlalu besar.');Object.assign(data,{photoReview:r.photoReview});}
 if(typeof r.routeName==='string'&&r.routeName.trim()&&r.routeName.length<=300)Object.assign(data,{routeName:r.routeName.trim()});
 const id=String(r.id),now=new Date().toISOString(),db=env.DB!;
 const current=await db.prepare('SELECT payload FROM shared_routes WHERE id=?').bind(id).first<{payload:string}>();
 const previous=current?JSON.parse(current.payload):null;
 setVoyageNo(data,r.voyageNo===undefined?previous?.voyageNo:r.voyageNo);
 const payload=JSON.stringify(data);
 if(previous?.archived)return json({ok:false,message:'Rute sudah dihapus dari bank rute.'},409);
 const write=rev===0?db.prepare('INSERT OR IGNORE INTO shared_routes(id,payload,revision,updated_at,updated_by) VALUES(?,?,1,?,?)').bind(id,payload,now,'public'):db.prepare('UPDATE shared_routes SET payload=?,revision=revision+1,updated_at=?,updated_by=? WHERE id=? AND revision=?').bind(payload,now,'public',id,rev);
 // The history insert follows the conditional write inside the same atomic batch.
 const result=await db.batch([write,db.prepare('INSERT INTO route_versions(id,route_id,payload,revision,saved_at,saved_by) SELECT ?,id,payload,revision,updated_at,updated_by FROM shared_routes WHERE id=? AND changes()=1').bind(crypto.randomUUID(),id)]);
 if(!result[0].meta.changes)return json({ok:false,message:'Rute sudah diubah pengguna lain. Muat ulang bank bersama sebelum menyimpan ulang. Draft Anda tetap ada.'},409);
 return json({ok:true,route:{...data,shared:true,revision:rev+1,updatedAt:now}});
 }catch(e){return json({ok:false,message:e instanceof Error?e.message:'Simpan gagal.'},400);}
}

// A durable tombstone also suppresses routes imported from Sheets on later syncs.
export async function DELETE(req:Request){
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({ok:false,message:'Origin tidak diizinkan.'},403);
 try{
  const raw=await req.text();if(raw.length>500000)return json({ok:false,message:'Rute terlalu besar.'},413);
  const input=JSON.parse(raw),r=input.route,id=String(r?.id??''),rev=input.revision??0;
  if(!/^[a-zA-Z0-9-]{1,100}$/.test(id)||!Number.isInteger(rev)||rev<0)throw Error('Identitas rute tidak valid.');
  const db=env.DB!,existing=await db.prepare('SELECT payload,revision FROM shared_routes WHERE id=?').bind(id).first<{payload:string,revision:number}>();
  if(existing&&JSON.parse(existing.payload).archived)return json({ok:true,route:{...JSON.parse(existing.payload),shared:true,revision:existing.revision}});
  if((existing?.revision??0)!==rev)return json({ok:false,message:'Rute berubah. Muat bank bersama lalu konfirmasi hapus kembali.'},409);
  if(!existing&&(!Array.isArray(r.points)||r.points.length>1000||typeof r.from!=='string'||typeof r.to!=='string'))throw Error('Snapshot rute tidak valid.');
  const now=new Date().toISOString(),data={...(existing?JSON.parse(existing.payload):r),archived:true,archivedAt:now},payload=JSON.stringify(data);
  const write=existing?db.prepare('UPDATE shared_routes SET payload=?,revision=revision+1,updated_at=?,updated_by=? WHERE id=? AND revision=?').bind(payload,now,'public',id,rev):db.prepare('INSERT OR IGNORE INTO shared_routes(id,payload,revision,updated_at,updated_by) VALUES(?,?,1,?,?)').bind(id,payload,now,'public');
  const result=await db.batch([write,db.prepare('INSERT INTO route_versions(id,route_id,payload,revision,saved_at,saved_by) SELECT ?,id,payload,revision,updated_at,updated_by FROM shared_routes WHERE id=? AND changes()=1').bind(crypto.randomUUID(),id)]);
  if(!result[0].meta.changes)return json({ok:false,message:'Rute berubah. Muat bank bersama lalu coba lagi.'},409);
  return json({ok:true,route:{...data,shared:true,revision:rev+1,updatedAt:now}});
 }catch{return json({ok:false,message:'Rute belum terhapus. Periksa koneksi dan coba lagi.'},400);}
}
export async function PATCH(req:Request){
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({ok:false,message:'Origin tidak diizinkan.'},403);
 try{
 const raw=await req.text();if(raw.length>5000)return json({ok:false,message:'Permintaan terlalu besar.'},413);
 const {id,revision,names}=JSON.parse(raw);if(!/^[a-zA-Z0-9-]{1,100}$/.test(String(id))||!Number.isInteger(revision))throw Error('Identitas rute tidak valid.');
 const rename=names!==undefined;
 if(rename&&![names?.routeName,names?.vessel].every(value=>typeof value==='string'&&value.trim()&&value.length<=300)){
  return json({ok:false,message:'Isi nama rute dan nama kapal, masing-masing maksimal 300 karakter.'},400);
 }
 const conflict=rename?'Rute berubah. Muat ulang halaman dan coba lagi.':'Arsip berubah. Muat ulang daftar arsip.';
 const db=env.DB!,row=await db.prepare('SELECT payload,revision FROM shared_routes WHERE id=?').bind(String(id)).first<{payload:string,revision:number}>();
 if(!row||row.revision!==revision)return json({ok:false,message:conflict},409);
 const data=JSON.parse(row.payload);
 if(rename){
  if(data.archived)return json({ok:false,message:'Rute sudah diarsipkan.'},409);
  data.routeName=names.routeName.trim();
  data.vessel=names.vessel.trim();
  setVoyageNo(data,names.voyageNo);
 }else{
  if(!data.archived)return json({ok:false,message:'Rute sudah aktif.'},409);
  delete data.archived;
  delete data.archivedAt;
 }
 const now=new Date().toISOString();
 const result=await db.batch([db.prepare('UPDATE shared_routes SET payload=?,revision=revision+1,updated_at=?,updated_by=? WHERE id=? AND revision=?').bind(JSON.stringify(data),now,'public',String(id),revision),db.prepare('INSERT INTO route_versions(id,route_id,payload,revision,saved_at,saved_by) SELECT ?,id,payload,revision,updated_at,updated_by FROM shared_routes WHERE id=? AND changes()=1').bind(crypto.randomUUID(),String(id))]);
 if(!result[0].meta.changes)return json({ok:false,message:conflict},409);
 return json({ok:true,route:{...data,shared:true,revision:revision+1,updatedAt:now}});
 }catch(e){return json({ok:false,message:e instanceof Error?e.message:'Perubahan gagal disimpan.'},400);}
}
