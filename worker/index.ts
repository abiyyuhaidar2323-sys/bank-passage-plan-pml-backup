import { refreshBaritoTides } from "../app/api/tides/barito";
import handler from "vinext/server/fetch-handler";
import { drainPanduJobs,jobKey,purgePanduJobs,queuedPanduAt } from "../lib/weather/pandu-jobs";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const DEFAULT_ORIGIN = "https://bank-passage-plan-pml.workers.dev";

function resolveOrigin(env: Cloudflare.Env, fallback?: string) {
  return (env.SITE_ORIGIN?.trim() || fallback || DEFAULT_ORIGIN).replace(/\/+$/, "");
}

async function processPanduJob(db: D1Database, id: string, origin: string) {
  // After the response, a Worker invocation has a limited waitUntil window.
  const deadline=Date.now()+22000;
  const available=await queuedPanduAt(db,id);
  if (available===null) return;
  const delay=Math.max(0,Math.min(available-Date.now(),deadline-Date.now()-1000));
  if (delay>0) await new Promise(resolve=>setTimeout(resolve,delay));
  const budget=deadline-Date.now();
  if (budget>5000 && Date.now()>=available) await drainPanduJobs(db,origin,budget,id);
  if (await queuedPanduAt(db,id)===null) return;
  // Hand off the saved checkpoint to an independent request. The job key
  // stays in the Authorization header and goes only to this Site.
  const next=await fetch(origin+"/api/pandu-jobs?continue=1",{
    headers:{Authorization:"Bearer "+id},
    redirect:"manual",
    signal:AbortSignal.timeout(6000),
  });
  await next.body?.cancel();
  if (!next.ok) throw Error("Pandu Cuaca continuation returned HTTP "+next.status);
}

const worker = {
  async scheduled(event: ScheduledController, env: Cloudflare.Env, ctx: ExecutionContext) {
    const origin = resolveOrigin(env);
    if (event.cron === "* * * * *") {
      const minute = new Date(event.scheduledTime).getUTCMinutes();
      if (minute % 15 === 0) {
        ctx.waitUntil(refreshBaritoTides(env.DB!).catch(error =>
          console.warn("Pasut Barito scheduled refresh", String(error))));
      }
      try {
        if (minute === 0) await purgePanduJobs(env.DB!);
        await drainPanduJobs(env.DB!,origin,240_000);
      } catch(error) {
        console.error("Pandu Cuaca scheduler",error);
        throw error;
      }
      return;
    }
    const {warmWeather} = await import("../app/api/weather/route");
    const results = await warmWeather(origin);
    console.info("PML Weather scheduled refresh", results.map(result => result.status));
  },
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const url = new URL(request.url);
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response = await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    if (url.pathname === "/api/pandu-jobs" && response.ok &&
        ((request.method === "POST" && !url.searchParams.has("clear-history")) ||
         (request.method === "GET" && !url.searchParams.has("result")))) {
      const copy = response.clone();
      ctx.waitUntil(copy.json().then(async (job: any) => {
        if (!jobKey(job.id) || (request.method === "GET" && !job.resumable && !url.searchParams.has("continue"))) return;
        if (import.meta.env.DEV) await drainPanduJobs(env.DB!,url.origin,24_000,job.id);
        else await processPanduJob(env.DB!,job.id,resolveOrigin(env,url.origin));
      }).catch((error: unknown)=>console.error("Pandu Cuaca queue",String(error))));
    }
    return response;
  },
};

export default worker;
