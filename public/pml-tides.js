(() => {
 const provider='https://freetides.com';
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
  let active=false,catalogRequest,popup;

  function openForecast(station){
   popup?.remove();
   const card=document.createElement('section');
   card.setAttribute('aria-label','Prakiraan pasut '+station.name);
   card.style.width='100%';
   const heading=document.createElement('strong');
   heading.textContent=station.name;
   card.append(heading);
   if(station.path){
    const frame=document.createElement('iframe');
    frame.src=provider+'/widget'+station.path+'?unit=m&clock=24';
    frame.title='Grafik pasut '+station.name+' dari FreeTides';
    frame.style.cssText='display:block;border:0;width:100%;height:250px;margin-top:8px';
    const source=document.createElement('p');
    source.style.cssText='font-size:12px;margin:6px 0 0;line-height:1.4';
    source.append(station.model?'Estimasi EOT20 · acuan surut terendah model. ':'Prediksi harmonik · tanggal dan jam lokal stasiun. ');
    const link=document.createElement('a');
    link.href=provider+station.path;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.textContent='Grafik lengkap di FreeTides';
    source.append(link);
    addDateControls(card,station,frame,link);
    card.append(source);
   }
   if(station.page){
    const reference=document.createElement('p');
    reference.textContent=station.path?'Tabel referensi Pushidrosal 2026':'Prediksi per jam · meter terhadap Chart Datum';
    const table=document.createElement('a');
    table.href='https://drive.google.com/file/d/1GWSIiv2neEovznDy2KMctCoChcJiiS2Z/view#page='+station.page;
    table.target='_blank';
    table.rel='noopener noreferrer';
    table.textContent='Buka tabel Pushidrosal 2026';
    if(station.id===46){
     reference.textContent+=' · Zona waktu pada profil dan tabel berbeda.';
    }
    card.append(reference,table);
   }
   const width=Math.max(180,Math.min(300,map.getSize().x-72));
   popup=L.popup({className:'pml-tide-popup',minWidth:width,maxWidth:width,
    maxHeight:Math.max(130,map.getSize().y-90),closeOnClick:false,autoClose:false,autoPanPadding:[18,18]})
    .setLatLng([station.lat,station.lon]).setContent(card).addTo(map);
  }

  const dayMs=86400000;
  const clockWita=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Makassar',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  let baritoRequest;
  function loadBarito(){
   if(!baritoRequest)baritoRequest=fetch('/api/tides').then(response=>{
    if(!response.ok)throw Error('Prakiraan BMKG gagal dimuat.');
    return response.json();
   }).then(({samples})=>samples.map(row=>({at:Date.parse(row.time),height:row.height}))
    .filter(row=>Number.isFinite(row.at)&&Number.isFinite(row.height)).sort((a,b)=>a.at-b.at))
    .catch(error=>{baritoRequest=null;throw error;});
   return baritoRequest;
  }

  function addDateControls(card,station,frame,link){
   const zone={sumatra:'Asia/Jakarta',java:'Asia/Jakarta',maluku:'Asia/Jayapura',papua:'Asia/Jayapura'}[station.path.split('/')[2]]||'Asia/Makassar';
   const today=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const iso=ms=>new Date(ms).toISOString().slice(0,10);
   const barito=station.path.endsWith('/sungai-barito-outer-bar-estimate');
   const controls=document.createElement('label');
   controls.textContent='Tanggal pasut ';
   controls.style.cssText='display:block;margin-top:8px';
   const date=document.createElement('input');
   date.type='date';
   date.setAttribute('aria-label','Tanggal pasut');
   date.value=today;
   date.min=iso(Date.parse(today)-30*dayMs);
   date.max=iso(Date.parse(today)+30*dayMs);
   controls.append(date);
   const detail=document.createElement('div');
   const status=document.createElement('p');
   status.setAttribute('role','status');
   status.style.margin='6px 0';
   card.append(controls,detail,status);
   let request=0;

   async function update(){
    const id=++request,selected=date.value;
    detail.replaceChildren();
    status.textContent='';
    if(!selected||!date.validity.valid)return;
    link.href=provider+station.path+'/monthly?date='+selected.slice(0,7)+'-01';
    link.textContent='Tabel bulanan FreeTides · '+selected.slice(0,7);
    if(barito){
     status.textContent='Memuat seri BMKG Muara Barito…';
     try{
      const start=Date.parse(selected+'T00:00:00+08:00');
      const rows=(await loadBarito()).filter(row=>row.at>=start&&row.at<start+dayMs);
      if(id!==request)return;
      if(rows.length>=2){
       renderChart(detail,status,rows,start);
       return;
      }
     }catch{if(id!==request)return;}
    }
    if(selected===today){
     detail.append(frame);
     status.textContent=barito?'Grafik harian FreeTides · estimasi model.':'Grafik harian FreeTides.';
    }else{
     status.textContent='Seri interaktif belum tersedia di PML untuk tanggal ini. Buka tabel bulanan untuk jadwal pasang dan surut.';
    }
   }
   date.onchange=update;
   update();
  }

  function renderChart(detail,status,rows,start){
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
    status.textContent=clockWita.format(row.at)+' WITA · '+row.height.toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})+' m · Prediksi BMKG XX003. Datum tidak dicantumkan.';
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
   const load=async url=>{
    const response=await fetch(url);
    if(!response.ok)throw Error('Katalog pasut gagal dimuat.');
    return response.json();
   };
   const interactiveStations=new Map([
    [33,'/indonesia/java/jakarta-tanjung-priok'],
    [38,'/indonesia/java/surabaya-tanjungperak-estimate'],
    [48,'/indonesia/kalimantan/balikpapan-estimate'],
    [54,'/indonesia/bali/benoa']
   ]);
   catalogRequest=Promise.all([
    load('pml-pushidrosal-stations-2026.json'),
    load('pml-tide-stations.json?v=1').catch(()=>[])
   ]).then(([official,interactive])=>{
    const merged=new Set();
    const stations=official.map(station=>{
     const path=interactiveStations.get(station.id);
     const forecast=interactive.find(item=>item.path===path);
     if(!forecast)return station;
     merged.add(path);
     return {...forecast,...station};
    });
    stations.push(...interactive.filter(item=>!merged.has(item.path)));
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
    const stations=await loadCatalog();
    if(!active)return;
    const center=map.getCenter();
    const nearest=stations.map(station=>({station,distance:map.distance(center,[station.lat,station.lon])}))
     .sort((a,b)=>a.distance-b.distance)[0];
    if(nearest&&nearest.distance<=20*1852&&map.getBounds().contains([nearest.station.lat,nearest.station.lon])){
     openForecast(nearest.station);
    }
    notice.getContainer().textContent='Ketuk marker ≈ untuk melihat pasut stasiun.';
   }catch{
    if(active)notice.getContainer().textContent='Katalog pasut gagal dimuat. Matikan dan aktifkan lagi untuk mencoba ulang.';
   }
  };
 }

 ready();
})();
