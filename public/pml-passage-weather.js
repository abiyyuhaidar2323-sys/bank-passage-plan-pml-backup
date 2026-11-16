import {fetchWeatherBatch} from './weather-eta-api.js?v=20';
import {requiredWeather} from './pml-speed-loss.js?v=1';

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

export async function* samplePassageWeather(points, signal) {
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
      yield {...point, weather, warnings, missing};
    }
  }
}
