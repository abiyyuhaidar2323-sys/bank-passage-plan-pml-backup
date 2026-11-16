import {plannedSamples, samplePassageWeather} from './pml-passage-weather.js?v=1';
import {modelSpeedLoss} from './pml-speed-loss.js?v=1';

export function actualSog(point, reports) {
  const time = Date.parse(point.timestamp);
  const report = reports.find(report =>
    Date.parse(report.timestamp) === time && Number.isFinite(report.lat) && Number.isFinite(report.lon) &&
    Math.abs(report.lat - point.lat) <= 1e-6 &&
    Math.abs(((report.lon - point.lon + 540) % 360) - 180) <= 1e-6 &&
    Number.isFinite(report.speed) && report.speed >= 0);
  return report?.speed ?? null;
}

export async function passageSpeedLoss(trip, start, profile, signal, onProgress) {
  const points = plannedSamples(trip, start, profile.baseline);
  const rows = [];
  for await (const row of samplePassageWeather(points, signal)) {
    rows.push({...row, model: row.missing.length ? null : modelSpeedLoss(profile, row.weather, row.course)});
    onProgress(rows.length, points.length);
  }
  return rows;
}
