const source = 'https://www.bmkg.go.id/cuaca/maritim/pelabuhan/XX003';
const monthNumbers: Record<string, number> = {
 jan:1, feb:2, mar:3, apr:4, mei:5, may:5, jun:6, jul:7,
 agu:8, ags:8, aug:8, sep:9, okt:10, oct:10, nov:11, des:12, dec:12,
};
const cells = (html: string, tag: string) => [...html.matchAll(new RegExp('<'+tag+'\\b([^>]*)>([\\s\\S]*?)<\\/'+tag+'>','gi'))];
const plain = (html: string) => html.replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;/g,' ').replace(/&minus;|−/g,'-').trim();

type TideSample = { time: string; height: number };

async function fetchBaritoSamples(): Promise<TideSample[]> {
  const response = await fetch(source,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('BMKG HTTP '+response.status);
  const html = await response.text();
  if(!/Muara Sungai Barito Banjarmasin/i.test(html)||!/Prakiraan per Jam\s*\(WIB\)/i.test(html))throw Error('Identitas atau zona waktu BMKG belum terverifikasi');
  for(const table of cells(html,'table')){
   const rows=cells(table[2],'tr');
   const label=rows.findIndex(row=>plain(row[2])==='Pasang Surut');
   if(label<2||!rows[label+1])continue;
   const dates=cells(rows[0][2],'th').flatMap(cell=>{
    const match=plain(cell[2]).match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
    const count=Number(cell[1].match(/colspan=["']?(\d+)/i)?.[1]||1);
    const month=match?monthNumbers[match[2].toLowerCase()]:0;
    if(!match||!month||count>100)throw Error('Tanggal BMKG tidak valid');
    return Array<string>(count).fill(match[3]+'-'+String(month).padStart(2,'0')+'-'+match[1].padStart(2,'0'));
   });
   const times=cells(rows[1][2],'th'),heights=cells(rows[label+1][2],'td');
   if(dates.length!==times.length||times.length!==heights.length)throw Error('Kolom BMKG tidak sejajar');
   const samples=times.flatMap((cell,i)=>{
    const clock=plain(cell[2]).match(/^([01]\d|2[0-3])[.:]([0-5]\d)$/);
    const height=plain(heights[i][2]).match(/^([+-]?\d+(?:[.,]\d+)?)\s*m$/i);
    if(!clock||!height)return [];
    return [{time:dates[i]+'T'+clock[1]+':'+clock[2]+':00+07:00',height:Number(height[1].replace(',','.'))}];
   });
   if(samples.length<3||samples.some((p,i)=>i>0&&Date.parse(p.time)<=Date.parse(samples[i-1].time)))throw Error('Seri BMKG tidak lengkap');
   return samples;
  }
  throw Error('Tabel pasut BMKG tidak ditemukan');
}

async function openArchive(db: D1Database) {
 await db.prepare(`CREATE TABLE IF NOT EXISTS barito_tide_samples (
  timestamp INTEGER PRIMARY KEY, height REAL NOT NULL, fetched_at INTEGER NOT NULL
 )`).run();
}

export async function refreshBaritoTides(db: D1Database) {
 const fetchedAt = Date.now();
 const samples = await fetchBaritoSamples();
 try {
  await openArchive(db);
  await db.batch(samples.map(sample => db.prepare(`
  INSERT INTO barito_tide_samples (timestamp, height, fetched_at) VALUES (?, ?, ?)
  ON CONFLICT(timestamp) DO UPDATE SET height = excluded.height, fetched_at = excluded.fetched_at
  WHERE excluded.fetched_at >= barito_tide_samples.fetched_at
 `).bind(Date.parse(sample.time), sample.height, fetchedAt)));
 } catch(error) {
  console.error('Pasut XX003, gagal menyimpan arsip:', String(error));
 }
 return samples;
}

export async function getBaritoTides(db: D1Database, date: string) {
 const start = Date.parse(date + 'T00:00:00+08:00');
 const end = start + 86_400_000;
 const live = await refreshBaritoTides(db).catch(error => {
  console.warn('Pasut XX003, pembaruan BMKG:', String(error));
  return [];
 });
 const archived = await (async () => {
  await openArchive(db);
  return db.prepare(`SELECT timestamp, height FROM barito_tide_samples
   WHERE timestamp >= ? AND timestamp < ? ORDER BY timestamp`)
   .bind(start, end).all<{timestamp: number; height: number}>();
 })().catch(error => {
  console.warn('Pasut XX003, arsip:', String(error));
  return null;
 });
 const series = new Map(archived?.results.map(row => [row.timestamp, row.height]));
 for (const sample of live) {
  const timestamp = Date.parse(sample.time);
  if (timestamp >= start && timestamp < end) series.set(timestamp, sample.height);
 }
 const samples = [...series].sort(([a], [b]) => a - b).map(([timestamp, height]) => ({
  time: new Date(timestamp + 8 * 3600000).toISOString().slice(0,19) + '+08:00',
  height,
 }));
 return Response.json({samples, zone:'WITA', datum:null, source}, {
  headers:{'Cache-Control':samples.length ? 'public, max-age=300' : 'no-store'},
 });
}
