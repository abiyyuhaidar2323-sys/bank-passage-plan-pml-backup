let voyageSpeed=3,departureTime='';
try{const saved=JSON.parse(localStorage.getItem('pml-voyage'));if(saved){voyageSpeed=saved.speed??3;departureTime=saved.departure||'';}}catch{}
function updateVoyage(){
 const st=stats(),speed=Number(document.querySelector('#speed').value),departure=document.querySelector('#departure').value,ok=Number.isFinite(speed)&&speed>=.1&&speed<=60;
 document.querySelector('#speed-error').textContent=ok?'':'Isi kecepatan 0,1–60 knot.';
 document.querySelector('#speed').setAttribute('aria-invalid',String(!ok));
 document.querySelector('#eta').innerHTML=ok&&st.complete?(st.total/speed).toFixed(1)+' <small>jam @ '+speed+' kn</small>':'—';
 const start=new Date(departure),hours=st.total/speed,end=new Date(start.getTime()+hours*3600000);
 document.querySelector('#arrival').textContent=ok&&st.complete&&departure&&Number.isFinite(end.getTime())?end.toLocaleString('id-ID',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
 document.querySelector('#voyage-note').textContent=!st.complete?'Koordinat rute belum lengkap; ETA belum dihitung.':'Kecepatan konstan, tanpa waktu tunggu/cuaca.';
 if(ok)try{localStorage.setItem('pml-voyage',JSON.stringify({speed,departure}));}catch{}
}
function setupWorkspace(){
 const speed=document.querySelector('#speed'),departure=document.querySelector('#departure'),wrap=document.querySelector('.mapwrap'),wide=document.querySelector('#mapwide'),full=document.querySelector('#mapfull');
 speed.value=voyageSpeed;
 const now=new Date();now.setMinutes(now.getMinutes()-now.getTimezoneOffset());departure.value=departureTime||now.toISOString().slice(0,16);
 document.querySelector('#timezone').textContent='Zona waktu perangkat: '+Intl.DateTimeFormat().resolvedOptions().timeZone;
 speed.addEventListener('input',()=>{if(route)updateVoyage()});departure.addEventListener('input',()=>{if(route)updateVoyage()});
 let resizeTimer;
 const resize=()=>{
  clearTimeout(resizeTimer);
  resizeTimer=setTimeout(()=>{
   if(!map)return;
   const container=map.getContainer(),size=map.getSize();
   if(size.x!==container.clientWidth||size.y!==container.clientHeight){
    map.invalidateSize({animate:false,debounceMoveend:true});
   }
  },150);
 };
 wide.onclick=()=>{const on=document.querySelector('.workspace').classList.toggle('map-wide');wide.setAttribute('aria-pressed',String(on));wide.textContent=on?'↙ Tampilan normal':'⤢ Peta lebar';resize()};
 function syncFull(){const on=document.fullscreenElement===wrap||wrap.classList.contains('full-fallback');full.textContent=on?'↙ Keluar layar penuh':'⛶ Layar penuh';full.setAttribute('aria-pressed',String(on));resize()}
 if(location.hash==='#peta'){
   wrap.classList.add('full-fallback','portal-arrival');
   history.replaceState(history.state,'',location.pathname+location.search);
   syncFull();
   setTimeout(()=>wrap.classList.remove('portal-arrival'),650);
 }
 full.onclick=async()=>{if(document.fullscreenElement){await document.exitFullscreen();}else if(wrap.classList.contains('full-fallback')){wrap.classList.remove('full-fallback')}else{try{if(!wrap.requestFullscreen)throw Error();await wrap.requestFullscreen()}catch{wrap.classList.add('full-fallback')}}syncFull()};
 document.addEventListener('fullscreenchange',syncFull);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&wrap.classList.contains('full-fallback')){wrap.classList.remove('full-fallback');syncFull()}});
 new ResizeObserver(resize).observe(document.querySelector('#map'));
}
setupWorkspace();
