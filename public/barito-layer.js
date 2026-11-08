/* Original JPEG payloads, packed once from TMS to XYZ; read only the tile range. */
(function(root){
 const credit='Citra offline Barito · tanggal citra belum diketahui',packCache=new Map();
 function available(manifest,z,x,y){return Boolean(manifest.entries[z+'/'+x+'/'+y]);}
 async function readTile(entry,signal){
  const [part,start,length]=entry,url='/barito-v2/pack-'+String(part).padStart(2,'0')+'.bin';
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  if(packCache.has(part))return packCache.get(part).slice(start,start+length);
  const r=await fetch(url,{headers:{Range:'bytes='+start+'-'+(start+length-1)},signal,cache:'force-cache'});
  if(!r.ok)throw Error('Citra HTTP '+r.status);
  const size=Number(r.headers.get('content-length'));
  if(size>8388608){await r.body?.cancel();throw Error('Paket citra terlalu besar');}
  const bytes=await r.arrayBuffer();if(bytes.byteLength>8388608)throw Error('Paket citra terlalu besar');
  if(r.status===206){
   const match=r.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
   if(!match||+match[1]!==start||+match[2]!==start+length-1||bytes.byteLength!==length)throw Error('Rentang tile tidak lengkap');
   return bytes;
  }
  // Hosts that omit Range may return one <=8MiB pack, never the whole chart.
  if(r.status!==200||start+length>bytes.byteLength)throw Error('Paket citra tidak lengkap');
  packCache.set(part,bytes);while(packCache.size>2)packCache.delete(packCache.keys().next().value);
  return bytes.slice(start,start+length);
 }
 function create(map,onStatus){
  const pane=map.createPane('baritoImagery');pane.style.zIndex=260;pane.style.pointerEvents='none';
  let promise=null,layer=null,serial=0,enabled=false,running=0;const queue=[];
  async function scheduled(entry,signal){
   if(running>=4)await new Promise(resolve=>queue.push(resolve));
   running++;try{return await readTile(entry,signal);}finally{running--;queue.shift()?.();}
  }
  async function activate(){
   enabled=true;const id=++serial;onStatus('Satelit Alur Barito · memuat citra…');
   try{
    if(!promise)promise=fetch('/barito-v2/manifest.json',{cache:'force-cache'}).then(r=>{if(!r.ok)throw Error('manifest');return r.json();}).catch(e=>{promise=null;throw e;});
    const manifest=await promise;if(!enabled||id!==serial)return;
    if(!layer){
     const Tiles=L.GridLayer.extend({
      _isValidTile(coords){return L.GridLayer.prototype._isValidTile.call(this,coords)&&available(manifest,coords.z,coords.x,coords.y);},
      createTile(coords,done){
       const img=document.createElement('img'),control=new AbortController();img.alt='Citra offline Alur Barito';img.width=img.height=256;img._baritoAbort=control;
       scheduled(manifest.entries[coords.z+'/'+coords.x+'/'+coords.y],control.signal).then(bytes=>{
        if(control.signal.aborted)return;
        const url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));img._baritoUrl=url;
        img.onload=()=>{URL.revokeObjectURL(url);img._baritoUrl=null;done(null,img);};
        img.onerror=()=>{URL.revokeObjectURL(url);img._baritoUrl=null;done(Error('Gambar citra tidak valid'),img);};img.src=url;
       }).catch(error=>{if(!control.signal.aborted)done(error,img);});return img;
      }
     });
     layer=new Tiles({pane:'baritoImagery',className:'barito-imagery-tile',minZoom:10,maxNativeZoom:18,maxZoom:19,
      bounds:[[manifest.bounds[1],manifest.bounds[0]],[manifest.bounds[3],manifest.bounds[2]]],
      noWrap:true,updateWhenIdle:true,keepBuffer:1,attribution:credit});
     layer.on('tileunload',e=>{e.tile._baritoAbort?.abort();if(e.tile._baritoUrl)URL.revokeObjectURL(e.tile._baritoUrl);});
     layer.on('tileerror',()=>{if(enabled)onStatus('Sebagian citra Barito gagal dimuat · peta dasar tetap tersedia');});
    }
    focus();layer.addTo(map);onStatus(credit);
   }catch{if(enabled&&id===serial)onStatus('Citra Barito gagal dimuat · peta dasar tetap tersedia. Pilih ulang untuk mencoba.');}
  }
  function focus(){map.fitBounds([[-3.68,114.40],[-3.23,114.73]],{padding:[32,32],maxZoom:11,animate:false});if(map.getZoom()<10)map.setZoom(10);}
  return {activate,deactivate(){enabled=false;serial++;if(layer)map.removeLayer(layer);},focus};
 }
 root.PMLBarito={create,available,credit,readTile};
})(typeof window!=='undefined'?window:globalThis);
