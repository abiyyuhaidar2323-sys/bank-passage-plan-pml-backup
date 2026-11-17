import { env } from 'cloudflare:workers';
import { getPanduJob,jobKey,readJobInput } from '../../../lib/weather/pandu-jobs';

const json=(data: unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const database=()=>env.DB!;

function key(request: Request) {
  return request.headers.get('Authorization')?.replace(/^Bearer /,'');
}

export async function GET(request: Request) {
  const id=key(request);
  if (!jobKey(id)) return json({message:'Perhitungan tidak ditemukan.'},404);
  const job=await getPanduJob(database(),id,new URL(request.url).searchParams.has('result'));
  return job ? json(job) : json({message:'Perhitungan tidak ditemukan atau riwayat sudah kedaluwarsa.'},404);
}

export async function POST(request: Request) {
  if (request.headers.get('Origin')!==new URL(request.url).origin) return json({message:'Origin tidak diizinkan.'},403);
  let body,input;
  try {
    const raw=await request.text();
    if(raw.length>750_000)return json({message:'Input perhitungan terlalu besar.'},413);
    body=JSON.parse(raw);
    input=readJobInput(body);
  } catch(error) {return json({message:(error as Error).message||'Input perhitungan tidak valid.'},400);}
  const db=database(),now=Date.now();
  const insert=await db.prepare(`INSERT OR IGNORE INTO pandu_jobs(id,kind,title,provider,payload,created,available,total)
    SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM pandu_jobs WHERE status IN ('queued','running'))<100`)
    .bind(body.id,body.kind,body.title,body.provider,JSON.stringify(input.payload),now,now,input.total).run();
  const job=await getPanduJob(db,body.id,false);
  if (!job) return json({message:'Antrean perhitungan sedang penuh. Coba lagi sebentar.'},429);
  return json(job,insert.meta.changes?202:200);
}

export async function DELETE(request: Request) {
  if (request.headers.get('Origin')!==new URL(request.url).origin) return json({message:'Origin tidak diizinkan.'},403);
  const id=key(request);
  if(!jobKey(id))return json({message:'Perhitungan tidak ditemukan.'},404);
  const db=database();
  await db.prepare(`UPDATE pandu_jobs SET status='cancelled',reason='Dibatalkan pengguna.',lease=NULL,lease_until=0
    WHERE id=? AND status IN ('queued','running')`).bind(id).run();
  const job=await getPanduJob(db,id,false);
  return job?json(job):json({message:'Perhitungan tidak ditemukan.'},404);
}
