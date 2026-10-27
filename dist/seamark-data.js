/* Minimal MVT point decoder for openly licensed Open Waters/OSM seamarks. */
function mvtFields(bytes){
 const out=[];let at=0;const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 function number(){let n=0,s=0,b;do{if(at>=bytes.length||s>49)throw Error('Invalid MVT');b=bytes[at++];n+=(b&127)*2**s;s+=7;}while(b&128);return n;}
 while(at<bytes.length){const key=number(),wire=key&7;let value;
  if(wire===0)value=number();else if(wire===2){const n=number();value=bytes.subarray(at,at+n);at+=n;}
  else if(wire===1){value=view.getFloat64(at,true);at+=8;}else if(wire===5){value=view.getFloat32(at,true);at+=4;}else throw Error('Unsupported MVT');
  out.push({id:key>>3,wire,value});
 }return out;
}
function mvtPacked(bytes){let at=0,out=[];while(at<bytes.length){let v=0,s=0,b;do{b=bytes[at++];v+=(b&127)*2**s;s+=7;}while(b&128);out.push(v);}return out;}
function decodeSeamarks(buffer,z,tx,ty){
 const text=new TextDecoder(),points=[];
 for(const layer of mvtFields(new Uint8Array(buffer)).filter(f=>f.id===3)){
  const fields=mvtFields(layer.value),name=text.decode(fields.find(f=>f.id===1)?.value);
  if(name!=='seamark'&&name!=='light')continue;
  const keys=fields.filter(f=>f.id===3).map(f=>text.decode(f.value));
  const values=fields.filter(f=>f.id===4).map(f=>{const v=mvtFields(f.value)[0];return v?.id===1?text.decode(v.value):v?.value;});
  const extent=fields.find(f=>f.id===5)?.value||4096;
  for(const feature of fields.filter(f=>f.id===2)){
   const f=mvtFields(feature.value);if(f.find(v=>v.id===3)?.value!==1)continue;
   const packed=f.find(v=>v.id===2),tags={};if(packed){const t=mvtPacked(packed.value);for(let i=0;i<t.length;i+=2)tags[keys[t[i]]]=values[t[i+1]];}
   const raw=f.find(v=>v.id===4);if(!raw)continue;const geom=mvtPacked(raw.value);let x=0,y=0;
   for(let i=0;i<geom.length;){const command=geom[i++],id=command&7,count=command>>3;if(id!==1)break;
    for(let j=0;j<count;j++){const a=geom[i++],b=geom[i++];x+=(a>>>1)^-(a&1);y+=(b>>>1)^-(b&1);
     const lon=(tx+x/extent)/2**z*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*(ty+y/extent)/2**z)))*180/Math.PI;
     const subtype=String(tags['seamark:type']||tags.subtype||tags.type||'');
     if(!/buoy|beacon|light|harbour|anchorage|pilot/i.test(subtype))continue;
     tags['seamark:type']=subtype;const color=tags.color||tags.light_color;if(color)tags['seamark:'+subtype+':colour']=color;
     points.push({lat,lon,tags,id:tags.osm_id||f.find(v=>v.id===1)?.value});
    }
   }
  }
 }return points;
}
