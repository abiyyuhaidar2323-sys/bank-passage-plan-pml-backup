import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '../../chatgpt-auth';
import { pmlFleet } from '../../../lib/pml-fleet';
import { evaluate } from '../../../public/voyage-core.js';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function access(){const user=await getChatGPTUser();if(!user)return null;const email=user.email.toLowerCase();const fleetUsers=(env.PML_FLEET_USERS||'').split(',').map(s=>s.trim().toLowerCase());const voyageAdmins=(env.PML_VOYAGE_ADMIN_EMAIL||'').split(',').map(s=>s.trim().toLowerCase());return fleetUsers.includes(email)||voyageAdmins.includes(email)?user:null;}
export async function GET(req?:Request){
 try{
 const canEdit=!!await access(),q=req?new URL(req.url).searchParams:null,id=q?.get('vesselId');
 if(id){
 if(!pmlFleet.some(v=>v.id===id))return json({message:'Kapal tidak valid.'},400);
 const before=Number(q?.get('before')||2147483647);if(!Number.isInteger(before)||before<1)return json({message:'Cursor tidak valid.'},400);
 const rows=await env.DB!.prepare("SELECT payload,action,revision,saved_at FROM voyage_events WHERE vessel_id=? AND revision<? AND action IN ('start','replace','finish','cancel') ORDER BY revision DESC LIMIT 20").bind(id,before).all<any>();
 return json({canEdit,canAssign:true,history:rows.results.map(r=>({voyage:JSON.parse(r.payload),action:r.action,revision:r.revision,savedAt:r.saved_at})),nextBefore:rows.results.length===20?rows.results.at(-1).revision:null});
 }
 const rows=await env.DB!.prepare('SELECT payload,revision,updated_at FROM voyages').all<any>();return json({canEdit,canAssign:true,voyages:rows.results.map(r=>({...JSON.parse(r.payload),revision:r.revision,updatedAt:r.updated_at}))});
 }catch{return json({message:'Monitoring voyage belum dapat dimuat.'},503);}
}

