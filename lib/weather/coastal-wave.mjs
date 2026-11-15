const radians=Math.PI/180;
const wrap=lon=>((lon+180)%360+360)%360-180;
const maxNm=10;

export function waveDistanceNm(a,b){
  const h=Math.sin((b.lat-a.lat)*radians/2)**2+
    Math.cos(a.lat*radians)*Math.cos(b.lat*radians)*Math.sin(wrap(b.lon-a.lon)*radians/2)**2;
  return 3440.065*2*Math.asin(Math.min(1,Math.sqrt(h)));
}

export function coastalWaveCells(point,latitudes,longitudes){
  const cells=[];
  for(const [row,lat] of latitudes){
    if(Math.abs(lat-point.lat)>maxNm/59)continue;
    for(const [col,lon] of longitudes){
      const nm=waveDistanceNm(point,{lat,lon});
      if(nm<=maxNm)cells.push({row,col,lat,lon,nm});
    }
  }
  return cells.sort((a,b)=>a.nm-b.nm);
}

function intersects(a,b,c,d){
  const side=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  for(let axis=0;axis<2;axis++){
    if(Math.max(a[axis],b[axis])<Math.min(c[axis],d[axis])||
      Math.max(c[axis],d[axis])<Math.min(a[axis],b[axis]))return false;
  }
  return side(a,b,c)*side(a,b,d)<=0&&side(c,d,a)*side(c,d,b)<=0;
}

export function connectedWater(land,point,candidate){
  const a=[0,point.lat],b=[wrap(candidate.lon-point.lon),candidate.lat];
  const south=Math.min(a[1],b[1]),north=Math.max(a[1],b[1]);
  const west=Math.min(a[0],b[0]),east=Math.max(a[0],b[0]);
  for(const feature of land.features){
    const box=feature.bbox;
    if(box){
      if(box[3]<south||box[1]>north)continue;
      const left=wrap(box[0]-point.lon),right=left+box[2]-box[0];
      if(![-360,0,360].some(shift=>right+shift>=west&&left+shift<=east))continue;
    }
    const {type,coordinates}=feature.geometry;
    for(const polygon of type==='Polygon'?[coordinates]:type==='MultiPolygon'?coordinates:[]){
      let inside=false;
      for(const ring of polygon){
        for(let i=0,j=ring.length-1;i<ring.length;j=i++){
          const c=[wrap(ring[j][0]-point.lon),ring[j][1]],d=[wrap(ring[i][0]-point.lon),ring[i][1]];
          if(Math.abs(c[0]-d[0])>180)continue;
          if(intersects(a,b,c,d))return false;
          if((c[1]>a[1])!==(d[1]>a[1])&&a[0]<(d[0]-c[0])*(a[1]-c[1])/(d[1]-c[1])+c[0])inside=!inside;
        }
      }
      if(inside)return false;
    }
  }
  return true;
}

let landMask;
export async function loadWaveLandMask(origin,context){
  if(landMask)return landMask;
  context.waveLandMask??=(async()=>{
    const response=await fetch(new URL('/land.json.gz',origin),{signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw Error('Peta batas darat–laut tidak tersedia');
    const bytes=new Uint8Array(await response.arrayBuffer());
    const body=bytes[0]===31&&bytes[1]===139?
      new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))):
      new Response(bytes);
    const data=await body.json();
    if(!Array.isArray(data.features)||!data.features.length)throw Error('Peta batas darat–laut tidak valid');
    landMask=data;
    return data;
  })();
  return context.waveLandMask;
}
