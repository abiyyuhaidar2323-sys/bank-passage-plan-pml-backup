import { env } from "cloudflare:workers";

import { pmlFleet } from "../../../lib/pml-fleet";

export const dynamic = "force-dynamic";

type Position = {
  txid: string;
  name: string;
  lat: number;
  lon: number;
  speed: number | null;
  heading: number | null;
  cog: number | null;
  timestamp: string;
  imo: string | null;
  mmsi: string | null;
  port: string | null;
  barge: string | null;
  fuel: number | null;
  rpm: (number | null)[];
  weather: Record<string, { value: number | null; direction: number | null }>;
};

const finite = (value: unknown, min: number, max: number): number | null => {
  const n = typeof value === "number" || typeof value === "string" && String(value).trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

function readEngineRpm(row: Record<string, unknown>) {
  const rpm = [1, 2, 3].map(n => finite(row[`RPM_ME${n}`], 0, 100000));
  const fields = new Set<string>();
  const readFields = (record: Record<string, unknown>) => {
    for (const [key, raw] of Object.entries(record)) {
      const name = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!name.includes("rpm")) continue;
      fields.add(key);
      const match = /^(?:rpmme|merpm)([123])$/.exec(name);
      if (!match) continue;
      const value = raw && typeof raw === "object" ? (raw as { value?: unknown; v?: unknown }).value ?? (raw as { v?: unknown }).v : raw;
      rpm[Number(match[1]) - 1] ??= finite(value, 0, 100000);
    }
  };
  readFields(row);
  for (const key of ["sensor", "sensors"]) {
    const sensors = row[key];
    if (sensors && typeof sensors === "object" && !Array.isArray(sensors)) readFields(sensors as Record<string, unknown>);
  }
  return { rpm, rpmStatus: rpm.some(n => n !== null) ? "available" : fields.size ? "unreadable" : "missing" };
}

function parsePosition(value: unknown): Position | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const lat = finite(row.lat, -90, 90), lon = finite(row.lon, -180, 180);
  const txid = String(row.txid ?? "").trim();
  const date = String(row.date ?? "").trim();
  const stamp = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(date)
    ? new Date(date.replace(" ", "T") + "+07:00") : new Date(NaN);
  if (lat === null || lon === null || !txid || !Number.isFinite(stamp.getTime())) return null;
  return {
    txid: txid.slice(0, 40), name: String(row.name || `Kapal ${txid}`).trim().slice(0, 100),
    lat, lon, speed: finite(row.speed, 0, 100), heading: finite(row.heading, 0, 360), cog: finite(row.cog ?? row.COG, 0, 360),
    timestamp: stamp.toISOString(), imo: row.IMO ? String(row.IMO).slice(0, 20) : null,
    mmsi: row.MMSI ? String(row.MMSI).slice(0, 20) : null,
    port: row.port ? String(row.port).trim().slice(0, 100) : null,
    barge: row.Barge ? String(row.Barge).trim().slice(0, 100) : null,
    fuel: finite(row.fuel_cons, 0, Number.MAX_SAFE_INTEGER),
    ...readEngineRpm(row),
    weather: Object.fromEntries(Object.entries((row.weather || {}) as Record<string, { v?: unknown; d?: unknown }>)
      .filter(([key]) => /^(ws|swh|wmp|psh|psp|wsh|wsp|csd_0|st_0|s_0)$/.test(key))
      .map(([key, datum]) => [key, { value: finite(datum?.v, -1000, 1000), direction: finite(datum?.d, 0, 360) }])),

  };
}

const reply = (body: object, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

function dateWib(value: string) {
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) return NaN;
  const time = Date.parse(value.replace(" ", "T") + "+07:00");
  if (!Number.isFinite(time)) return NaN;
  return new Date(time + 7 * 3600000).toISOString().slice(0, 19).replace("T", " ") === value ? time : NaN;
}

