import {modelSpeedLoss} from './pml-speed-loss.js';

function bearing(a,b){const r=Math.PI/180,y=Math.sin((b.lon-a.lon)*r)*Math.cos(b.lat*r),x=Math.cos(a.lat*r)*Math.sin(b.lat*r)-Math.sin(a.lat*r)*Math.cos(b.lat*r)*Math.cos((b.lon-a.lon)*r);return (Math.atan2(y,x)/r+360)%360;}

export function analyzeAis(points, weather, p){
        const sampled=weather.map(item=>({item,index:item.trackIndex,point:points[item.trackIndex]}));
        const rows=[];
        for(const sample of sampled){const {item,index,point}=sample;let course=index>0?bearing(points[index-1],point):index+1<points.length?bearing(point,points[index+1]):(point.heading==null?NaN:Number(point.heading));if(!Number.isFinite(course))course=(point.heading==null?NaN:Number(point.heading));const w=item.weather;let model=null,reason='';
          if([w.windSpeed,w.windDirection,w.waveHeight,w.waveDirection,w.currentSpeed,w.currentDirection].some(x=>!Number.isFinite(x)))reason='Cuaca tidak lengkap: '+item.missing.join(', ');
          else if(!Number.isFinite(course))reason='Course kapal tidak tersedia';
          else try{model=modelSpeedLoss(p,w,course);}catch(e){reason=e.message;}
          const actual=point.speed!=null&&Number.isFinite(Number(point.speed))?Number(point.speed):null,actualLoss=actual==null?null:(p.baseline-actual)/p.baseline*100,residual=model&&!model.blocked&&actual!=null?model.sog-actual:null;
          if(model?.blocked)reason=model.reason||'Model tidak menghasilkan laju positif';
          else if(model&&actual==null)reason='SOG aktual tidak tersedia';
          if(!item.complete)reason='Cuaca tidak lengkap: '+item.missing.join(', ');
          const metrics={baseline:p.baseline,weatherSog:model&&!model.blocked?model.sog:null,weatherLossPct:model&&!model.blocked?model.totalPct:null,actualLossPct:actualLoss,residualKn:residual,course,reason};
          rows.push({point,item,model,actual,actualLoss,residual,course,reason,metrics});
        }
 return rows;
}
