import {routePoint,splitRoute} from './weather-eta-core.js?v=6';
export function toWibInput(time){return new Date(time+7*3600000).toISOString().slice(0,16);}
export function parseWibInput(value){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))throw Error('Isi waktu WIB yang valid.');
 const time=Date.parse(value+':00+07:00');if(!Number.isFinite(time)||toWibInput(time)!==value)throw Error('Isi waktu WIB yang valid.');return time;
}
export function snapshotKey(r,points){return JSON.stringify([r?.id,r?.title,points?.map(p=>[p.name,p.lat,p.lon])]);}
export function orderedPoints(points,direction='forward'){
 if(!['forward','reverse'].includes(direction))throw Error('Arah tidak valid.');
 const rows=points.map((p,index)=>({...p,sourceIndex:index}));return direction==='reverse'?rows.reverse():rows;
}
export function prepareSimulation(points,{direction='forward',startIndex=0}={}){
 const ordered=orderedPoints(points,direction);if(!Number.isInteger(startIndex)||startIndex<0||startIndex>=ordered.length-1)throw Error('Pilih waypoint awal dengan tujuan sesudahnya.');
 const remaining=ordered.slice(startIndex).map(p=>({name:String(p.name||'WP '+(p.sourceIndex+1)),lat:p.lat,lon:p.lon,sourceIndex:p.sourceIndex}));
 if(remaining.some(p=>!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>85||Math.abs(p.lon)>180))throw Error('Perbaiki koordinat rute yang belum valid (latitude maksimal ±85°).');
 const segments=splitRoute(remaining);if(!segments.length)throw Error('Rute tidak memiliki jarak perjalanan.');return {points:remaining,segments};
}
export function inspectSimulation(result,time,start,startPoint){
 if(!Number.isFinite(time))throw Error('Waktu pemeriksaan tidak valid.');
 if(time<start)return {state:'before',position:startPoint,time};
 const last=result.rows.at(-1),end=last?.arrival??start;
 if(result.complete&&time>result.eta)return {state:'after',position:last?.position??startPoint,time};
 if(time>end||!last)return {state:'uncovered',position:null,time};
 let i=result.rows.findIndex(r=>time>=r.departure&&time<r.arrival);if(i<0&&time===end)i=result.rows.length-1;
 if(i<0)return {state:'uncovered',position:null,time};
 const row=result.rows[i],from=i?result.rows[i-1].position:row.start,f=(time-row.departure)/(row.arrival-row.departure);
 const position=routePoint(from,row.position,Math.max(0,Math.min(1,f))),covered=result.rows.slice(0,i).reduce((sum,r)=>sum+r.dist,0)+row.dist*f;
 return {state:'sailing',time,position,row,course:row.course,waypoint:row.waypoint,remaining:Math.max(0,result.total-covered),averageSog:row.sog};
}
