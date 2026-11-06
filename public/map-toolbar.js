(() => {
  const wrap = document.querySelector('.mapwrap');
  const toolbar = wrap.querySelector('.maptools');
  const fullscreen = document.getElementById('mapfull');
  wrap.append(fullscreen);
  const menu = document.createElement('details');
  menu.className = 'map-tool-menu';
  const summary = document.createElement('summary');
  summary.textContent = '☷ Alat peta';
  menu.append(summary);
  toolbar.before(menu);
  menu.append(toolbar);
  L.DomEvent.disableClickPropagation(menu);
  L.DomEvent.disableScrollPropagation(menu);
  toolbar.addEventListener('click', event => {
    if (event.target.closest('button')) menu.open = false;
  });
})();
