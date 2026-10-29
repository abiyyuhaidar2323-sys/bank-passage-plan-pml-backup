/* Earth-fixed sampling: panning never changes the interpolation cell. */
(function(root){
 function lattice(bounds,step){const points=[];const south=Math.max(-84,Math.floor(bounds.south/step)*step-step),north=Math.min(84,Math.ceil(bounds.north/step)*step+step),west=Math.floor(bounds.west/step)*step-step,east=Math.ceil(bounds.east/step)*step+step;for(let lat=south;lat<=north+step/100;lat+=step)for(let lon=west;lon<=east+step/100;lon+=step)points.push({lat,lon,step});return {points};}
 function field(points,wave=false){const cells=new Map(),step=points[0]?.step;if(!step)return ()=>null;const key=(lat,lon)=>Math.round(lat/step)+','+Math.round(lon/step);points.forEach(p=>cells.set(key(p.lat,p.lon),p));
  return (lat,lon)=>{const y=Math.floor(lat/step)*step,x=Math.floor(lon/step)*step,tx=(lon-x)/step,ty=(lat-y)/step;const corners=[[y,x,(1-tx)*(1-ty)],[y,x+step,tx*(1-ty)],[y+step,x,(1-tx)*ty],[y+step,x+step,tx*ty]];let u=0,v=0,mag=0,total=0,period=0,periodWeight=0;for(const [a,b,w]of corners){const p=cells.get(key(a,b));if(w<1e-10)continue;if(!p)return null;u+=p.dx*p.magnitude*w;v+=p.dy*p.magnitude*w;mag+=p.magnitude*w;total+=w;if(Number.isFinite(p.period)){period+=p.period*w;periodWeight+=w;}}if(!total)return null;const norm=Math.hypot(u,v);return {dx:norm>1e-8?u/norm:0,dy:norm>1e-8?v/norm:0,magnitude:wave?mag/total:norm/total,heading:norm>1e-8?(Math.atan2(u,-v)*180/Math.PI+360)%360:null,period:periodWeight>.999?period/periodWeight:null};};
 }
 root.PMLWeatherField={lattice,field};
})(typeof window==='undefined'?globalThis:window);
