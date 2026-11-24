importScripts('weather-field.js?v=12-38');

self.onmessage = ({data}) => {
 const {grid,mask,maskWidth,maskHeight,width,height,step,latitudes,longitudes,worldSize,origin,radius}=data;
 function isSea(x,y){
  const ix=Math.floor(x),iy=Math.floor(y);
  return ix>=0&&iy>=0&&ix<maskWidth&&iy<maskHeight&&mask[(iy*maskWidth+ix)*4+3]>250;
 }
 function project(lat,lon){
  const sin=Math.sin(Math.max(-85.0511287798,Math.min(85.0511287798,lat))*Math.PI/180);
  return [Math.round(worldSize*(lon/360+.5))-origin.x,
   Math.round(worldSize*(.5-Math.log((1+sin)/(1-sin))/(4*Math.PI)))-origin.y];
 }
 function connected(x,y,a,b,allowOutside=false){
  const steps=Math.max(1,Math.ceil(Math.hypot(a-x,b-y)/3));
  for(let i=0;i<=steps;i++){
   const fraction=i/steps,px=x+(a-x)*fraction,py=y+(b-y)*fraction;
   if(allowOutside&&(px<0||py<0||px>=maskWidth||py>=maskHeight))continue;
   if(!isSea(px,py))return false;
  }
  return true;
 }
 const sample=self.PMLWeatherField.gridField(grid,(lat,lon,toLat,toLon)=>{
  const [x,y]=project(lat,lon),[a,b]=project(toLat,toLon);
  return connected(x,y,a,b,true);
 });
 const cells=new Array(width*height),water=new Uint8Array(cells.length);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*width+x;
  water[i]=isSea(x*step,y*step)?1:0;
  cells[i]=water[i]?sample(latitudes[y],longitudes[x]):null;
 }
 const display=self.PMLWeatherField.coastalDisplay(cells,width,height,water,(i,j)=>
  connected(i%width*step,Math.floor(i/width)*step,j%width*step,Math.floor(j/width)*step),radius);
 self.postMessage(display);
};
