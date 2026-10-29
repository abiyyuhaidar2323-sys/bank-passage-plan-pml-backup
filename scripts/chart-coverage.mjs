import fs from 'node:fs';import vm from 'node:vm';
const c=vm.createContext({TextDecoder,Uint8Array,DataView});vm.runInContext(fs.readFileSync('public/seamark-data.js','utf8'),c);
const output=[];
for(const [name,west,south,east,north] of [['Taboneo–Barito–Banjarmasin',114.30,-3.90,114.70,-3.25],['Gresik/APBS approaches',112.55,-7.20,112.85,-6.85]]){
 const z=12,n=2**z,tx=l=>Math.floor((l+180)/360*n),ty=l=>Math.floor((1-Math.asinh(Math.tan(l*Math.PI/180))/Math.PI)/2*n),jobs=[];for(let x=tx(west);x<=tx(east);x++)for(let y=ty(north);y<=ty(south);y++)jobs.push([x,y]);
 let index=0,failures=0;const features=new Map();
 async function worker(){while(index<jobs.length){const [x,y]=jobs[index++];try{const r=await fetch(`https://tiles.openwaters.io/seamap/${z}/${x}/${y}.pbf`,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error(r.status);const d=c.decodeChartTile(await r.arrayBuffer(),z,x,y);for(const f of d.features.filter(f=>['seamark','light'].includes(f.layer))){const key=f.layer+':'+(f.id??JSON.stringify(f.tags));features.set(key,f);}}catch{failures++;}}}
 await Promise.all(Array.from({length:4},worker));const types={},named=[];for(const f of features.values()){const t=f.tags['seamark:type']||f.tags.subtype||f.tags.type||'?';types[t+' / geometry '+f.type]=(types[t+' / geometry '+f.type]||0)+1;if(/buoy|beacon|light|anchorage|fairway|navigation_line|recommended_track/.test(t))named.push({type:t,name:f.tags.name||null,ref:f.tags.ref||f.tags['seamark:ref']||null});}
 output.push({name,requestedBounds:[west,south,east,north],note:'Counts include complete covering tiles, not exact boundary clipping. Community snapshot, not an official inventory.',checkedAt:new Date().toISOString(),zoom:z,tiles:jobs.length,failures,types,named});
}
fs.writeFileSync('public/chart-coverage.json',JSON.stringify(output,null,2));console.log(JSON.stringify(output,null,2));
