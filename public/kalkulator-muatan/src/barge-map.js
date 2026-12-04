(function (root) {
  'use strict';
  const namespace = 'http://www.w3.org/2000/svg';
  const hull = 'M42 48 H420 L520 91 V169 L420 212 H42 Q28 212 28 198 V62 Q28 48 42 48 Z';
  const positions = [
    {x:430, y:93}, {x:430, y:169}, {x:278, y:93},
    {x:278, y:169}, {x:123, y:93}, {x:123, y:169}
  ];
  const palette = ['#e8f7f4', '#bde9df', '#89d5c7', '#53b4a9', '#28918b'];

  function node(tag, attrs, content) {
    const element = document.createElementNS(namespace, tag);
    Object.entries(attrs || {}).forEach(([key, value]) => element.setAttribute(key, value));
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function color(value, options) {
    if (!Number.isFinite(value)) return '#edf1f4';
    if (options.difference) {
      if (Math.abs(value) < .0005) return '#e8f1ef';
      const severity = Math.abs(value) > options.tolerance + 1e-9;
      return value > 0 ? (severity ? '#efac94' : '#f9dbc9') : (severity ? '#8ac5de' : '#cdebf5');
    }
    const span = options.max - options.min;
    const fraction = span > 0 ? (value - options.min) / span : .5;
    return palette[Math.max(0, Math.min(4, Math.round(fraction * 4)))];
  }

  function mount(container, points, onPick) {
    const svg = node('svg', {viewBox:'0 0 550 248', role:'group', 'aria-label':'Skema tampak atas tongkang'});
    const defs = node('defs');
    const cutout = node('clipPath', {id:'hull-cutout'});
    cutout.append(node('path', {d:hull}));
    defs.append(cutout);
    svg.append(defs,
      node('text', {x:28,y:19,class:'axis-label'}, 'Buritan'),
      node('text', {x:520,y:19,class:'axis-label','text-anchor':'end'}, 'Haluan'),
      node('text', {x:274,y:34,class:'side-label','text-anchor':'middle'}, 'KIRI / PORT'),
      node('text', {x:274,y:239,class:'side-label','text-anchor':'middle'}, 'KANAN / STARBOARD'));
    const tint = node('g', {'clip-path':'url(#hull-cutout)'});
    const areas = positions.map((point, index) => {
      const aft = index >= 4;
      const mid = index === 2 || index === 3;
      const rect = node('rect', {x:aft?27:mid?200:354, y:index%2?130:47, width:aft?173:mid?154:169, height:83});
      tint.append(rect);
      return rect;
    });
    svg.append(tint,
      node('path', {d:'M28 130 H520 M200 48 V212 M354 48 V212', class:'division'}),
      node('path', {d:hull, class:'hull-outline'}));

    const markers = positions.map(({x,y}, i) => {
      const marker = node('g', {class:'marker', transform:'translate('+x+' '+y+')', tabindex:0, role:'button'});
      const title = node('title');
      const main = node('text', {x:0,y:-5,class:'point-key','text-anchor':'middle'}, points[i][0]);
      const readout = node('text', {x:0,y:15,class:'point-value','text-anchor':'middle'}, '—');
      marker.append(title, node('rect', {x:-44,y:-24,width:88,height:48,rx:8}), main, readout);
      marker.addEventListener('click', () => onPick(i));
      marker.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onPick(i);
        }
      });
      svg.append(marker);
      return {marker,title,readout};
    });
    container.replaceChildren(svg);

    return function update(values, selected, options) {
      markers.forEach(({marker,title,readout}, i) => {
        const v = values[i];
        const label = options.format(v, options.difference);
        readout.textContent = label;
        title.textContent = points[i][1] + ' · ' + (v === null ? 'Belum ada data' : label + ' m');
        marker.setAttribute('aria-label', title.textContent);
        marker.setAttribute('aria-pressed', String(selected === i));
        areas[i].setAttribute('fill', color(v, options));
      });
    };
  }
  root.BargeDraftMap = {mount};
})(globalThis);
