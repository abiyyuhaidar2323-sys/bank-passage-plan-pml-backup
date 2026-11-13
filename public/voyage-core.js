// Rhumb-line geometry, matching the passage-plan distance convention (NM).
const R=3437.74677, rad=Math.PI/180;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const wrap=v=>((v+540)%360)-180;
export function leg(a,b){
 const p1=a.lat*rad,p2=b.lat*rad,dp=p2-p1,dl=wrap(b.lon-a.lon)*rad;
 const psi=Math.log(Math.tan(Math.PI/4+p2/2)/Math.tan(Math.PI/4+p1/2));
 const q=Math.abs(psi)>1e-12?dp/psi:Math.cos(p1);
 return {dist:Math.hypot(dp,q*dl)*R,course:(Math.atan2(dl,psi)/rad+360)%360};
}
export function project(p,a,b){
 // A rhumb segment is straight in Mercator. Project then measure using rhumb NM.
 const y=lat=>Math.log(Math.tan(Math.PI/4+lat*rad/2));
 const dx=wrap(b.lon-a.lon)*rad,dy=y(b.lat)-y(a.lat),px=wrap(p.lon-a.lon)*rad,py=y(p.lat)-y(a.lat);
 const t=(px*dx+py*dy)/(dx*dx+dy*dy||1),u=clamp(t,0,1);
 const foot={lat:(2*Math.atan(Math.exp(y(a.lat)+u*dy))-Math.PI/2)/rad,lon:wrap(a.lon+u*dx/rad)};
 const infiniteFoot={lat:(2*Math.atan(Math.exp(y(a.lat)+t*dy))-Math.PI/2)/rad,lon:wrap(a.lon+t*dx/rad)};
 return {t,lineDistance:leg(p,infiniteFoot).dist,distance:leg(p,foot).dist,xte:leg(p,foot).dist*Math.sign(dx*py-dy*px),foot};
}
export function evaluate(v,track,now=Date.now()){
 const pts=v.route.points, old=v.progress||{}, radius=v.radiusNm??0.15;
 const valid=[...new Map(track.map(p=>[p.timestamp,p])).values()].filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Number.isFinite(Date.parse(p.timestamp))&&Date.parse(p.timestamp)<=now+60000)
 .sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
 let p=valid.at(-1);
 if(!p)return {...old,status:'Belum ada posisi',eta:[],needsConfirmation:true};
 if(old.position&&Date.parse(p.timestamp)<Date.parse(old.position.timestamp))p=old.position;
 const time=Date.parse(p.timestamp),ageMinutes=Math.max(0,(now-time)/60000),stale=ageMinutes>(v.staleMinutes??360);
 const prior=valid.filter(q=>Date.parse(q.timestamp)<time&&time-Date.parse(q.timestamp)<=6*3600000).at(-1);
 const movement=prior&&leg(prior,p).dist>=0.03?leg(prior,p).course:null;
 // A prior ambiguous flag must be re-evaluated against each newer position.
 // Keeping it sticky made one uncertain report require manual confirmation forever.
 let next=old.nextIndex,ambiguous=false;
 const candidates=pts.slice(1).map((b,i)=>({next:i+1,...project(p,pts[i],b),course:leg(pts[i],b).course})).sort((a,b)=>a.distance-b.distance);
 if(!Number.isInteger(next)||next<1||next>=pts.length){
  const best=candidates[0];next=best.next;
  const others=candidates.filter(c=>c.next!==next&&c.distance<=best.distance+radius&&c.distance<=v.corridorNm);
  if(movement!=null){
   const aligned=[best,...others].filter(c=>Math.abs(wrap(c.course-movement))<70);
   if(aligned.length===1)next=aligned[0].next;
   ambiguous=aligned.length!==1||best.distance>v.corridorNm;
  }else ambiguous=others.length>0||best.distance>v.corridorNm;
 }
 let seg=project(p,pts[next-1],pts[next]);
 const gap=old.position&&time-Date.parse(old.position.timestamp)>6*3600000;
 if((gap||candidates[0].next>next+1)&&candidates[0].next!==next&&candidates[0].distance+radius<seg.distance)ambiguous=true;
 const reverse=movement!=null&&Math.abs(wrap(leg(pts[next-1],pts[next]).course-movement))>110;
 const targetReached=leg(p,pts[next]).dist<=radius;
 // If the report is already on the following leg in the planned direction,
 // that is positive evidence the intervening waypoint was passed. Require a
 // fresh prior sample on the approach leg when possible; otherwise require
 // meaningful progress beyond the waypoint on the outgoing leg.
 let crossedIntoNextLeg=false;
 if(next<pts.length-1&&!gap&&!stale&&!reverse&&!old.manualPending&&movement!=null){
  const outgoing=project(p,pts[next],pts[next+1]),outCourse=leg(pts[next],pts[next+1]).course;
  const aligned=Math.abs(wrap(outCourse-movement))<70;
  const previousApproach=prior?project(prior,pts[next-1],pts[next]):null;
  const crossedBetweenReports=previousApproach&&previousApproach.t<1&&previousApproach.distance<=v.corridorNm&&outgoing.distance<=v.corridorNm;
  const establishedOnOutgoing=outgoing.t>=.05&&leg(p,pts[next]).dist>radius&&outgoing.distance<=v.corridorNm;
  crossedIntoNextLeg=aligned&&(crossedBetweenReports||establishedOnOutgoing);
 }
 // Clear a previous confirmation request once the current or immediately
 // following leg is uniquely supported by fresh, on-route movement.
 if(old.needsConfirmation&&!gap&&!stale&&!reverse&&!old.manualPending){
  const incomingAligned=movement!=null&&Math.abs(wrap(leg(pts[next-1],pts[next]).course-movement))<70;
  if(targetReached||crossedIntoNextLeg||(incomingAligned&&seg.distance<=v.corridorNm))ambiguous=false;
  else ambiguous=true;
 }
 // Advance only one sequential leg per new report. No silent skipping across gaps.
 if(!ambiguous&&!stale&&!reverse&&!old.manualPending&&time>Date.parse(old.position?.timestamp||0)&&next<pts.length-1){
  const reached=targetReached;
  const passed=(seg.t>=1&&seg.lineDistance<=v.corridorNm&&movement!=null&&candidates[0].next<=next+1)||crossedIntoNextLeg;
  if(reached||passed){next++;seg=project(p,pts[next-1],pts[next]);}
 }
 const limit=v.legLimits?.[next-1]??v.corridorNm,ratio=seg.distance/limit;
 let routeStatus=ratio>=1?'Keluar rute':ratio>=0.8?'Mendekati batas':'Sesuai rute';
 if(old.routeStatus==='Keluar rute'&&ratio>=0.9)routeStatus='Keluar rute';
 if(old.routeStatus==='Mendekati batas'&&ratio>=0.7&&ratio<1)routeStatus='Mendekati batas';
 const stopped=p.speed===0;
 const arrived=next===pts.length-1&&leg(p,pts[next]).dist<=radius;
 const status=stale?'Posisi kedaluwarsa':ambiguous?'Perlu konfirmasi segmen':reverse?'Arah gerak berlawanan':stopped?'Berhenti':arrived?'Tiba di waypoint akhir':routeStatus;
 const recent=valid.filter(q=>time-Date.parse(q.timestamp)<=3*3600000&&q.speed>0&&q.speed<=100);
 const sameReport=old.position?.timestamp===p.timestamp;
 const cachedSpeed=sameReport&&Number.isFinite(old.speed)?old.speed:null;
 const speed=!stale&&!stopped&&Number.isFinite(p.speed)&&p.speed>0&&recent.length>=2?recent.reduce((s,q)=>s+q.speed,0)/recent.length:(!stale&&!stopped&&p.speed>0?cachedSpeed:null);
 let distance=leg(p,pts[next]).dist;
 const eta=pts.slice(next).map((wp,i)=>{
  if(i)distance+=leg(pts[next+i-1],wp).dist;
  const usable=!stale&&!ambiguous&&!reverse;
  return {name:wp.name,index:next+i,distanceNm:distance,planned:usable?new Date(time+distance/v.plannedSpeed*3600000).toISOString():null,actual:usable&&speed?new Date(time+distance/speed*3600000).toISOString():null};
 });
 return {nextIndex:next,position:p,ageMinutes,stale,needsConfirmation:ambiguous,reverse,stopped,arrived,status,routeStatus,xteNm:seg.xte,deviationNm:seg.distance,limitNm:limit,speed,speedSamples:recent.length>=2?recent.length:(sameReport?old.speedSamples||recent.length:recent.length),courseOverGround:movement,eta,requiresRejoin:routeStatus==='Keluar rute',manualPending:false};
}