const number=(x:any,min:number,max:number)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
export async function POST(req:Request){
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({message:'Origin tidak diizinkan.'},403);
 try{
 const raw=await req.text();if(raw.length>600000)return json({message:'Data terlalu besar.'},413);
 const input=JSON.parse(raw),id=String(input.vesselId),rev=input.revision,action=input.action;
 const user=await access(),assignment=action==='start'||action==='replace';
 if(!user&&!assignment)return json({message:'Masuk dengan akun yang memiliki akses Fleet Tracking.'},403);
 const actor=user?.userId??'public';
 if(!pmlFleet.some(v=>v.id===id)||!Number.isInteger(rev)||rev<0)throw Error('Kapal atau revisi tidak valid.');
 const db=env.DB!,row=await db.prepare('SELECT payload,revision FROM voyages WHERE vessel_id=?').bind(id).first<any>();
 if((row?.revision??0)!==rev)return json({message:'Voyage berubah oleh pengguna lain. Muat ulang sebelum mencoba lagi.'},409);
 let v=row?JSON.parse(row.payload):null;const now=new Date().toISOString();
 if(assignment){
  if(action==='start'&&v?.state==='active')throw Error('Kapal sudah memiliki voyage aktif. Gunakan Ganti rute.');
  const c=input.config,r=c?.route;
  if(!r||!Array.isArray(r.points)||r.points.length<2||r.points.length>1000||typeof r.title!=='string')throw Error('Pilih rute dengan 2–1.000 waypoint.');
  if(!number(c.plannedSpeed,0.1,100)||!number(c.corridorNm,0.01,20)||!number(c.radiusNm,0.01,5)||!number(c.staleMinutes,5,1440)||!['forward','reverse'].includes(c.direction))throw Error('Pengaturan voyage tidak valid.');
  if(!Number.isFinite(Date.parse(c.departure))||(c.targetArrival&&!Number.isFinite(Date.parse(c.targetArrival))))throw Error('Waktu voyage tidak valid.');
  if(c.targetArrival&&Date.parse(c.targetArrival)<=Date.parse(c.departure))throw Error('Target tiba harus setelah keberangkatan.');
  let pts=r.points.map((p:any)=>{if(typeof p.name!=='string'||!p.name.trim()||!number(p.lat,-85,85)||!number(p.lon,-180,180))throw Error('Waypoint tidak valid atau di luar cakupan Mercator.');return {name:p.name.slice(0,200),lat:p.lat,lon:p.lon};});
  if(c.direction==='reverse')pts.reverse();
  const originalCount=pts.length;pts=pts.filter((p:any,i:number)=>!i||p.lat!==pts[i-1].lat||p.lon!==pts[i-1].lon);if(pts.length<2)throw Error('Rute memerlukan minimal dua posisi waypoint berbeda.');const duplicatesRemoved=originalCount-pts.length;
  v={id:crypto.randomUUID(),vesselId:id,state:'active',startedAt:now,direction:c.direction,plannedSpeed:c.plannedSpeed,corridorNm:c.corridorNm,radiusNm:c.radiusNm,staleMinutes:c.staleMinutes,departure:c.departure,targetArrival:c.targetArrival||null,duplicatesRemoved,route:{id:String(r.id).slice(0,100),title:r.title.slice(0,300),sourceRevision:typeof r.revision==='number'?r.revision:typeof r.revision==='string'?r.revision.slice(0,100):null,snapshotAt:now,points:pts},progress:{}};
 }else{
  if(!v||v.state!=='active')throw Error('Tidak ada voyage aktif.');
  if(action==='finish'||action==='cancel'){v.state=action==='finish'?'completed':'cancelled';v.endedAt=now;}
  else if(action==='weather'){const c=input.weatherConfig;if(!c||!['loaded','ballast'].includes(c.condition)||!number(c.draft,.1,6))throw Error('Profil cuaca tidak valid.');v.weatherConfig={condition:c.condition,draft:c.draft,model:'pandu-v2-hourly'};}
  else if(action==='manual'){
   if(!Number.isInteger(input.nextIndex)||input.nextIndex<1||input.nextIndex>=v.route.points.length)throw Error('Waypoint tidak valid.');
   v.progress={...v.progress,nextIndex:input.nextIndex,needsConfirmation:false,manualPending:true};
  }else if(action!=='progress')throw Error('Aksi tidak valid.');
 }
 if(v.state==='active'&&user){
  const track=input.track??(v.progress.position?[v.progress.position]:[]);
  if(!Array.isArray(track)||track.length>200)throw Error('Laporan posisi tidak valid.');
  const clean=track.map((p:any)=>{if(!number(p.lat,-85,85)||!number(p.lon,-180,180)||!Number.isFinite(Date.parse(p.timestamp))||Date.parse(p.timestamp)>Date.now()+60000||(p.speed!==null&&!number(p.speed,0,100)))throw Error('Laporan posisi tidak valid.');return {lat:p.lat,lon:p.lon,timestamp:p.timestamp,speed:p.speed};});
  const latestTrackTime=clean.length?Math.max(...clean.map((p:any)=>Date.parse(p.timestamp))):0;
  const needsAutoRecheck=v.progress.needsConfirmation||v.progress.status==='Perlu konfirmasi segmen';
  if(action==='progress'&&v.progress.position&&latestTrackTime<=Date.parse(v.progress.position.timestamp)&&!needsAutoRecheck)return json({voyage:{...v,revision:rev}});
  if(clean.length)v.progress=evaluate(v,clean);
 }
 const payload=JSON.stringify(v);
 const write=rev===0?db.prepare('INSERT OR IGNORE INTO voyages(vessel_id,payload,revision,updated_at,updated_by) VALUES(?,?,1,?,?)').bind(id,payload,now,actor):db.prepare('UPDATE voyages SET payload=?,revision=revision+1,updated_at=?,updated_by=? WHERE vessel_id=? AND revision=?').bind(payload,now,actor,id,rev);
 const result=await db.batch([write,db.prepare('INSERT INTO voyage_events(id,vessel_id,voyage_id,payload,action,revision,saved_at,saved_by) SELECT ?,vessel_id,?,payload,?,revision,updated_at,updated_by FROM voyages WHERE vessel_id=? AND changes()=1').bind(crypto.randomUUID(),v.id,action,id)]);
 if(!result[0].meta.changes)return json({message:'Voyage berubah oleh pengguna lain. Muat ulang sebelum mencoba lagi.'},409);
 return json({voyage:{...v,revision:rev+1,updatedAt:now}});
 }catch(e){return json({message:e instanceof Error?e.message:'Simpan voyage gagal.'},400);}
}
