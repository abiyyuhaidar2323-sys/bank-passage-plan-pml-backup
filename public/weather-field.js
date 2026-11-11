/* Earth-fixed sampling: panning never changes the interpolation cell. */
(function(root){
 function lattice(bounds,step){const points=[];const south=Math.max(-84,Math.floor(bounds.south/step)*step-2*step),north=Math.min(84,Math.ceil(bounds.north/step)*step+2*step),west=Math.floor(bounds.west/step)*step-2*step,east=Math.ceil(bounds.east/step)*step+2*step;for(let lat=south;lat<=north+step/100;lat+=step)for(let lon=west;lon<=east+step/100;lon+=step)points.push({lat,lon,step});return {points};}
 function overviewLattice(bounds,zoom,limit=480){const base=zoom>=10?.125:.25;let step=base;const count=s=>{const south=Math.max(-84,Math.floor(bounds.south/s)*s-2*s),north=Math.min(84,Math.ceil(bounds.north/s)*s+2*s),west=Math.floor(bounds.west/s)*s-2*s,east=Math.ceil(bounds.east/s)*s+2*s;return Math.max(0,Math.floor((north-south)/s+1.01))*Math.max(0,Math.floor((east-west)/s+1.01));};while(count(step)>limit&&step<128)step*=2;return {...lattice(bounds,step),step,overview:step>base};}
 function field(points,wave=false){const cells=new Map(),step=points[0]?.step;if(!step)return ()=>null;const key=(lat,lon)=>Math.round(lat/step)+','+Math.round(lon/step);points.forEach(p=>cells.set(key(p.lat,p.lon),p));
  // Fill only local missing lattice nodes from real nearby model samples.
  // Reuse each estimate on both sides of a cell so coastal gaps cannot form squares.
  const estimated=new Map();
  function node(lat,lon){const id=key(lat,lon);if(cells.has(id))return cells.get(id);if(estimated.has(id))return estimated.get(id);const near=[],cos=Math.max(.1,Math.cos(lat*Math.PI/180));for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){const p=cells.get(key(lat+y*step,lon+x*step)),distance=y*y+x*x*cos*cos;if(p&&distance>0&&distance<=4)near.push({p,distance});}near.sort((a,b)=>a.distance-b.distance);const selected=near.slice(0,4);if(selected.length<2){estimated.set(id,null);return null;}let total=0,u=0,v=0,mag=0,period=0,pw=0;for(const {p,distance}of selected){const w=1/distance;total+=w;u+=p.dx*p.magnitude*w;v+=p.dy*p.magnitude*w;mag+=p.magnitude*w;if(Number.isFinite(p.period)){period+=p.period*w;pw+=w;}}const norm=Math.hypot(u,v),result={lat,lon,step,dx:norm>1e-8?u/norm:0,dy:norm>1e-8?v/norm:0,magnitude:wave?mag/total:norm/total,period:pw>.999*total?period/pw:null};estimated.set(id,result);return result;}
  return (lat,lon)=>{const y=Math.floor(lat/step)*step,x=Math.floor(lon/step)*step,tx=(lon-x)/step,ty=(lat-y)/step;const corners=[[y,x,(1-tx)*(1-ty)],[y,x+step,tx*(1-ty)],[y+step,x,(1-tx)*ty],[y+step,x+step,tx*ty]];let u=0,v=0,mag=0,total=0,period=0,periodWeight=0;for(const [a,b,w]of corners){const p=node(a,b);if(w<1e-10)continue;if(!p)return null;u+=p.dx*p.magnitude*w;v+=p.dy*p.magnitude*w;mag+=p.magnitude*w;total+=w;if(Number.isFinite(p.period)){period+=p.period*w;periodWeight+=w;}}if(!total)return null;const norm=Math.hypot(u,v);return {dx:norm>1e-8?u/norm:0,dy:norm>1e-8?v/norm:0,magnitude:wave?mag/total:norm/total,heading:norm>1e-8?(Math.atan2(u,-v)*180/Math.PI+360)%360:null,period:periodWeight>.999?period/periodWeight:null};};
 }
 // Only connected corners of the enclosing cell contribute; never bridge distant gaps.
 function blendLocal(corners,wave,barrier,lat,lon){let total=0,a=0,b=0,mag=0,dw=0,period=0,pw=0;
  for(const p of corners){if(p.w<1e-9||!Number.isFinite(p.magnitude)||!barrier(lat,lon,p.lat,p.lon))continue;total+=p.w;mag+=p.magnitude*p.w;if(Number.isFinite(p.u)&&Number.isFinite(p.v)){a+=p.u*p.w;b+=p.v*p.w;dw+=p.w;}if(Number.isFinite(p.period)){period+=p.period*p.w;pw+=p.w;}}
  if(total<.25-1e-9)return null;const norm=Math.hypot(a,b),directionAvailable=dw>=total-1e-9;
  return {magnitude:wave?mag/total:norm/total,dx:directionAvailable&&norm>1e-8?a/norm:0,dy:directionAvailable&&norm>1e-8?b/norm:0,heading:directionAvailable&&norm>1e-8?(Math.atan2(a,-b)*180/Math.PI+360)%360:null,period:pw>=total-1e-9?period/total:null,directionAvailable,support:total};
 }
 function gridField(g,barrier=()=>true){return (lat,lon)=>{const fy=(lat-g.lat0)/g.latStep,fx=(lon-g.lon0)/g.lonStep,y=Math.floor(fy),x=Math.floor(fx),ty=fy-y,tx=fx-x;if(x<0||y<0||x+1>=g.width||y+1>=g.height)return null;
 const corners=[[0,0,(1-tx)*(1-ty)],[0,1,tx*(1-ty)],[1,0,(1-tx)*ty],[1,1,tx*ty]].map(([dy,dx,w])=>{const i=((y+dy)*g.width+x+dx)*4;return {lat:g.lat0+(y+dy)*g.latStep,lon:g.lon0+(x+dx)*g.lonStep,w,magnitude:g.data[i],u:g.data[i+1],v:g.data[i+2],period:g.data[i+3]};});return blendLocal(corners,g.wave,barrier,lat,lon);};}
 // Use actual returned cell centres, not requested coordinates. Sparse snapped rows
 // must not cut a horizontal stripe through a surrounding valid local cell.
 function strictField(points,wave=false,barrier=()=>true){const rows=new Map(),step=points[0]?.step||.25;for(const p of points){const k=p.lat.toFixed(6);if(!rows.has(k))rows.set(k,{lat:p.lat,points:[]});rows.get(k).points.push(p);}const sorted=[...rows.values()].sort((a,b)=>a.lat-b.lat);for(const r of sorted)r.points.sort((a,b)=>a.lon-b.lon);
 const columns=new Map();const pair=(arr,value,key)=>{let lo=0,hi=arr.length;while(lo<hi){const m=(lo+hi)>>1;if(arr[m][key]<=value)lo=m+1;else hi=m;}if(lo===0||lo===arr.length)return null;return [arr[lo-1],arr[lo]];};
 return (lat,lon)=>{const key=lon.toFixed(6);let column=columns.get(key);if(!column){column=sorted.map(r=>({r,lat:r.lat,pp:pair(r.points,lon,'lon')})).filter(c=>c.pp&&c.pp[1].lon-c.pp[0].lon<=step*1.8);columns.set(key,column);if(columns.size>1024)columns.delete(columns.keys().next().value);}const bracket=pair(column,lat,'lat');if(!bracket)return null;const candidates=bracket;
 const below=candidates.filter(c=>c.r.lat<=lat).at(-1),above=candidates.find(c=>c.r.lat>lat);if(!below||!above||above.r.lat-below.r.lat>step*1.8)return null;const rr=[below.r,above.r],pairs=[below.pp,above.pp],ty=(lat-rr[0].lat)/(rr[1].lat-rr[0].lat),corners=[];for(let j=0;j<2;j++){const pp=pairs[j],tx=(lon-pp[0].lon)/(pp[1].lon-pp[0].lon);for(let k=0;k<2;k++){const p=pp[k],w=(j?ty:1-ty)*(k?tx:1-tx);if(w<1e-9)continue;corners.push({...p,w,u:p.dx*p.magnitude,v:p.dy*p.magnitude});}}return blendLocal(corners,wave,barrier,lat,lon);};
 }
 // Bounded coastal visual extension. Values always reference a real supported sample.
 // Breadth-first paths stay in the same water component; interior missing data stays missing.
 function coastalDisplay(cells,width,height,water,connected,radius){const n=width*height,limit=Math.max(0,Math.floor(radius)),coast=new Int16Array(n).fill(-1),dist=new Int16Array(n).fill(-1),owner=new Int32Array(n).fill(-1),queue=new Int32Array(n);let head=0,tail=0;
 const visit=(i,fn)=>{const x=i%width,y=Math.floor(i/width);if(x)fn(i-1);if(x+1<width)fn(i+1);if(y)fn(i-width);if(y+1<height)fn(i+width);};
 for(let i=0;i<n;i++)if(!water[i]){coast[i]=0;queue[tail++]=i;}
 while(head<tail){const i=queue[head++];if(coast[i]>=limit)continue;visit(i,j=>{if(coast[j]<0){coast[j]=coast[i]+1;queue[tail++]=j;}});}
 head=tail=0;for(let i=0;i<n;i++)if(water[i]&&cells[i]){dist[i]=0;owner[i]=i;queue[tail++]=i;}
 while(head<tail){const i=queue[head++];if(dist[i]>=limit)continue;visit(i,j=>{if(water[j]&&dist[j]<0&&coast[j]>0&&coast[j]<=limit&&connected(i,j)){dist[j]=dist[i]+1;owner[j]=owner[i];queue[tail++]=j;}});}
 return cells.map((v,i)=>v||owner[i]<0? v : {...cells[owner[i]],coastalEstimate:true,sourceIndex:owner[i],displayDistance:dist[i]});
 }
 // Colour can use a single nearby marine cell when the interpolation stencil
 // is cut by a shoreline. Keep that fallback out of the vector field.
 function localMarineColor(points,radius,connected){
  const buckets=new Map(),key=(x,y)=>Math.floor(x/radius)+','+Math.floor(y/radius);
  for(const p of points){const k=key(p.x,p.y);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(p);}
  return (x,y)=>{
   let best=null,bestDistance=radius*radius;
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    for(const p of buckets.get(key(x+dx*radius,y+dy*radius))||[]){
     const distance=(p.x-x)**2+(p.y-y)**2;
     if(distance<=bestDistance&&connected(x,y,p.x,p.y)){best=p;bestDistance=distance;}
    }
   }
   return best;
  };
 }
 root.PMLWeatherField={lattice,overviewLattice,field,gridField,strictField,coastalDisplay,localMarineColor};
})(typeof window==='undefined'?globalThis:window);
