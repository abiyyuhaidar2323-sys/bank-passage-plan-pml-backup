import {leg} from './voyage-core.js';
const rad=Math.PI/180;
export const MODEL={version:'pandu-cuaca-sheet-1.9',spreadsheet:'PANDU CUACA 1.9'};
const vesselClasses=['Tug-Barge','General Cargo/Bulk','Tanker','Container'];
const beaufort=[{max:10,loss:[.03,0,0,0]},{max:16,loss:[.1,.03,.02,.03]},{max:21,loss:[.15,.06,.05,.06]},{max:27,loss:[.8,.1,.08,.1]},{max:33,loss:[.28,.16,.13,.16]},{max:40,loss:[.4,.25,.2,.25]},{max:Infinity,loss:[.55,.35,.28,.35]}];
const seaState=[{max:.5,loss:[.03,0,0,0]},{max:1.25,loss:[.1,.04,.03,.04]},{max:2.5,loss:[.2,.1,.08,.1]},{max:4,loss:[.35,.18,.15,.18]},{max:6,loss:[.55,.3,.25,.3]},{max:Infinity,loss:[.75,.45,.38,.45]}];
const weights={loaded:{wind:.2,wave:.3,current:.5},ballast:{wind:.5,wave:.3,current:.2}};
export function profile(condition,baseline,vessel='Tug-Barge',method='BERBOBOT'){
 if(!['loaded','ballast'].includes(condition)||!Number.isFinite(baseline)||baseline<=0||baseline>60||!vesselClasses.includes(vessel)||!['ADITIF','BERBOBOT'].includes(method))throw Error('Kondisi, kecepatan standar, kelas kapal, atau metode tidak valid.');
 return {...MODEL,condition,baseline,vessel,method,weights:weights[condition]};
}
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function factor(unit){if(['kn','knots','kt'].includes(unit))return 1;if(unit==='km/h')return .539956803;if(unit==='m/s')return 1.94384449;throw Error('Satuan kecepatan API tidak dikenali: '+unit);}
function slot(product,time){
 const h=product?.hourly,times=h?.time;if(!Array.isArray(times))throw Error('Slot prakiraan tidak tersedia.');
 let a=times.findIndex(t=>t*1000>=time);if(a<0||time<times[0]*1000)throw Object.assign(Error('Waktu ketibaan di luar cakupan prakiraan.'),{code:'FORECAST_HORIZON'});
 const b=a>0&&times[a]*1000>time?a-1:a,ratio=a===b?0:(time/1000-times[b])/(times[a]-times[b]);
 let recovered=false;
 function get(name,angle=false){
  const values=h[name];let lo=b,hi=a;
  if(!finite(values?.[lo])||!finite(values?.[hi])){
   while(lo>0&&!finite(values?.[lo])&&time-times[lo-1]*1000<=10800000)lo--;
   while(hi+1<times.length&&!finite(values?.[hi])&&times[hi+1]*1000-time<=10800000)hi++;
   if(!finite(values?.[lo])||!finite(values?.[hi])||times[hi]-times[lo]>10800)return null;
   if(name!=='wave_period')recovered=true;
  }
  const x=values[lo],y=values[hi],f=lo===b&&hi===a?ratio:lo===hi?0:(time/1000-times[lo])/(times[hi]-times[lo]);
  return angle?(x+f*((y-x+540)%360-180)+360)%360:x+(y-x)*f;
 }
 return {h,units:product.hourly_units,get,from:times[b]*1000,to:times[a]*1000,get recovered(){return recovered;}};
}
export function weatherAt(point,time){
 const w=slot(point.wind,time),m=slot(point.marine,time);
 const ws=w.get('wind_speed_10m'),wd=w.get('wind_direction_10m',true),cs=m.get('ocean_current_velocity'),cd=m.get('ocean_current_direction',true),hs=m.get('wave_height'),waveFrom=m.get('wave_direction',true),period=m.get('wave_period');
 const missing=[];if(ws===null||ws<0||(ws>0&&wd===null))missing.push('angin');if(cs===null||cs<0||(cs>0&&cd===null))missing.push('arus');if(hs===null||hs<0||(hs>0&&waveFrom===null))missing.push('gelombang');if(missing.length)throw Object.assign(Error('Data '+missing.join(', ')+' kosong pada segmen ini.'),{code:'FORECAST_MISSING'});
 if(m.units?.wave_height!=='m')throw Error('Satuan gelombang tidak dikenali.');
 return {wind:ws*factor(w.units?.wind_speed_10m),windFrom:wd??0,current:cs*factor(m.units?.ocean_current_velocity),currentTo:cd??0,wave:hs,waveFrom:waveFrom??0,period,gapInterpolated:w.recovered||m.recovered,slotFrom:Math.min(w.from,m.from),slotTo:Math.max(w.to,m.to)};
}
function angleDifference(a,b){return Math.abs(((a-b+540)%360)-180);}
function directionFactor(angle){return angle<=30?1:angle<=60?.85:angle<=120?.55:angle<=150?.3:.1;}
function classLoss(table,value,index){return table.find(row=>value<=row.max).loss[index];}
export function speedBreakdown(p,weather,course){
 const {wind,windFrom,current,currentTo,wave,waveFrom}=weather;
 if([wind,current,wave].some(x=>!finite(x)||x<0)||![windFrom,currentTo,waveFrom,course].every(finite))throw Error('Parameter cuaca tidak valid.');
 const ix=vesselClasses.indexOf(p.vessel),windBase=classLoss(beaufort,wind,ix),waveBase=classLoss(seaState,wave,ix);
 const windAngle=angleDifference(windFrom,course),waveAngle=angleDifference(waveFrom,course),currentAngle=angleDifference(currentTo,course);
 const windPct=windBase*directionFactor(windAngle)*100,wavePct=waveBase*directionFactor(waveAngle)*100;
 // Spreadsheet current convention: positive head current is loss; following current is gain.
 const currentPct=-100*current*Math.cos(currentAngle*rad)/p.baseline;
 const totalPct=p.method==='ADITIF'?windPct+wavePct+currentPct:windPct*p.weights.wind+wavePct*p.weights.wave+currentPct*p.weights.current;
 const sog=p.baseline*(1-totalPct/100);
 if(!finite(sog)||sog<=0)return {blocked:true,reason:'Speed loss mencapai atau melebihi 100%; tidak ada laju positif untuk meneruskan proyeksi.',baseline:p.baseline,totalPct};
 return {blocked:false,baseline:p.baseline,sog,totalPct,lossKn:p.baseline-sog,windPct,wavePct,currentPct,windBase,waveBase,windAngle,waveAngle,currentAngle,weights:p.weights,method:p.method,vessel:p.vessel};
}
export function segmentSpeed(p,weather,course){const b=speedBreakdown(p,weather,course);return b.blocked?b:{...b,stw:b.sog,along:0,cross:0};}
export function splitRoute(points,maxNm=2){
 const segments=[];let total=0;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],l=leg(a,b);if(l.dist<1e-8)continue;const n=Math.ceil(l.dist/maxNm),dl=((b.lon-a.lon+540)%360)-180;
  // Interpolation along rhumb geometry using latitude and Mercator longitude ratio.
  const y=lat=>Math.log(Math.tan(Math.PI/4+lat*rad/2)),dy=y(b.lat)-y(a.lat);
  const point=f=>{const lat=a.lat+(b.lat-a.lat)*f,ratio=Math.abs(dy)>1e-12?(y(lat)-y(a.lat))/dy:f;return {lat,lon:((a.lon+dl*ratio+540)%360)-180};};
  for(let j=0;j<n;j++){const start=point(j/n),end=point((j+1)/n),mid=point((j+.5)/n),d=leg(start,end);total+=d.dist;segments.push({...mid,start,endPoint:end,...d,endIndex:i,waypoint:points[i].name,end:j===n-1,total});}
 }
 if(segments.length>2000)throw Error('Rute terlalu panjang untuk perhitungan sekali jalan (maksimal 2000 segmen).');return segments;
}
// Rhumb interpolation: positions follow the stored passage plan, not a straight
// latitude/longitude shortcut across a turn or the dateline.
export function routePoint(a,b,f){
 const lat=a.lat+(b.lat-a.lat)*f,dl=((b.lon-a.lon+540)%360)-180;
 const y=x=>Math.log(Math.tan(Math.PI/4+x*rad/2)),dy=y(b.lat)-y(a.lat);
 const ratio=Math.abs(dy)>1e-12?(y(lat)-y(a.lat))/dy:f;
 return {lat,lon:((a.lon+dl*ratio+540)%360)-180};
}
export async function integrate(segments,p,start,sample,signal,onProgress=()=>{},resume={}){
 let time=resume.time??start,covered=resume.covered??0,nextHour=resume.nextHour??start+3600000;
 const rows=[],waypoints=[],hourly=[],total=resume.total??(segments.at(-1)?.total||0);
 let initialEmitted=resume.initialEmitted??false;
 const progressOffset=resume.progressOffset??0,progressTotal=resume.progressTotal??segments.length;
 const finalChunk=progressOffset+segments.length>=progressTotal;
 const standardEta=start+total/p.baseline*3600000;
 const aborted=()=>{if(signal?.aborted)throw Error('Perhitungan dibatalkan.');};
 for(let i=0;i<segments.length;i++){
  const s=segments[i];let within=0,recovering=false,previousEndpoint;
  while(within<s.dist-1e-8){
   aborted();const remaining=s.dist-within,hour=3600000;
   let cap=nextHour-time;
   const additive=p.method==='ADITIF';
   // Forecast timestamps are on clock hours, even for AIS reports off the hour.
   if(additive)cap=Math.min(cap,(Math.floor(time/hour)+1)*hour-time);
   let duration=Math.min(remaining/p.baseline*hour,cap),result,w,weatherTime,converged=false,distance=0,endpointWeather;
   try{
    const readSpeed=async timestamp=>{
     aborted();weatherTime=timestamp;
     w=timestamp===time&&previousEndpoint ? previousEndpoint : await sample(s,timestamp);
     aborted();
     result=segmentSpeed(p,w,s.course);
     if(result.blocked)throw Object.assign(Error(result.reason),{code:'MODEL_BLOCKED',sampleTime:timestamp});
    };
    if(!recovering){
     let previousDuration=null,previousResidual=null;
     for(let n=0;n<24;n++){
      await readSpeed(time+duration/2);
      const target=Math.min(remaining/result.sog*hour,cap),residual=duration-target;
      if(Math.abs(residual)<100){converged=true;break;}
      const low=Math.min(duration,target),high=Math.max(duration,target);
      const denominator=previousResidual===null?0:residual-previousResidual;
      let candidate=denominator?duration-residual*(duration-previousDuration)/denominator:NaN;
      if(!Number.isFinite(candidate)||candidate<=low||candidate>=high)candidate=(duration+target)/2;
      previousDuration=duration;previousResidual=residual;duration=candidate;
     }
    }
    if(!converged){
     if(!additive)throw Object.assign(Error('Perhitungan belum konvergen pada segmen ini.'),{code:'MODEL_CONVERGENCE'});
     // A jump in a loss band can leave the midpoint equation without a root.
     // March forward in bounded steps using the additive speed at departure.
     recovering=true;
     await readSpeed(time);
     duration=Math.min(remaining/result.sog*hour,cap,60000);
    }
    distance=Math.min(remaining,result.sog*duration/hour);
    // Verify coverage to the interval endpoint, not only its midpoint.
    endpointWeather=await sample(s,time+duration);aborted();
    previousEndpoint=endpointWeather;
    if(!initialEmitted){const initial=await sample(s,start);hourly.push({time:start,...s.start,distance:0,remaining:total,weather:initial,sog:segmentSpeed(p,initial,s.course).sog??null,forecastLat:s.lat,forecastLon:s.lon,waypoint:s.waypoint,course:s.course});initialEmitted=true;}
   }catch(e){aborted();return {complete:false,code:e.code||'FORECAST_UNAVAILABLE',reason:e.message,failedIndex:progressOffset+i,failedAt:Number.isFinite(e.sampleTime)?e.sampleTime:time,covered,total,rows,waypoints,hourly,eta:null,standardEta,state:{time,nextHour,covered,initialEmitted}};}
   const depart=time;time+=duration;within+=distance;covered+=distance;
   if(duration===cap)recovering=false;
   if(s.dist-within<1e-7)within=s.dist;
   const position=routePoint(s.start,s.endPoint,within/s.dist);
   rows.push({...s,...result,dist:distance,weather:w,weatherTime,departure:depart,arrival:time,position});
   const atHour=Math.abs(time-nextHour)<1,atEnd=finalChunk&&i===segments.length-1&&within===s.dist;
   if(atHour||atEnd){hourly.push({time,...position,distance:covered,remaining:Math.max(0,total-covered),weather:endpointWeather,sog:segmentSpeed(p,endpointWeather,s.course).sog??null,forecastLat:s.lat,forecastLon:s.lon,waypoint:s.waypoint,course:s.course,arrival:atEnd});if(atHour)nextHour+=3600000;}
  }
  if(s.end)waypoints.push({name:s.waypoint,distance:covered,eta:time,standardEta:start+covered/p.baseline*3600000});
  onProgress(progressOffset+i+1,progressTotal);
 }
 return {complete:true,eta:time,standardEta,covered,total,rows,waypoints,hourly,state:{time,nextHour,covered,initialEmitted}};
}
