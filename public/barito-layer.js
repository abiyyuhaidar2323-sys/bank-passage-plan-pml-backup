/* Offline Barito imagery. Original JPEGs, extracted once from TMS into XYZ.
 * No SQLite, entire chart download, or external imagery server at runtime.
 */
(function(root){
 const credit='Citra offline Barito · tanggal citra belum diketahui';
 function available(manifest,z,x,y){return manifest.tiles?.[String(z)]?.includes(x+'/'+y)??false;}
 function create(map,onStatus){
  const pane=map.createPane('baritoImagery');pane.style.zIndex=260;pane.style.pointerEvents='none';
  let promise=null,layer=null,serial=0,enabled=false;
  async function activate(){
   enabled=true;const id=++serial;onStatus('Satelit Alur Barito · memuat citra…');
   try{
    if(!promise)promise=fetch('/barito-v1/manifest.json',{cache:'force-cache'}).then(r=>{if(!r.ok)throw Error('manifest');return r.json();}).catch(e=>{promise=null;throw e;});
    const manifest=await promise;if(!enabled||id!==serial)return;
    if(!layer){
     const present=new Set(Object.entries(manifest.tiles).flatMap(([z,keys])=>keys.map(key=>z+'/'+key)));
     const Tiles=L.TileLayer.extend({
      _isValidTile(coords){return L.TileLayer.prototype._isValidTile.call(this,coords)&&present.has(coords.z+'/'+coords.x+'/'+coords.y);}
     });
     layer=new Tiles('/barito-v1/{z}/{x}/{y}.jpg',{
      pane:'baritoImagery',className:'barito-imagery-tile',minZoom:10,maxNativeZoom:18,maxZoom:19,
      bounds:[[manifest.bounds[1],manifest.bounds[0]],[manifest.bounds[3],manifest.bounds[2]]],
      noWrap:true,updateWhenIdle:true,keepBuffer:1,detectRetina:false,errorTileUrl:L.Util.emptyImageUrl,
      attribution:credit
     });
     layer.on('tileerror',()=>{if(enabled)onStatus('Sebagian citra Barito gagal dimuat · peta dasar tetap tersedia');});
    }
    focus();layer.addTo(map);onStatus(credit);
   }catch{if(enabled&&id===serial)onStatus('Citra Barito gagal dimuat · peta dasar tetap tersedia. Pilih ulang untuk mencoba.');}
  }
  function focus(){
   // Opening view covers the estuary and Banjarmasin inside the actual chart.
   map.fitBounds([[-3.68,114.40],[-3.23,114.73]],{padding:[32,32],maxZoom:11,animate:false});
   if(map.getZoom()<10)map.setZoom(10);
  }
  return {activate,deactivate(){enabled=false;serial++;if(layer)map.removeLayer(layer);},focus};
 }
 root.PMLBarito={create,available,credit};
})(typeof window!=='undefined'?window:globalThis);
