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
   card.append(heading,frame,source);
   const width=Math.max(180,Math.min(300,map.getSize().x-72));
   popup=L.popup({className:'pml-tide-popup',minWidth:width,maxWidth:width,
    maxHeight:Math.max(130,map.getSize().y-90),closeOnClick:false,autoClose:false,autoPanPadding:[18,18]})
    .setLatLng([station.lat,station.lon]).setContent(card).addTo(map);
  }

  function loadCatalog(){
   if(catalogRequest)return catalogRequest;
   catalogRequest=fetch('pml-tide-stations.json?v=1').then(response=>{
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
