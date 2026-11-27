import { env } from "cloudflare:workers";
import { getBaritoTides } from "./barito";

const source = "https://maritim.bmkg.go.id";
const zones = new Set(["WIB", "WITA", "WIT"]);
const unavailable = "Data pasut BMKG belum tersedia";

type TideRow = { t?: unknown; msl?: unknown };

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const station = query.get("station") ?? "";
  const date = query.get("date") ?? "";
  const zone = query.get("zone") ?? "";

  if (!(station === "XX003" || /^\d{10}$/.test(station)) || !/^2026-(11|12)-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
      !zones.has(zone)) {
    return Response.json({ message: "Parameter pasut tidak valid." }, { status: 400 });
  }

  if (station === "XX003") {
    if (zone !== "WITA") return Response.json({ message: "Zona waktu Muara Barito harus WITA." }, { status: 400 });
    return getBaritoTides(env.DB!, date);
  }

  const day = date.replaceAll("-", "");
  try {
    const response = await fetch(`${source}/pasut/data/${zone}/${station}/${day}/${day}`, {
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 404 || response.status === 204) {
      return Response.json({ samples: [], zone, datum: "MSL" });
    }
    if (!response.ok) throw new Error(`BMKG HTTP ${response.status}`);
    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) throw new Error("Format seri BMKG tidak valid");

    const samples = (rows as (TideRow | null)[]).flatMap(row => {
      const time = row?.t;
      const raw = row?.msl;
      const height = typeof raw === "number" || (typeof raw === "string" && raw.trim())
        ? Number(raw) : NaN;
      if (typeof time !== "string" || !time.startsWith(date + "T") ||
          !Number.isFinite(Date.parse(time)) || !Number.isFinite(height)) return [];
      return [{ time, height }];
    }).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));

    return Response.json({ samples, zone, datum: "MSL" }, {
      headers: { "Cache-Control": "public, max-age=900" },
    });
  } catch (error) {
    console.warn("Pasut BMKG", String(error));
    return Response.json({ message: unavailable }, {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
