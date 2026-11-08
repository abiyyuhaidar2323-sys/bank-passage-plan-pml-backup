import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '../../chatgpt-auth';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(){
 try {const rows=await env.DB!.prepare('SELECT payload, revision, updated_at FROM shared_routes ORDER BY updated_at').all<{payload:string,revision:number,updated_at:string}>();
 return json({ok:true,routes:rows.results.map(x=>({...JSON.parse(x.payload),shared:true,revision:x.revision,updatedAt:x.updated_at}))});
 }catch{return json({ok:false,message:'Bank bersama belum dapat dimuat. Coba lagi.'},503);}
}
export async function POST(req:Request){
 const user=await getChatGPTUser();if(!user)return json({ok:false,message:'Masuk dengan akun ChatGPT untuk menyimpan.'},401);
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({ok:false,message:'Origin tidak diizinkan.'},403);
 try{
 const raw=await req.text();if(raw.length>500000)return json({ok:false,message:'Rute terlalu besar.'},413);
 const input=JSON.parse(raw),r=input.route,rev=input.revision??0;
 if(!r||!['string','number'].includes(typeof r.id)||!String(r.id).match(/^[a-zA-Z0-9-]{1,100}$/)||!Number.isInteger(rev)||rev<0||!Array.isArray(r.points)||r.points.length<2||r.points.length>1000)throw Error('Rute harus memiliki 2–1.000 waypoint.');
 for(const p of r.points)if(typeof p.name!=='string'||!p.name.trim()||p.name.length>200||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180)throw Error('Waypoint tidak valid.');
 for(const key of ['title','from','to','vessel'])if(typeof r[key]!=='string'||!r[key].trim()||r[key].length>300)throw Error('Lengkapi identitas rute.');
 const data={id:r.id,title:r.title,from:r.from,to:r.to,vessel:r.vessel,distance:String(r.distance).slice(0,30),status:'PERLU VERIFIKASI',note:String(r.note||'').slice(0,2000),points:r.points.map((p:any)=>({name:p.name,lat:p.lat,lon:p.lon})),manual:!!r.manual,photoKey:/^[a-f0-9-]+\.(jpg|png|webp)$/.test(r.photoKey||'')?r.photoKey:null};
 if(r.photoReview){if(r.photoReview.version!==3||!Array.isArray(r.photoReview.rows)||r.photoReview.rows.length>300||JSON.stringify(r.photoReview).length>180000)throw Error('Bukti review foto tidak valid / terlalu besar.');Object.assign(data,{photoReview:r.photoReview});}
 const payload=JSON.stringify(data),id=String(r.id),now=new Date().toISOString(),db=env.DB!;
 const write=rev===0?db.prepare('INSERT OR IGNORE INTO shared_routes(id,payload,revision,updated_at,updated_by) VALUES(?,?,1,?,?)').bind(id,payload,now,user.userId):db.prepare('UPDATE shared_routes SET payload=?,revision=revision+1,updated_at=?,updated_by=? WHERE id=? AND revision=?').bind(payload,now,user.userId,id,rev);
 // The history insert follows the conditional write inside the same atomic batch.
 const result=await db.batch([write,db.prepare('INSERT INTO route_versions(id,route_id,payload,revision,saved_at,saved_by) SELECT ?,id,payload,revision,updated_at,updated_by FROM shared_routes WHERE id=? AND changes()=1').bind(crypto.randomUUID(),id)]);
 if(!result[0].meta.changes)return json({ok:false,message:'Rute sudah diubah pengguna lain. Muat ulang bank bersama sebelum menyimpan ulang. Draft Anda tetap ada.'},409);
 return json({ok:true,route:{...data,shared:true,revision:rev+1,updatedAt:now}});
 }catch(e){return json({ok:false,message:e instanceof Error?e.message:'Simpan gagal.'},400);}
}
