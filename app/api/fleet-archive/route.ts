import { env } from 'cloudflare:workers';
import { pmlFleet } from '../../../lib/pml-fleet';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:Request){
 if(req.headers.get('origin')!==new URL(req.url).origin)return reply({message:'Origin tidak diizinkan.'},403);
 try{
  const raw=await req.text();if(raw.length>300)return reply({message:'Permintaan terlalu besar.'},413);
  const {id,archived}=JSON.parse(raw);
  if(typeof id!=='string'||!pmlFleet.some(v=>v.id===id)||typeof archived!=='boolean')return reply({message:'Identitas kapal atau status arsip tidak valid.'},400);
  const now=new Date().toISOString();
  await env.DB!.prepare('INSERT INTO fleet_archive(vessel_id,archived,updated_at) VALUES(?,?,?) ON CONFLICT(vessel_id) DO UPDATE SET archived=excluded.archived,updated_at=excluded.updated_at').bind(id,archived?1:0,now).run();
  return reply({ok:true,id,archived,updatedAt:now});
 }catch{return reply({message:'Status arsip kapal belum tersimpan. Coba lagi.'},503);}
}
