const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('panning keeps particles rendering and preserves the visible frame during a slow refresh',async()=>{
 const handlers={},timers=[],frames=new Map();let next=0,draws=0,anchors=0,slow=false;
 const context={setTransform(){},clearRect(){draws++},drawImage(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},save(){},restore(){},fillRect(){},closePath(){},fill(){},rect(){},clip(){},putImageData(){},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4).fill(255)}}};
 const els=new Map(),created=[];function el(){const node={style:{},hidden:false,value:'0',dataset:{},classList:{add(){},toggle(){}},setAttribute(){},append(){},replaceChildren(){},insertAdjacentHTML(){},insertBefore(){},addEventListener(){},getContext(){return context},querySelector(q){return get(q)},querySelectorAll(){return []}};return node;}function get(q){if(!els.has(q))els.set(q,el());return els.get(q);}
 const bounds={pad(){return this},getNorth:()=>-3,getSouth:()=>-5,getWest:()=>110,getEast:()=>114};
 const map={getZoom:()=>6,getPixelBounds:()=>({min:{x:0,y:0}}),unproject:([x,y])=>({lat:-3-y/32,lng:110+x/16}),containerPointToLatLng:([x,y])=>({lat:-3-y/32,lng:110+x/16}),createPane:()=>el(),getSize:()=>({x:64,y:64}),getBounds:()=>bounds,getContainer:()=>el(),on(names,fn){for(const n of names.split(' '))(handlers[n]??=[]).push(fn)},containerPointToLayerPoint:()=>({x:0,y:0}),latLngToContainerPoint:([lat,lon])=>({x:(lon-110)*16,y:(-3-lat)*32})};
 const c={map,document:{hidden:false,head:el(),createElement:()=>{const n=el();created.push(n);return n},querySelector:get,getElementById:get,addEventListener(){}},window:{},innerWidth:1000,devicePixelRatio:1,matchMedia:()=>({matches:false}),AbortController,AbortSignal,URLSearchParams,Uint8ClampedArray,Date,Math,setTimeout(fn,ms){timers.push({fn,ms});return timers.length},clearTimeout(){},setInterval(){},clearInterval(){},requestAnimationFrame(fn){frames.set(++next,fn);return next},cancelAnimationFrame(id){frames.delete(id)},L:{DomEvent:{disableClickPropagation(){},disableScrollPropagation(){}},DomUtil:{setPosition(){anchors++}}},fetch:async url=>{if(url==='land.json')return {ok:true,json:async()=>({features:[]})};if(slow)return new Promise(()=>{});const q=new URLSearchParams(String(url).split('?')[1]),lats=q.get('latitude').split(',').map(Number),lons=q.get('longitude').split(',').map(Number);return {ok:true,json:async()=>lats.map((lat,i)=>({latitude:lat,longitude:lons[i],location_id:i,hourly_units:{wind_speed_10m:'km/h'},hourly:{time:[q.get('start_hour')],wind_speed_10m:[12],wind_direction_10m:[90]}}))};}};
 c.performance=performance;c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync('public/weather-field.js','utf8'),c);vm.runInContext(fs.readFileSync('public/marine-core.js','utf8'),c);vm.runInContext(fs.readFileSync('public/weather-overlay.js','utf8'),c);
 created[0].onclick();
 const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve()};await flush();
 assert.ok(frames.size,'animation starts after data loads');
 const tick=t=>{const [id,fn]=frames.entries().next().value;frames.delete(id);fn(t)};
 tick(100);const initialDraws=draws,initialAnchors=anchors;
 handlers.movestart.forEach(fn=>fn());tick(150);tick(200);
 assert.ok(draws>initialDraws,'particles keep drawing during drag');assert.equal(anchors,initialAnchors,'rendered surface stays anchored to the map pane');
 const canvas=created.find(n=>n.className==='weather-canvas'),legend=created.find(n=>n.className==='weather-flow-legend');
 assert.notEqual(canvas.style.visibility,'hidden');assert.equal(legend.hidden,false);
 slow=true;handlers.moveend.forEach(fn=>fn());timers.filter(t=>t.ms===350).at(-1).fn();await flush();const whileLoading=draws;tick(250);tick(300);
 assert.ok(draws>whileLoading,'slow network refresh keeps the previous animation alive');assert.notEqual(canvas.style.visibility,'hidden');assert.equal(legend.hidden,false);
});
