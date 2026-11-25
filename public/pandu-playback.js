import {routePoint} from './weather-eta-core.js?v=8';

const clock = new Intl.DateTimeFormat('id-ID',{
  dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta',
});
const coord = p => Number.isFinite(p?.lat) && Math.abs(p.lat)<=85 &&
  Number.isFinite(p?.lon) && Math.abs(p.lon)<=180;
const latLng = p => [p.lat,p.lon];
const show = (value,unit) => Number.isFinite(value)
  ? value.toLocaleString('id-ID',{maximumFractionDigits:1})+' '+unit : '—';

const normalizeBearing = value => ((Math.round(value)%360)+360)%360;
const bearingLabel = value => String(normalizeBearing(value)).padStart(3,'0')+'°';

export function weatherBearing(value,from=false) {
  if (!Number.isFinite(value)) return null;
  return {
    label:(from?'Dari ':'Ke ')+bearingLabel(value),
    rotation:normalizeBearing(value+(from?180:0)),
  };
}

export function playbackSegments(output, ais=false) {
  const baseline = output?.profile?.baseline;
  if (ais) {
    const reports = (output?.rows||[]).filter(r=>coord(r.point))
      .map(r=>({...r,time:Date.parse(r.point.timestamp)}))
      .filter(r=>Number.isFinite(r.time)).sort((a,b)=>a.time-b.time);
    return reports.slice(1).flatMap((row,i)=>{
      const previous=reports[i], speed=row.actual, standard=row.metrics?.baseline??baseline;
      if (row.time<=previous.time) return [];
      const w=row.item?.weather;
      return [{
        start:previous.time,end:row.time,from:previous.point,to:row.point,
        label:'Laporan AIS '+(i+2),course:row.course,baseline:standard,speed,
        loss:row.metrics?.actualLossPct??row.actualLoss,projected:row.metrics?.weatherSog,
        delay:null,wind:w?.windSpeed,wave:w?.waveHeight,current:w?.currentSpeed,
        windFrom:w?.windDirection,waveFrom:w?.waveDirection,currentTo:w?.currentDirection,
      }];
    });
  }
  const rows=output?.result?.rows||[];
  return rows.flatMap((row,i)=>{
    const previous=rows[i-1];
    const from=previous?.arrival===row.departure?previous.position:row.start;
    if (!coord(from)||!coord(row.position)||!Number.isFinite(row.departure)||
        !Number.isFinite(row.arrival)||row.arrival<=row.departure) return [];
    return [{
      start:row.departure,end:row.arrival,from,to:row.position,
      label:row.waypoint?'Menuju '+row.waypoint:'Segmen '+(i+1),
      course:row.course,baseline,speed:row.sog,loss:row.totalPct,
      delay:baseline>0&&Number.isFinite(row.dist)?(row.arrival-row.departure)/60000-row.dist/baseline*60:null,
      wind:row.weather?.wind,wave:row.weather?.wave,current:row.weather?.current,
      windFrom:row.weather?.windFrom,waveFrom:row.weather?.waveFrom,currentTo:row.weather?.currentTo,
    }];
  });
}

export function playbackAt(segments,time) {
  let low=0,high=segments.length-1;
  while (low<high) {
    const mid=Math.floor((low+high)/2);
    if (segments[mid].end<=time) low=mid+1;
    else high=mid;
  }
  const segment=segments[low];
  const fraction=Math.min(1,Math.max(0,(time-segment.start)/(segment.end-segment.start)));
  return {segment,position:routePoint(segment.from,segment.to,fraction)};
}

function element(tag,text,className) {
  const node=document.createElement(tag);
  if(text) node.textContent=text;
  if(className) node.className=className;
  return node;
}

export function playbackButton(output,{ais=false,title}={}) {
  const button=element('button','Simulasikan');
  button.type='button';
  button.onclick=()=>{
    const segments=playbackSegments(output,ais);
    openPlayback(segments,{ais,title});
  };
  return button;
}

function color(loss) {
  if(!Number.isFinite(loss)) return '#77899a';
  if(loss<=0) return '#2879bb';
  return 'hsl('+Math.max(0,34-loss*0.85)+' 87% 47%)';
}

