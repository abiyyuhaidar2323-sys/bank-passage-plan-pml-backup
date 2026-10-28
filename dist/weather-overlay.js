/* Animated planning overlay using Open-Meteo. Model data; never for navigation. */
(function(){
 function ready(){if(typeof map==='undefined'||!map||!document.querySelector('.mapwrap'))return setTimeout(ready,120);setupWeatherOverlay();}
 function setupWeatherOverlay(){
  const wrap=document.querySelector('.mapwrap'),toolbar=document.querySelector('.maptools');
  const button=document.createElement('button');button.id='weather-toggle';button.type='button';button.textContent='☁ Cuaca';toolbar.insertBefore(button,document.getElementById('harbour-detail'));
  const panel=document.createElement('section');panel.className='weather-panel';panel.hidden=true;panel.innerHTML='<header><strong>Layer cuaca laut</strong><button type="button" data-weather-close aria-label="Tutup">×</button></header><div class="weather-tabs"><button type="button" data-weather="wind">Wind</button><button type="button" data-weather="current">Arus</button><button type="button" data-weather="wave">Wave</button><button type="button" data-weather="off">Off</button></div><div class="weather-time"><button type="button" data-weather-play aria-label="Putar animasi">▶</button><input type="range" min="-56" max="56" value="0" step="1" aria-label="Waktu layer cuaca"><output></output></div><div class="weather-legend"><i></i><span data-weather-value>Pilih Wind, Arus, atau Wave.</span></div><p class="weather-note">−14 hari sampai +14 hari · interval 6 jam.<br>Model Open‑Meteo; bukan data navigasi atau acuan keselamatan.</p><div class="weather-status" role="status"></div>';
  panel.querySelector('.weather-legend').insertAdjacentHTML('afterend','<div class="weather-scale" data-weather-scale>Rendah → Tinggi</div>');
  wrap.append(panel);L.DomEvent.disableClickPropagation(panel);L.DomEvent.disableScrollPropagation(panel);
  const pane=map.createPane('weatherFx');pane.style.zIndex=390;pane.style.pointerEvents='none';
  const canvas=document.createElement('canvas');canvas.className='weather-canvas';pane.append(canvas);
  const ctx=canvas.getContext('2d'),slider=panel.querySelector('input'),output=panel.querySelector('output'),status=panel.querySelector('.weather-status'),value=panel.querySelector('[data-weather-value]'),play=panel.querySelector('[data-weather-play]');
  let layer='off',field=[],particles=[],frame=0,timer=0,serial=0,playing=false,cache=new Map();
  const palette=['#2089da','#35bfbd','#f1d447','#f38934','#e54d50','#8d4cbb'];
  const limits={wind:[2,6,12,20,30],current:[.15,.4,.8,1.5,2.5],wave:[.3,.8,1.5,2.5,4]};
  function colorFor(magnitude){const breaks=limits[layer]||limits.wind;let i=0;while(i<breaks.length&&magnitude>=breaks[i])i++;return palette[i];}
  function legend(){const unit=layer==='wave'?'m':'kt',ticks=limits[layer]||limits.wind;panel.querySelector('.weather-legend i').style.background='linear-gradient(90deg,'+palette.join(',')+')';panel.querySelector('[data-weather-scale]').textContent='Rendah · '+ticks[0]+' · '+ticks[2]+' · '+ticks[4]+' '+unit+' · Tinggi';}
  function selectedDate(){const d=new Date();d.setMinutes(0,0,0);d.setHours(d.getHours()+Number(slider.value)*6);return d;}
  function stamp(d){return d.toISOString().slice(0,13)+':00';}
  function updateTime(){const d=selectedDate(),delta=Number(slider.value)*6/24;output.textContent=d.toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})+' WIB · '+(delta===0?'sekarang':delta>0?'+'+delta.toFixed(delta%1?1:0)+' hari':delta.toFixed(delta%1?1:0)+' hari');}
  function grid(){const b=map.getBounds().pad(-.06),cols=7,rows=5,out=[];for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)out.push({lat:b.getNorth()+(b.getSouth()-b.getNorth())*r/(rows-1),lon:b.getWest()+(b.getEast()-b.getWest())*c/(cols-1),r,c});return {points:out,rows,cols};}
  function apiConfig(){if(layer==='wind')return {url:'https://api.open-meteo.com/v1/forecast',variables:'wind_speed_10m,wind_direction_10m',speed:'wind_speed_10m',direction:'wind_direction_10m',unit:'kt',factor:.539957,reverse:true};if(layer==='current')return {url:'https://marine-api.open-meteo.com/v1/marine',variables:'ocean_current_velocity,ocean_current_direction',speed:'ocean_current_velocity',direction:'ocean_current_direction',unit:'kt',factor:.539957,reverse:false};return {url:'https://marine-api.open-meteo.com/v1/marine',variables:'wave_height,wave_direction,wave_period',speed:'wave_height',direction:'wave_direction',period:'wave_period',unit:'m',factor:1,reverse:true};}
  async function load(){
   updateTime();if(layer==='off'){field=[];status.textContent='';value.textContent='Layer cuaca nonaktif.';draw();return;}
   const id=++serial,g=grid(),cfg=apiConfig(),time=stamp(selectedDate()),key=layer+'|'+time+'|'+g.points.map(p=>p.lat.toFixed(2)+','+p.lon.toFixed(2)).join(';');
   status.textContent='Memuat '+(layer==='current'?'arus':layer)+'…';button.classList.add('primary');
   try{
    let data=cache.get(key);if(!data){const q=new URLSearchParams({latitude:g.points.map(p=>p.lat.toFixed(4)).join(','),longitude:g.points.map(p=>p.lon.toFixed(4)).join(','),hourly:cfg.variables,start_hour:time,end_hour:time,timezone:'GMT',cell_selection:'sea'});const response=await fetch(cfg.url+'?'+q);if(!response.ok)throw Error('HTTP '+response.status);data=await response.json();cache.set(key,data);if(cache.size>18)cache.delete(cache.keys().next().value);}
    if(id!==serial)return;const rows=Array.isArray(data)?data:[data];field=g.points.map((p,i)=>{const h=rows[i]?.hourly||{},speed=Number(h[cfg.speed]?.[0]),direction=Number(h[cfg.direction]?.[0]),period=cfg.period?Number(h[cfg.period]?.[0]):null;if(!Number.isFinite(speed)||!Number.isFinite(direction))return null;const magnitude=speed*cfg.factor,angle=(direction+(cfg.reverse?180:0))*Math.PI/180;return {...p,magnitude,direction,period,dx:Math.sin(angle),dy:-Math.cos(angle)};}).filter(Boolean);
    if(!field.length)throw Error(layer==='current'&&Number(slider.value)>40?'Prakiraan arus tersedia sekitar 10 hari ke depan.':'Data model tidak tersedia pada waktu atau area ini.');
    const avg=field.reduce((s,p)=>s+p.magnitude,0)/field.length,max=Math.max(...field.map(p=>p.magnitude));value.textContent=(layer==='wind'?'Wind':layer==='current'?'Arus':'Wave')+' rata-rata '+avg.toFixed(1)+' '+cfg.unit+' · maksimum '+max.toFixed(1)+' '+cfg.unit;
    status.textContent='Open‑Meteo · '+field.length+' titik model · '+(layer==='current'?'resolusi arus ±8 km':'tampilan interpolasi');legend();particles=[];draw();animate();
   }catch(error){if(id!==serial)return;field=[];value.textContent='Data belum tersedia.';status.textContent=error.message||'Layer gagal dimuat.';draw();}
  }
  function resize(){const size=map.getSize(),ratio=Math.min(devicePixelRatio||1,2);L.DomUtil.setPosition(pane,map.containerPointToLayerPoint([0,0]));canvas.width=size.x*ratio;canvas.height=size.y*ratio;canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';ctx.setTransform(ratio,0,0,ratio,0,0);return size;}
  function nearest(x,y){let best=null,dist=Infinity;for(const p of field){const q=map.latLngToContainerPoint([p.lat,p.lon]),d=(q.x-x)**2+(q.y-y)**2;if(d<dist){dist=d;best={...p,x:q.x,y:q.y};}}return best;}
  function draw(){const size=resize();ctx.clearRect(0,0,size.x,size.y);if(!field.length)return;ctx.lineCap='round';for(const p of field){const q=map.latLngToContainerPoint([p.lat,p.lon]);if(q.x<-20||q.y<-20||q.x>size.x+20||q.y>size.y+20)continue;const len=10+Math.min(16,p.magnitude*1.2);ctx.save();ctx.translate(q.x,q.y);ctx.rotate(Math.atan2(p.dy,p.dx));ctx.strokeStyle=colorFor(p.magnitude);ctx.lineWidth=2.4;ctx.shadowColor='#fff';ctx.shadowBlur=3;ctx.beginPath();ctx.moveTo(-len/2,0);ctx.lineTo(len/2,0);ctx.lineTo(len/2-5,-4);ctx.moveTo(len/2,0);ctx.lineTo(len/2-5,4);ctx.stroke();ctx.restore();}
   if(!particles.length)for(let i=0;i<Math.min(150,Math.max(70,size.x*size.y/6000));i++)particles.push({x:Math.random()*size.x,y:Math.random()*size.y,age:Math.random()*80});
   ctx.globalAlpha=.85;ctx.lineWidth=1.7;for(const p of particles){const v=nearest(p.x,p.y);if(!v)continue;const scale=layer==='wave'?1.4:Math.max(.7,Math.min(3,v.magnitude*.17));ctx.strokeStyle=colorFor(v.magnitude);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x-v.dx*9,p.y-v.dy*9);ctx.stroke();p.x+=v.dx*scale;p.y+=v.dy*scale;p.age++;if(p.age>95||p.x<0||p.y<0||p.x>size.x||p.y>size.y){p.x=Math.random()*size.x;p.y=Math.random()*size.y;p.age=0;}}ctx.globalAlpha=1;
  }
  function animate(){cancelAnimationFrame(frame);if(layer==='off'||!field.length)return;const tick=()=>{draw();frame=requestAnimationFrame(tick)};frame=requestAnimationFrame(tick);}
  function choose(next){layer=next;panel.querySelectorAll('[data-weather]').forEach(b=>b.classList.toggle('active',b.dataset.weather===next));button.classList.toggle('primary',next!=='off');if(next==='off'){cancelAnimationFrame(frame);playing=false;play.textContent='▶';}load();}
  button.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden&&layer==='off')choose('wind');};panel.querySelector('[data-weather-close]').onclick=()=>panel.hidden=true;panel.querySelectorAll('[data-weather]').forEach(b=>b.onclick=()=>choose(b.dataset.weather));
  slider.oninput=()=>{updateTime();clearTimeout(timer);timer=setTimeout(load,350);};play.onclick=()=>{playing=!playing;play.textContent=playing?'❚❚':'▶';if(playing)timer=setInterval(()=>{let n=Number(slider.value)+1;if(n>56)n=-56;slider.value=n;load();},900);else clearInterval(timer);};
  let moveTimer;map.on('moveend resize',()=>{if(layer==='off')return;clearTimeout(moveTimer);moveTimer=setTimeout(load,550);});updateTime();
 }
 ready();
})();
