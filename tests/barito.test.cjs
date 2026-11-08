const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const manifest=JSON.parse(fs.readFileSync('public/barito-v1/manifest.json'));
test('Barito static assets exactly match extracted TMS to XYZ digest and count',()=>{
 const hash=crypto.createHash('sha256');let count=0,bytes=0;
 for(const [z,keys]of Object.entries(manifest.tiles))for(const key of keys){const tile=fs.readFileSync('public/barito-v1/'+z+'/'+key+'.jpg');assert.equal(tile.subarray(0,3).toString('hex'),'ffd8ff');hash.update(z+'/'+key+'\n');hash.update(tile);count++;bytes+=tile.length;}
 assert.equal(count,16651);assert.equal(count,manifest.tileCount);assert.equal(bytes,manifest.tileBytes);assert.equal(hash.digest('hex'),manifest.tileDigest);assert.equal(manifest.scheme,'xyz');
});
test('Barito layer skips missing tiles, remains below route pane, supports overzoom and late switches',async()=>{
 const requests=[],statuses=[],added=[],removed=[];let resolve;const response=new Promise(r=>resolve=r);let options,methods;
 const L={Util:{emptyImageUrl:'empty'},TileLayer:{prototype:{_isValidTile(){return true;}},extend(m){methods=m;return class{constructor(url,o){options=o;this.url=url;}on(){}addTo(){added.push(this);}};}}};
 const context={L,fetch:async url=>{requests.push(url);return {ok:true,json:()=>response};}};vm.runInNewContext(fs.readFileSync('public/barito-layer.js','utf8'),context);
 const map={createPane:()=>({style:{}}),removeLayer:l=>removed.push(l),fitBounds(){},getZoom:()=>11},b=context.PMLBarito.create(map,s=>statuses.push(s));
 const pending=b.activate();b.deactivate();resolve(manifest);await pending;assert.equal(added.length,0);await b.activate();assert.equal(added.length,1);assert.equal(requests.length,1);assert.equal(options.pane,'baritoImagery');assert.equal(options.maxNativeZoom,18);assert.equal(options.maxZoom,19);assert.equal(options.noWrap,true);
 const [x,y]=manifest.tiles['10'][0].split('/').map(Number);assert.equal(methods._isValidTile({z:10,x,y}),true);assert.equal(methods._isValidTile({z:10,x:0,y:0}),false);b.deactivate();assert.equal(removed.length,1);
});
