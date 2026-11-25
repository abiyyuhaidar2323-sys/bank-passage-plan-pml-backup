(() => {
 const source='https://maritim.bmkg.go.id/cuaca/pasut';
 const firstDay='2026-11-01',lastDay='2026-12-31';
 const unavailable='Data pasut BMKG belum tersedia';
 const zones={
  WIB:{timeZone:'Asia/Jakarta',offset:'+07:00'},
  WITA:{timeZone:'Asia/Makassar',offset:'+08:00'},
  WIT:{timeZone:'Asia/Jayapura',offset:'+09:00'}
 };
 function ready(){
  const toolbar=document.querySelector('.maptools');
  if(typeof map==='undefined'||!map||!toolbar)return setTimeout(ready,120);
  setup(map,toolbar);
 }

 function setup(map,toolbar){
  const button=document.createElement('button');
  button.type='button';
  button.textContent='≈ Pasang Surut';
  button.setAttribute('aria-pressed','false');
  toolbar.append(button);

  const pane=map.createPane('pmlTideMarkers');
  pane.style.zIndex='650';
  const markers=L.layerGroup();
  const notice=L.control({position:'bottomleft'});
  notice.onAdd=()=>{
   const element=document.createElement('div');
   element.className='pml-tide-notice';
   element.style.cssText='background:#fff;padding:6px 10px;border-radius:8px;color:#183754';
   element.setAttribute('role','status');
   return element;
  };
  let active=false,catalogRequest,popup,forecastRequest;

  function openForecast(station){
   popup?.remove();
   const card=document.createElement('section');
   card.setAttribute('aria-label','Prakiraan pasut '+station.name);
   card.style.width='100%';
   const heading=document.createElement('strong');
   heading.textContent=station.name;
   card.append(heading);
   addDateControls(card,station);
   const link=document.createElement('a');
   link.href=station.source||source;
   link.target='_blank';
   link.rel='noopener noreferrer';
   link.textContent='Sumber BMKG Maritim';
   card.append(link);
   const width=Math.max(180,Math.min(300,map.getSize().x-72));
   popup=L.popup({className:'pml-tide-popup',minWidth:width,maxWidth:width,
    maxHeight:Math.max(130,map.getSize().y-90),closeOnClick:false,autoClose:false,autoPanPadding:[18,18]})
    .setLatLng([station.lat,station.lon]).setContent(card).addTo(map);
   popup.on('remove',()=>forecastRequest?.abort());
  }

  const dayMs=86400000;
  function addDateControls(card,station){
   const {timeZone,offset}=zones[station.zone];
   const today=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const controls=document.createElement('label');
   controls.textContent='Tanggal pasut ';
   controls.style.cssText='display:block;margin-top:8px';
   const date=document.createElement('input');
   date.type='date';
   date.value=today<firstDay?firstDay:today>lastDay?lastDay:today;
   date.min=firstDay;
   date.max=lastDay;
   controls.append(date);
   const metadata=document.createElement('p');
   metadata.textContent=station.province+' · '+station.zone+' · '+(station.source?'Datum tidak dicantumkan BMKG':'Datum MSL');
   metadata.style.margin='6px 0';
   const detail=document.createElement('div');
   const status=document.createElement('p');
   status.setAttribute('role','status');
   status.style.margin='6px 0';
   card.append(controls,metadata,detail,status);

   async function update(){
    forecastRequest?.abort();
    detail.replaceChildren();
    const selected=date.value;
    if(!selected||!date.validity.valid){
     status.textContent=unavailable;
     return;
    }
    const request=new AbortController();
    forecastRequest=request;
    status.textContent='Memuat data pasut BMKG…';
    try{
     const query=new URLSearchParams({station:station.id,date:selected,zone:station.zone});
     const response=await fetch('/api/tides?'+query,{signal:request.signal});
     if(!response.ok)throw Error(unavailable);
     const {samples,datum}=await response.json();
     if(request.signal.aborted)return;
     if(!samples.length){
      status.textContent=unavailable;
      return;
     }
     const rows=samples.map(row=>({at:Date.parse(row.time),height:row.height}));
     const clock=new Intl.DateTimeFormat('id-ID',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
     renderChart(detail,status,rows,Date.parse(selected+'T00:00:00'+offset),clock,station.zone,datum);
    }catch{
     if(!request.signal.aborted)status.textContent=unavailable;
    }
    if(!request.signal.aborted)popup?.update();
   }
   date.onchange=update;
   update();
  }

  function renderChart(detail,status,rows,start,clock,zone,datum){
   const graph=document.createElement('canvas');
   graph.width=580;
   graph.height=220;
   graph.style.cssText='width:100%;display:block;cursor:crosshair;touch-action:manipulation';
   graph.setAttribute('aria-label','Grafik pasut BMKG. Ketuk untuk memilih jam yang tersedia.');
   const input=document.createElement('input');
   input.type='range';
   input.min='0';
   input.max=String(rows.length-1);
   input.value=String(Math.max(0,rows.findIndex(row=>row.at>=Date.now())));
   input.setAttribute('aria-label','Pilih jam prakiraan BMKG');
   input.style.width='100%';
   const ctx=graph.getContext('2d');
   const min=Math.min(...rows.map(row=>row.height)),max=Math.max(...rows.map(row=>row.height));
   const x=at=>50+(at-start)/dayMs*510;
   const y=height=>172-(height-min)/(max-min||1)*142;
   function draw(){
    const index=Number(input.value),row=rows[index];
    ctx.clearRect(0,0,580,220);
    ctx.font='21px sans-serif';
    ctx.fillStyle='#334155';
    ctx.fillText(max.toFixed(1),2,30);
    ctx.fillText(min.toFixed(1),2,173);
    for(const hour of [0,6,12,18,24])ctx.fillText(String(hour).padStart(2,'0'),x(start+hour*3600000)-10,207);
    ctx.strokeStyle='#036a96';
    ctx.lineWidth=3;
    ctx.beginPath();
    rows.forEach((point,i)=>{
     if(!i||point.at-rows[i-1].at>3*3600000)ctx.moveTo(x(point.at),y(point.height));
     else ctx.lineTo(x(point.at),y(point.height));
    });
    ctx.stroke();
    ctx.strokeStyle='#94a3b8';
    ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(x(row.at),16);ctx.lineTo(x(row.at),176);ctx.stroke();
    ctx.fillStyle='#036a96';
    ctx.beginPath();ctx.arc(x(row.at),y(row.height),6,0,2*Math.PI);ctx.fill();
    status.textContent=clock.format(row.at)+' '+zone+' · '+row.height.toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})+' m · '+(datum?'Datum '+datum:'Datum tidak dicantumkan BMKG');
   }
   graph.onclick=event=>{
    const rect=graph.getBoundingClientRect();
    const at=start+((event.clientX-rect.left)*580/rect.width-50)/510*dayMs;
    input.value=String(rows.reduce((best,row,i)=>Math.abs(row.at-at)<Math.abs(rows[best].at-at)?i:best,0));
    draw();
   };
   input.oninput=draw;
   detail.append(graph,input);
   draw();
  }

  function loadCatalog(){
   if(catalogRequest)return catalogRequest;
   catalogRequest=fetch('pml-bmkg-tide-stations.json?v=2').then(response=>{
    if(!response.ok)throw Error('Katalog pasut gagal dimuat.');
    return response.json();
   }).then(stations=>{
    for(const station of stations){
     const marker=L.marker([station.lat,station.lon],{
      pane:'pmlTideMarkers',bubblingMouseEvents:false,title:'Pasut '+station.name,
      icon:L.divIcon({className:'pml-tide-marker',html:'<span aria-hidden="true" style="display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:#075985;color:white;border:2px solid white;font-size:18px;box-shadow:0 1px 4px #0006">≈</span>',iconSize:[32,32],iconAnchor:[16,16]})
     }).bindTooltip('Pasut '+station.name);
     marker.on('click',()=>openForecast(station));
     markers.addLayer(marker);
    }
    return stations;
   }).catch(error=>{catalogRequest=null;throw error;});
   return catalogRequest;
  }

  button.onclick=async()=>{
   active=!active;
   button.setAttribute('aria-pressed',String(active));
   if(!active){
    markers.remove();
    notice.remove();
    popup?.remove();
    return;
   }
   notice.addTo(map);
   notice.getContainer().textContent='Memuat stasiun pasut…';
   markers.addTo(map);
   try{
    await loadCatalog();
    if(!active)return;
    notice.getContainer().textContent='Ketuk marker ≈ untuk melihat pasut stasiun.';
   }catch{
    if(active)notice.getContainer().textContent='Katalog pasut gagal dimuat. Matikan dan aktifkan lagi untuk mencoba ulang.';
   }
  };
 }

 ready();
})();
