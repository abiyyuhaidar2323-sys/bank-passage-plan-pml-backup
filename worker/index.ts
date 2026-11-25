import handler from "vinext/server/fetch-handler";
import { drainPanduJobs,jobKey,purgePanduJobs,queuedPanduAt } from "../lib/weather/pandu-jobs";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const pmlOrigin = "https://bank-passage-plan-pml-abi.abiyyuhaidar32.chatgpt.site";

async function processPanduJob(db: D1Database, id: string) {
  // After the response, a Worker invocation has a limited waitUntil window.
  const deadline=Date.now()+20000;
  const available=await queuedPanduAt(db,id);
  if (available===null) return;
  const delay=Math.max(0,Math.min(available-Date.now(),deadline-Date.now()-1000));
  if (delay>0) await new Promise(resolve=>setTimeout(resolve,delay));
  const budget=deadline-Date.now();
  if (budget>5000 && Date.now()>=available) await drainPanduJobs(db,pmlOrigin,budget,id);
  if (await queuedPanduAt(db,id)===null) return;
  // Hand off the saved checkpoint to an independent request. The job key
  // stays in the Authorization header and goes only to this Site.
  const next=await fetch(pmlOrigin+"/api/pandu-jobs?continue=1",{
    headers:{Authorization:"Bearer "+id},
    redirect:"error",
    signal:AbortSignal.timeout(8000),
  });
  await next.body?.cancel();
  if (!next.ok) throw Error("Pandu Cuaca continuation returned HTTP "+next.status);
}

async function panduMcp(request: Request, db: D1Database) {
  if (request.method !== "POST") return new Response(null,{status:405});
  const rpc=await request.json().catch(()=>null) as {id?:unknown;method?:string;params?:{name?:string}}|null;
  if (!rpc) return Response.json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Invalid JSON"}});
  const reply=(result:unknown)=>Response.json({jsonrpc:"2.0",id:rpc.id??null,result});
  const server={name:"pml-pandu-queue",version:"1.0.0"};
  if (rpc.method==="server/discover") return reply({supportedVersions:["2026-07-28"],capabilities:{tools:{}}});
  if (rpc.method==="initialize") return reply({protocolVersion:"2025-03-26",capabilities:{tools:{}},serverInfo:server});
  if (rpc.method==="notifications/initialized") return new Response(null,{status:202});
  if (rpc.method==="tools/list") return reply({tools:[{
    name:"continue_pandu_weather_queue",
    description:"Resume queued Pandu Cuaca calculations. Returns no vessel, route, or calculation data.",
    inputSchema:{type:"object",properties:{},additionalProperties:false},
  }]});
  if (rpc.method==="tools/call" && rpc.params?.name==="continue_pandu_weather_queue" && request.headers.has("oai-authenticated-user-id")) {
    try{
      await drainPanduJobs(db,pmlOrigin,22_000);
      return reply({content:[{type:"text",text:"Pandu Cuaca queue serviced."}]});
    }catch(error){
      console.error("Pandu Cuaca scheduled queue",String(error));
      return reply({content:[{type:"text",text:"Pandu Cuaca queue could not be serviced."}],isError:true});
    }
  }
  return Response.json({jsonrpc:"2.0",id:rpc.id??null,error:{code:-32601,message:"Unavailable method"}});
}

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
    const url = new URL(request.url);
    if (url.pathname === "/mcp") return panduMcp(request,env.DB!);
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
        else await processPanduJob(env.DB!,job.id);
      }).catch((error: unknown)=>console.error("Pandu Cuaca queue",String(error))));
    }
    return response;
  },
};

export default worker;
