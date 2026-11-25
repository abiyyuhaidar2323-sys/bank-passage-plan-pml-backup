import {runPanduJob} from './pandu-jobs.js?v=playback-2';

export function runServerSimulation(segments,p,start,signal,onProgress,mode,provider,title,comparison=[],routeKey){
 const {condition,baseline,vessel,method}=p;
 return runPanduJob({
  kind:mode==='passage-plan'?'passage':'voyage',title,routeKey,provider,segments,start:new Date(start).toISOString(),
  profile:{condition,baseline,vessel,method},comparison,
 },signal,onProgress);
}
