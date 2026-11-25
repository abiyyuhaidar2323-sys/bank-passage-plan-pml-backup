import { simulate } from '../../app/api/weather-simulation/route';
import { weatherBatch } from '../../app/api/weather-batch/route';
import { profile } from '../../public/weather-eta-core.js';
import { analyzeAis } from '../../public/pml-ais-analysis.js';
import { validPoint } from './pandu.mjs';

const chunkSize = 8;
const pmlRouteChunkSize = 2;
const leaseMs = 5 * 60_000;
const retentionMs = 7 * 86_400_000;
const live = new Set(['queued', 'running']);
const temporary = /(?:HTTP|status|upstream)[^\d]{0,8}(?:429|500|502|503|504|522|524)\b|timeout|timed out|network|rate limit|fetch failed|aborted|terputus/i;
export const jobKey = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id);

type Job = {
  id: string; kind: 'passage' | 'voyage' | 'ais'; title: string; provider: string; payload: string;
  created: number; total: number; done: number; status: string; state: string | null;
  reason: string | null; attempts: number; route_key: string|null; started_at: number|null; weather_ms: number; available: number; lease_until: number;
};

export function jobStatus(job: Job) {
  const {id,kind,title,provider,created,total,done,status,reason}=job;
  return {id,kind,title,provider,created,total,done,status,reason,routeKey:job.route_key,
    queueMs:job.started_at==null?null:Math.max(0,job.started_at-created),weatherMs:job.weather_ms};
}

export function readJobInput(body: any) {
  if (!body || !jobKey(body.id) || !['passage','voyage','ais'].includes(body.kind) ||
    !['pml','open-meteo'].includes(body.provider) || typeof body.title !== 'string' || !body.title.trim() || body.title.length > 300)
    throw Error('Identitas perhitungan tidak valid.');
  const p = body.profile;
  if (!p) throw Error('Profil kapal tidak valid.');
  const model = profile(p.condition, p.baseline, p.vessel, p.method);
  const rawProfile = {condition:model.condition, baseline:model.baseline, vessel:model.vessel, method:model.method};
  if (body.kind === 'ais') {
    const points = body.points;
    if (!Array.isArray(points) || !points.length || points.length > 5000 || points.some(point => !point || typeof point !== 'object'))
      throw Error('Riwayat AIS harus berisi 1–5.000 laporan.');
    const reports=points.map(({lat,lon,timestamp,speed,heading,rpm}:any)=>({
      lat,lon,timestamp,speed,heading,rpm:Array.isArray(rpm)?rpm.slice(0,3):[],
    }));
    return {total:reports.length, payload:{profile:rawProfile, points:reports}};
  }
  const segments = body.segments, start = body.start;
  const position = (p: any) => p && validPoint({lat:p.lat, lon:p.lon, timestamp:start});
  if (!Array.isArray(segments) || !segments.length || segments.length > 2000 ||
    segments.some(s => !position(s) || !position(s.start) || !position(s.endPoint) || !Number.isFinite(s.course) ||
      !Number.isFinite(s.dist) || s.dist <= 0 || !Number.isFinite(s.total) || s.total <= 0 ||
      typeof s.waypoint !== 'string' || typeof s.end !== 'boolean'))
    throw Error('Rute atau waktu keberangkatan tidak valid.');
  return {total:segments.length, payload:{profile:rawProfile, start, segments, comparison:Array.isArray(body.comparison)?body.comparison.filter(validPoint):[]}};
}

