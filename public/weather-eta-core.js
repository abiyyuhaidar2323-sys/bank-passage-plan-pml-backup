import {leg} from './voyage-core.js';
const rad=Math.PI/180;
export const MODEL={version:'pandu-v1',length:93,beam:27.43,depth:6.1,bow:'raked',f1:.8,f2:.2,c:1,cs:1,ch:1,reflection:.67};
export function profile(condition,draft){
 if(!['loaded','ballast'].includes(condition)||!Number.isFinite(draft)||draft<=0||draft>=MODEL.depth)throw Error('Kondisi atau draft tidak valid (0 < draft < 6,10 m).');
 return {...MODEL,condition,draft,baseline:condition==='loaded'?3.4:4.4,wet:93*27.43+2*(93+27.43)*draft,front:27.43*(6.1-draft),side:93*(6.1-draft)};
}
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function factor(unit){if(['kn','knots','kt'].includes(unit))return 1;if(unit==='km/h')return .539956803;if(unit==='m/s')return 1.94384449;throw Error('Satuan kecepatan API tidak dikenali: '+unit);}
function slot(product,time){
 const h=product?.hourly,times=h?.time;if(!Array.isArray(times))throw Error('Slot prakiraan tidak tersedia.');
 let a=times.findIndex(t=>t*1000>=time);if(a<0||time<times[0]*1000)throw Error('Waktu ketibaan di luar cakupan prakiraan.');
 const b=a>0&&times[a]*1000>time?a-1:a,ratio=a===b?0:(time/1000-times[b])/(times[a]-times[b]);
 return {h,units:product.hourly_units,get(name,angle=false){const x=h[name]?.[b],y=h[name]?.[a];if(!finite(x)||!finite(y))return null;return angle?(x+ratio*((y-x+540)%360-180)+360)%360:x+(y-x)*ratio;},from:times[b]*1000,to:times[a]*1000};
}
export function weatherAt(point,time){
 const w=slot(point.wind,time),m=slot(point.marine,time);
 const ws=w.get('wind_speed_10m'),wd=w.get('wind_direction_10m',true),cs=m.get('ocean_current_velocity'),cd=m.get('ocean_current_direction',true),hs=m.get('wave_height'),waveFrom=m.get('wave_direction',true),period=m.get('wave_period');
 if(ws===null||cs===null||hs===null||ws<0||cs<0||hs<0||(ws>0&&wd===null)||(cs>0&&cd===null)||(hs>0&&waveFrom===null))throw Error('Data angin, arus, atau gelombang kosong pada segmen ini.');
 if(m.units?.wave_height!=='m')throw Error('Satuan gelombang tidak dikenali.');
 return {wind:ws*factor(w.units?.wind_speed_10m),windFrom:wd??0,current:cs*factor(m.units?.ocean_current_velocity),currentTo:cd??0,wave:hs,waveFrom:waveFrom??0,period,slotFrom:Math.min(w.from,m.from),slotTo:Math.max(w.to,m.to)};
}
export function segmentSpeed(p,weather,course){
 const {wind,windFrom,current,currentTo,wave,waveFrom}=weather;
 if([wind,current,wave].some(x=>!finite(x)||x<0)||![windFrom,currentTo,waveFrom,course].every(finite))throw Error('Parameter cuaca tidak valid.');
 const ca=(currentTo-course)*rad,along=current*Math.cos(ca),cross=current*Math.sin(ca);
 // Resistance in tonne-force. Calm-water C=1 is an explicit adaptation of KR2010.
 const k=.000136*p.f1*p.wet+.014*p.c*p.f2*(p.beam*p.draft),air=.0000195*p.cs*p.ch;
 const pull=(k+air*p.front)*p.baseline**2;
 // Screening wave drift at zero speed (DNV), with explicit directional approximation.
 const angle=(waveFrom-course)*rad,weight=Math.max(0,Math.cos(angle))**2+.25*Math.sin(angle)**2;
 const waveForce=(1025*9.81/8*p.reflection**2*p.beam*wave**2)/9806.65*weight;
 function demand(stw){
  if(stw<Math.abs(cross))return null;
  const forward=Math.sqrt(Math.max(0,stw*stw-cross*cross)),sog=forward+along;
  const crab=stw?Math.asin(-cross/stw):0;
  const windAngle=(windFrom+180-course)*rad;
  const wx=wind*Math.cos(windAngle)-sog,wy=wind*Math.sin(windAngle);
  const relativeX=wx*Math.cos(crab)+wy*Math.sin(crab),relativeY=-wx*Math.sin(crab)+wy*Math.cos(crab);
  const windLong=-air*p.front*relativeX*Math.abs(relativeX),windSide=air*p.side*relativeY*Math.abs(relativeY);
  // Vector force budget is a design approximation for steering/crosswind burden.
  return {stw,sog,along,cross,windLong,windSide,waveForce,force:Math.hypot(k*stw*stw+windLong+waveForce,windSide)};
 }
 // Search first upward force-budget crossing; no arbitrary minimum or speed clamp.
 let previous=null,solution=null;
 for(let i=0;i<=800;i++){
  const v=i*.025,d=demand(v);if(!d)continue;
  if(previous&&previous.force<=pull&&d.force>=pull){let low=previous.stw,high=v;for(let j=0;j<35;j++){const mid=(low+high)/2;if(demand(mid).force>pull)high=mid;else low=mid;}solution=demand((low+high)/2);break;}previous=d;
 }
 if(!solution||solution.sog<=0)return {blocked:true,reason:'Model tidak menemukan progres maju yang memenuhi gaya tarik acuan.'};
 return {...solution,pull,blocked:false};
}
export function splitRoute(points,maxNm=5){
 const segments=[];let total=0;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],l=leg(a,b);if(l.dist<1e-8)continue;const n=Math.ceil(l.dist/maxNm),dl=((b.lon-a.lon+540)%360)-180;
  // Interpolation along rhumb geometry using latitude and Mercator longitude ratio.
  const y=lat=>Math.log(Math.tan(Math.PI/4+lat*rad/2)),dy=y(b.lat)-y(a.lat);
  const point=f=>{const lat=a.lat+(b.lat-a.lat)*f,ratio=Math.abs(dy)>1e-12?(y(lat)-y(a.lat))/dy:f;return {lat,lon:((a.lon+dl*ratio+540)%360)-180};};
  for(let j=0;j<n;j++){const start=point(j/n),end=point((j+1)/n),mid=point((j+.5)/n),d=leg(start,end);total+=d.dist;segments.push({...mid,...d,endIndex:i,waypoint:points[i].name,end:j===n-1,total});}
 }
 if(segments.length>500)throw Error('Rute terlalu panjang untuk perhitungan sekali jalan (maksimal 500 segmen).');return segments;
}
export async function integrate(segments,p,start,sample,signal){
 let time=start,covered=0;const rows=[],waypoints=[];
 for(let i=0;i<segments.length;i++){
  if(signal?.aborted)throw Error('Perhitungan dibatalkan.');const s=segments[i];let duration=s.dist/p.baseline*3600000,result,w,converged=false;
  try{
   for(let n=0;n<12;n++){const at=time+duration/2;w=await sample(s,at);result=segmentSpeed(p,w,s.course);if(result.blocked)throw Error(result.reason);const next=s.dist/result.sog*3600000;if(Math.abs(next-duration)<1000){duration=next;converged=true;break;}duration=(duration+next)/2;}
   if(!converged)throw Error('Perhitungan belum konvergen pada segmen ini.');
  }catch(e){return {complete:false,reason:e.message,failedIndex:i,covered,total:segments.at(-1)?.total||0,rows,waypoints,eta:null,standardEta:start+(segments.at(-1)?.total||0)/p.baseline*3600000};}
  time+=duration;covered+=s.dist;rows.push({...s,...result,weather:w,weatherTime:time-duration/2,arrival:time});if(s.end)waypoints.push({name:s.waypoint,distance:covered,eta:time,standardEta:start+covered/p.baseline*3600000});
 }
 return {complete:true,eta:time,standardEta:start+covered/p.baseline*3600000,covered,total:covered,rows,waypoints};
}
