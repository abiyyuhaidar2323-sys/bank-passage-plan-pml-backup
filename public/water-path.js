// All lines are evaluated in the same Mercator plane as the displayed route.
const rad = Math.PI / 180;
const y = lat => Math.log(Math.tan(Math.PI/4 + Math.max(-85,Math.min(85,lat))*rad/2))/rad;
const xy = p => [p.lon,y(p.lat)];
const geographic = ([lon,v]) => ({lon,lat:(2*Math.atan(Math.exp(v*rad))-Math.PI/2)/rad});
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const overlaps = (a,b,c,d) => Math.max(a,b)>=Math.min(c,d) && Math.max(c,d)>=Math.min(a,b);
function intersects(a,b,c,d) {
  return overlaps(a[0],b[0],c[0],d[0]) && overlaps(a[1],b[1],c[1],d[1]) &&
    cross(a,b,c)*cross(a,b,d)<=0 && cross(c,d,a)*cross(c,d,b)<=0;
}
function inside(p,ring) {
  let odd=false;
  for (let i=1;i<ring.length;i++) {
    const a=ring[i-1],b=ring[i];
    if ((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) odd=!odd;
  }
  return odd;
}
export function waterPath(data,from,to) {
  const start=xy(from),end=xy(to);
  const span=Math.max(Math.abs(end[0]-start[0]),Math.abs(end[1]-start[1]));
  if (!span || span>75) throw Error('Pilih dua titik berbeda dalam wilayah pelayaran Indonesia.');
  const pad=Math.max(0.5,span*0.7);
  const west=Math.min(start[0],end[0])-pad,east=Math.max(start[0],end[0])+pad;
  const south=Math.min(start[1],end[1])-pad,north=Math.max(start[1],end[1])+pad;
  const edges=new Map(), bin=Math.max(0.04,span/55);
  function bins(a,b,fn) {
    for(let x=Math.floor(Math.min(a[0],b[0])/bin);x<=Math.floor(Math.max(a[0],b[0])/bin);x++)
      for(let j=Math.floor(Math.min(a[1],b[1])/bin);j<=Math.floor(Math.max(a[1],b[1])/bin);j++)
        if(fn(x+','+j)) return true;
    return false;
  }
  for(const feature of data.features) {
    const bbox=feature.bbox;
    if(bbox && (bbox[2]<west || bbox[0]>east || y(bbox[3])<south || y(bbox[1])>north)) continue;
    const g=feature.geometry;
    for(const polygon of g.type==='Polygon'?[g.coordinates]:g.coordinates) {
      const rings=polygon.map(r=>r.map(([x,lat])=>[x,y(lat)]));
      for(const [p,label] of [[start,'awal'],[end,'akhir']]) {
        if(inside(p,rings[0]) && !rings.slice(1).some(r=>inside(p,r)))
          throw Error('Titik '+label+' berada di daratan pada peta referensi. Geser pin ke sisi perairan jetty.');
      }
      for(const ring of rings) for(let i=1;i<ring.length;i++) {
        const a=ring[i-1],b=ring[i];
        if(!overlaps(a[0],b[0],west,east)||!overlaps(a[1],b[1],south,north)) continue;
        bins(a,b,key=>{if(!edges.has(key)) edges.set(key,[]);edges.get(key).push([a,b]);});
      }
    }
  }
  const clear=(a,b)=>!bins(a,b,key=>edges.get(key)?.some(([c,d])=>intersects(a,b,c,d)));
  if(clear(start,end)) return [from,to];
  for(const resolution of [85,180]) {
    const step=Math.max(east-west,north-south)/resolution;
    const cols=Math.ceil((east-west)/step)+1,rows=Math.ceil((north-south)/step)+1;
    const point=k=>[west+(k%cols)*step,south+Math.floor(k/cols)*step];
    const parent=new Int32Array(cols*rows).fill(-2),queue=[];
    function neighbors(p) {
      const x=Math.round((p[0]-west)/step),j=Math.round((p[1]-south)/step),out=[];
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++) {
        const col=x+dx,row=j+dy;
        if(col>=0&&col<cols&&row>=0&&row<rows)out.push(row*cols+col);
      }
      return out;
    }
    for(const k of neighbors(start)) if(clear(start,point(k))) {queue.push(k);parent[k]=-1;}
    const goals=new Set(neighbors(end).filter(k=>clear(point(k),end)));
    for(let head=0;head<queue.length;head++) {
      const k=queue[head],p=point(k);
      if(goals.has(k)) {
        const chain=[end];
        for(let n=k;n>=0;n=parent[n])chain.push(point(n));
        chain.push(start);chain.reverse();
        const path=[from];
        for(let i=0;i<chain.length-1;) {
          let j=chain.length-1;
          while(j>i+1&&!clear(chain[i],chain[j]))j--;
          path.push(j===chain.length-1?to:geographic(chain[j]));i=j;
        }
        return path;
      }
      for(const n of neighbors(p)) if(parent[n]===-2&&clear(p,point(n))) {parent[n]=k;queue.push(n);}
    }
  }
  throw Error('Jalur air belum ditemukan dalam cakupan dan resolusi garis pantai ini.');
}
