export async function fetchAisWeather(points,provider='pml'){
  const unavailable=(point,reason)=>({...point,weather:{},complete:false,missing:[reason]});
  const valid=points.filter(p=>typeof p.timestamp==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/i.test(p.timestamp)&&
    Number.isFinite(Date.parse(p.timestamp))&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=85&&
    Number.isFinite(p.lon)&&Math.abs(p.lon)<=180);
  const eligible=new Set(valid);
  const byIndex=new Map();
  let failure;
  if(valid.length){
    try{
      const response=await fetch('/api/weather-batch',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({mode:'passage-plan',provider,points:valid.map(({lat,lon,timestamp,trackIndex})=>({
          lat,lon,timestamp:new Date(timestamp).toISOString(),trackIndex
        }))})
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.message||'HTTP '+response.status);
      if(!Array.isArray(result.points))throw Error('Respons batch tidak valid');
      for(const row of result.points)if(row?.weather)byIndex.set(row.trackIndex,row);
    }catch(error){failure=(provider==='open-meteo'?'Open-Meteo':'PML Weather')+': '+error.message;}
  }
  return points.map(point=>{
    if(!eligible.has(point))return unavailable(point,'Waktu berzona atau koordinat AIS tidak valid');
    const row=byIndex.get(point.trackIndex);
    if(!row)return unavailable(point,failure||'Titik tidak ada di respons PML Weather');
    return {...point,...row,missing:row.complete?[]:[...(row.missing??[]),...(row.warnings??[])]};
  });
}
