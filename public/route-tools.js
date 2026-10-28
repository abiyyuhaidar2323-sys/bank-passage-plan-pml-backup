function pmlUUID(){const b=new Uint8Array(16);crypto.getRandomValues(b);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}
let insertionIndex=0,insertionName='';
function axisCoordinate(input,latitude){
 const s=String(input??'').trim().toUpperCase().replace(/,/g,'.');if(!s)return null;
 const hemi=s.match(/[NSEW]/g);if(hemi?.length>1||hemi&&(latitude?!/[NS]/.test(hemi[0]):!/[EW]/.test(hemi[0])))return null;
 if(/[^\d\s.\-+°º'′’"″”NSEW:]/.test(s))return null;
 const nums=s.match(/[-+]?\d+(?:\.\d+)?/g)?.map(Number);if(!nums?.length||nums.length>3)return null;
 if(nums.length>1&&(nums[0]%1||nums[1]<0||nums[1]>=60)||nums.length===3&&(nums[1]%1||nums[2]<0||nums[2]>=60))return null;
 let value=Math.abs(nums[0])+(nums[1]||0)/60+(nums[2]||0)/3600;
 if(hemi&&nums[0]<0&&/[NE]/.test(hemi[0]))return null;
 if(hemi?/[SW]/.test(hemi[0]):nums[0]<0)value=-value;
 return Number.isFinite(value)&&Math.abs(value)<=(latitude?90:180)?value:null;
}
function parsePassageText(text){
 const rows=[];let rejected=0;
 for(const raw of String(text).slice(0,100000).split(/\r?\n/)){
  const line=raw.trim();if(!line)continue;
  const axis=/(-?\d{1,3}(?:[.,]\d+)?(?:\s*[°º]\s*|\s+)?(?:\d{1,2}(?:[.,]\d+)?\s*['′’]?\s*)?(?:\d{1,2}(?:[.,]\d+)?\s*["″”]\s*)?[NSEW])\b/gi;
  const matches=[...line.matchAll(axis)],lat=matches.find(m=>/[NS]$/i.test(m[0])),lon=matches.find(m=>/[EW]$/i.test(m[0]));
  if(lat||lon){let name=line.slice(0,Math.min(lat?.index??Infinity,lon?.index??Infinity)).replace(/^\s*\d+[.)]?\s*/,'').replace(/[|;]+/g,' ').trim();rows.push({name:name||'WP '+(rows.length+1),lat:lat?.[0]||'',lon:lon?.[0]||'',raw:line});continue;}
  const cols=line.split(/[;\t|]+/).map(x=>x.trim()).filter(Boolean);
  if(cols.length>=3){const a=axisCoordinate(cols[cols.length-2],true),b=axisCoordinate(cols[cols.length-1],false);if(a!==null&&b!==null){rows.push({name:cols.slice(0,-2).join(' ').replace(/^\d+\s+/,''),lat:cols[cols.length-2],lon:cols[cols.length-1],raw:line});continue}}
  if(/\d/.test(line)&&/[°º′']|\b[NS]\b|\b[EW]\b/.test(line))rejected++;
 }
 return {rows,rejected};
}
function openInsert(){
 if(!route)return;insertionIndex=Math.min(selected+1,points.length);insertionName='';
 const select=document.querySelector('#insert-position');select.innerHTML='<option value="0">Di awal, sebelum '+esc(points[0]?.name||'WP 1')+'</option>'+points.map((p,i)=>'<option value="'+(i+1)+'">Sesudah '+(i+1)+'. '+esc(p.name)+(i+1<points.length?' / sebelum '+esc(points[i+1].name):' (akhir rute)')+'</option>').join('');select.value=insertionIndex;
 document.querySelector('#insert-name').value='WP BARU';document.querySelector('#insert-lat').value='';document.querySelector('#insert-lon').value='';document.querySelector('#insert-error').textContent='';document.querySelector('#insert-dialog').showModal();
}
function insertAt(lat,lon){remember();const index=Math.min(Math.max(0,insertionIndex),points.length);points.splice(index,0,{name:insertionName||'WP BARU',lat,lon});selected=index;adding=false;editing=true;render(true);toast('Waypoint disisipkan pada urutan '+(index+1)+'. Simpan draft atau ekspor GPX.');}
function restoreRouteBank(base){
 let local=[];try{local=JSON.parse(localStorage.getItem('pml-custom-routes'))||[]}catch{}
 let cached;try{cached=JSON.parse(localStorage.getItem('pml-sheet-cache'))}catch{}
 // Route yang sudah dihapus dari Master Route tidak boleh hidup kembali dari cache lama.
 // ID ini berasal dari Master Route aktif yang sudah diverifikasi ulang.
 const archived=new Set([800024,800029,800033,36871583,...pmlArchivedIds()]);
 const source=Array.isArray(cached?.routes)?cached.routes:base;
 return [...source.filter(r=>!archived.has(Number(r.id))),...(Array.isArray(local)?local:[])];
}
function pmlArchivedIds(){try{return (JSON.parse(localStorage.getItem('pml-archived-route-ids'))||[]).filter(x=>Number.isInteger(x)&&x>0)}catch{return []}}
function pmlRememberArchive(id){const ids=new Set(pmlArchivedIds());ids.add(Number(id));localStorage.setItem('pml-archived-route-ids',JSON.stringify([...ids]));}
function persistCustomRoutes(){try{localStorage.setItem('pml-custom-routes',JSON.stringify(all.filter(r=>typeof r.id==='string')))}catch{toast('Penyimpanan browser penuh; ekspor GPX untuk menyimpan rute.')}}
function mountRouteTools(){
 document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>document.getElementById(b.dataset.close).close());
 document.querySelector('#insert-save').onclick=()=>{const lat=axisCoordinate(document.querySelector('#insert-lat').value,true),lon=axisCoordinate(document.querySelector('#insert-lon').value,false),name=document.querySelector('#insert-name').value.trim();if(lat===null||lon===null||!name)return document.querySelector('#insert-error').textContent='Isi nama dan koordinat yang valid. Periksa menit/detik <60 serta arah S/N/E/W.';insertionIndex=Number(document.querySelector('#insert-position').value);insertionName=name;document.querySelector('#insert-dialog').close();insertAt(lat,lon)};
 document.querySelector('#insert-on-map').onclick=()=>{insertionIndex=Number(document.querySelector('#insert-position').value);insertionName=document.querySelector('#insert-name').value.trim()||'WP BARU';editing=true;adding=true;depthMode=false;document.querySelector('#depthtool').classList.remove('primary');document.querySelector('#insert-dialog').close();render();toast('Klik peta untuk menyisipkan WP di urutan '+(insertionIndex+1)+'. Klik Edit rute untuk membatalkan.')};
}
mountRouteTools();

function showEmptyBank(){route=null;points=[];listing();markers.forEach(m=>m.remove());lines.forEach(l=>l.remove());markers=[];lines=[];document.querySelector('#routetitle').textContent='Belum ada rute aktif';document.querySelector('#vessel').textContent='Upload foto untuk membuat draft lokal.';document.querySelector('#wplist').innerHTML='';for(const id of ['delete-route','export','add','edit','apply','delete','save','undo','prev','next','reset'])document.getElementById(id).disabled=true;for(const id of ['distance','wpcount','eta','arrival','course','dtg'])document.getElementById(id).textContent='—';document.querySelector('#notice').textContent='Daftar aktif kosong. Upload foto atau muat ulang data Sheets.';}
