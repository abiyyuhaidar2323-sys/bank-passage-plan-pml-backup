(function (root, factory) {
  'use strict';
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.DraftCargoModel = model;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const phases = ['PRELOAD', 'LOADED', 'DISCHARGE'];
  const points = [
    ['FP', 'Haluan kiri'], ['FS', 'Haluan kanan'],
    ['MP', 'Tengah kiri'], ['MS', 'Tengah kanan'],
    ['AP', 'Buritan kiri'], ['AS', 'Buritan kanan']
  ];
  const EPSILON = 1e-9;

  function decimal(value, min = -Infinity, max = Infinity) {
    if (typeof value === 'string') {
      const input = value.trim();
      if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(input)) return null;
      value = Number(input.replace(',', '.'));
    }
    return typeof value === 'number' && Number.isFinite(value) &&
      value >= min && value <= max ? value : null;
  }

  function bracket(rows, draft) {
    if (!Number.isFinite(draft) || rows.length < 2 ||
        draft < rows[0][0] - EPSILON || draft > rows.at(-1)[0] + EPSILON) return null;
    let first = 0;
    let last = rows.length - 1;
    while (last - first > 1) {
      const mid = Math.floor((first + last) / 2);
      if (rows[mid][0] <= draft) first = mid;
      else last = mid;
    }
    const lower = rows[first];
    const upper = rows[last];
    if (Math.abs(draft - lower[0]) <= EPSILON) return {lower, upper:lower, fraction:0};
    if (Math.abs(draft - upper[0]) <= EPSILON) return {lower:upper, upper, fraction:0};
    return {lower, upper, fraction:(draft - lower[0]) / (upper[0] - lower[0])};
  }

  function interpolate(interval, column) {
    if (!interval) return null;
    const a = interval.lower[column];
    const b = interval.upper[column];
    return Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * interval.fraction : null;
  }

  function stage(input, vessel) {
    const draft = points.map((_, index) => decimal(input?.draft?.[index], .01, 10));
    const density = decimal(input?.rho, .95, 1.1);
    const pairMean = index => draft[index] === null || draft[index + 1] === null
      ? null : (draft[index] + draft[index + 1]) / 2;
    const forward = pairMean(0);
    const midship = pairMean(2);
    const aft = pairMean(4);
    const meanDraft = [forward, midship, aft].includes(null) ? null : (forward + 6 * midship + aft) / 8;
    const trim = forward === null || aft === null ? null : aft - forward;
    const interval = meanDraft === null ? null : bracket(vessel.hydro, meanDraft);
    const densityRef = decimal(vessel.referenceDensity, .95, 1.1);
    const factor = density !== null && densityRef !== null ? density / densityRef : null;
    const tableMass = interpolate(interval, 1);
    const tableTpc = interpolate(interval, 3);
    return {
      draft, density, densityRef, forward, midship, aft, meanDraft, trim, tableMass,
      mass: tableMass === null || factor === null ? null : tableMass * factor,
      tpc: tableTpc === null || factor === null ? null : tableTpc * factor,
      outsideTable: meanDraft !== null && interval === null,
      interval: interval ? {
        lowerDraft:interval.lower[0], upperDraft:interval.upper[0],
        lowerMass:interval.lower[1], upperMass:interval.upper[1], fraction:interval.fraction
      } : null
    };
  }

  function difference(before, after) {
    return before === null || after === null ? null : after - before;
  }

  function summary(record, vessel) {
    const stages = Object.fromEntries(phases.map(phase => [phase, stage(record.surveys?.[phase], vessel)]));
    const before = stages.PRELOAD;
    const loaded = stages.LOADED;
    const after = stages.DISCHARGE;
    const tolerance = decimal(record.screeningTolerance, .001, .2);
    const knownWeight = decimal(record.knownWeight, -30000, 30000);
    const cargo = difference(before.mass, loaded.mass);
    const weightChange = difference(before.mass, after.mass);
    const unexplained = difference(knownWeight, weightChange);
    const weightTolerance = before.tpc === null || tolerance === null ? null : before.tpc * 100 * tolerance;
    const draftChanges = before.draft.map((v, i) => difference(v, after.draft[i]));
    const meanChange = difference(before.meanDraft, after.meanDraft);
    const percentChange = meanChange === null || !before.meanDraft ? null : meanChange / before.meanDraft * 100;
    let status = 'INCOMPLETE';
    if (unexplained !== null && weightTolerance !== null && draftChanges.every(value => value !== null)) {
      if (unexplained > weightTolerance + EPSILON) status = 'GAIN';
      else if (unexplained < -weightTolerance - EPSILON) status = 'LOSS';
      else if (draftChanges.some(value => Math.abs(value) > tolerance + EPSILON)) status = 'DISTRIBUTION';
      else status = 'WITHIN';
    }
    return {stages, cargo, weightChange, unexplained, weightTolerance, draftChanges, meanChange, percentChange, status};
  }

  return {phases, points, decimal, bracket, stage, summary};
});
