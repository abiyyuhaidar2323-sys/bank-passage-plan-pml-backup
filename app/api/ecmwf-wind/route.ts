const hour = 3600000;
const cycle = 12 * hour;
const origin = 'https://data.ecmwf.int/forecasts';
const steps = [...Array.from({length: 49}, (_, i) => i * 3),
  ...Array.from({length: 36}, (_, i) => 150 + i * 6)];
const pending = new Map<string, Promise<Response>>();

function source(run: number, step: number) {
  const iso = new Date(run).toISOString();
  const date = iso.slice(0, 10).replaceAll('-', '');
  const h = iso.slice(11, 13);
  return `${origin}/${date}/${h}z/ifs/0p25/oper/${date}${h}0000-${step}h-oper-fc`;
}

async function upstream(url: string, headers?: HeadersInit) {
  const result = await fetch(url, {headers, signal: AbortSignal.timeout(12000)});
  if (result.status === 429) throw Object.assign(Error('ECMWF HTTP 429'),
    {status: 429, retryAfter: result.headers.get('Retry-After') || '60'});
  return result;
}

async function latest() {
  const candidate = Math.floor((Date.now() - 5 * hour) / cycle) * cycle;
  for (let i = 0; i < 4; i++) {
    const run = candidate - i * cycle;
    const response = await upstream(source(run, 0) + '.index');
    if (response.ok && (await response.text()).includes('"10u"')) {
      return Response.json({run, steps}, {headers: {'Cache-Control': 'public, max-age=600'}});
    }
  }
  throw Error('Run ECMWF belum tersedia');
}

async function wind(run: number, step: number) {
  const base = source(run, step);
  const index = await upstream(base + '.index');
  if (!index.ok) throw Error('Slot ECMWF belum tersedia');
  const rows = (await index.text()).trim().split('\n').map(line => JSON.parse(line));
  const fields = await Promise.all(['10u', '10v'].map(async param => {
    const entry = rows.find(row => row.param === param && row.levtype === 'sfc');
    const offset = entry?._offset, length = entry?._length;
    if (!Number.isSafeInteger(offset) || offset < 0 ||
        !Number.isSafeInteger(length) || length < 20 || length > 3000000) {
      throw Error('Indeks angin ECMWF tidak valid');
    }
    const end = offset + length - 1;
    const response = await upstream(base + '.grib2', {Range: `bytes=${offset}-${end}`});
    if (response.status !== 206 ||
        !response.headers.get('Content-Range')?.startsWith(`bytes ${offset}-${end}/`)) {
      await response.body?.cancel();
      throw Error('Potongan GRIB2 ECMWF tidak tersedia');
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== length || String.fromCharCode(...bytes.subarray(0, 4)) !== 'GRIB') {
      throw Error('GRIB2 ECMWF tidak valid');
    }
    return bytes;
  }));
  const bytes = new Uint8Array(fields[0].length + fields[1].length);
  bytes.set(fields[0]);
  bytes.set(fields[1], fields[0].length);
  return new Response(bytes, {headers: {
    'Content-Type': 'application/octet-stream',
    'Cache-Control': 'public, max-age=86400',
  }});
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const metadata = !url.searchParams.has('run') && !url.searchParams.has('step');
  const run = Number(url.searchParams.get('run')), step = Number(url.searchParams.get('step'));
  if (!metadata && (!url.searchParams.has('step') || !Number.isSafeInteger(run) ||
      run % cycle || run > Date.now() || run < Date.now() - 48 * hour || !steps.includes(step))) {
    return Response.json({message: 'Run atau slot ECMWF di luar cakupan'}, {status: 400});
  }
  url.search = metadata ? '?v=1' : `?v=1&run=${run}&step=${step}`;
  const key = url.href;
  const cache = (globalThis.caches as (CacheStorage & {default?: Cache}) | undefined)?.default;
  try {
    const hit = await cache?.match(key).catch(() => undefined);
    if (hit) return hit;
    let task = pending.get(key);
    if (!task) {
      task = (async () => {
        const result = await (metadata ? latest() : wind(run, step));
        if (cache) await cache.put(key, result.clone()).catch(() => undefined);
        return result;
      })().finally(() => pending.delete(key));
      pending.set(key, task);
    }
    return (await task).clone();
  } catch (error) {
    const upstream = error as {status?: number; retryAfter?: string};
    return Response.json({message: 'Data angin ECMWF belum dapat dimuat. Coba lagi.'},
      {status: upstream.status === 429 ? 429 : 502, headers: {'Retry-After': upstream.retryAfter || '60'}});
  }
}
