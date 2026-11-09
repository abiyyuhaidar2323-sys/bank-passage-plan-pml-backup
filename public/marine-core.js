(function(root){
 const knots=3600/1852;
 function range(raw){if(typeof raw!=='string')return null;const [a,b,d]=raw.split('/'),m=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(d||'');if(!m)return null;const start=Date.parse(a),end=Date.parse(b),step=((+m[1]||0)*86400+(+m[2]||0)*3600+(+m[3]||0)*60+(+m[4]||0))*1000;return Number.isFinite(start)&&Number.isFinite(end)&&end>=start&&step>0?{start,end,step}:null;}
 function slot(r,time){const t=+new Date(time);if(!r||!Number.isFinite(t)||t<r.start||t>r.end)return null;return Math.min(r.end,r.start+Math.round((t-r.start)/r.step)*r.step);}
 function reading(d,kind){if(!Number.isFinite(d.value)||d.value<0)return null;if(kind==='wave')return d.units==='m'?{speed:d.value,direction:null}:null;if(!['m/s','m s-1','m.s-1'].includes(d.units))return null;const components={[d.component1VariableId]:d.component1Value,[d.component2VariableId]:d.component2Value};const u=components.eastward_wind??components.uo,v=components.northward_wind??components.vo;const valid=Number.isFinite(u)&&Number.isFinite(v),speed=valid?Math.hypot(u,v):d.value,direction=valid&&speed>0?(Math.atan2(u,v)*180/Math.PI+360+(kind==='wind'?180:0))%360:null;return {speed:speed*knots,direction};}
 const api={knots,range,slot,reading};if(typeof module!=='undefined')module.exports=api;else root.PMLMarine=api;
})(globalThis);
