import { env } from "cloudflare:workers";

export const dynamic = "force-dynamic";

const indonesia = { south: -12, north: 8, west: 94, east: 142 };
const maxSpan = 6;

function parseBound(value: string | null) {
  if (value == null || value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function readBounds(url: URL) {
  const south = parseBound(url.searchParams.get("south"));
  const north = parseBound(url.searchParams.get("north"));
  const west = parseBound(url.searchParams.get("west"));
  const east = parseBound(url.searchParams.get("east"));
  if (south === null || north === null || west === null || east === null ||
      south >= north || west >= east || north - south > maxSpan || east - west > maxSpan ||
      south < indonesia.south || north > indonesia.north || west < indonesia.west || east > indonesia.east) return null;
  return { south, north, west, east };
}

function response(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = env.AISSTREAM_API_KEY?.trim();
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return response({ provider: "AISStream", configured: Boolean(key) });
  }
  if (!key) return response({ error: "AISSTREAM_API_KEY belum diatur di backend PML." }, 503);
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin) return response({ error: "Origin tidak diizinkan." }, 403);
  const bounds = readBounds(url);
  if (!bounds) return response({ error: "Area AIS tidak valid; pilih area maksimal 6° × 6° di perairan Indonesia." }, 400);

  const [client, server] = Object.values(new WebSocketPair());
  server.accept({ allowHalfOpen: true });
  let upstream: WebSocket | null = null;
  let ended = false;
  const closeBoth = (code = 1000, reason = "Selesai") => {
    if (ended) return;
    ended = true;
    try { upstream?.close(code, reason.slice(0, 120)); } catch { /* already closed */ }
    try { server.close(code, reason.slice(0, 120)); } catch { /* already closed */ }
  };
  try {
    upstream = new WebSocket("wss://stream.aisstream.io/v0/stream");
    upstream.addEventListener("open", () => {
      if (ended) return;
      upstream?.send(JSON.stringify({
        APIKey: key,
        BoundingBoxes: [[[bounds.south, bounds.west], [bounds.north, bounds.east]]],
        FilterMessageTypes: ["PositionReport", "StandardClassBPositionReport", "ExtendedClassBPositionReport", "ShipStaticData"],
      }));
    });
    upstream.addEventListener("message", async event => {
      if (ended || server.readyState !== WebSocket.OPEN) return;
      try {
        const value = typeof event.data === "string" ? event.data
          : event.data instanceof Blob ? await event.data.text()
          : new TextDecoder().decode(event.data as ArrayBuffer);
        server.send(value);
      } catch {
        closeBoth(1011, "Gagal meneruskan data AIS");
      }
    });
    upstream.addEventListener("error", () => closeBoth(1011, "Sambungan AISStream gagal"));
    upstream.addEventListener("close", event => closeBoth(event.code || 1000, event.reason || "AISStream terputus"));
    server.addEventListener("close", () => closeBoth());
    server.addEventListener("error", () => closeBoth(1011, "Sambungan browser gagal"));
  } catch {
    closeBoth(1011, "Tidak bisa menyambung ke AISStream");
  }
  return new Response(null, { status: 101, webSocket: client });
}
