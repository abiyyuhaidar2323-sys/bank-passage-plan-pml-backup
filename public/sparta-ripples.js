(() => {
  const home = document.getElementById('sparta-home');
  const layer = home?.querySelector('[data-ripples]');
  if (!layer) return;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let last = null;

  function ripple(event) {
    if (motion.matches) return;

    const now = performance.now();
    if (event.type === 'pointermove') {
      if (last && (now - last.time < 65 || Math.hypot(event.clientX - last.x, event.clientY - last.y) < 23)) return;
    }
    last = {x: event.clientX, y: event.clientY, time: now};

    const rect = layer.getBoundingClientRect();
    const drop = document.createElement('span');
    drop.style.left = `${event.clientX - rect.left}px`;
    drop.style.top = `${event.clientY - rect.top}px`;
    drop.addEventListener('animationend', () => drop.remove(), {once: true});
    if (layer.children.length >= 10) layer.firstElementChild.remove();
    layer.append(drop);
  }

  home.addEventListener('pointermove', ripple, {passive: true});
  home.addEventListener('pointerdown', ripple, {passive: true});
  home.addEventListener('pointerleave', () => { last = null; });
  motion.addEventListener('change', () => layer.replaceChildren());
})();
