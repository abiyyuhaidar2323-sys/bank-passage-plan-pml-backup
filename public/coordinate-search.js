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
document.getElementById('coordinate-search-open').onclick = () => {
  const dialog = document.getElementById('coordinate-search');
  dialog.showModal();
  dialog.querySelector('input').focus();
};
let placeSearchController;
const placeCache=new Map();
function focusSearchResult(point,name){
 document.getElementById('coordinate-search').close();coordinateSearchMarker?.remove();
 map.setView(point,12);
 const content=document.createElement('div'),title=document.createElement('b');title.textContent=name;content.append(title);
 const info=document.createElement('div');info.innerHTML=coordinatePopupDetails(point);content.append(info);
 coordinateSearchMarker=L.marker(point).addTo(map).bindPopup(content).openPopup();
}
document.getElementById('coordinate-search').addEventListener('close',()=>placeSearchController?.abort());
document.getElementById('coordinate-search-form').onsubmit=async event=>{
 event.preventDefault();placeSearchController?.abort();
 const form=event.currentTarget,query=form.elements.coordinates.value.trim(),output=form.querySelector('output');
 output.replaceChildren();const point=findMapCoordinates(query);if(!map)return;
 if(point)return focusSearchResult(point,'Hasil koordinat');
 if(!/[a-zA-ZÀ-ž]/.test(query)||query.length<2){output.textContent='Masukkan nama tempat atau koordinat yang valid.';return;}
 const controller=new AbortController();placeSearchController=controller;output.textContent='Mencari tempat…';
 try{
 let results=placeCache.get(query.toLowerCase());
 if(!results){const url=new URL('https://geocoding-api.open-meteo.com/v1/search');url.search=new URLSearchParams({name:query,count:'10',language:'id',format:'json'});
 const response=await fetch(url,{signal:controller.signal});if(!response.ok)throw Error();
 const data=await response.json();results=(data.results||[]).filter(r=>Number.isFinite(r.latitude)&&Number.isFinite(r.longitude)).sort((a,b)=>(b.country_code==='ID')-(a.country_code==='ID'));placeCache.set(query.toLowerCase(),results);}
 if(controller.signal.aborted)return;output.replaceChildren();
 if(!results.length){output.textContent='Tempat belum ditemukan. Coba nama kota atau kecamatan terdekat.';return;}
 focusSearchResult(L.latLng(results[0].latitude,results[0].longitude),[results[0].name,results[0].admin1,results[0].country].filter(Boolean).join(', '));
 output.textContent='Hasil lain: ';
 for(const r of results.slice(0,5)){const button=document.createElement('button');button.type='button';button.textContent=[r.name,r.admin1,r.country].filter(Boolean).join(', ');button.style.cssText='display:block;width:100%;text-align:left;margin:4px 0;font-size:12px';button.onclick=()=>focusSearchResult(L.latLng(r.latitude,r.longitude),button.textContent);output.append(button);}
 }catch(e){if(e.name!=='AbortError')output.textContent='Pencarian tempat gagal. Coba kembali atau gunakan koordinat.';}
};
