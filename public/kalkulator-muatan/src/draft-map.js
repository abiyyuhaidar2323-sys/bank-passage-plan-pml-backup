(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DraftDepthMap = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const points = [
    {id:'FP', label:'Haluan kiri', x:.82, y:.25},
    {id:'FS', label:'Haluan kanan', x:.82, y:.75},
    {id:'MP', label:'Tengah kiri', x:.50, y:.25},
    {id:'MS', label:'Tengah kanan', x:.50, y:.75},
    {id:'AP', label:'Buritan kiri', x:.18, y:.25},
    {id:'AS', label:'Buritan kanan', x:.18, y:.75}
  ];
  const stops = [[237,247,251], [185,223,241], [113,172,216], [48,106,157], [11,40,75]];
  const geometry = {x:24, y:67, w:552, h:172, bottom:239};
  const hull = 'M42 67 H482 L576 106 V200 L482 239 H42 Q24 239 24 221 V85 Q24 67 42 67 Z';
  const clamp = t => Math.max(0, Math.min(1, t));
  const interpolate = (a,b,t) => a + (b-a)*t;
  const finite = Number.isFinite;
  const meters = new Intl.NumberFormat('id-ID', {minimumFractionDigits:3,maximumFractionDigits:3});
  const format = value => finite(value) ? meters.format(value) : '—';
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

  function parseDraft(value) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return null;
      value = Number(trimmed.replace(',', '.'));
    }
    return finite(value) && value >= .01 && value <= 10 ? value : null;
  }

  function scaleFor(values, fallback = {min:0,max:6}) {
    const valid = values.filter(finite);
    if (!valid.length) return {...fallback};
    const min = Math.min(...valid);
    const max = Math.max(...valid);
    if (max - min < .000001) return {min:Math.max(0,min-.05),max:max+.05};
    return {min,max};
  }

  function color(draft, scale) {
    if (!finite(draft) || !(scale.max > scale.min)) return '#e2e8ee';
    const p = clamp((draft-scale.min)/(scale.max-scale.min)) * (stops.length-1);
    const i = Math.min(stops.length-2,Math.floor(p));
    return '#' + stops[i].map((v,j) =>
      Math.round(interpolate(v,stops[i+1][j],p-i)).toString(16).padStart(2,'0')).join('');
  }

  function estimate(drafts, x, y) {
    if (drafts.length !== 6 || !drafts.every(finite) || !finite(x) || !finite(y)) return null;
    const side = clamp((y-.25)/.5);
    const col = x <= .50 ? [4,2,.18,.50] : [2,0,.50,.82];
    const fore = clamp((x-col[2])/(col[3]-col[2]));
    const a = interpolate(drafts[col[0]],drafts[col[0]+1],side);
    const b = interpolate(drafts[col[1]],drafts[col[1]+1],side);
    return interpolate(a,b,fore);
  }

  function makeSvg(drafts, scale, options = {}) {
    const {selected=null, vessel='', phase='', interactive=true} = options;
    const valid = drafts.length === 6 && drafts.every(finite);
    const prefix = String(options.idPrefix || 'draft-map').replace(/[^a-zA-Z0-9_-]/g,'');
    const clipId = prefix+'-hull';
    const legendId = prefix+'-legend';
    // Use narrow gradient bands. Stops on each band follow the draft scale.
    const bands = 92;
    const strip = geometry.w / bands;
    const stripGradients = [];
    const stripRects = [];
    if (valid) for (let i=0; i<bands; i++) {
      const x = (i+.5)/bands;
      const port = estimate(drafts,x,.25);
      const starboard = estimate(drafts,x,.75);
      const gradient = [{y:0,d:port},{y:.25,d:port},{y:.75,d:starboard},{y:1,d:starboard}];
      if (Math.abs(starboard-port) > 1e-12) {
        for (let j=0; j<stops.length; j++) {
          const d = interpolate(scale.min,scale.max,j/(stops.length-1));
          const q = (d-port)/(starboard-port);
          if (q > 0 && q < 1) gradient.push({y:.25+.5*q,d});
        }
      }
      gradient.sort((a,b)=>a.y-b.y);
      const id = prefix+'-column-'+i;
      stripGradients.push('<linearGradient id="'+id+'" x2="0" y2="1">'+
        gradient.map(({y,d})=>'<stop offset="'+y.toFixed(6)+'" stop-color="'+color(d,scale)+'"/>').join('')+
        '</linearGradient>');
      stripRects.push('<rect x="'+(geometry.x+i*strip).toFixed(3)+'" y="'+geometry.y+'" width="'+
        (strip+.14).toFixed(3)+'" height="'+geometry.h+'" fill="url(#'+id+')"/>');
    }
    const legendStops = stops.map((_,i)=>{
      const t=i/(stops.length-1);
      return '<stop offset="'+t+'" stop-color="'+color(interpolate(scale.min,scale.max,t),scale)+'"/>';
    }).join('');
    const markerSvg = points.map((point,i)=>{
      const active = selected === point.id;
      const stroke = active ? '#006963' : '#17354a';
      const value = drafts[i];
      const chip = color(value,scale);
      return '<g transform="translate('+(geometry.x+geometry.w*point.x)+' '+(geometry.y+geometry.h*point.y)+')"'+
        (interactive ? ' data-point="'+point.id+'" role="button" tabindex="0" aria-pressed="'+active+'" aria-label="'+
        safe(point.label+', '+format(value)+' meter')+'" class="draft-marker"' : '')+'>'+
        '<title>'+safe(point.label+' '+format(value)+' m')+'</title>'+
        '<rect x="-44" y="-20" width="88" height="40" rx="7" fill="#fff" stroke="'+stroke+'" stroke-width="'+(active?3:1.35)+'"/>'+
        '<rect x="-35" y="-12" width="7" height="24" rx="3" fill="'+chip+'"/>'+
        '<text x="-20" y="-4" font-size="10" font-weight="750" fill="#40566a">'+point.id+'</text>'+
        '<text x="-20" y="12" font-size="15" font-weight="750" fill="#122b40">'+format(value)+'</text></g>';
    }).join('');
    const mid = (scale.min+scale.max)/2;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 335" role="'+(interactive?'group':'img')+
      '" aria-label="Pemetaan draft tongkang" font-family="system-ui, sans-serif">'+
      '<title>'+safe([vessel,phase,'Peta draft (m)'].filter(Boolean).join(' · '))+'</title>'+
      '<desc>Skema tampak atas. Draft bertambah dari biru muda ke biru tua.</desc>'+
      '<defs><clipPath id="'+clipId+'"><path d="'+hull+'"/></clipPath><linearGradient id="'+legendId+'">'+
      legendStops+'</linearGradient>'+stripGradients.join('')+'</defs>'+
      '<rect width="600" height="335" fill="#f6f9fc"/>'+
      '<text x="24" y="23" fill="#243e54" font-size="13" font-weight="750">'+safe([vessel,phase].filter(Boolean).join(' · '))+'</text>'+
      '<g fill="#466176" font-weight="750" font-size="11" letter-spacing="1">'+
      '<text x="24" y="54">BURITAN</text><text x="300" y="54" text-anchor="middle">PORT / KIRI</text>'+
      '<text x="576" y="54" text-anchor="end">HALUAN</text>'+
      '<text x="300" y="257" text-anchor="middle">STARBOARD / KANAN</text></g>'+
      '<path d="'+hull+'" fill="#e2e8ee"/><g clip-path="url(#'+clipId+')">'+stripRects.join('')+
      '<path d="M24 153 H576 M208 67 V239 M392 67 V239" fill="none" stroke="#47647a" stroke-dasharray="5 5" stroke-opacity=".68"/></g>'+
      '<path d="'+hull+'" fill="none" stroke="#173954" stroke-width="2.2"/>'+markerSvg+
      '<text x="24" y="284" fill="#273f56" font-size="11" font-weight="750">DRAFT (m)</text>'+
      '<rect x="24" y="292" width="552" height="10" rx="4" fill="url(#'+legendId+')"/>'+
      '<g fill="#273f56" font-size="12"><text x="24" y="321">'+format(scale.min)+'</text>'+
      '<text x="300" y="321" text-anchor="middle">'+format(mid)+'</text>'+
      '<text x="576" y="321" text-anchor="end">'+format(scale.max)+'</text></g></svg>';
  }

  return {points, parseDraft, scaleFor, estimate, color, format, makeSvg};
});
