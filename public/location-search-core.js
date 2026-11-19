(function(root){
 const norm=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(jt|jetty|jeti|dermaga)\b/g,'jetty').replace(/\b(port|pelabuhan)\b/g,'pelabuhan').replace(/[^a-z0-9]+/g,' ').trim();
 const valid=p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
 function routeEntries(routes){
  const items=new Map();
  for(const r of routes||[]){if(r.archived)continue;for(const p of r.points||[]){
   if(!valid(p)||!p.name)continue;
   const name=String(p.name).replace(/^JT[.\s-]*/i,'Jetty '),region=[r.from,r.to].filter(Boolean).join(' – '),key=norm(name)+'|'+p.lat.toFixed(5)+'|'+p.lon.toFixed(5);
   const existing=items.get(key);if(existing){existing.context+=' '+region;continue;}
   items.set(key,{name,region,lat:p.lat,lon:p.lon,category:/\bjetty\b/i.test(name)?'Jetty':/\bpelabuhan\b/i.test(name)?'Pelabuhan':'Waypoint',source:'Bank Passage Plan PML · '+(r.title||region),aliases:[p.name,...(Array.isArray(p.aliases)?p.aliases:[])],context:region});
  }}return [...items.values()];
 }
 const matches=(text,token)=>/^\d+$/.test(token)?text.split(' ').includes(token):text.includes(token);
 function search(entries,query,limit=10){const q=norm(query),tokens=q.split(' ').filter(Boolean);if(!q)return [];const scored=entries.map(item=>{const name=norm([item.name,...(item.aliases||[])].join(' ')),text=name+' '+norm(item.context+' '+item.region);return {item,score:tokens.every(t=>matches(text,t))?(name===q?100:name.startsWith(q)?80:tokens.every(t=>matches(name,t))?60:30):0};}).filter(x=>x.score);return scored.filter(x=>!scored.some(y=>y.score>=60)||x.score>=60).sort((a,b)=>b.score-a.score||a.item.name.localeCompare(b.item.name)).slice(0,limit).map(x=>x.item);}
 function photonResults(data){return (data.features||[]).filter(f=>f.geometry?.type==='Point'&&valid({lat:f.geometry.coordinates[1],lon:f.geometry.coordinates[0]})).map(f=>{const p=f.properties||{};return {name:p.name||p.street||'Lokasi',region:[p.city,p.district,p.state,p.country].filter(Boolean).filter((s,i,a)=>a.indexOf(s)===i).join(', '),lat:f.geometry.coordinates[1],lon:f.geometry.coordinates[0],category:'Tempat umum',source:'OpenStreetMap · Photon',sourceUrl:p.osm_id&&/^[NWR]$/.test(p.osm_type)?'https://www.openstreetmap.org/'+({N:'node',W:'way',R:'relation'}[p.osm_type])+'/'+encodeURIComponent(p.osm_id):'https://www.openstreetmap.org/copyright'};});}
 root.PMLLocationSearch={norm,valid,routeEntries,search,photonResults};
})(typeof window==='undefined'?globalThis:window);
