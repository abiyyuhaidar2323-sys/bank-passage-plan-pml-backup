(() => {
 const unavailable='Data pasut belum tersedia untuk area ini';
 const taboneo={
  name:'Taboneo · Referensi Muara Sungai Barito Banjarmasin (XX003)',
  lat:-3.660983,lon:114.47815,coverage:[-3.86,114.29,-3.46,114.65],
  timeZone:'Asia/Jakarta',datum:'tidak dicantumkan BMKG',
  source:'BMKG Maritim',maxGap:3*3600000
 };
 const mapStations=[
  {name:'Sungai Barito · Ambang Luar',lat:-3.566667,lon:114.483333,coverage:taboneo.coverage,slug:'sungai-barito-outer-bar-estimate'},
  {name:'Balikpapan',lat:-1.266667,lon:116.8,coverage:[-1.45,116.60,-1.08,117.02],slug:'balikpapan-estimate'}
 ];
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
  view.innerHTML='<p data-tide-reference></p><label data-tide-time hidden>Jam pasut <select aria-label="Jam pasut"></select></label><p data-tide-value role="status"></p><canvas width="480" height="160" role="img" hidden style="display:block;width:100%;max-height:160px"></canvas><p data-tide-extremes></p><button type="button" data-tide-lock disabled>Kunci lokasi</button> <label>Impor prediksi JSON <input type="file" accept=".json,application/json"></label><p data-tide-import role="status"></p>';
  panel.append(view);
  const reference=view.querySelector('[data-tide-reference]'),value=view.querySelector('[data-tide-value]');
  const extremes=view.querySelector('[data-tide-extremes]'),chart=view.querySelector('canvas');
  const lock=view.querySelector('[data-tide-lock]');
  const timeControl=view.querySelector('[data-tide-time]');
  const tideTime=timeControl.querySelector('select');
  let stations=[],selected=null,locked=null,timer,manualTime=null,timeStation=null;
  tideTime.onchange=()=>{manualTime=tideTime.value?Number(tideTime.value):null;render();};
  panel.querySelector('input[type=range]')?.addEventListener('input',()=>{manualTime=null;render();});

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

  function inCoverage({coverage:[south,west,north,east]},center=map.getCenter()){
   return center.lat>=south&&center.lat<=north&&center.lng>=west&&center.lng<=east;
  }
  function resolve(){
   const center=map.getCenter();
   return stations.filter(station=>inCoverage(station,center))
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
   timeControl.hidden=!station;
   if(!station){
    if(loading)value.textContent='Memuat prakiraan pasut BMKG…';
    else if(officialError&&inCoverage(taboneo))value.textContent=officialError;
    return;
   }
   const {series,clock}=station,maxGap=station.maxGap||3600000;
   if(timeStation!==station){
    timeStation=station;
    manualTime=null;
    tideTime.replaceChildren(new Option('Ikuti slider cuaca',''),...series.map(row=>new Option(clock.format(row.at),String(row.at))));
   }
   const requested=manualTime??selectedTime();
   let t=Number.isFinite(requested)?requested:Date.now();
   let index=series.findIndex(row=>row.at>=t);
   const needsFallback=index<0||t<series[0].at||(index>0&&series[index].at!==t&&series[index].at-series[index-1].at>maxGap);
   if(needsFallback){
    index=index<0?series.length-1:index;
    t=series[index].at;
   }
   tideTime.value=manualTime!==null||needsFallback?String(t):'';

   const distance=map.distance(map.getCenter(),[station.lat,station.lon])/1852;
   reference.textContent=station.name+' · '+distance.toFixed(1)+' NM dari pusat peta · '+(station===official?'WIB':station.timeZone)+' · Datum '+station.datum+' · '+station.source;
   const right=series[index],left=series[index-1]||right,next=series[index+1]||right;
   const gap=right.at-left.at;
   const height=gap?left.height+(right.height-left.height)*(t-left.at)/gap:right.height;
   const change=t===right.at&&next!==right&&next.at-right.at<=maxGap?next.height-right.height:right.height-left.height;
   value.textContent=clock.format(t)+' · '+meter(height)+(t===right.at?'':' (estimasi)')+' · '+(change>0?'Naik':change<0?'Turun':'Stabil')+(needsFallback?' · Jam tersedia terdekat':'');
   let high,low;
   for(let first=0;first<series.length;){
    let last=first;
    while(last+1<series.length&&series[last+1].height===series[first].height&&
      series[last+1].at-series[last].at<=maxGap)last++;
    const before=series[first-1],after=series[last+1],start=series[first],end=series[last];
    if(before&&after&&end.at>=t&&start.at-before.at<=maxGap&&after.at-end.at<=maxGap){
     const turn={at:start.at,end:end.at,height:start.height};
     if(!high&&turn.height>before.height&&turn.height>after.height)high=turn;
     if(!low&&turn.height<before.height&&turn.height<after.height)low=turn;
    }
    if(high&&low)break;
    first=last+1;
   }
   const describe=row=>row?clock.format(row.at)+(row.end!==row.at?'–'+clock.format(row.end):'')+' · '+meter(row.height):'Belum tersedia';
   extremes.textContent='Estimasi pasang berikutnya '+describe(high)+' | Estimasi surut berikutnya '+describe(low);
   const day=24*3600000;
   const start=Math.max(series[0].at,Math.min(t-day/2,series.at(-1).at-day));
   const end=start+day;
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
   ctx.strokeStyle='#9eb6cc';ctx.beginPath();const cursor=55+(t-start)/day*414;ctx.moveTo(cursor,12);ctx.lineTo(cursor,130);ctx.stroke();
   ctx.strokeStyle='#12658b';ctx.lineWidth=2;ctx.beginPath();
   for(const [i,row] of points.entries()){
    const x=55+(row.at-start)/(end-start)*414,y=124-(row.height-min)/(max-min||1)*108;
    if(!i||row.at-points[i-1].at>maxGap)ctx.moveTo(x,y);else ctx.lineTo(x,y);
   }
   ctx.stroke();
  }

  let official=null,loading=false,attempted=0,pinOnLoad=false,officialError='';
  const tidePane=map.createPane('pmlTideMarkers');
  tidePane.style.zIndex='650';
  const markers=mapStations.map(station=>{
   const marker=L.marker([station.lat,station.lon],{
    icon:L.divIcon({className:'pml-tide-marker',html:'<span style="display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:#075985;color:white;border:2px solid white;font-size:18px;box-shadow:0 1px 4px #0006">≈</span>',iconSize:[32,32],iconAnchor:[16,16]}),
    pane:'pmlTideMarkers',bubblingMouseEvents:false,title:'Pasut '+station.name,alt:'Pasut '+station.name
   }).bindTooltip('Pasut '+station.name);
   marker.on('click',()=>openForecast(station));
   return marker;
  });
  let forecastPopup;
  function openForecast(station){
   const base='https://freetides.com';
   const path='/indonesia/kalimantan/'+station.slug;
   const card=document.createElement('section');
   card.className='pml-tide-popup-card';
   const heading=document.createElement('strong');
   heading.textContent=station.name;
   const frame=document.createElement('iframe');
   frame.src=base+'/widget'+path+'?unit=m&clock=24';
   frame.title='Grafik pasut '+station.name+' dari FreeTides';
   frame.style.cssText='display:block;border:0;width:100%;height:250px;margin-top:8px';
   const attribution=document.createElement('p');
   attribution.style.cssText='font-size:12px;margin:6px 0 0;line-height:1.4';
   attribution.append('Prediksi EOT20 · WITA · acuan surut terendah model. ');
   const link=document.createElement('a');
   link.href=base+path;
   link.target='_blank';
   link.rel='noopener noreferrer';
   link.textContent='Grafik lengkap di FreeTides';
   attribution.append(link);
   card.append(heading,frame,attribution);
   forecastPopup=L.popup({className:'pml-tide-popup',maxWidth:300,minWidth:Math.min(288,map.getSize().x-64),
    autoPanPadding:[20,20]}).setLatLng([station.lat,station.lon]).setContent(card).openOn(map);
  }
  async function loadOfficial(){
   if(loading||Date.now()-attempted<300000)return;
   attempted=Date.now();
   loading=true;
   officialError='';
   try{
    const response=await fetch('/api/tides');
    if(!response.ok)throw Error('Prakiraan BMKG belum tersedia.');
    const {samples}=await response.json();
    const [station]=parse([{...taboneo,samples}]);
    if(locked===official&&locked)locked=station;
    stations=[station,...stations.filter(s=>s.name!==station.name)];
    official=station;
    if(pinOnLoad){locked=station;pinOnLoad=false;}
   }catch{officialError='Prakiraan BMKG Muara Barito belum dapat dimuat.';}finally{loading=false;render();}
  }
  function showMarker(){
   if(view.hidden||panel.hidden){
    for(const marker of markers)marker.remove();
    forecastPopup?.remove();
   }else for(const marker of markers)if(!map.hasLayer(marker))marker.addTo(map);
  }
  new MutationObserver(showMarker).observe(panel,{attributes:true,attributeFilter:['hidden']});
  tab.onclick=()=>{
   view.hidden=!view.hidden;
   tab.setAttribute('aria-pressed',String(!view.hidden));
   showMarker();
   if(!view.hidden){
    map.closePopup();
    const station=mapStations.find(station=>inCoverage(station));
    if(station)openForecast(station);
    loadOfficial();
   }
   render();
  };
  for(const button of tabs.querySelectorAll('[data-weather]'))button.addEventListener('click',()=>{
   view.hidden=true;
   showMarker();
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
   if(!view.hidden)timer=setTimeout(()=>{showMarker();loadOfficial();render();},400);
  });
  fetch('tide-stations.json').then(response=>response.json()).then(data=>{
   stations=[...stations,...parse(data).filter(s=>!stations.some(p=>p.name===s.name))];
   render();
  }).catch(()=>render());
  return render;
 }
 window.PMLTides={setup};
})();
