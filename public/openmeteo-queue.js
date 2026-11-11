// One upstream queue for map and voyage. Counts locations, not just HTTP requests.
export function createWeatherQueue({fetcher=(...args)=>fetch(...args),now=()=>Date.now(),storage=()=>globalThis.localStorage,timer=setTimeout,cancel=clearTimeout}={}){
 const key='pml-openmeteo-budget-v1';let jobs=[],active=false,wakeup=null,history=[],blockedUntil=0,reason='';
 function sync(){try{const s=JSON.parse(storage()?.getItem(key)||'null');if(s){blockedUntil=Math.max(blockedUntil,s.until||0);if(s.reason)reason=s.reason;history=[...new Map([...history,...(s.history||[])].map(v=>[v.id,v])).values()];}}catch{}history=history.filter(v=>v.at>now()-3600000);}
 function save(){try{storage()?.setItem(key,JSON.stringify({until:blockedUntil,reason,history}));}catch{}}
 function error(){return Object.assign(Error('Open-Meteo membatasi permintaan (HTTP 429)'+(reason?' · '+reason:'')+'. Percobaan berikut paling cepat '+new Date(blockedUntil).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB; cache tetap disimpan.'),{status:429,code:'UPSTREAM_HTTP',retryAt:blockedUntil});}
 function pump(){
  if(active)return;if(wakeup){cancel(wakeup);wakeup=null;}sync();
  jobs=jobs.filter(j=>!j.signal?.aborted);if(!jobs.length)return;
  if(blockedUntil>now()){for(const j of jobs.splice(0)){j.cleanup();j.reject(error());}return;}
  jobs.sort((a,b)=>b.priority-a.priority);const job=jobs[0];
  const minute=history.filter(v=>v.at>now()-60000),limit=job.priority?450:300;
  const minuteUsed=minute.reduce((a,v)=>a+v.cost,0),hourUsed=history.reduce((a,v)=>a+v.cost,0);
  if(minuteUsed+job.cost>limit||hourUsed+job.cost>4000){const delay=minuteUsed+job.cost>limit?Math.max(1,minute[0].at+60001-now()):Math.max(1,history[0].at+3600001-now());wakeup=timer(pump,Math.min(delay,60000));return;}
  jobs.shift();active=true;history.push({id:now()+':'+Math.random(),at:now(),cost:job.cost});save();
  (async()=>{try{
   const signal=job.options.timeoutMs?AbortSignal.any([...(job.signal?[job.signal]:[]),AbortSignal.timeout(job.options.timeoutMs)]):job.signal;const {timeoutMs,...fetchOptions}=job.options;const response=await fetcher(job.url,{...fetchOptions,signal});
   if(response.status===429){let detail='';try{const d=await response.clone().json();detail=String(d.reason||d.message||'').slice(0,300);}catch{}
    const header=response.headers.get('Retry-After');let delay=header&&Number.isFinite(Number(header))?Math.max(1,Number(header))*1000:Math.max(60000,(Date.parse(header||'')||0)-now());
    if(/daily|day limit|per day/i.test(detail))delay=Math.max(delay,86400000);else if(/hourly|hour limit|per hour/i.test(detail))delay=Math.max(delay,3600000);
    blockedUntil=now()+delay;reason=detail;save();
   }
   job.resolve(response);
  }catch(e){job.reject(e);}finally{active=false;job.cleanup();pump();}})();
 }
 function request(url,options={}){const {signal,priority=0,cost=1,...rest}=options;if(signal?.aborted)return Promise.reject(new DOMException('aborted','AbortError'));
  return new Promise((resolve,reject)=>{const job={url,options:rest,signal,priority,cost:Math.max(1,cost),resolve,reject,cleanup:()=>signal?.removeEventListener('abort',abort)};const abort=()=>{const i=jobs.indexOf(job);if(i>=0){jobs.splice(i,1);job.cleanup();reject(new DOMException('aborted','AbortError'));pump();}};signal?.addEventListener('abort',abort,{once:true});jobs.push(job);pump();});
 }
 return {request,get blockedUntil(){sync();return blockedUntil;},error};
}
export const weatherQueue=createWeatherQueue();
