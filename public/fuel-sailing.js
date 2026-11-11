/* Sailing estimate: constant total hourly rates, no waiting or manoeuvring. */
(function(){
 const section=document.createElement('section');section.className='fuel-sailing';section.setAttribute('aria-labelledby','fuel-title');
 section.innerHTML='<h3 id="fuel-title">Estimasi Fuel Sailing</h3><div class="fuel-inputs"><label for="fuel-me">Total ME (L/jam)<input id="fuel-me" type="number" min="0" step="any" inputmode="decimal" placeholder="Isi total ME"></label><label for="fuel-ae">Total AE (L/jam)<input id="fuel-ae" type="number" min="0" step="any" inputmode="decimal" placeholder="Isi total AE"></label></div><div id="fuel-result" aria-live="polite"></div><small>Estimasi = jam sailing × konsumsi ME/AE per jam, belum termasuk laytime AE dan <em>Outbond</em></small>';
 const arrival=document.querySelector('.arrival'),row=document.createElement('div');row.className='eta-fuel-row';arrival.before(row);row.append(arrival,section);
 const me=section.querySelector('#fuel-me'),ae=section.querySelector('#fuel-ae'),out=section.querySelector('#fuel-result');
 try{const saved=JSON.parse(localStorage.getItem('pml-fuel-sailing'));if(saved){me.value=saved.me??'';ae.value=saved.ae??'';}}catch{}
 let weather=null;const wx=document.createElement('div');wx.style.cssText='font-size:11px;line-height:1.5;margin:4px 0';out.after(wx);
 window.addEventListener('pml:weather-fuel',e=>{weather=e.detail;update();});
 const number=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 function update(){
 wx.textContent='';
  const st=typeof stats==='function'?stats():null,speed=Number(document.querySelector('#speed').value),hours=st?.total/speed;
  const rate=el=>el.value.trim()===''?null:Number(el.value),m=rate(me),a=rate(ae);
  for(const el of [me,ae]){const n=rate(el);el.setAttribute('aria-invalid',String(n!==null&&(!Number.isFinite(n)||n<0)));}
  if(!st?.complete||typeof route==='undefined'||!route||points.length<2||!Number.isFinite(hours)||speed<.1||speed>60){out.textContent='Lengkapi rute dan kecepatan valid untuk menghitung fuel sailing.';return;}
  if([m,a].some(n=>n!==null&&(!Number.isFinite(n)||n<0))){out.textContent='Isi konsumsi nol atau angka positif dalam L/jam.';return;}
  if(weather){wx.textContent=weather.complete&&Number.isFinite(weather.hours)?'Pandu Cuaca · '+weather.label+' · '+number.format(weather.hours)+' jam · '+(m===null||a===null?'Lengkapi ME dan AE':number.format(weather.hours*(m+a))+' L (ME '+number.format(weather.hours*m)+' L · AE '+number.format(weather.hours*a)+' L)'):'Pandu Cuaca: hasil parsial; total fuel perjalanan belum tersedia.';}
  const fuel=n=>n===null?'Belum diisi':number.format(hours*n)+' L';
  out.textContent=number.format(hours)+' jam sailing · ME: '+fuel(m)+' · AE: '+fuel(a)+' · Total: '+(m===null||a===null?'Lengkapi ME dan AE':number.format(hours*(m+a))+' L');
 }
 for(const el of [me,ae])el.addEventListener('input',()=>{try{localStorage.setItem('pml-fuel-sailing',JSON.stringify({me:me.value,ae:ae.value}));}catch{}update();});
 document.querySelector('#speed').addEventListener('input',update);
 window.addEventListener('pml:route-view-change',()=>{weather=null;update();});window.addEventListener('pml-ready',update);
 new MutationObserver(update).observe(document.querySelector('#routetitle'),{childList:true});update();
})();