export async function GET(request: Request) {
  // Public read access is intentional; upstream credentials stay server-side.
  const query = new URL(request.url).searchParams;
  const verified = new Map<string, string>();
  for (const pair of (env.PML_FLEET_MAPPING || "").split(",")) {
    const match = /^(\d+):(\d+)$/.exec(pair.trim());
    if (match) verified.set(match[1], match[2]);
  }
  const userName = env.CLS_VMS_USER?.trim(), password = env.CLS_VMS_PASSWORD;
  const configured = Boolean(userName && password);
  if (query.get("roster") === "1") {
    try {
      const rows=await env.DB!.prepare('SELECT vessel_id FROM fleet_archive WHERE archived=1').all<{vessel_id:string}>();
      const archived=new Set(rows.results.map(r=>r.vessel_id));
      return reply({configured,roster:pmlFleet.map(v=>({...v,verified:verified.has(v.id),archived:archived.has(v.id)}))});
    } catch { return reply({error:'Status armada belum dapat dimuat. Coba lagi.'},503); }
  }

  const selected = new Set((query.get("ids") || "").split(",").filter(Boolean));
  const requested = pmlFleet.filter(v => selected.has(v.id) && verified.has(v.id));
  if (!requested.length || requested.length !== selected.size) return reply({ error: "Pilih kapal dengan ID tracking terverifikasi." }, 400);
  if (!configured) return reply({ error: "Kredensial VMS belum tersedia." }, 503);

  const args = new URLSearchParams();
  const mode = query.get("mode");
  if (requested.length > 5) return reply({ error: "Maksimal 5 kapal per permintaan." }, 400);
  if (mode === "last") {
    args.set("type", "3");
    args.set("n", "3");
    if (requested.length > 5) return reply({ error: "Maksimal 5 kapal per permintaan posisi terakhir." }, 400);
  } else {
    const maxHours = Number(env.PML_FLEET_MAX_HOURS || 744);
    if (!Number.isFinite(maxHours) || maxHours <= 0) return reply({ error: "Batas histori menunggu konfirmasi CLS." }, 503);
    if (mode === "hours") {
      const hours = Number(query.get("h"));
      if (!Number.isInteger(hours) || hours < 1 || hours > maxHours) return reply({ error: `Batas histori ${maxHours} jam.` }, 400);
      args.set("type", "1");
      args.set("d", String(Math.floor(hours / 24)));
      args.set("h", String(hours % 24));
    } else if (mode === "range") {
      const start = query.get("d1") || "", end = query.get("d2") || "";
      const duration = dateWib(end) - dateWib(start);
      if (!(duration >= 0 && duration <= maxHours * 3600000)) return reply({ error: `Periode WIB tidak valid atau melebihi ${maxHours} jam.` }, 400);
      args.set("type", "2");
      args.set("d1", start);
      args.set("d2", end);
    } else return reply({ error: "Mode pencarian tidak valid." }, 400);
  }

  // Keep each upstream request bounded and preserve successful results from other batches.
  const vessels: Array<(typeof pmlFleet)[number] & { track: Position[] }> = [];
  const failedIds: string[] = [];
  const fetchBatch = async (batch: typeof requested) => {
    const url = new URL("https://www.vms.web.id/vmap/api/get.php");
    url.search = args.toString();
    url.searchParams.set("user", userName!);
    url.searchParams.set("pass", password!);
    url.searchParams.set("vessel", batch.map(v => verified.get(v.id)!).join(","));
    try {
      const tracks = await getTracks(url);
      for (const vessel of batch) {
        const track = tracks.get(verified.get(vessel.id)!);
        if (track?.length) vessels.push({ ...vessel, track });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const reason = /^CLS_(HTTP_[0-9]{3}|REJECTED|FORMAT|JSON)$/.test(message)
        ? message : error instanceof Error ? error.name : "UnknownError";
      console.warn("CLS upstream request failed", { reason, mode, count: batch.length });
      failedIds.push(...batch.map(v => v.id));
    }
  };
  await Promise.all(requested.map(vessel => fetchBatch([vessel])));
  return reply({ fetchedAt: new Date().toISOString(), vessels, failedIds });
}

async function getTracks(url: URL) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        signal: controller.signal, redirect: "manual",
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0", Referer: "https://www.vms.web.id/" },
      });
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) throw new Error(`CLS_HTTP_${response.status}`);
    const length = Number(response.headers.get("content-length") || 0);
    if (length > 5_000_000) throw new Error("response too large");
    const body = await response.text();
    if (body.length > 5_000_000) throw new Error("response too large");
    let result: { data?: unknown; error?: unknown };
    try {
      result = JSON.parse(body);
    } catch {
      throw new Error("CLS_JSON");
    }
    if (result.error) throw new Error("CLS_REJECTED");
    if (!Array.isArray(result.data)) throw new Error("CLS_FORMAT");
    const groups = new Map<string, Position[]>();
    if (result.data.length > 10000) throw new Error("CLS_TOO_MANY_REPORTS");
    for (const item of result.data) {
      const p = parsePosition(item);
      if (!p) continue;
      const positions = groups.get(p.txid) || [];
      positions.push(p);
      groups.set(p.txid, positions);
    }
    for (const [id, track] of groups) {
      track.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      groups.set(id, track.filter((p, i) => i === 0 || p.timestamp !== track[i - 1].timestamp ||
        p.lat !== track[i - 1].lat || p.lon !== track[i - 1].lon));
    }
    return groups;
}