function openPlayback(segments,{ais,title}) {
  const dialog=element('dialog',null,'pandu-playback');
  const heading=element('h2',title||'Simulasi Pandu Cuaca');
  dialog.setAttribute('aria-label','Simulasi Pandu Cuaca');
  const close=element('button','Tutup');
  close.type='button';
  close.onclick=()=>dialog.close();
  const header=element('header',null,'pandu-playback-header');
  header.append(heading,close);
  dialog.append(header);
  document.body.append(dialog);
  let map,frame=null;
  dialog.addEventListener('close',()=>{
    if(frame!==null) cancelAnimationFrame(frame);
    map?.remove();
    dialog.remove();
  },{once:true});
  dialog.showModal();
  if(!segments.length) {
    dialog.append(element('p','Data posisi dan waktu untuk simulasi belum tersedia.'));
    return;
  }

  const mapNode=element('div',null,'pandu-playback-map');
  const controls=element('div',null,'pandu-playback-controls');
  const play=element('button','Putar'), jump=element('button','Lompat ke speed loss terbesar');
  play.type=jump.type='button';
  const slider=element('input');
  slider.type='range';
  slider.min='0';
  slider.max='1000';
  slider.step='1';
  slider.value='0';
  slider.setAttribute('aria-label','Geser waktu simulasi');
  controls.append(play,slider,jump);
  const summary=element('section',null,'pandu-playback-summary');
  const nowLabel=element('strong'), context=element('span');
  const weather=element('div',null,'pandu-playback-metrics');
  const directions=[];
  const fields=(ais?['Angin','Gelombang','Arus','Rencana → SOG AIS','Speed loss observasi','SOG proyeksi']:
    ['Angin','Gelombang','Arus','Rencana → SOG proyeksi','Speed loss','Tambahan waktu segmen']).map((label,index)=>{
    const item=element('div'),value=element('strong');
    item.append(element('span',label),value);
    if(index<3) {
      const direction=element('div',null,'pandu-weather-direction');
      const arrow=element('span','↑','pandu-weather-arrow'),caption=element('span');
      arrow.setAttribute('aria-hidden','true');
      direction.append(arrow,caption);
      item.append(direction);
      directions.push({arrow,caption});
    }
    weather.append(item);
    return value;
  });
  summary.append(nowLabel,context,weather,
    element('small','Panah menunjukkan arah gerak · 000° = utara sejati'));
  const note=ais?'Penurunan SOG adalah observasi AIS. Penyebab dan tambahan waktu akibat cuaca belum terkonfirmasi.'
    : outputNote(segments);
  if(note) summary.append(element('small',note));
  dialog.append(mapNode,controls,summary);

  map=L.map(mapNode,{worldCopyJump:true});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  const track=L.featureGroup().addTo(map),canvas=L.canvas({padding:0.5});
  for(const s of segments) {
    L.polyline([latLng(s.from),latLng(s.to)],{
      renderer:canvas,color:color(s.loss),weight:4,opacity:0.83,interactive:false,
      dashArray:Number.isFinite(s.loss)?null:'5 6',
    }).addTo(track);
  }
  map.fitBounds(track.getBounds(),{padding:[26,26],maxZoom:13,animate:false});
  const pulse=L.polyline([],{weight:9,interactive:false,className:'pandu-playback-pulse'}).addTo(map);
  const ship=L.marker(latLng(segments[0].from),{interactive:false,zIndexOffset:500,icon:L.divIcon({
    className:'pandu-playback-vessel',html:'<span class="pandu-playback-tow"><i></i><b></b></span>',
    iconSize:[34,46],iconAnchor:[17,13],
  })}).addTo(map);
  const first=segments[0].start,last=segments.at(-1).end,duration=last-first;
  let time=first,active,previousFrame;
  const strongest=segments.reduce((peak,s)=>s.loss>Math.max(0,peak?.loss??0)?s:peak,null);
  jump.disabled=!strongest;

  function draw(next,focus=false) {
    time=next;
    const {segment:s,position}=playbackAt(segments,time);
    ship.setLatLng(latLng(position));
    slider.value=String(Math.round((time-first)/duration*1000));
    const timestamp=clock.format(time)+' WIB';
    slider.setAttribute('aria-valuetext',timestamp);
    nowLabel.textContent=timestamp;
    if(active!==s) {
      active=s;
      context.textContent=s.label+' · '+(ais?'Arah track ':'Course ')+
        (Number.isFinite(s.course)?bearingLabel(s.course):'—');
      [weatherBearing(s.windFrom,true),weatherBearing(s.waveFrom,true),
        weatherBearing(s.currentTo)].forEach((direction,index)=>{
        const {arrow,caption}=directions[index];
        arrow.hidden=!direction;
        caption.textContent=direction?.label??'Arah —';
        arrow.style.transform=direction?'rotate('+direction.rotation+'deg)':'';
      });
      const values=[show(s.wind,'kn'),show(s.wave,'m'),show(s.current,'kn'),
        show(s.baseline,'kn')+' → '+show(s.speed,'kn'),show(s.loss,'%'),
        ais?show(s.projected,'kn'):Number.isFinite(s.delay)
          ? (s.delay< -0.05?'−':s.delay>0.05?'+':'')+show(Math.abs(s.delay),'mnt'):'—'];
      values.forEach((value,i)=>{fields[i].textContent=value;});
      pulse.setLatLngs(s.loss>0?[latLng(s.from),latLng(s.to)]:[]);
      pulse.setStyle({color:color(s.loss),weight:6+Math.min(5,Math.max(0,s.loss||0)/10)});
      ship.getElement()?.style.setProperty('--course',(s.course||0)+'deg');
    }
    if(focus||!map.getBounds().pad(-0.12).contains(latLng(position))) map.panTo(latLng(position),{animate:false});
  }
  function pause() {
    if(frame!==null) cancelAnimationFrame(frame);
    frame=null;
    previousFrame=null;
    play.textContent='Putar';
  }
  function tick(stamp) {
    const elapsed=previousFrame==null?0:Math.min(100,stamp-previousFrame);
    previousFrame=stamp;
    draw(Math.min(last,time+elapsed*duration/36000));
    if(time<last) frame=requestAnimationFrame(tick);
    else pause();
  }
  play.onclick=()=>{
    if(frame!==null){pause();return;}
    if(time>=last) draw(first);
    play.textContent='Jeda';
    frame=requestAnimationFrame(tick);
  };
  slider.oninput=()=>{pause();draw(first+duration*Number(slider.value)/1000);};
  jump.onclick=()=>{if(strongest){pause();draw((strongest.start+strongest.end)/2,true);}};
  draw(first);
}

function outputNote(segments) {
  return segments.some(s=>[s.wind,s.wave,s.current].some(v=>!Number.isFinite(v)))
    ? 'Tanda — berarti data perhitungan awal belum tersedia.' : '';
}
