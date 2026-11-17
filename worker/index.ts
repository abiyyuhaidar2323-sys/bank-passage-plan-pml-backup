import handler from "vinext/server/fetch-handler";
import { drainPanduJobs,jobKey,purgePanduJobs } from "../lib/weather/pandu-jobs";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const pmlOrigin = "https://bank-passage-plan-pml-abi.abiyyuhaidar32.chatgpt.site";

const worker = {
  async scheduled(event: ScheduledController, env: Cloudflare.Env) {
    if (event.cron === "* * * * *") {
      try {
        if (new Date(event.scheduledTime).getUTCMinutes() === 0) await purgePanduJobs(env.DB!);
        await drainPanduJobs(env.DB!,pmlOrigin,240_000);
      } catch(error) {
        console.error("Pandu Cuaca scheduler",error);
        throw error;
      }
      return;
    }
    const {warmWeather} = await import("../app/api/weather/route");
    const results = await warmWeather(pmlOrigin);
    console.info("PML Weather scheduled refresh", results.map(result => result.status));
  },
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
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
    const url = new URL(request.url);
    if (url.pathname === "/api/pandu-jobs" && response.ok &&
        ((request.method === "POST" && !url.searchParams.has("clear-history")) ||
         (request.method === "GET" && !url.searchParams.has("result")))) {
      const copy = response.clone();
      ctx.waitUntil(copy.json().then(async (job: any) => {
        if (!jobKey(job.id) || (request.method === "GET" && !job.resumable)) return;
        await drainPanduJobs(env.DB!,url.origin,24_000,job.id);
      }).catch((error: unknown)=>console.error("Pandu Cuaca queue",error)));
    }
    return response;
  },
};

export default worker;
