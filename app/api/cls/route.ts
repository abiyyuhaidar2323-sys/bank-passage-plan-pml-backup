import { env } from "cloudflare:workers";

export const dynamic = "force-dynamic";

type Position = {
  txid: string;
  name: string;
  lat: number;
  lon: number;
  speed: number | null;
  heading: number | null;
  timestamp: string;
  imo: string | null;
  mmsi: string | null;
  port: string | null;
  barge: string | null;
  calculatedSpeed: number | null;
};

const finite = (value: unknown, min: number, max: number): number | null => {
  const n = typeof value === "number" || typeof value === "string" && String(value).trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

function parsePosition(value: unknown): Position | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const lat = finite(row.lat, -90, 90), lon = finite(row.lon, -180, 180);
  const txid = String(row.txid ?? row.vessel_id ?? "").trim();
  const date = String(row.date ?? "").trim();
  const stamp = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(date)
    ? new Date(date.replace(" ", "T") + "+07:00") : new Date(NaN);
  if (lat === null || lon === null || !txid || !Number.isFinite(stamp.getTime())) return null;
  return {
    txid: txid.slice(0, 40), name: String(row.name || `Kapal ${txid}`).trim().slice(0, 100),
    lat, lon, speed: finite(row.speed, 0, 100), heading: finite(row.heading, 0, 360),
    timestamp: stamp.toISOString(), imo: row.IMO ? String(row.IMO).slice(0, 20) : null,
    mmsi: row.MMSI ? String(row.MMSI).slice(0, 20) : null,
    port: row.port ? String(row.port).trim().slice(0, 100) : null,
    barge: row.Barge ? String(row.Barge).trim().slice(0, 100) : null,
    calculatedSpeed: finite(row.calcspeed, 0, 100),
  };
}

export async function GET() {
  const userName = env.CLS_VMS_USER, password = env.CLS_VMS_PASSWORD;
  if (!userName || !password) {
    return Response.json({ error: "Koneksi CLS belum diaktifkan. Admin perlu memasang kredensial VMS di secret website." }, { status: 503 });
  }
  const vesselIds = String(env.CLS_VMS_VESSELS || "").trim();
  if (vesselIds && !/^\d+(,\d+)*$/.test(vesselIds)) {
    return Response.json({ error: "Daftar ID kapal CLS belum valid." }, { status: 503 });
  }
  const url = new URL("https://www.vms.web.id/vmap/api/get.php");
  url.searchParams.set("user", userName);
  url.searchParams.set("pass", password);
  // CLS type=1 returns the recent position history. Keep credentials server-side;
  // the browser only receives the normalized fields below.
  url.searchParams.set("type", "1");
  url.searchParams.set("d", "0");
  url.searchParams.set("h", "1");
  if (vesselIds) url.searchParams.set("vessel", vesselIds);
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(45000), redirect: "error",
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0", Referer: "https://www.vms.web.id/" },
    });
    if (!response.ok) throw new Error(`CLS_HTTP_${response.status}`);
    const length = Number(response.headers.get("content-length") || 0);
    if (length > 5_000_000) throw new Error("response too large");
    const body = await response.text();
    if (body.length > 5_000_000) throw new Error("response too large");
    const result = JSON.parse(body) as { data?: unknown; error?: unknown };
    if (result.error) throw new Error("CLS_REJECTED");
    if (!Array.isArray(result.data)) throw new Error("CLS_FORMAT");
    const groups = new Map<string, Position[]>();
    for (const item of result.data.slice(0, 10000)) {
      const p = parsePosition(item);
      if (!p) continue;
      const positions = groups.get(p.txid) || [];
      positions.push(p);
      groups.set(p.txid, positions);
    }
    const vessels = [...groups.values()].map(track => {
      track.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      const compact = track.filter((p, i) => i === 0 || p.timestamp !== track[i - 1].timestamp || p.lat !== track[i - 1].lat || p.lon !== track[i - 1].lon).slice(-60);
      const last = compact.at(-1)!;
      return { ...last, track: compact.map(({ lat, lon, timestamp }) => ({ lat, lon, timestamp })) };
    }).sort((a, b) => a.name.localeCompare(b.name, "id"));
    return Response.json({ source: "CLS VMS", fetchedAt: new Date().toISOString(), vessels }, {
      headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" },
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const message = code === "CLS_REJECTED" || code === "CLS_HTTP_401" || code === "CLS_HTTP_403"
      ? "Login CLS ditolak. Periksa username/password atau minta CLS mengaktifkan akses API."
      : code === "CLS_FORMAT"
        ? "Format respons CLS berbeda dari dokumentasi API. Hubungi CLS untuk format API terbaru."
        : "Server CLS belum dapat dihubungi dari website. Coba lagi sebentar atau konfirmasi whitelist IP/domain ke CLS.";
    return Response.json({ error: message }, { status: 502 });
  }
}
