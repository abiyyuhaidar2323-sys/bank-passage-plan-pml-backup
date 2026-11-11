const pending = new Map();
const health = new Map();

export function providerHealth(provider) {
  return health.get(provider) ?? {state: 'Unavailable', checkedAt: null};
}

export async function fromProvider(provider, action) {
  const previous = providerHealth(provider);
  if (previous.retryAt > Date.now()) throw Error('Provider sedang cooldown');
  const started = Date.now();
  let failure;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await action();
      health.set(provider, {state: 'Fresh', checkedAt: Date.now(), durationMs: Date.now() - started});
      return result;
    } catch (error) {
      failure = error;
      if (error.status === 429 || error.status === 404) break;
      await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }
  if (failure.status === 404) throw failure;
  const failures = (previous.failures ?? 0) + 1;
  const retryAt = failure.status === 429 || failures >= 2
    ? Date.now() + Math.max(failure.retryMs ?? 0, 30000 * 2 ** Math.min(failures, 4))
    : 0;
  health.set(provider, {state: 'Unavailable', checkedAt: Date.now(), durationMs: Date.now() - started, failures, retryAt});
  console.warn('PML Weather', {provider, status: failure.status, error: failure.message, durationMs: Date.now() - started, retryAt});
  throw failure;
}

export async function cached(key, ttl, maximumAge, load, {cache, defer, refresh = false}) {
  const old = await cache?.match(key).catch(() => undefined);
  const age = old ? Date.now() - Number(old.headers.get('X-Weather-Stored')) : Infinity;
  const response = (value, state) => {
    const headers = new Headers(value.headers);
    headers.set('X-Weather-State', state);
    headers.set('Cache-Control', 'private, max-age=60');
    return new Response(value.body, {headers});
  };
  if (!refresh && age <= ttl) return response(old, 'Cached');
  let job = pending.get(key);
  if (!job) {
    job = (async () => {
      const value = await load();
      const headers = new Headers(value.headers);
      headers.set('X-Weather-Stored', String(Date.now()));
      headers.set('Cache-Control', 'public,max-age=' + Math.ceil(maximumAge / 1000));
      const bytes = await value.arrayBuffer();
      if (cache) await cache.put(key, new Response(bytes, {headers})).catch(() => {});
      return {bytes, headers};
    })().finally(() => pending.delete(key));
    pending.set(key, job);
  }
  if (!refresh && age <= maximumAge) {
    defer(job.catch(() => {}));
    return response(old, 'Stale');
  }
  try {
    const {bytes, headers} = await job;
    return response(new Response(bytes, {headers}), 'Fresh');
  } catch (error) {
    if (age <= maximumAge) return response(old, 'Stale');
    throw error;
  }
}