function request(origin: string, path: string, body: unknown, signal: AbortSignal) {
  return new Request(origin + path, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
}

async function simulationPart(job: Job, payload: any, origin: string, signal: AbortSignal, context: any, recordWeather: (ms:number)=>void) {
  const size=job.provider==='pml'?pmlRouteChunkSize:chunkSize;
  const segments = payload.segments.slice(job.done,job.done+size);
  const response = await simulate(request(origin,'/api/weather-simulation',{
    segments,profile:payload.profile,start:payload.start,offset:job.done,totalSegments:job.total,
    totalDistance:payload.segments.at(-1).total,state:job.state ? JSON.parse(job.state) : null,
    mode:job.kind === 'passage' ? 'passage-plan' : undefined,provider:job.provider,
  },signal),job.created,context,recordWeather);
  if (!response.ok) throw Error((await response.json() as any).message || 'HTTP '+response.status);
  const messages = (await response.text()).trim().split('\n').map(line=>JSON.parse(line));
  signal.throwIfAborted();
  const completed = messages.find(message=>message.type==='done');
  if (!completed) throw Error(messages.find(message=>message.type==='error')?.message || 'Sambungan simulasi terputus.');
  const {result,metadata} = completed;
  return {data:{result,metadata},done:result.complete ? job.done+segments.length : result.failedIndex,
    state:result.state,partial:!result.complete,reason:result.reason||null,retry:!result.complete&&temporary.test(result.reason||'')};
}

async function aisPart(job: Job, payload: any, origin: string, signal: AbortSignal, _context: unknown, recordWeather: (ms:number)=>void) {
  const points = payload.points.slice(job.done,job.done+chunkSize).map((point: any,index: number)=>({...point,trackIndex:job.done+index}));
  const valid = points.filter(validPoint).map((point: any)=>({...point,timestamp:new Date(point.timestamp).toISOString()}));
  const byIndex = new Map();
  let failure = '';
  if (valid.length) {
    const reading=Date.now();
    try {
      const response = await weatherBatch(request(origin,'/api/weather-batch',{mode:'passage-plan',provider:job.provider,points:valid},signal),job.created);
      const data = await response.json() as any;
      if (!response.ok || !Array.isArray(data.points)) throw Error(data.message || 'HTTP '+response.status);
      for (const point of data.points) byIndex.set(point.trackIndex,point);
    } catch(error) {failure=(error as Error).message;}
    finally {recordWeather(Date.now()-reading);}
  }
  signal.throwIfAborted();
  const sampled = points.map((point: any)=>{
    const row = byIndex.get(point.trackIndex);
    if (!row) return {...point,weather:{},complete:false,missing:[validPoint(point)?failure||'Respons cuaca tidak lengkap':'Waktu berzona atau koordinat AIS tidak valid']};
    return {...point,...row,missing:row.complete?[]:[...(row.missing??[]),...(row.warnings??[])]};
  });
  const p = profile(payload.profile.condition,payload.profile.baseline,payload.profile.vessel,payload.profile.method);
  const rows = analyzeAis(payload.points,sampled,p);
  const partial = rows.some(row=>row.reason);
  const reasons = rows.filter(row=>row.reason).map(row=>row.reason);
  return {data:{points:sampled,rows},done:job.done+points.length,state:null,partial,
    reason:partial ? 'Sebagian laporan AIS belum dapat dibandingkan. Lihat alasan per titik.' : null,
    retry:reasons.some(reason=>temporary.test(reason))};
}

export async function drainPanduJobs(db: D1Database, origin: string, budgetMs: number, only?: string) {
  const deadline=Date.now()+budgetMs;
  const minimumRemaining=budgetMs<30_000?5_000:60_000;
  let context: any, contextJob: string|undefined;
  while (deadline-Date.now()>minimumRemaining) {
    const now=Date.now(),lease=crypto.randomUUID();
    const job=await db.prepare(`UPDATE pandu_jobs SET status='running',lease=?,lease_until=?,started_at=COALESCE(started_at,?)
      WHERE id=(SELECT id FROM pandu_jobs WHERE status IN ('queued','running') AND available<=? AND lease_until<=?
      AND (? IS NULL OR id=?) ORDER BY available,created LIMIT 1) RETURNING *`)
      .bind(lease,now+leaseMs,now,now,now,only??null,only??null).first<Job>();
    if (!job) return;
    if (contextJob!==job.id||!context||context.chunks.size>=96||job.attempts) {
      context={chunks:new Map(),marine:new Map(),decoded:new WeakMap(),passageForecast:true,coastalWave:true};
      contextJob=job.id;
    }
    let weatherMs=0;
    const recordWeather=(ms:number)=>{weatherMs+=ms;};
    const signal=AbortSignal.timeout(Math.max(1000,deadline-Date.now()-500));
    const defer = (delay: number,reason: string|null,attempts: number) => db.prepare(
      "UPDATE pandu_jobs SET status='queued',available=?,reason=COALESCE(?,reason),attempts=?,weather_ms=weather_ms+?,lease=NULL,lease_until=0 WHERE id=? AND lease=?")
      .bind(Date.now()+delay,reason,attempts,weatherMs,job.id,lease).run();
    try {
      const payload=JSON.parse(job.payload);
      const part=await (job.kind==='ais'?aisPart:simulationPart)(job,payload,origin,signal,context,recordWeather);
      if (part.retry&&job.attempts<2) {await defer(15_000*(job.attempts+1),null,job.attempts+1);continue;}
      const reason=part.reason??job.reason;
      const terminal=part.done===job.total || (job.kind!=='ais'&&part.partial);
      const status=terminal ? (reason?'partial':'complete') : 'queued';
      await db.batch([
        db.prepare(`INSERT INTO pandu_job_parts(id,offset,data) SELECT id,done,? FROM pandu_jobs WHERE id=? AND lease=?`)
          .bind(JSON.stringify(part.data),job.id,lease),
        db.prepare(`UPDATE pandu_jobs SET status=?,reason=?,done=?,state=?,available=?,attempts=0,weather_ms=weather_ms+?,lease=NULL,lease_until=0 WHERE id=? AND lease=?`)
          .bind(status,reason,part.done,part.state?JSON.stringify(part.state):null,Date.now(),weatherMs,job.id,lease),
      ]);
    } catch(error) {
      if (signal.aborted && budgetMs<30_000) {await defer(0,null,job.attempts);return;}
      const message=signal.aborted?'Batas waktu pembacaan cuaca tercapai.':(error as Error).message || 'Perhitungan gagal.';
      if ((signal.aborted||temporary.test(message))&&job.attempts<2) await defer(30_000,null,job.attempts+1);
      else await db.prepare(`UPDATE pandu_jobs SET status='failed',reason=?,weather_ms=weather_ms+?,lease=NULL,lease_until=0 WHERE id=? AND lease=?`)
        .bind(message.slice(0,1000),weatherMs,job.id,lease).run();
    }
  }
}

// Read only unlocked work. Any competing runner must still claim the lease.
export async function queuedPanduAt(db: D1Database,id: string) {
  const job=await db.prepare("SELECT available FROM pandu_jobs WHERE id=? AND status IN ('queued','running') AND lease_until<=?")
    .bind(id,Date.now()).first<{available:number}>();
  return job?.available??null;
}

export async function purgePanduJobs(db: D1Database) {
  const now=Date.now();
  await db.prepare("DELETE FROM pandu_jobs WHERE created<? AND lease_until<?").bind(now-retentionMs,now).run();
}

export async function getPanduJob(db: D1Database,id: string,includeResult: boolean) {
  const job=await db.prepare('SELECT * FROM pandu_jobs WHERE id=?').bind(id).first<Job>();
  if (!job) return null;
  const {kind,provider,done,status,reason}=job;
  const base=jobStatus(job);
  if(!includeResult||live.has(status))return {...base,resumable:live.has(status)&&job.available<=Date.now()&&job.lease_until<=Date.now()};
  const {results}=await db.prepare('SELECT data FROM pandu_job_parts WHERE id=? ORDER BY offset').bind(id).all<{data:string}>();
  const parts=results.map(row=>JSON.parse(row.data));
  if (kind==='ais') return {...base,output:{points:parts.flatMap(part=>part.points),rows:parts.flatMap(part=>part.rows),
    source:provider==='open-meteo'?'Open-Meteo':'PML Weather'}};
  const last=parts.at(-1);
  if (!last) return base;
  const ranges=parts.map(part=>part.metadata.range).filter(Boolean);
  const rows=parts.flatMap(part=>part.result.rows);
  const result={...last.result,rows,waypoints:parts.flatMap(part=>part.result.waypoints),hourly:parts.flatMap(part=>part.result.hourly)};
  if (status==='failed'||status==='cancelled') Object.assign(result,{complete:false,eta:null,reason,failedIndex:done,failedAt:result.state.time});
  const {profile,start,comparison}=JSON.parse(job.payload);
  return {...base,output:{result,profile,start,comparison,metadata:{locations:rows.length,sources:[...new Set(parts.flatMap(part=>part.metadata.sources))],
    fetchedAt:last.metadata.fetchedAt,range:ranges.length?{from:Math.min(...ranges.map(range=>range.from)),to:Math.max(...ranges.map(range=>range.to))}:null}}};
}
