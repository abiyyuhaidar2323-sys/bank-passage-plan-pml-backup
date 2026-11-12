/* Chart presentation uses open geographic features, never synthetic aids. */
const chartTileCache=new Map();
function loadChartTile(z,x,y,signal){
 const key=z+'/'+x+'/'+y;
 if(signal?.aborted)return Promise.reject(new DOMException('Aborted','AbortError'));
 let entry=chartTileCache.get(key);
 if(!entry){
  const controller=new AbortController();entry={controller,users:0,settled:false};
  entry.promise=fetch('https://tiles.openwaters.io/seamap/'+key+'.pbf',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(18000)])}).then(async r=>{
   if(!r.ok)throw Error('Chart tile HTTP '+r.status);return decodeChartTile(await r.arrayBuffer(),z,x,y);
  }).then(data=>{entry.settled=true;return data;},error=>{entry.settled=true;if(chartTileCache.get(key)===entry)chartTileCache.delete(key);throw error;});
  chartTileCache.set(key,entry);if(chartTileCache.size>100)chartTileCache.delete(chartTileCache.keys().next().value);
 }
 entry.users++;
 return new Promise((resolve,reject)=>{
  let finished=false;
  function finish(fn,value){if(finished)return;finished=true;signal?.removeEventListener('abort',abort);entry.users--;if(!entry.users&&!entry.settled){entry.controller.abort();if(chartTileCache.get(key)===entry)chartTileCache.delete(key);}fn(value);}
  const abort=()=>finish(reject,new DOMException('Aborted','AbortError'));
  signal?.addEventListener('abort',abort,{once:true});entry.promise.then(data=>finish(resolve,data),error=>finish(reject,error));
 });
}
function createChartCoast(map,getFlags=()=>({areas:true}),getLandFill=()=> '#f6d17b'){
 const pane=map.createPane('chartCoast');pane.style.zIndex=240;pane.style.pointerEvents='none';
 const Coast=L.GridLayer.extend({createTile(coords,done){
  const tile=document.createElement('canvas'),ratio=Math.min(window.devicePixelRatio||1,2);tile.width=tile.height=256*ratio;
  tile.setAttribute('aria-label','Garis pantai dan perairan OpenStreetMap');
  tile._chartAbort=new AbortController();
  loadChartTile(coords.z,coords.x,coords.y,tile._chartAbort.signal).then(data=>{
   const ctx=tile.getContext('2d');ctx.scale(ratio,ratio);let count=0;
   for(const layer of ['land','wetland','water','waterway'])for(const f of data.features.filter(f=>f.layer===layer)){
    if(f.type===1)continue;const scale=256/f.extent;
    ctx.beginPath();for(const part of f.geometry){part.forEach(([x,y],i)=>i?ctx.lineTo(x*scale,y*scale):ctx.moveTo(x*scale,y*scale));if(f.type===3)ctx.closePath();}
    if(f.type===3){ctx.fillStyle=layer==='land'?getLandFill():layer==='wetland'?'#b7c795':'#bce6ed';ctx.fill('evenodd');count++;}
    // Do not stroke artificial clipped polygon edges at the tile boundary.
    ctx.beginPath();for(const part of f.geometry)for(let i=1;i<part.length;i++){
     const [a,b]=[part[i-1],part[i]],e=f.extent;
     if((a[0]<=0&&b[0]<=0)||(a[0]>=e&&b[0]>=e)||(a[1]<=0&&b[1]<=0)||(a[1]>=e&&b[1]>=e))continue;
     ctx.moveTo(a[0]*scale,a[1]*scale);ctx.lineTo(b[0]*scale,b[1]*scale);
    }
    ctx.strokeStyle=layer==='land'?'#8e957b':'#7ca7b3';ctx.lineWidth=layer==='waterway'?.65:.85;ctx.stroke();
   }
   tile.dataset.chartFeatures=count;done(null,tile);
  }).catch(()=>done(null,tile));return tile;
 }});
 const coast=new Coast({pane:'chartCoast',tileSize:256,minZoom:2,maxNativeZoom:12,maxZoom:19,updateWhenIdle:true,keepBuffer:2,updateWhenZooming:false});coast.on('tileunload',e=>e.tile._chartAbort?.abort());return coast;
}
function createChartLandBasemap(map, url, attribution) {
 const pane=map.createPane('chartLandBasemap');
 pane.style.zIndex=241;
 pane.style.pointerEvents='none';
 const LandBasemap=L.GridLayer.extend({
  createTile(coords, done) {
   const tile=document.createElement('canvas');
   tile.width=tile.height=256;
   tile.style.visibility='hidden';
   const finish=()=>{tile.style.visibility='';done(null,tile);};
   const controller=new AbortController();
   tile._chartAbort=controller;
   const maskZoom=Math.min(coords.z,12);
   const subdivision=2**(coords.z-maskZoom);
   const parentX=Math.floor(coords.x/subdivision);
   const parentY=Math.floor(coords.y/subdivision);
   const offsetX=(coords.x-parentX*subdivision)*256;
   const offsetY=(coords.y-parentY*subdivision)*256;

   loadChartTile(maskZoom,parentX,parentY,controller.signal).then(data=>{
    if(controller.signal.aborted)return;
    const context=tile.getContext('2d');
    if(!context){finish();return;}
    // Rasterize the same coastline used by the nautical chart, including holes.
    for(const layer of ['land','water']){
     context.globalCompositeOperation=layer==='land'?'source-over':'destination-out';
     for(const feature of data.features){
      if(feature.layer!==layer||feature.type!==3)continue;
      const scale=256*subdivision/feature.extent;
      context.beginPath();
      for(const ring of feature.geometry){
       ring.forEach(([x,y],i)=>{
        const px=x*scale-offsetX,py=y*scale-offsetY;
        if(i)context.lineTo(px,py);
        else context.moveTo(px,py);
       });
       context.closePath();
      }
      context.fill('evenodd');
     }
    }
    const pixels=context.getImageData(0,0,256,256).data;
    // Avoid requesting OpenStreetMap tiles for open water.
    if(!pixels.some((value,index)=>index%4===3&&value>0)){finish();return;}
    const image=new Image();
    image.onload=()=>{
     if(controller.signal.aborted)return;
     context.globalCompositeOperation='source-in';
     context.drawImage(image,0,0,256,256);
     finish();
    };
    image.onerror=()=>{
     if(controller.signal.aborted)return;
     context.clearRect(0,0,256,256);
     finish();
    };
    controller.signal.addEventListener('abort',()=>{image.onload=image.onerror=null;image.removeAttribute('src');},{once:true});
    image.src=L.Util.template(url,coords);
   }).catch(()=>{
    if(controller.signal.aborted)return;
    tile.getContext('2d')?.clearRect(0,0,256,256);
    finish();
   });
   return tile;
  }
 });
 const layer=new LandBasemap({pane:'chartLandBasemap',attribution,minZoom:2,maxZoom:19,
  updateWhenIdle:true,updateWhenZooming:false,keepBuffer:1});
 layer.on('tileunload',event=>event.tile._chartAbort?.abort());
 return layer;
}
function chartSymbol(tags){
 const type=String(tags['seamark:type']||'unknown'),buoy=type.startsWith('buoy'),beacon=type.startsWith('beacon'),light=type.startsWith('light')||tags.man_made==='lighthouse';
 const category=tags['seamark:'+type+':category']||tags.category||'',raw=tags['seamark:'+type+':colour']||'',palette={red:'#d73848',green:'#158451',yellow:'#e9c734',black:'#1f2630',white:'#fff'};
 const colors=raw.split(';').map(c=>palette[c]).filter(Boolean),color=colors[0]||'#ece9db';
 let glyph='',top='';
 if(buoy){
  const shape=tags['seamark:'+type+':shape']||'';
  glyph=shape==='conical'?'<path d="M9 25l7-15 7 15z"/>':shape==='can'?'<path d="M10 13h12v12h-12z"/>':'<path d="M8 25l4-9h8l4 9zM16 7v9"/>';
  if(colors.length>1)glyph+='<path d="M10 21h12v4h-12z" fill="'+colors[1]+'" stroke="none"/>';
  if(type==='buoy_cardinal'||type==='beacon_cardinal'){
   const tri=(y,down)=>'<path d="M12 '+(down?y:y+5)+'l4 '+(down?5:-5)+' 4 '+(down?-5:5)+'z" fill="#23242a" stroke="none"/>';
   top=category==='north'?tri(0,false)+tri(6,false):category==='south'?tri(0,true)+tri(6,true):category==='east'?tri(0,false)+tri(6,true):category==='west'?tri(0,true)+tri(6,false):'';
  }
  if(type.includes('isolated_danger'))top='<circle cx="16" cy="3" r="2.2" fill="#222"/><circle cx="16" cy="9" r="2.2" fill="#222"/>';
  if(type.includes('safe_water'))top='<circle cx="16" cy="5" r="3" fill="#d73848"/>';
  if(type.includes('special'))top='<path d="M12 2l8 8m0-8l-8 8" stroke="#b69c12" stroke-width="2"/>';
 }else if(beacon){glyph='<path d="M11 25l4-16h2l4 16M16 9v-6M10 25h12" fill="none"/><path d="M11 2h10v7h-10z"/>';
 }else if(light){glyph='<path d="M11 26l3-15h4l3 15zM12 7h8v5h-8z" fill="#faf5da"/><path d="M16 1v3M5 9h4M23 9h4M7 1l4 4M25 1l-4 4" stroke="#a62c85"/><circle cx="16" cy="8" r="2" fill="#bd3b9b"/>';
 }else if(/rock|wreck|obstruction/.test(type)){glyph='<path d="M8 9l16 16M8 25l16-16M16 6v22M5 17h22" fill="none"/>';
 }else if(/platform/.test(type)){glyph='<path d="M7 13h18v9h-18zM11 22l-2 6M21 22l2 6M16 13v-9" fill="#e6d2da"/>';
 }else if(/pilot/.test(type)){glyph='<circle cx="16" cy="16" r="10" fill="#fff"/><path d="M10 16h12M16 10v12" stroke="#b32791" stroke-width="3"/>';
 }else if(/pile/.test(type)){glyph='<path d="M13 5h6v23h-6z" fill="#68605a"/>';
 }else if(/mooring/.test(type)){glyph='<circle cx="16" cy="13" r="5" fill="#fff"/><path d="M16 18v8M10 26h12" fill="none"/>';
 }else if(/anchorage/.test(type)){glyph='<path d="M16 5v20M10 10h12M7 21q9 11 18 0M5 21h6M21 21h6" fill="none"/><circle cx="16" cy="5" r="3" fill="none"/>';
 }else if(/harbour/.test(type)){glyph='<circle cx="16" cy="16" r="10" fill="#fff"/><path d="M11 9v14M21 9v14M11 16h10" fill="none"/>';
 }else if(/landmark|tower/.test(type)){glyph='<path d="M9 27h14M12 27l3-19h2l3 19M12 20h8M13 15h6M14 10h4" fill="none"/><circle cx="16" cy="5" r="2"/>';
 }else if(/signal_station|radar_transponder|radio_station|fog_signal/.test(type)){glyph='<path d="M12 27l3-18h2l3 18M10 27h12M13 20h6M14 14h4" fill="none"/><circle cx="16" cy="6" r="2"/><path d="M9 5q-4 5 0 10M23 5q4 5 0 10" fill="none"/>';
 }else if(/notice/.test(type)){glyph='<path d="M10 27V7h12v14H10" fill="#fff"/><path d="M14 11h4M14 15h4" fill="none"/>';
 }else if(/bridge|gate/.test(type)){glyph='<path d="M5 24h22M7 24V12M25 24V12M7 17q9-10 18 0" fill="none"/>';
 }else return '';
 if(beacon&&type.includes('cardinal')){const tri=(y,down)=>'<path d="M12 '+(down?y:y+5)+'l4 '+(down?5:-5)+' 4 '+(down?-5:5)+'z" fill="#23242a" stroke="none"/>';top=category==='north'?tri(0,false)+tri(6,false):category==='south'?tri(0,true)+tri(6,true):category==='east'?tri(0,false)+tri(6,true):category==='west'?tri(0,true)+tri(6,false):'';}
 const topShape=tags['seamark:topmark:shape'];
 if((buoy||beacon)&&topShape){const shapes={cone:'<path d="M12 8l4-7 4 7z"/>','cone, point up':'<path d="M12 8l4-7 4 7z"/>','cone, point down':'<path d="M12 1l4 7 4-7z"/>',sphere:'<circle cx="16" cy="4" r="3"/>',cylinder:'<path d="M13 1h6v7h-6z"/>','x-shape':'<path d="M12 1l8 8m0-8l-8 8" fill="none"/>'};if(shapes[topShape])top=shapes[topShape];}
 const waterline=buoy||beacon||light||/rock|wreck|obstruction|platform|mooring|anchorage|harbour|pilot/.test(type)?'<path d="M7 28q4-2 9 0t9 0" stroke="#58676b" stroke-width=".8" fill="none"/>':'';
 return '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><g fill="'+color+'" stroke="'+(/harbour|anchorage/.test(type)?'#a3338f':'#252b31')+'" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">'+glyph+top+waterline+'</g></svg>';
}
function chartLightDescription(tags){
 const get=key=>tags['seamark:light:'+key]??tags['seamark:light:1:'+key];
 const character=get('character'),period=get('period'),height=get('height'),range=get('range')||tags.range;
 return [character,period?period+'s':null,height?height+'m':null,range?range+'M':null].filter(Boolean).join(' ');
}
