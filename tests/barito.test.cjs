const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const manifest=JSON.parse(fs.readFileSync('public/barito-v2/manifest.json'));
test('Barito original JPEGs match digest after TMS to XYZ packing; every pack <=8MiB',()=>{
 const hash=crypto.createHash('sha256'),packs=new Map();let count=0,bytes=0;
 for(const [key,[part,start,length]]of Object.entries(manifest.entries)){
  if(!packs.has(part)){const pack=fs.readFileSync('public/barito-v2/pack-'+String(part).padStart(2,'0')+'.bin');assert.ok(pack.length<=8388608);packs.set(part,pack);}
  const tile=packs.get(part).subarray(start,start+length);assert.equal(tile.length,length);assert.equal(tile.subarray(0,3).toString('hex'),'ffd8ff');hash.update(key+'\n');hash.update(tile);count++;bytes+=tile.length;
 }
 assert.equal(count,16651);assert.equal(count,manifest.tileCount);assert.equal(bytes,manifest.tileBytes);assert.equal(hash.digest('hex'),manifest.tileDigest);assert.equal(manifest.scheme,'xyz');
});
test('Barito layer skips missing tiles, stays below route pane, supports overzoom and late switches',async()=>{
 const requests=[],added=[],removed=[];let resolve;const response=new Promise(r=>resolve=r);let options,methods;
 const L={GridLayer:{prototype:{_isValidTile(){return true;}},extend(m){methods=m;return class{constructor(o){options=o;}on(){}addTo(){added.push(this);}};}}};
 const context={L,fetch:async url=>{requests.push(url);return {ok:true,json:()=>response};}};vm.runInNewContext(fs.readFileSync('public/barito-layer.js','utf8'),context);
 const map={createPane:()=>({style:{}}),removeLayer:l=>removed.push(l),fitBounds(){},getZoom:()=>11},b=context.PMLBarito.create(map,()=>{});
 const pending=b.activate();b.deactivate();resolve(manifest);await pending;assert.equal(added.length,0);await b.activate();assert.equal(added.length,1);assert.equal(requests.length,1);assert.equal(options.pane,'baritoImagery');assert.equal(options.maxNativeZoom,18);assert.equal(options.maxZoom,19);assert.equal(options.noWrap,true);
 const [x,y]=manifest.tiles['10'][0].split('/').map(Number);assert.equal(methods._isValidTile({z:10,x,y}),true);assert.equal(methods._isValidTile({z:10,x:0,y:0}),false);b.deactivate();assert.equal(removed.length,1);
});
test('HTTP Range reads only requested JPEG bytes, bounded full-pack fallback, invalid ranges and aborts rejected',async()=>{
 let mode=206,calls=0;const context={DOMException,fetch:async(url,options)=>{calls++;assert.equal(options.headers.Range,'bytes=2-4');if(mode===206)return new Response(new Uint8Array([3,4,5]),{status:206,headers:{'content-range':'bytes 2-4/8'}});if(mode===200)return new Response(new Uint8Array([1,2,3,4,5,6,7,8]));return new Response(new Uint8Array([1,2]),{status:206,headers:{'content-range':'bytes 0-1/8'}});}};
 vm.runInNewContext(fs.readFileSync('public/barito-layer.js','utf8'),context);const read=context.PMLBarito.readTile;
 assert.deepEqual([...new Uint8Array(await read([0,2,3]))],[3,4,5]);mode=200;assert.deepEqual([...new Uint8Array(await read([1,2,3]))],[3,4,5]);const n=calls;assert.deepEqual([...new Uint8Array(await read([1,2,3]))],[3,4,5]);assert.equal(calls,n);mode=0;await assert.rejects(()=>read([2,2,3]),/Rentang/);
 const control=new AbortController();control.abort();await assert.rejects(()=>read([1,2,3],control.signal),/Aborted/);
});
