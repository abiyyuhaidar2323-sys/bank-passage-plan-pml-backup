/* MVT decoder for openly licensed Open Waters/OSM chart features. No WebGL. */
function mvtFields(bytes){
 const out=[];let at=0;const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 function number(){let n=0,s=0,b;do{if(at>=bytes.length||s>49)throw Error('Invalid MVT');b=bytes[at++];n+=(b&127)*2**s;s+=7;}while(b&128);return n;}
 while(at<bytes.length){const key=number(),wire=key&7;let value;
  if(wire===0)value=number();else if(wire===2){const n=number();if(at+n>bytes.length)throw Error('Truncated MVT');value=bytes.subarray(at,at+n);at+=n;}
  else if(wire===1){value=view.getFloat64(at,true);at+=8;}else if(wire===5){value=view.getFloat32(at,true);at+=4;}else throw Error('Unsupported MVT');
  out.push({id:key>>3,wire,value});
 }return out;
}
function mvtPacked(bytes){let at=0,out=[];while(at<bytes.length){let v=0,s=0,b;do{if(at>=bytes.length||s>49)throw Error('Invalid packed MVT');b=bytes[at++];v+=(b&127)*2**s;s+=7;}while(b&128);out.push(v);}return out;}
function chartGeometry(raw,type){
 const g=mvtPacked(raw),parts=[];let x=0,y=0,part;
 for(let i=0;i<g.length;){const command=g[i++],id=command&7,count=command>>3;if(!count)throw Error('Invalid geometry');
  if(id===7){if(part?.length)part.push(part[0]);continue;}
  if(id!==1&&id!==2)throw Error('Unsupported geometry');
  for(let j=0;j<count;j++){if(i+1>=g.length)throw Error('Truncated geometry');const a=g[i++],b=g[i++];x+=(a>>>1)^-(a&1);y+=(b>>>1)^-(b&1);
   if(id===1&&(type!==1||!part)){part=[];parts.push(part);}if(!part)throw Error('Missing geometry origin');part.push([x,y]);
  }
 }return parts;
}
function chartLatLon(x,y,extent,z,tx,ty){return {lon:(tx+x/extent)/2**z*360-180,lat:Math.atan(Math.sinh(Math.PI*(1-2*(ty+y/extent)/2**z)))*180/Math.PI};}
function decodeChartTile(buffer,z,tx,ty){
 const text=new TextDecoder(),features=[],points=[];
 for(const layer of mvtFields(new Uint8Array(buffer)).filter(f=>f.id===3)){
  const fields=mvtFields(layer.value),name=text.decode(fields.find(f=>f.id===1)?.value);
  if(!['land','water','waterway','sea_area','wetland','seamark','light','contours','soundings','depare'].includes(name))continue;
  const keys=fields.filter(f=>f.id===3).map(f=>text.decode(f.value));
  const values=fields.filter(f=>f.id===4).map(f=>{const v=mvtFields(f.value)[0];return v?.id===1?text.decode(v.value):v?.id===6?(v.value%2?-(v.value+1)/2:v.value/2):v?.value;});
  const extent=fields.find(f=>f.id===5)?.value||4096;
  for(const feature of fields.filter(f=>f.id===2)){
   const f=mvtFields(feature.value),type=f.find(v=>v.id===3)?.value;
   const packed=f.find(v=>v.id===2),tags={};if(packed){const t=mvtPacked(packed.value);for(let i=0;i<t.length;i+=2)tags[keys[t[i]]]=values[t[i+1]];}
   const raw=f.find(v=>v.id===4);if(!raw)continue;const geometry=chartGeometry(raw.value,type),id=tags.osm_id||f.find(v=>v.id===1)?.value;
   features.push({layer:name,type,tags,geometry,extent,id});
   if(type!==1||!['light','seamark','sea_area'].includes(name))continue;
   for(const part of geometry)for(const [x,y] of part){
     const {lat,lon}=chartLatLon(x,y,extent,z,tx,ty);
     const subtype=String(tags['seamark:type']||tags.subtype||tags.type||'');
     if(name!=='sea_area'&&!/buoy|beacon|light|harbour|anchorage|pilot|rock|wreck|obstruction|platform|pile|mooring|landmark|signal_station|radar_transponder|radio_station|fog_signal|notice|bridge|gate|shoreline_construction/i.test(subtype))continue;
     const normalized={...tags,'seamark:type':subtype};
     // Do not invent IALA colours or light characteristics absent from the source.
     const color=tags.color||tags.light_color;if(color&&!normalized['seamark:'+subtype+':colour'])normalized['seamark:'+subtype+':colour']=color;
     points.push({lat,lon,tags:normalized,id,layer:name});
   }
  }
 }return {features,points};
}
function decodeSeamarks(buffer,z,x,y){return decodeChartTile(buffer,z,x,y).points.filter(p=>p.layer!=='sea_area');}
