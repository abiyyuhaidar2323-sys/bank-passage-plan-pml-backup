(() => {
 const unavailable='Data pasut belum tersedia untuk area ini';
 function setup(map,panel,selectedTime){
  const tabs=panel.querySelector('.weather-tabs');
  const tab=document.createElement('button');
  tab.type='button';
  tab.textContent='Pasang Surut';
  tab.setAttribute('aria-pressed','false');
  tabs.append(tab);
  const view=document.createElement('section');
  view.hidden=true;
  view.setAttribute('aria-label','Pasang Surut');
  view.innerHTML='<p data-tide-reference></p><p data-tide-value role="status"></p><canvas width="480" height="160" role="img" hidden style="display:block;width:100%;max-height:160px"></canvas><p data-tide-extremes></p><button type="button" data-tide-lock disabled>Kunci lokasi</button> <label>Impor prediksi JSON <input type="file" accept=".json,application/json"></label><p data-tide-import role="status"></p>';
  panel.append(view);
  const reference=view.querySelector('[data-tide-reference]'),value=view.querySelector('[data-tide-value]');
  const extremes=view.querySelector('[data-tide-extremes]'),chart=view.querySelector('canvas');
  const lock=view.querySelector('[data-tide-lock]');
  let stations=[],selected=null,locked=null,timer;

  function parse(data){
   if(!Array.isArray(data))throw Error('Data harus berupa daftar stasiun.');
   return data.map(station=>{
    const {name,lat,lon,coverage,timeZone,datum,source,samples}=station;
    if(![name,timeZone,datum,source].every(x=>typeof x==='string'&&x.trim())||
      !Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180||
      !Array.isArray(coverage)||coverage.length!==4||!coverage.every(Number.isFinite)||
      coverage[0]>=coverage[2]||coverage[1]>=coverage[3]||!Array.isArray(samples)||samples.length<3)throw Error('Metadata atau cakupan stasiun belum lengkap.');
    const clock=new Intl.DateTimeFormat('id-ID',{timeZone,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    const series=samples.map(({time,height})=>{
     const at=typeof time==='string'&&/(Z|[+-]\d{2}:\d{2})$/.test(time)?Date.parse(time):NaN;
     if(!Number.isFinite(at)||!Number.isFinite(height))throw Error('Waktu harus menyertakan zona dan tinggi harus dalam meter.');
     return {at,height};
    }).sort((a,b)=>a.at-b.at);
    if(series.some((row,i)=>i&&row.at<=series[i-1].at))throw Error('Waktu prediksi harus unik.');
    return {...station,clock,series};
   });
  }

  function resolve(){
   const center=map.getCenter();
   return stations.filter(({coverage:[south,west,north,east]})=>
    center.lat>=south&&center.lat<=north&&center.lng>=west&&center.lng<=east)
    .map(station=>({station,distance:map.distance(center,[station.lat,station.lon])/1852}))
    .sort((a,b)=>a.distance-b.distance)[0]?.station||null;
  }
  const meter=n=>n.toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})+' m';

  function render(){
   if(view.hidden||panel.hidden)return;
   const station=selected=locked||resolve();
   lock.disabled=!station;
   lock.textContent=locked?'Lepas kunci':'Kunci lokasi';
   lock.setAttribute('aria-pressed',String(Boolean(locked)));
   chart.hidden=true;
   chart.style.display='none';
   reference.textContent=extremes.textContent='';
   value.textContent=unavailable;
   if(!station)return;
   const {series,clock}=station,t=selectedTime();
   const distance=map.distance(map.getCenter(),[station.lat,station.lon])/1852;
   reference.textContent=station.name+' · '+distance.toFixed(1)+' NM dari pusat peta · '+station.timeZone+' · Datum '+station.datum+' · '+station.source;
   const index=series.findIndex(row=>row.at>=t);
   if(index<=0&&series[0].at!==t||index<0){value.textContent='Data pasut belum tersedia pada waktu ini.';return;}
   const right=series[index],left=series[index-1]||right,next=series[index+1]||right;
   const gap=right.at-left.at;
   if(gap>3600000){value.textContent='Data pasut belum tersedia pada waktu ini.';return;}
   const height=gap?left.height+(right.height-left.height)*(t-left.at)/gap:right.height;
   const change=t===right.at&&next!==right&&next.at-right.at<=3600000?next.height-right.height:right.height-left.height;
   value.textContent=clock.format(t)+' · '+meter(height)+' · '+(change>0?'Naik':change<0?'Turun':'Stabil');
   const turns=series.filter((row,i)=>{
    if(row.at<t||!i||i===series.length-1)return false;
    const before=series[i-1],after=series[i+1];
    return row.at-before.at<=3600000&&after.at-row.at<=3600000&&
     (row.height>before.height&&row.height>after.height||row.height<before.height&&row.height<after.height);
   });
   const high=turns.find(row=>row.height>series[series.indexOf(row)-1].height);
   const low=turns.find(row=>row.height<series[series.indexOf(row)-1].height);
   const describe=row=>row?clock.format(row.at)+' · '+meter(row.height):'Belum tersedia';
   extremes.textContent='Pasang berikutnya '+describe(high)+' | Surut berikutnya '+describe(low);
   const start=t-12*3600000,end=t+12*3600000;
   const points=series.filter(row=>row.at>=start&&row.at<=end);
   if(points.length<2)return;
   chart.hidden=false;
   chart.style.display='block';
   chart.setAttribute('aria-label','Grafik prediksi pasut 24 jam sekitar '+clock.format(t));
   const ctx=chart.getContext('2d');
   const min=Math.min(...points.map(p=>p.height)),max=Math.max(...points.map(p=>p.height));
   ctx.clearRect(0,0,480,160);
   ctx.fillStyle='#385066';
   ctx.font='13px sans-serif';
   ctx.fillText(meter(max),0,16);
   ctx.fillText(meter(min),0,124);
   ctx.fillText(clock.format(start),55,153);
   ctx.fillText(clock.format(end),340,153);
   ctx.strokeStyle='#9eb6cc';ctx.beginPath();ctx.moveTo(262,12);ctx.lineTo(262,130);ctx.stroke();
   ctx.strokeStyle='#12658b';ctx.lineWidth=2;ctx.beginPath();
   for(const [i,row] of points.entries()){
    const x=55+(row.at-start)/(end-start)*414,y=124-(row.height-min)/(max-min||1)*108;
    if(!i||row.at-points[i-1].at>3600000)ctx.moveTo(x,y);else ctx.lineTo(x,y);
   }
   ctx.stroke();
  }

  tab.onclick=()=>{
   view.hidden=!view.hidden;
   tab.setAttribute('aria-pressed',String(!view.hidden));
   render();
  };
  for(const button of tabs.querySelectorAll('[data-weather]'))button.addEventListener('click',()=>{
   view.hidden=true;
   tab.setAttribute('aria-pressed','false');
  });
  lock.onclick=()=>{locked=locked?null:selected;render();};
  view.querySelector('input').onchange=async event=>{
   const status=view.querySelector('[data-tide-import]');
   try{
    const file=event.target.files[0];
    if(!file)return;
    if(file.size>2_000_000)throw Error('Ukuran file maksimal 2 MB.');
    const imported=parse(JSON.parse(await file.text()));
    stations=[...imported,...stations.filter(s=>!imported.some(p=>p.name===s.name))];
    locked=null;
    status.textContent=imported.length+' stasiun dimuat untuk sesi ini.';
    render();
   }catch(error){status.textContent=error.message;}
   finally{event.target.value='';}
  };
  map.on('moveend zoomend',()=>{
   clearTimeout(timer);
   if(!view.hidden)timer=setTimeout(render,400);
  });
  fetch('tide-stations.json').then(response=>response.json()).then(data=>{
   stations=[...stations,...parse(data).filter(s=>!stations.some(p=>p.name===s.name))];
   render();
  }).catch(()=>render());
  return render;
 }
 window.PMLTides={setup};
})();
