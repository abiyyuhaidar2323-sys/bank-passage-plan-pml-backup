async function serverChunk(payload,signal,onProgress){
  let response;
  for(let attempt=0;attempt<2;attempt++){
   try{response=await fetch('/api/weather-simulation',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});}
   catch(error){if(attempt||signal.aborted)throw error;onProgress(payload.offset,payload.totalSegments,'retry');continue;}
   if(response.ok||attempt||![429,502,503,504].includes(response.status))break;
   await response.body?.cancel();onProgress(payload.offset,payload.totalSegments,'retry');
  }
  if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.message||'Simulasi PML Weather gagal dimulai.');}
  if(!response.body)throw Error('Browser tidak menyediakan aliran progres simulasi. Muat ulang halaman.');
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',part=null,metadata=null;
  function consume(line){if(!line.trim())return;const message=JSON.parse(line);
   if(message.type==='progress')onProgress(message.done,message.total,'progress');
   else if(message.type==='done'){part=message.result;metadata=message.metadata;}
   else if(message.type==='error')throw Error(message.message||'Simulasi PML Weather gagal.');
  }
  while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});
   const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines)consume(line);}
  buffer+=decoder.decode();if(buffer.trim())consume(buffer);
  if(!part)throw Error('Sambungan simulasi terputus sebelum hasil diterima.');
  return {part,metadata};
}
export async function runServerSimulation(segments,p,start,signal,onProgress,mode,provider='pml'){
 const chunkSize=8,rows=[],waypoints=[],hourly=[],sources=new Set(),totalDistance=segments.at(-1)?.total;let state=null,range=null,fetchedAt=null,last=null;
 for(let offset=0;offset<segments.length;offset+=chunkSize){
  const chunk=segments.slice(offset,offset+chunkSize),payload={segments:chunk,profile:{condition:p.condition,baseline:p.baseline,vessel:p.vessel,method:p.method},
   start:new Date(start).toISOString(),offset,totalSegments:segments.length,totalDistance,state,mode,provider};
  const {part,metadata}=await serverChunk(payload,signal,onProgress);
  rows.push(...part.rows);waypoints.push(...part.waypoints);hourly.push(...part.hourly);state=part.state;last=part;
  for(const source of metadata?.sources||[])sources.add(source);
  if(metadata?.range)range=range?{from:Math.min(range.from,metadata.range.from),to:Math.max(range.to,metadata.range.to)}:metadata.range;
  fetchedAt=Math.max(fetchedAt||0,metadata?.fetchedAt||0);
  if(!part.complete)break;
 }
 if(!last)throw Error('Sambungan simulasi terputus sebelum hasil diterima.');
 return {result:{...last,rows,waypoints,hourly},metadata:{range,fetchedAt,locations:rows.length,sources:[...sources]}};
}
