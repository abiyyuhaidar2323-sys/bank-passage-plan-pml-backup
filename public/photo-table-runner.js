async function readCrewTable(c,worker,{signal,progress=()=>{}}={}){
 const check=()=>{if(signal?.aborted)throw new DOMException('Dibatalkan','AbortError');},read=async(canvas,psm=7,chars='')=>{check();await worker.setParameters({tessedit_pageseg_mode:String(psm),tessedit_char_whitelist:chars,preserve_interword_spaces:'1'});const pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height).data;let ink=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]<100)ink++;if(ink<canvas.width*canvas.height*.005)return {text:'',confidence:100};const r=await worker.recognize(canvas);check();return {text:r.data.text.trim(),confidence:r.data.confidence};};
 progress('Mendeteksi perspektif, baris, dan kolom tabel…');const geo=PMLPhotoImage.geometry(c);progress('Membaca metadata…');const page=await read(c,6),meta=PMLPhoto.metadata(page.text),cells=[];if(geo.columns.length<5){return {rows:PMLPhoto.textRows(page.text),text:page.text,meta,method:'teks halaman; batas kolom belum lengkap'};}
 const xs=geo.columns,count=Math.min(6,xs.length-1);let started=false,empty=0;
 for(let i=0;i<geo.bands.length;i++){
  const b=geo.bands[i];progress(`Membaca baris tabel ${i+1}/${geo.bands.length}…`);const values=[],evidence=[];
  for(let k=0;k<count;k++){
   const box={...b,left:xs[k]+10,width:xs[k+1]-xs[k]-20},chars=k===0?'0123456789':k===2||k===3?'0123456789OI.,°\'" NSEW+-':'';
   
   const first=await read(PMLPhotoImage.crop(c,box,true),7,chars);let chosen=first,alternatives=[];
   const axis=k===2||k===3,valid=t=>PMLPhoto.coord(t,k===2,true).value!==null;
   if((axis&&first.text&&!valid(first.text))||first.confidence<75){const retry=await read(PMLPhotoImage.crop(c,box,false),k===1?8:7,chars);alternatives.push(retry);if(axis?(valid(retry.text)&&(!valid(first.text)||retry.confidence>first.confidence)):retry.confidence>first.confidence)chosen=retry;}
   if((axis&&chosen.text&&!valid(chosen.text))||(k===0&&chosen.confidence<90)){
    const third=await read(PMLPhotoImage.crop(c,box,true),13,chars);alternatives.push(third);
    const prior=cells.at(-1)?.sequence,numberOK=/^[1-9]\d{0,2}$/.test(third.text);
    if(axis?valid(third.text):numberOK&&(!/^[1-9]\d{0,2}$/.test(chosen.text)||third.confidence>chosen.confidence||prior&&+third.text===prior+1))chosen=third;
   }
   values.push(chosen.text);evidence.push({raw:first.text,selected:chosen.text,confidence:chosen.confidence,alternatives,box});
  }
  // Read the entire source row again when a coordinate cell failed; accept only explicit valid coordinates.
  if([2,3].some(k=>!PMLPhoto.coord(values[k]||'',k===2,true).value&&PMLPhoto.coord(values[k]||'',k===2,true).value!==0)){
   const row=await read(PMLPhotoImage.crop(c,{...b,left:xs[0]+8,width:xs.at(-1)-xs[0]-16}),7);const matches=[...row.text.toUpperCase().matchAll(/[0-9OI]{1,3}\s*[°']\s*[0-9OIS]{1,5}(?:[.,][0-9OIS]+|['°"]\s*[0-9OIS]{1,3}(?:[.,][0-9OIS]+)?)\s*[°'"]?\s*[NSEW]/g)];
   for(const k of [2,3])if(PMLPhoto.coord(values[k]||'',k===2,true).value===null){const candidate=matches.find(m=>PMLPhoto.coord(m[0],k===2,true).value!==null);if(candidate){evidence[k].alternatives.push({text:candidate[0],confidence:row.confidence,method:'baca ulang seluruh baris'});values[k]=candidate[0];evidence[k].selected=candidate[0];}}
  }
  const sequence=/^[1-9]\d{0,2}$/.test(values[0])?+values[0]:null,name=String(values[1]||'').replace(/^[|!~\s]+|[|~\s]+$/g,'');
  if(!started){if((sequence===1||(PMLPhoto.coord(values[2]||'',true,true).value!==null||PMLPhoto.coord(values[3]||'',false,true).value!==null))&&name&&!/NAME|WAY|LATITUDE|LONGITUDE|NUMBER|COURSE/i.test(name))started=true;else continue;}
  if(/^NO\s*[:;]\s*[\d,. ]+$/i.test(name)&&!values[2]&&!values[3])continue;
  if(/TOTAL|DISTANCE|CHART/i.test(name)){if(name.includes('TOTAL')){const total=await read(PMLPhotoImage.crop(c,{...b,left:xs[4]||xs.at(-2),width:c.width-(xs[4]||xs.at(-2))}),7,'0123456789., NM');const m=total.text.match(/\d+[.,]?\d*/);if(m)meta.total=m[0].replace(',','.');}continue;}
  if(!sequence&&!name&&!values[2]&&!values[3]){if(++empty>=3)break;continue;}empty=0;
  if(!sequence&&!/[A-Z0-9]/i.test(name)&&!/[NSEW]/.test(values[2]+values[3]))continue;
  if(sequence&&sequence>300)continue;
  cells.push({sequence,name,lat:values[2]||'',lon:values[3]||'',course:values[4]||'',distance:values[5]||'',raw:values.join(' | '),rawCells:evidence,bbox:{...b,left:xs[0],width:xs.at(-1)-xs[0]},confidence:Math.min(...evidence.slice(1,4).filter(e=>e.selected).map(e=>e.confidence))});
 }
 while(cells.length){const r=cells.at(-1);if(r.sequence>0&&r.sequence<=300||/\d[^A-Z]*[NS]/i.test(r.lat)||/\d[^A-Z]*[EW]/i.test(r.lon))break;cells.pop();}
 const rows=PMLPhoto.rows(cells);if(cells.length){const first=cells[0].bbox;const head=await read(PMLPhotoImage.crop(c,{left:0,top:0,width:c.width,height:Math.max(1,first.top-8)}),6);Object.assign(meta,PMLPhoto.metadata(head.text+'\n'+page.text));const last=cells.at(-1).bbox;const foot=await read(PMLPhotoImage.crop(c,{left:0,top:last.top+last.height+8,width:c.width,height:Math.max(1,c.height-last.top-last.height-8)}),6);const total=foot.text.match(/(?:TOTAL|JUMLAH)\s*(?:DISTANCE|JARAK)\s*[:|]?\s*(\d+[.,]?\d*)/i);if(total)meta.total=total[1].replace(',','.');}rows.forEach(r=>{for(const [k,lat]of [[2,true],[3,false]]){const e=r.rawCells[k];if(!e)continue;const vals=[e.raw,...e.alternatives.map(x=>x.text)].map(t=>PMLPhoto.coord(t,lat,PMLPhoto.pattern(cells))).filter(x=>x.value!==null);if(vals.some(v=>Math.abs(v.value-vals[0].value)>1e-9))r.conflict=true;}});
 return {rows,text:page.text,meta,method:`pembacaan sel · ${geo.columns.length} batas kolom`,geometry:geo};
}
