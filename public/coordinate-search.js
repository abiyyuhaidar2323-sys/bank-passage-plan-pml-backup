function coordinatePopupDetails(point) {
  const pair = [point.lat, point.lng].map(value => value.toFixed(6)).join(', ');
  const url = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(pair);
  return '<p><b>Koordinat WGS 84</b><br>' + pair +
    '<br><a target="_blank" rel="noopener noreferrer" href="' + url + '">Buka di Google Maps ↗</a></p>';
}

function findMapCoordinates(input) {
  const raw = input.trim().replace(/\bLS\b/gi, 'S').replace(/\bLU\b/gi, 'N')
    .replace(/\bBT\b/gi, 'E').replace(/\bBB\b/gi, 'W');
  const { coordinate, parse } = PMLCoordinates;
  const decimal = '[+−-]?(?:\\d+(?:[.,]\\d+)?|[.,]\\d+)';
  const plain = raw.match(new RegExp('^(' + decimal + ')\\s*[,;/|\\s]\\s*(' + decimal + ')$'));
  const rows = plain ? [{ lat: plain[1], lon: plain[2] }] :
    raw.split(/\s*[;/|\n]\s*/).length === 2
      ? [{ lat: raw.split(/\s*[;/|\n]\s*/)[0], lon: raw.split(/\s*[;/|\n]\s*/)[1] }]
      : parse(raw).rows;
  if (rows.length !== 1) return null;
  const lat = coordinate(rows[0].lat, true), lng = coordinate(rows[0].lon, false);
  return lat === null || lng === null ? null : L.latLng(lat, lng);
}

