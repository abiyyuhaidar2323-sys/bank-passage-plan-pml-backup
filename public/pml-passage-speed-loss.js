import {fetchWeatherBatch} from './weather-eta-api.js?v=20';
import {modelSpeedLoss, requiredWeather} from './pml-speed-loss.js?v=1';

export function plannedSamples(trip, start, speed) {
  const first = {...trip.points[0], distance: 0, course: trip.segments[0].course};
  const ends = trip.segments.map(segment => ({
    ...(segment.end ? trip.points[segment.endIndex] : segment.endPoint),
    name: segment.end ? segment.waypoint : 'Menuju ' + segment.waypoint,
    distance: segment.total, course: segment.course,
  }));
  return [first, ...ends].map(point => ({
    ...point, timestamp: new Date(start + point.distance / speed * 3600000).toISOString(),
  }));
}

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
  for (let offset = 0; offset < points.length; offset += 8) {
    signal.throwIfAborted();
    const batch = points.slice(offset, offset + 8);
    let weatherRows;
    try {
      weatherRows = await fetchWeatherBatch(batch.map(({lat, lon, timestamp}) => ({lat, lon, timestamp})),
        signal, {mode: 'passage-plan', allowPartial: true});
    } catch (error) {
      signal.throwIfAborted();
      weatherRows = batch.map(() => ({weather: {}, warnings: [error.message]}));
    }
    signal.throwIfAborted();
    for (const [i, point] of batch.entries()) {
      const {weather, warnings = []} = weatherRows[i];
      const missing = requiredWeather.filter(key => !Number.isFinite(weather[key]));
      rows.push({...point, weather, warnings, missing,
        model: missing.length ? null : modelSpeedLoss(profile, weather, point.course)});
    }
    onProgress(rows.length, points.length);
  }
  return rows;
}
