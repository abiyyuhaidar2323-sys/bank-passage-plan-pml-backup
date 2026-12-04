(async function () {
  'use strict';
  const model = DraftCargoModel;
  const response = await fetch('data/fleet.json.gz');
  if (!response.ok) throw new Error('Gagal mengambil data armada');
  const bytes = await response.arrayBuffer();
  const blob = new Blob([bytes]);
  const compressed = new Uint8Array(bytes)[0] === 0x1f;
  const stream = compressed ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob.stream();
  const data = await new Response(stream).json();
  const byId = id => document.getElementById(id);
  const phases = model.phases;
  const points = model.points;
  const phaseNames = {
    PRELOAD:'Sebelum muat', LOADED:'Sesudah muat', DISCHARGE:'Setelah bongkar', CHANGE:'Selisih'
  };
  const statusNames = {
    INCOMPLETE:'Menunggu data survei', GAIN:'Indikasi awal air masuk',
    LOSS:'Berat berkurang', DISTRIBUTION:'Trim atau kemiringan berubah', WITHIN:'Dalam toleransi'
  };
  const numeric = new Intl.NumberFormat('id-ID', {minimumFractionDigits:3, maximumFractionDigits:3});
  const densityFmt = new Intl.NumberFormat('id-ID', {minimumFractionDigits:3, maximumFractionDigits:4});
  const storagePrefix = 'patria.draftCargo.v1.';
  const select = byId('vessel');
  const inProgress = new Map();
  let vessel;
  let mapPhase = 'PRELOAD';
  let selected = null;
  let result;
  let saved;

  function format(value, unit = '', signed = false) {
    if (!Number.isFinite(value)) return '—';
    const rounded = Math.round(value * 1000) / 1000;
    return (signed && rounded > 0 ? '+' : '') + numeric.format(rounded || 0) + (unit ? ' ' + unit : '');
  }

  function inputId(phase, index) { return phase + '-' + index; }

  function mountTables() {
    const labels = points.map(([, label]) => label + ' (m)').concat('Densitas air (t/m³)');
    byId('readings').innerHTML = labels.map((label, index) =>
      '<tr><th scope="row">' + label + '</th>' +
      phases.map(phase => '<td><input id="' + inputId(phase, index) + '" autocomplete="off" inputmode="decimal" ' +
        'aria-label="' + label + ' · ' + phaseNames[phase] + '"></td>').join('') + '</tr>').join('');
    byId('stage-results').innerHTML = ['Draft rata-rata (m)', 'Displacement (MT)'].map((label, index) =>
      '<tr><th scope="row">' + label + '</th>' + phases.map(phase => '<td><span id="result-' + phase + '-' + index + '">—</span>' +
        (index === 1 ? '<span class="out-of-range" id="range-' + phase + '" hidden>Di luar tabel</span>' : '') + '</td>').join('') + '</tr>').join('');
    byId('comparison').innerHTML = points.map(([, label], i) =>
      '<tr><th scope="row">' + label + '</th><td id="before-' + i + '"></td><td id="after-' + i + '"></td><td id="diff-' + i + '"></td></tr>').join('');
  }

  function emptyRecord() {
    return {
      surveys:Object.fromEntries(phases.map(phase => [phase, {draft:Array(6).fill(null), rho:null}])),
      screeningTolerance:.02,
      knownWeight:0
    };
  }

  function storedRecord(name) {
    const record = emptyRecord();
    try {
      const payload = JSON.parse(localStorage.getItem(storagePrefix + name));
      if (payload?.schemaVersion !== 1 || payload.vessel !== name) return record;
      for (const phase of phases) {
        const stage = payload.surveys?.[phase];
        record.surveys[phase] = {
          draft:points.map((_, i) => model.decimal(stage?.draft?.[i], .01, 10)),
          rho:model.decimal(stage?.rho, .95, 1.1)
        };
      }
      record.screeningTolerance = model.decimal(payload.screeningTolerance, .001, .2) ?? .02;
      record.knownWeight = model.decimal(payload.knownWeight, -30000, 30000) ?? 0;
    } catch {
      // Storage may be restricted by the browser, including in private mode.
    }
    return record;
  }

  function fields() {
    return {
      surveys:Object.fromEntries(phases.map(phase => [phase, {
        draft:points.map((_, i) => byId(inputId(phase,i)).value),
        rho:byId(inputId(phase,6)).value
      }])),
      screeningTolerance:byId('tolerance').value,
      knownWeight:byId('known').value
    };
  }

  function populate(record) {
    for (const phase of phases) {
      record.surveys[phase].draft.forEach((value, i) => { byId(inputId(phase,i)).value = String(value ?? ''); });
      byId(inputId(phase,6)).value = String(record.surveys[phase].rho ?? '');
    }
    byId('tolerance').value = String(record.screeningTolerance ?? '');
    byId('known').value = String(record.knownWeight ?? '');
  }

  function setStatus(message, error = false) {
    byId('save-status').textContent = message;
    byId('save-status').dataset.error = String(error);
  }

  function validate() {
    let firstInvalid = null;
    function check(id, min, max, optional) {
      const element = byId(id);
      const okay = (optional && element.value.trim() === '') || model.decimal(element.value, min, max) !== null;
      element.setAttribute('aria-invalid', String(!okay));
      element.title = okay ? '' : 'Rentang ' + min + ' sampai ' + max;
      if (!okay && !firstInvalid) firstInvalid = element;
    }
    for (const phase of phases) {
      points.forEach((_, i) => check(inputId(phase,i), .01, 10, true));
      check(inputId(phase,6), .95, 1.1, true);
    }
    check('tolerance', .001, .2, false);
    check('known', -30000, 30000, false);
    return firstInvalid;
  }

  const updateGraphic = BargeDraftMap.mount(byId('barge-map'), points, index => {
    selected = index;
    showMap();
  });

  function draftSvg(interactive) {
    const drafts = result.stages[mapPhase].draft;
    const booklet = {min:vessel.minDraft, max:vessel.maxDraft};
    const mode = byId('draft-scale').value;
    const scaleValues = mode === 'all' ? phases.flatMap(phase => result.stages[phase].draft) : drafts;
    const scale = mode === 'booklet' ? booklet : DraftDepthMap.scaleFor(scaleValues, booklet);
    return DraftDepthMap.makeSvg(drafts, scale, {
      vessel:vessel.name, phase:phaseNames[mapPhase], selected:points[selected]?.[0], interactive
    });
  }

  function selectDraftPoint(event) {
    const marker = event.target.closest('[data-point]');
    if (!marker) return;
    selected = points.findIndex(([code]) => code === marker.dataset.point);
    showMap();
  }

  byId('draft-depth-map').addEventListener('click', selectDraftPoint);
  byId('draft-depth-map').addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    selectDraftPoint(event);
  });
  byId('draft-scale').addEventListener('change', showMap);
  byId('draft-download').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([draftSvg(false)], {type:'image/svg+xml'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = vessel.name + '-' + phaseNames[mapPhase] + '-peta-draft.svg';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  function showMap() {
    const comparing = mapPhase === 'CHANGE';
    const values = comparing ? result.draftChanges : result.stages[mapPhase].draft;
    byId('barge-map').hidden = !comparing;
    byId('draft-depth-map').hidden = comparing;
    byId('draft-controls').hidden = comparing;
    byId('map-legend').hidden = !comparing;
    if (comparing) {
      updateGraphic(values, selected, {
        difference:true,
        tolerance:model.decimal(byId('tolerance').value, .001, .2) ?? .02,
        format:(value, signed) => format(value, '', signed)
      });
    } else {
      const focusedPoint = byId('draft-depth-map').contains(document.activeElement)
        ? document.activeElement.dataset.point : null;
      byId('draft-depth-map').innerHTML = draftSvg(true);
      if (focusedPoint) byId('draft-depth-map').querySelector('[data-point="' + focusedPoint + '"]')?.focus({preventScroll:true});
    }
    for (const button of byId('map-phases').children) button.setAttribute('aria-pressed', String(button.dataset.phase === mapPhase));
    for (const phase of phases) points.forEach((_, i) => {
      byId(inputId(phase,i)).dataset.selected = String(i === selected && (mapPhase === phase || (comparing && phase !== 'LOADED')));
    });
    if (comparing) {
      const swatch = document.createElement('span');
      swatch.className = 'swatch difference';
      swatch.setAttribute('aria-hidden','true');
      byId('map-legend').replaceChildren('Berkurang', swatch, 'Bertambah');
    }
    const detail = byId('point-detail');
    if (selected === null) {
      detail.textContent = comparing ? 'Selisih setelah bongkar − sebelum muat'
        : 'Trim terukur A − F ' + format(result.stages[mapPhase].trim, 'm', true);
      return;
    }
    const label = document.createElement('strong');
    label.textContent = points[selected][1];
    const value = comparing
      ? 'Sebelum ' + format(result.stages.PRELOAD.draft[selected], 'm') +
        ' · Setelah ' + format(result.stages.DISCHARGE.draft[selected], 'm') +
        ' · Selisih ' + format(values[selected], 'm', true)
      : phaseNames[mapPhase] + ' · ' + format(values[selected], 'm');
    detail.replaceChildren(label, value);
  }

  function render() {
    validate();
    result = model.summary(fields(), vessel);
    byId('cargo').textContent = format(result.cargo);
    for (const phase of phases) {
      const stage = result.stages[phase];
      byId('result-' + phase + '-0').textContent = format(stage.meanDraft);
      byId('result-' + phase + '-1').textContent = format(stage.mass);
      byId('range-' + phase).hidden = !stage.outsideTable;
    }
    result.draftChanges.forEach((value, i) => {
      byId('before-' + i).textContent = format(result.stages.PRELOAD.draft[i]);
      byId('after-' + i).textContent = format(result.stages.DISCHARGE.draft[i]);
      byId('diff-' + i).textContent = format(value, '', true);
    });
    const screening = byId('screening');
    screening.textContent = statusNames[result.status];
    screening.dataset.state = result.status;
    byId('mean-change').textContent = format(result.meanChange, 'm', true);
    byId('percent-change').textContent = format(result.percentChange, '%', true);
    byId('weight-change').textContent = format(result.weightChange, 'MT', true);
    byId('unexplained').textContent = format(result.unexplained, 'MT', true);
    byId('weight-tolerance').textContent = format(result.weightTolerance, 'MT');
    showMap();
  }

  function choose(name) {
    vessel = data.fleet.find(item => item.name === name);
    const stored = storedRecord(name);
    populate(stored);
    saved = JSON.stringify(fields());
    if (inProgress.has(name)) populate(inProgress.get(name));
    select.value = name;
    selected = null;
    byId('vessel-range').textContent = 'Draft tabel ' + format(vessel.minDraft) + '–' + format(vessel.maxDraft, 'm');
    byId('rho-ref').textContent = 'ρ tabel ' + densityFmt.format(vessel.referenceDensity) + ' t/m³';
    byId('booklet').href = vessel.bookletUrl;
    const flagged = byId('source-flag');
    flagged.textContent = /preliminary/i.test(vessel.status) ? 'Booklet preliminary' : /partial/i.test(vessel.status) ? 'Tabel parsial' : '';
    flagged.hidden = !flagged.textContent;
    render();
    setStatus(JSON.stringify(fields()) === saved ? 'Simpan lokal di browser' : 'Perubahan belum disimpan');
  }

  function validatedPayload() {
    const invalid = validate();
    if (invalid) {
      if (invalid.closest('details')) invalid.closest('details').open = true;
      invalid.focus();
      setStatus('Ada nilai di luar rentang input.', true);
      return null;
    }
    return {
      schemaVersion:1, vessel:vessel.name, hydroSnapshot:data.extractedOn,
      surveys:Object.fromEntries(phases.map(phase => [phase, {draft:result.stages[phase].draft, rho:result.stages[phase].density}])),
      screeningTolerance:model.decimal(byId('tolerance').value, .001, .2),
      knownWeight:model.decimal(byId('known').value, -30000, 30000)
    };
  }

  mountTables();
  select.replaceChildren(...data.fleet.map(item => new Option(item.name, item.name)));
  for (const phase of Object.keys(phaseNames)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.phase = phase;
    button.textContent = phaseNames[phase];
    button.addEventListener('click', () => { mapPhase = phase; showMap(); });
    byId('map-phases').append(button);
  }
  select.addEventListener('change', () => {
    if (JSON.stringify(fields()) !== saved) inProgress.set(vessel.name, fields());
    else inProgress.delete(vessel.name);
    choose(select.value);
  });
  document.addEventListener('input', event => {
    if (event.target.form !== byId('survey')) return;
    render();
    setStatus(JSON.stringify(fields()) === saved ? 'Simpan lokal di browser' : 'Perubahan belum disimpan');
  });
  byId('readings').addEventListener('focusin', event => {
    if (event.target.tagName !== 'INPUT') return;
    const [phase, index] = event.target.id.split('-');
    mapPhase = phase;
    selected = Number(index) < 6 ? Number(index) : null;
    showMap();
  });
  byId('survey').addEventListener('submit', event => {
    event.preventDefault();
    const payload = validatedPayload();
    if (!payload) return;
    try {
      localStorage.setItem(storagePrefix + vessel.name, JSON.stringify(payload));
      inProgress.delete(vessel.name);
      saved = JSON.stringify(fields());
      setStatus('Survei tersimpan di browser');
    } catch {
      setStatus('Browser tidak dapat menyimpan. Gunakan Ekspor JSON.', true);
    }
  });
  byId('export').addEventListener('click', () => {
    const payload = validatedPayload();
    if (!payload) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload,null,2) + '\n'], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'draft-cargo-' + vessel.name.toLowerCase().replaceAll(' ','-') + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  byId('snapshot').textContent = data.extractedOn;
  choose(data.fleet.some(item => item.name === 'PATRIA 3227') ? 'PATRIA 3227' : data.fleet[0].name);
})().catch(() => {
  document.getElementById('save-status').textContent = 'Data tongkang gagal dimuat. Muat ulang halaman untuk mencoba lagi.';
});