let coordinateSearchMarker;
(function(){
 const dialog=document.getElementById('coordinate-search'),form=document.getElementById('coordinate-search-form'),input=form.elements.coordinates,output=form.querySelector('output');
 const results=document.createElement('div');results.className='location-results';results.id='location-results';results.setAttribute('role','listbox');results.setAttribute('aria-label','Hasil pencarian');output.parentElement.after(results);
 input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',results.id);input.setAttribute('aria-expanded','false');input.autocomplete='off';
 const close=document.createElement('button');close.type='button';close.className='location-close';close.textContent='×';close.setAttribute('aria-label','Tutup cari lokasi');close.onclick=()=>dialog.close();form.prepend(close);
 let timer,controller,sequence=0,active=-1,shown=[],roster=[],rosterReady=false;const ships=new Map(),cache=new Map();
 window.addEventListener('pml:fleet-update',event=>{for(const v of event.detail?.vessels||[])ships.set(String(v.id),v);});
 function entries(){
  const routes=typeof all!=='undefined'?all:[],items=PMLLocationSearch.routeEntries(routes);
  for(const v of roster){if(v.archived)continue;const p=ships.get(String(v.id))?.track?.at(-1);items.push({name:v.name,region:'Armada PML · '+v.id,category:'Kapal',id:String(v.id),lat:p?.lat,lon:p?.lon,source:'CLS / Fleet Tracking PML',timestamp:p?.timestamp,aliases:[v.id],context:'',available:v.verified});}
  return [...(window.PMLLocationZones?.entries() || []), ...items];
 }
 async function loadRoster(){if(rosterReady)return;rosterReady=true;try{const r=await fetch('/api/cls?roster=1',{signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error();const d=await r.json();roster=d.roster||[];if(dialog.open&&input.value.trim())search();}catch{rosterReady=false;}}
 function reset(){clearTimeout(timer);controller?.abort();sequence++;active=-1;input.removeAttribute('aria-activedescendant');}
 function render(items,message){shown=items;active=-1;results.replaceChildren();output.textContent=message;input.setAttribute('aria-expanded',String(items.length>0));input.removeAttribute('aria-activedescendant');
  items.forEach((item,i)=>{const b=document.createElement('button');b.type='button';b.id='location-option-'+i;b.className='location-option';b.setAttribute('role','option');b.setAttribute('aria-selected','false');
   const title=document.createElement('strong');title.textContent=item.name;const meta=document.createElement('span');meta.textContent=[item.category,item.region].filter(Boolean).join(' · ');const source=document.createElement('small');source.textContent=item.source+(item.category==='Kapal'&&!PMLLocationSearch.valid(item)?' · Cek posisi saat dipilih':'');b.append(title,meta,source);b.onclick=()=>select(item);results.append(b);
  });
 }
 async function select(item){reset();const run=sequence;try{
   if(item.savedLocation){dialog.close();coordinateSearchMarker?.remove();window.PMLLocationZones.focus(item.savedLocation);return;}
   if(item.category==='Kapal'){
    output.textContent='Mengambil posisi terbaru '+item.name+'…';controller=new AbortController();const r=await fetch('/api/cls?'+new URLSearchParams({ids:item.id,mode:'last'}),{signal:controller.signal});const d=await r.json();if(!r.ok)throw Error(d.error||'Posisi kapal belum tersedia.');if(run!==sequence)return;const vessel=d.vessels?.[0],p=vessel?.track?.at(-1);if(!p||!PMLLocationSearch.valid(p))throw Error('Kapal belum memiliki posisi valid dari CLS.');ships.set(item.id,vessel);item={...item,lat:p.lat,lon:p.lon,timestamp:p.timestamp};
   }
   if(!PMLLocationSearch.valid(item))throw Error('Koordinat hasil belum valid.');
   dialog.close();coordinateSearchMarker?.remove();const point=L.latLng(item.lat,item.lon);map.setView(point,item.category==='Kapal'?12:item.category==='Tempat umum'?12:15);
   const content=document.createElement('div'),title=document.createElement('b');title.textContent=item.name;content.append(title);
   for(const text of [item.region,'Sumber: '+item.source,item.timestamp?'Waktu posisi: '+new Date(item.timestamp).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':''])if(text){const line=document.createElement('div');line.textContent=text;content.append(line);}
   const info=document.createElement('div');info.innerHTML=coordinatePopupDetails(point);content.append(info);
   if(item.sourceUrl){const link=document.createElement('a');link.href=item.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Lihat sumber lokasi';content.append(link);}
   coordinateSearchMarker=L.marker(point).addTo(map).bindPopup(content).openPopup();
  }catch(e){if(e.name!=='AbortError')output.textContent=e.message||'Lokasi gagal dimuat.';}
 }
 async function search(remote=true){reset();const run=sequence,q=input.value.trim();if(!q){render([],'Cari nama, alias, kapal, atau koordinat.');return;}
  const point=findMapCoordinates(q);if(point){render([{name:'Koordinat '+point.lat.toFixed(6)+', '+point.lng.toFixed(6),lat:point.lat,lon:point.lng,category:'Koordinat',source:'Input pengguna · WGS 84'}],'Pilih hasil untuk menuju koordinat.');return;}
  if(q.length<2){render([],'Ketik minimal 2 karakter.');return;}
  const local=PMLLocationSearch.search(entries(),q);render(local,local.length?'Hasil database PML. Pilih lokasi yang sesuai.':'Mencari lokasi umum…');
  if(local.length||!remote)return;
  if(q.length<3){output.textContent='Ketik minimal 3 karakter untuk lokasi umum.';return;}
  controller=new AbortController();const signal=controller.signal;
  try{let list=cache.get(PMLLocationSearch.norm(q));if(!list){const r=await fetch('https://photon.komoot.io/api/?'+new URLSearchParams({q,limit:'6',lang:'en'}),{signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});const d=await r.json();if(!r.ok)throw Error(r.status===429?'Layanan lokasi sedang membatasi permintaan. Coba lagi nanti.':'Pencarian lokasi umum gagal. Coba lagi atau gunakan koordinat.');list=PMLLocationSearch.photonResults(d);if(cache.size>=50)cache.delete(cache.keys().next().value);cache.set(PMLLocationSearch.norm(q),list);}
   if(signal.aborted||run!==sequence)return;render(list,list.length?'Hasil lokasi umum · OpenStreetMap / Photon.':'Lokasi belum ditemukan. Coba nama lain, wilayah, atau koordinat.');
  }catch(e){if(e.name!=='AbortError'&&run===sequence)render([],e.message||'Lokasi umum belum tersedia. Gunakan koordinat.');}
 }
 input.addEventListener('input',()=>{reset();render([],'');timer=setTimeout(()=>search(),450);});
 input.addEventListener('keydown',event=>{if(!shown.length)return;if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();active=(active+(event.key==='ArrowDown'?1:-1)+shown.length)%shown.length;[...results.children].forEach((b,i)=>b.setAttribute('aria-selected',String(i===active)));input.setAttribute('aria-activedescendant','location-option-'+active);results.children[active].scrollIntoView({block:'nearest'});}else if(event.key==='Enter'&&active>=0){event.preventDefault();select(shown[active]);}});
 form.onsubmit=event=>{event.preventDefault();search();};dialog.addEventListener('close',()=>{reset();input.setAttribute('aria-expanded','false');});
 document.getElementById('coordinate-search-open').onclick=()=>{dialog.showModal();input.focus();loadRoster();search();window.PMLLocationZones?.load().then(()=>{if(dialog.open&&input.value.trim())search();}).catch(()=>{});};
})();
