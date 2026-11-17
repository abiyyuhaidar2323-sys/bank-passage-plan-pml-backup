import {sampleWeather} from './pandu.mjs';
import {createOpenMeteoSampler} from './openmeteo.mjs';

export function runWeatherSampler(provider, origin, pmlOptions, signal) {
  if (provider !== 'open-meteo') return point => sampleWeather(origin, point, pmlOptions);

  const samplers = new Map(), inFlight = new Map();
  return async point => {
    const time = Date.parse(point.timestamp);
    const day = Math.floor(time / 86400000) * 86400000;
    const key = [point.lat, point.lon, day].join('|');
    if (!samplers.has(key)) {
      samplers.set(key, createOpenMeteoSampler([point], {from:day,to:day+86399999,signal,strict:true,inFlight})
        .then(sampler => ({sampler, point})));
    }
    const loaded = await samplers.get(key);
    return {...await loaded.sampler.sample(loaded.point,time),...point};
  };
}
