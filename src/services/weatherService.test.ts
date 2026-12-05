import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOpenMeteoWeather } from './weatherService';

function validWeatherPayload() {
  return {
    current: {
      temperature_2m: 0,
      relative_humidity_2m: 40,
      precipitation: 0,
      wind_speed_10m: 0,
      weather_code: 0,
    },
    daily: {
      time: ['2026-12-05'],
      temperature_2m_max: [8],
      temperature_2m_min: [0],
      precipitation_sum: [0],
      relative_humidity_2m_max: [60],
      wind_speed_10m_max: [5],
      weather_code: [0],
      precipitation_probability_max: [0],
      et0_fao_evapotranspiration: [1.2],
    },
    hourly: {
      time: ['2026-12-05T13:00'],
      temperature_2m: [5],
      relative_humidity_2m: [45],
      precipitation: [0],
      wind_speed_10m: [3],
      weather_code: [0],
      precipitation_probability: [0],
    },
  };
}

test('weather normalizer preserves valid zero values and real forecast points', () => {
  const weather = normalizeOpenMeteoWeather(
    'farm-1',
    25.5,
    85,
    '2026-12-05T08:00:00.000Z',
    validWeatherPayload(),
    false
  );

  assert.equal(weather.currentTempC, 0);
  assert.equal(weather.rainfallMm, 0);
  assert.equal(weather.weatherCode, 0);
  assert.equal(weather.daily[0].humidityMaxPct, 60);
  assert.equal(weather.hourly?.[0].tempC, 5);
  assert.equal(weather.precipProbabilityPct, 0);
});

test('weather normalizer rejects missing required values instead of inventing defaults', () => {
  const payload = validWeatherPayload();
  delete (payload.current as Partial<typeof payload.current>).temperature_2m;

  assert.throws(
    () =>
      normalizeOpenMeteoWeather(
        'farm-1',
        25.5,
        85,
        '2026-12-05T08:00:00.000Z',
        payload,
        false
      ),
    /missing current\.temperature_2m/
  );
});

test('weather normalizer omits incomplete hourly data rather than filling it with zeros', () => {
  const payload = validWeatherPayload();
  delete (payload.hourly as Partial<typeof payload.hourly>).temperature_2m;

  const weather = normalizeOpenMeteoWeather(
    'farm-1',
    25.5,
    85,
    '2026-12-05T08:00:00.000Z',
    payload,
    false
  );

  assert.equal(weather.hourly, undefined);
});
