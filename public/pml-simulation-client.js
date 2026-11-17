import {runPanduJob} from './pandu-jobs.js?v=1';

export function runServerSimulation(segments,p,start,signal,onProgress,mode,provider,title,comparison=[]){
 const {condition,baseline,vessel,method}=p;
 return runPanduJob({
  kind:mode==='passage-plan'?'passage':'voyage',title,provider,segments,start:new Date(start).toISOString(),
  profile:{condition,baseline,vessel,method},comparison,
 },signal,onProgress);
}
