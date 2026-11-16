import {speedBreakdown} from './weather-eta-core.js?v=8';

export const requiredWeather = [
  'windSpeed', 'windDirection', 'waveHeight', 'waveDirection', 'currentSpeed', 'currentDirection',
];

export function modelSpeedLoss(profile, weather, course) {
  return speedBreakdown(profile, {
    wind: weather.windSpeed, windFrom: weather.windDirection,
    wave: weather.waveHeight, waveFrom: weather.waveDirection, period: weather.wavePeriod,
    current: weather.currentSpeed, currentTo: weather.currentDirection,
  }, course);
}
