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
 const lineDistance=leg(p,infiniteFoot).dist;
 return {t,lineDistance,distance:leg(p,foot).dist,xte:lineDistance*Math.sign(dx*py-dy*px),foot};
}
const maxGapMs=6*3600000;
const minSog=0.5;
const minMovement=0.03;
const validIndex=(index,points)=>Number.isInteger(index)&&index>=1&&index<points.length;

export function summarizePosition(v, track, now=Date.now()){
 const points=v.route.points;
 if(points.length<2)return null;
 const reports=[...new Map([...(v.progress?.directionSamples||[]),v.progress?.position,...track]
  .filter(p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=85&&Number.isFinite(p.lon)&&
   Math.abs(p.lon)<=180&&Number.isFinite(Date.parse(p.timestamp))&&Date.parse(p.timestamp)<=now)
  .map(p=>[Date.parse(p.timestamp),p])).values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
 const position=reports.at(-1);
 if(!position)return null;

 const segments=points.slice(1).map((end,i)=>{
  const match=project(position,points[i],end);
  const limit=v.legLimits?.[i]??v.corridorNm;
  return {index:i+1,dist:leg(points[i],end).dist,...match,inside:match.distance<=limit};
 });
 const nearest=segments.reduce((best,current)=>{
  if(current.inside!==best.inside)return current.inside?current:best;
  return current.distance<best.distance?current:best;
 });
 const nextIndex=nearest.inside?nearest.index:evaluate(v,track,now).nextIndex;
 const destination=points[nextIndex];
 const firstLeg=nearest.inside&&nearest.t>=1?0:leg(nearest.inside?nearest.foot:position,destination).dist;
 const remainingNm=firstLeg+segments.slice(nextIndex).reduce((total,segment)=>total+segment.dist,0);
 const lastThree=reports.slice(-3);
 const averageSog=lastThree.length===3&&lastThree.every(p=>Number.isFinite(p.speed)&&p.speed>=0)
  ?lastThree.reduce((total,p)=>total+p.speed,0)/3:null;
 const time=Date.parse(position.timestamp);
 const etaTime=averageSog>0?new Date(time+remainingNm/averageSog*3600000):null;
 return {position,nextIndex,ageMinutes:(now-time)/60000,routeStatus:nearest.inside?'Sesuai rute':'Keluar rute',
  remainingNm,averageSog,eta:Number.isFinite(etaTime?.getTime())?etaTime.toISOString():null};
}

export function evaluate(v,track,now=Date.now()){
 const pts=v.route.points,old=v.progress||{},radius=v.radiusNm??0.15;
 const valid=[...new Map([...(old.directionSamples||[]),old.position,...track].filter(p=>p&&
  Number.isFinite(p.lat)&&Math.abs(p.lat)<=85&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180&&
  Number.isFinite(Date.parse(p.timestamp))&&Date.parse(p.timestamp)<=now)
  .map(p=>[Date.parse(p.timestamp),p])).values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
 const p=valid.at(-1);
 if(!p)return {...old,status:'Belum ada posisi',eta:[],needsConfirmation:false};
 const time=Date.parse(p.timestamp),oldTime=Date.parse(old.position?.timestamp);
 const ageMinutes=(now-time)/60000,stale=ageMinutes>(v.staleMinutes??360);
 const legs=pts.slice(1).map((b,i)=>leg(pts[i],b));
 const geometry=(point,next)=>project(point,pts[next-1],pts[next]);
 const candidates=point=>legs.map((_,i)=>({next:i+1,...geometry(point,i+1)}))
  .sort((a,b)=>a.distance-b.distance);
 const starts=[0];
 for(const leg of legs)starts.push(starts.at(-1)+leg.dist);
 const freshWindow=Math.min(v.staleMinutes??360,180)*60000;
 const recent=valid.filter(q=>time-Date.parse(q.timestamp)<=freshWindow);
 const lastThree=recent.slice(-3);
 const matchForward=(samples,after)=>{
  if(samples.length!==3||samples.some(q=>!(q.speed>=minSog)))return null;
  const matches=samples.map(q=>{
   const [best,second]=candidates(q);
   const limit=v.legLimits?.[best.next-1]??v.corridorNm;
   if(best.distance>limit||best.t<0||best.t>1||second?.distance<=best.distance+radius)return null;
   return {...best,progress:starts[best.next-1]+best.t*legs[best.next-1].dist};
  });
  if(matches.some(m=>!m||m.next<=after))return null;
  return matches.slice(1).every((m,i)=>m.next>=matches[i].next&&
   m.next-matches[i].next<=1&&m.progress-matches[i].progress>=minMovement)?matches.at(-1).next:null;
 };
 // Outside the corridor, a continuous AIS crossing can still confirm that
 // the current waypoint is behind the vessel and the adjacent leg is ahead.
 const passedOffRoute=(prior,point,next)=>{
  if(!prior||next>=legs.length)return false;
  const gap=Date.parse(point.timestamp)-Date.parse(prior.timestamp);
  if(gap<=0||gap>maxGapMs)return false;
  const incoming=geometry(point,next),before=geometry(prior,next);
  const limit=v.legLimits?.[next-1]??v.corridorNm;
  if(incoming.distance<=limit||before.t>=1||incoming.t<1)return false;
  const outgoing=geometry(point,next+1),previousOutgoing=geometry(prior,next+1);
  const motion=leg(prior,point);
  return outgoing.t>0&&outgoing.t<=1&&outgoing.t>previousOutgoing.t&&
   outgoing.distance+radius<incoming.distance&&motion.dist>=minMovement&&
   leg(prior,pts[next]).dist<=motion.dist+Math.max(limit,radius)&&
   Math.abs(wrap(motion.course-legs[next].course))<45;
 };
 let next=validIndex(old.nextIndex,pts)?old.nextIndex:null;
 let segmentReason=old.manualPending?null:old.segmentReason||null;
 const observations=next===null?valid.filter(q=>time-Date.parse(q.timestamp)<=maxGapMs)
  :valid.filter(q=>Date.parse(q.timestamp)>oldTime||!Number.isFinite(oldTime));
 if(!observations.length&&next===null)observations.push(p);
 for(const point of observations){
  const stamp=Date.parse(point.timestamp),i=valid.indexOf(point),prior=valid[i-1];
  const gap=prior&&stamp-Date.parse(prior.timestamp)>maxGapMs;
  const motion=prior&&!gap?leg(prior,point):null;
  if(next===null||segmentReason==='Beberapa segmen berdekatan'){
   const [best,...others]=candidates(point);
   const near=[best,...others.filter(c=>c.distance<=best.distance+radius)];
   const continuous=prior&&!gap?near.filter(c=>geometry(prior,c.next).distance<=radius):[];
   const chosen=near.length===1?best:continuous.length===1?continuous[0]:null;
   next=(chosen||best).next;
   segmentReason=chosen?null:'Beberapa segmen berdekatan';
   continue;
  }
  const seg=geometry(point,next),limit=v.legLimits?.[next-1]??v.corridorNm;
  if(!stale&&(!old.manualPending||stamp>oldTime)&&passedOffRoute(prior,point,next)){
   next++;segmentReason=null;continue;
  }
  if(!old.manualPending&&seg.distance>limit){
   const recovered=matchForward(valid.slice(Math.max(0,i-2),i+1)
    .filter(q=>stamp-Date.parse(q.timestamp)<=freshWindow),next);
   if(recovered){next=recovered;segmentReason=null;continue;}
  }
  if(gap&&seg.distance>radius){
   segmentReason='Jeda laporan AIS terlalu panjang untuk memastikan perpindahan segmen';
   continue;
  }
  if(seg.distance<=radius)segmentReason=null;
  if(segmentReason||next>=legs.length||stale||(old.manualPending&&stamp<=oldTime))continue;
  const outgoing=geometry(point,next+1);
  const moved=motion&&motion.dist>=minMovement&&point.speed>=minSog;
  const followsCurrent=moved&&Math.abs(wrap(motion.course-legs[next-1].course))<70;
  const followsNext=moved&&Math.abs(wrap(motion.course-legs[next].course))<70;
  const reached=leg(point,pts[next]).dist<=radius&&
   !(moved&&Math.abs(wrap(motion.course-legs[next-1].course))>110&&!followsNext);
  const passed=seg.t>=1&&seg.lineDistance<=limit&&followsCurrent;
  const onOutgoing=outgoing.t>0&&outgoing.distance<=limit&&
   (outgoing.distance+minMovement<seg.distance||seg.t>=1)&&followsNext&&
   geometry(prior,next).distance<=limit;
  if(reached||passed||onOutgoing)next++;
 }
 if(!stale&&!old.manualPending&&next===old.nextIndex&&passedOffRoute(recent.at(-2),p,next)){
  next++;segmentReason=null;
 }
 if(!stale&&!old.manualPending&&geometry(p,next).distance>(v.legLimits?.[next-1]??v.corridorNm)){
  const recovered=matchForward(lastThree,next);
  if(recovered){next=recovered;segmentReason=null;}
  else if(geometry(p,next).t>1||geometry(p,next).t<0)segmentReason||='Posisi berada di luar ujung segmen aktif';
 }
 const seg=geometry(p,next),limit=v.legLimits?.[next-1]??v.corridorNm,ratio=seg.distance/limit;
 const sameSegment=next===old.nextIndex;
 let routeStatus=ratio>=1?'Keluar rute':ratio>=0.8?'Mendekati batas':'Sesuai rute';
 if(sameSegment&&old.routeStatus==='Keluar rute'&&ratio>=0.9)routeStatus='Keluar rute';
 if(sameSegment&&old.routeStatus==='Mendekati batas'&&ratio>=0.7&&ratio<1)routeStatus='Mendekati batas';

 const movement=recent.length>=2?leg(recent.at(-2),p):null;
 const cog=Number.isFinite(p.cog)?p.cog%360:null;
 const derivedCog=movement?.dist>=minMovement?movement.course:null;
 const course=legs[next-1].course;
 const signs=lastThree.slice(1).map((point,i)=>{
  const a=lastThree[i],motion=leg(a,point);
  const along=(geometry(point,next).t-geometry(a,next).t)*legs[next-1].dist;
  const angle=Math.abs(wrap(motion.course-course));
  if(along>=minMovement&&angle<70)return 1;
  if(along<=-minMovement&&angle>110)return -1;
  return 0;
 });
 const stopped=p.speed===0,arrived=next===legs.length&&leg(p,pts[next]).dist<=radius;
 const reason=stale?'Laporan AIS melewati batas umur':
  !Number.isFinite(p.speed)?'SOG tidak tersedia':p.speed<minSog?'SOG di bawah 0,5 kn':
  segmentReason||(!arrived&&(lastThree.length<3?'Perlu tiga laporan AIS terbaru':
   lastThree.some(q=>!(q.speed>=minSog))?'SOG laporan sebelumnya terlalu rendah atau kosong':
   !signs[0]||signs[0]!==signs[1]?'Progres AIS belum konsisten':null))||null;
 const reverse=!reason&&signs.length===2&&signs.every(sign=>sign===-1);
 const status=reason?'Arah belum terkonfirmasi':reverse?'Bergerak berlawanan':arrived?'Tiba di waypoint akhir':'Searah rute';
 const speedReports=valid.filter(q=>time-Date.parse(q.timestamp)<=3*3600000&&q.speed>0&&q.speed<=100);
 const sameReport=old.position?.timestamp===p.timestamp;
 const speed=!stale&&p.speed>=minSog?(speedReports.length>=2
  ?speedReports.reduce((sum,q)=>sum+q.speed,0)/speedReports.length
  :sameReport&&Number.isFinite(old.speed)?old.speed:null):null;
 let distance=leg(p,pts[next]).dist;
 const eta=pts.slice(next).map((wp,i)=>{
  if(i)distance+=legs[next+i-1].dist;
  const usable=!stale&&(routeStatus==='Keluar rute'||(!reverse&&!segmentReason));
  return {name:wp.name,index:next+i,distanceNm:distance,planned:usable?new Date(time+distance/v.plannedSpeed*3600000).toISOString():null,actual:usable&&speed?new Date(time+distance/speed*3600000).toISOString():null};
 });
 return {nextIndex:next,position:p,ageMinutes,stale,needsConfirmation:!!segmentReason,segmentReason,
  directionSamples:lastThree,directionReason:reason,reverse,stopped,arrived,status,routeStatus,xteNm:seg.xte,deviationNm:seg.distance,
  limitNm:limit,speed,speedSamples:speedReports.length>=2?speedReports.length:
  (sameReport?old.speedSamples||speedReports.length:speedReports.length),routeCourse:course,
  courseOverGround:cog??derivedCog,cogSource:cog!==null?'ais':derivedCog!==null?'derived':null,
  eta,requiresRejoin:routeStatus==='Keluar rute',manualPending:!!old.manualPending&&sameSegment};
}
