import { env } from 'cloudflare:workers';
import { z } from 'zod';

const point = z.tuple([z.number().min(-85).max(85), z.number().min(-180).max(180)]);
const input = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(100),
  aliases: z.array(z.string().trim().min(1).max(60)).max(10),
  category: z.enum(['Jetty', 'Pelabuhan', 'Anchorage', 'STS', 'Area perhatian', 'Lainnya']),
  region: z.string().trim().max(100),
  note: z.string().trim().max(500),
  pin: point.nullable(),
  zone: z.array(point).max(60),
}).refine(({ pin, zone }) => {
  if (!zone.length) return pin !== null;
  if (new Set(zone.map(p => p.join(','))).size !== zone.length || zone.length < 3) return false;
  return Math.abs(zone.reduce((sum, [y,x], i) => {
    const [nextY,nextX] = zone[(i + 1) % zone.length];
    return sum + x * nextY - y * nextX;
  }, 0)) > 1e-12;
});

export async function GET() {
  try {
    const { results } = await env.DB!.prepare('SELECT payload FROM location_zones WHERE deleted_at IS NULL ORDER BY rowid DESC LIMIT 1000').all<{payload:string}>();
    return Response.json({ locations: results.map(row => JSON.parse(row.payload)) }, {headers: {'Cache-Control': 'no-store'}});
  } catch {
    return Response.json({ error: 'Daftar lokasi belum tersedia.' }, {status: 503});
  }
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return Response.json({ error: 'Asal permintaan tidak valid.' }, {status: 403});
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return Response.json({ error: 'Gunakan format JSON.' }, {status: 415});
  try {
    const raw = await request.text();
    if (raw.length > 10000) return Response.json({ error: 'Data lokasi terlalu besar.' }, {status: 413});
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return Response.json({ error: 'JSON tidak valid.' }, {status: 400}); }
    const parsed = input.safeParse(body);
    if (!parsed.success) return Response.json({ error: 'Periksa nama, detail, dan bentuk zona. Zona perlu minimal tiga titik berbeda dan memiliki luas.' }, {status: 400});
    const location = parsed.data;
    const payload = JSON.stringify(location);
    const db = env.DB!;
    await db.prepare('INSERT OR IGNORE INTO location_zones (id, payload) SELECT ?, ? WHERE (SELECT count(*) FROM location_zones WHERE deleted_at IS NULL) < 1000').bind(location.id, payload).run();
    const saved = await db.prepare('SELECT payload FROM location_zones WHERE id = ? AND deleted_at IS NULL').bind(location.id).first<string>('payload');
    if (saved !== payload) return Response.json({ error: saved ? 'ID lokasi sudah dipakai.' : 'Daftar lokasi sudah penuh.' }, {status: 409});
    return Response.json({location}, {status: 201});
  } catch {
    return Response.json({ error: 'Lokasi gagal disimpan. Coba lagi.' }, {status: 503});
  }
}

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin)
    return Response.json({ error: 'Asal permintaan tidak valid.' }, {status: 403});
  const id = z.string().uuid().safeParse(url.searchParams.get('id'));
  if (!id.success) return Response.json({ error: 'ID lokasi tidak valid.' }, {status: 400});
  try {
    await env.DB!.prepare('UPDATE location_zones SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL')
      .bind(new Date().toISOString(), id.data).run();
    return new Response(null, {status: 204});
  } catch {
    return Response.json({ error: 'Lokasi gagal dihapus. Coba lagi.' }, {status: 503});
  }
}
