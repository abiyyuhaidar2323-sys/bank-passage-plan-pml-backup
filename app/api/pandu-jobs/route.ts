import { env } from 'cloudflare:workers';
import { getPanduJob,jobKey,jobStatus,readJobInput } from '../../../lib/weather/pandu-jobs';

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
  if(new URL(request.url).searchParams.has('clear-history'))return clearHistory(request);
  let body,input;
  try {
    const raw=await request.text();
    if(raw.length>750_000)return json({message:'Input perhitungan terlalu besar.'},413);
    body=JSON.parse(raw);
    input=readJobInput(body);
  } catch(error) {return json({message:(error as Error).message||'Input perhitungan tidak valid.'},400);}
  const db=database(),now=Date.now();
  const routeKey=body.kind!=='ais'&&typeof body.routeKey==='string'&&body.routeKey.length<=120&&body.routeKey.trim()?body.routeKey:null;
  const inserted=await db.prepare(`INSERT OR IGNORE INTO pandu_jobs(id,kind,title,provider,payload,created,available,total,route_key)
    SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM pandu_jobs WHERE status IN ('queued','running'))<100
    RETURNING id,kind,title,provider,created,total,done,status,reason,route_key,started_at,weather_ms`)
    .bind(body.id,body.kind,body.title,body.provider,JSON.stringify(input.payload),now,now,input.total,routeKey).first<Parameters<typeof jobStatus>[0]>();
  if(inserted)return json(jobStatus(inserted),202);
  const job=await getPanduJob(db,body.id,false);
  return job?json(job):json({message:'Antrean perhitungan sedang penuh. Coba lagi sebentar.'},429);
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


async function clearHistory(request: Request) {
  const anchor=key(request);
  if(!jobKey(anchor))return json({message:'Riwayat tidak ditemukan.'},404);
  const body=await request.json().catch(()=>null) as {ids?: unknown[]} | null;
  if(!Array.isArray(body?.ids)||body.ids.length<1||body.ids.length>50||!body.ids.every(jobKey)||!body.ids.includes(anchor))
    return json({message:'Pilihan riwayat tidak valid.'},400);
  const db=database();
  const route=await db.prepare('SELECT route_key FROM pandu_jobs WHERE id=?').bind(anchor).first<{route_key:string|null}>();
  if(!route)return json({deleted:[]},404);
  // Legacy rows have no stable route ID, so only delete the selected entry.
  const ids=route.route_key?[...new Set(body.ids)]:[anchor];
  const deleted=await db.prepare(`DELETE FROM pandu_jobs WHERE id IN (${ids.map(()=>'?').join(',')})
    AND status IN ('complete','partial','failed','cancelled')
    AND (route_key=? OR (route_key IS NULL AND id=?)) RETURNING id`)
    .bind(...ids,route.route_key,anchor).all<{id:string}>();
  return json({deleted:deleted.results.map(row=>row.id)});
}
