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
document.getElementById('coordinate-search-form').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  const point = findMapCoordinates(form.elements.coordinates.value);
  if (!point || !map) {
    form.querySelector('output').textContent = 'Masukkan satu pasangan lintang dan bujur. Pisahkan dengan / jika perlu.';
    return;
  }
  form.querySelector('output').textContent = '';
  form.closest('dialog').close();
  coordinateSearchMarker?.remove();
  map.setView(point, Math.max(12, map.getZoom()));
  coordinateSearchMarker = L.marker(point).addTo(map)
    .bindPopup('<b>Hasil pencarian</b>' + coordinatePopupDetails(point)).openPopup();
};
