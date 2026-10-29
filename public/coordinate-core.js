/* Shared, strict coordinate parser. Never infer a hemisphere or missing digit. */
(function(root){
 const normalize=v=>String(v??'').trim().toUpperCase().replace(/[−–]/g,'-').replace(/[º˚]/g,'°').replace(/[′’‘`]/g,"'").replace(/[″“”]/g,'"').replace(/,/g,'.');
 function coordinate(input,latitude){
  const s=normalize(input);if(!s)return null;
  const h=s.match(/[NSEW]/g);if(h&&(h.length!==1||!(latitude?/^[NS]$/:/^[EW]$/).test(h[0])))return null;
  let body=s.replace(/^[NSEW]\s*|\s*[NSEW]$/g,'').trim();
  // Printed passage tables use DD.MM.mmm / DDD.MM.mmm (decimal minutes).
  const dotted=body.match(/^([+-]?\d{1,3})\.(\d{2})\.(\d{3,6})$/);
  if(dotted)body=dotted[1]+'° '+dotted[2]+'.'+dotted[3]+"'";
  if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:\s*[°:]\s*|\s+)?(?:\d+(?:\.\d+)?(?:\s*[':]\s*|\s+)?(?:\d+(?:\.\d+)?\s*"?)?)?\s*[°'"]?$/.test(body))return null;
  const n=body.match(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)/g)?.map(Number);if(!n?.length||n.length>3)return null;
  if(n.length===2&&body.includes('"'))return null;
  if(n.length>1&&(!Number.isInteger(n[0])||n[1]>=60)||n.length===3&&(!Number.isInteger(n[1])||n[2]>=60))return null;
  if(h&&body.startsWith('-')&&/[NE]/.test(h[0])||h&&body.startsWith('+')&&/[SW]/.test(h[0]))return null;
  let value=Math.abs(n[0])+(n[1]||0)/60+(n[2]||0)/3600;
  if(h?/[SW]/.test(h[0]):body.startsWith('-'))value=-value;
  return Number.isFinite(value)&&Math.abs(value)<=(latitude?90:180)?value:null;
 }
 function parse(text){
  const rows=[];let rejected=0;const rejectedLines=[];
  const num='[+-]?\\d{1,3}(?:\\.\\d+)?';
  const angle='[+-]?\\d{1,3}\\.\\d{2}\\.\\d{3,6}|'+num+'(?:\\s*[°:]\\s*|\\s+)(?:\\d{1,2}(?:\\.\\d+)?)(?:\\s*[\x27:]\\s*|\\s+)(?:\\d{1,2}(?:\\.\\d+)?)\\s*"?|'+num+'(?:\\s*[°:]\\s*|\\s+)\\d{1,2}(?:\\.\\d+)?\\s*\x27?|'+num+'\\s*°?';
  for(const raw of String(text).slice(0,100000).split(/\r?\n/)){
   const s=normalize(raw);if(!s)continue;
   const candidates=(hemi,prefix)=>{const pattern=prefix?'['+hemi+']\\s*(?:'+angle+')':'(?:'+angle+')\\s*['+hemi+']';return [...s.matchAll(new RegExp('(?<![A-Z0-9.])(?:'+pattern+')(?![A-Z0-9])','g'))].filter(m=>coordinate(m[0],hemi==='NS')!==null);};
   let a,b;for(const prefix of [true,false]){const aa=candidates('NS',prefix),bb=candidates('EW',prefix);const pair=aa.flatMap(x=>bb.map(y=>[x,y])).find(([x,y])=>x.index+x[0].length<=y.index||y.index+y[0].length<=x.index);if(pair){[a,b]=pair;break;}}
   if(!a&&!b){a=candidates('NS',true)[0]||candidates('NS',false)[0];b=candidates('EW',true)[0]||candidates('EW',false)[0];if(a&&b&&a.index<b.index+b[0].length&&b.index<a.index+a[0].length)b=null;}
   if(a||b){const first=Math.min(a?.index??Infinity,b?.index??Infinity);rows.push({name:raw.slice(0,first).replace(/^\s*\d+[.)]?\s*/,'').replace(/[|;]+/g,' ').trim()||'WP '+(rows.length+1),lat:a?.[0]||'',lon:b?.[0]||'',raw,sequence:Number(raw.match(/^\s*(\d+)[.)]?\s+/)?.[1])||null});continue;}
   const cols=raw.split(/[;\t|]+/).map(x=>x.trim());
   if(cols.length>=3){let found=false;for(let i=1;i<cols.length-1;i++){if(coordinate(cols[i],true)!==null&&coordinate(cols[i+1],false)!==null){rows.push({name:cols.slice(0,i).join(' ').replace(/^\d+[.)]?\s+/,''),lat:cols[i],lon:cols[i+1],raw});found=true;break;}}if(found)continue;}
   const pair=s.match(/([+-]?\d{1,2}\.\d+)\s+([+-]?\d{1,3}\.\d+)(?:\s|$)/);
   if(pair&&coordinate(pair[1],true)!==null&&coordinate(pair[2],false)!==null){rows.push({name:raw.slice(0,pair.index).replace(/^\s*\d+[.)]?\s*/,'').trim()||'WP '+(rows.length+1),lat:pair[1],lon:pair[2],raw});continue;}
   if(/\d/.test(s)&&(/[°'"]|\b[NS]\b|\b[EW]\b/.test(s)||/^\d+[.)]?\s/.test(s))){rejected++;rejectedLines.push(raw);}
  }
  return {rows,rejected,rejectedLines};
 }
 root.PMLCoordinates={coordinate,parse,normalize};
})(typeof window==='undefined'?globalThis:window);
