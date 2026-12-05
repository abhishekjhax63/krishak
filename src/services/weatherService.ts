import type { DailyForecastPoint } from '../utils/riskEngine';
import { loadWeatherCache, saveWeatherCache } from './offlineDb';

/** One hourly slot from Open-Meteo (times are farm-local wall clock, IST for India). */
export interface HourlyForecastPoint {
  /** Open-Meteo local ISO string, e.g. `2026-12-05T13:00`. */
  time: string;
  tempC: number;
  humidityPct: number;
  rainfallMm: number;
  windKmh: number;
  weatherCode: number;
  precipProbabilityPct?: number;
}

export interface LiveWeatherData {
  farmId: string;
  lat: number;
  lng: number;
  provider: string;
  fetchedAt: string;
  isStaleCache: boolean;
  currentTempC: number;
  humidityPct: number;
  rainfallMm: number;
  windKmh: number;
  weatherCode: number;
  daily: DailyForecastPoint[];
  /** Next 24 hours, when the provider returns them. */
  hourly?: HourlyForecastPoint[];
  /** Max precipitation probability today (%), when the provider returns it. */
  precipProbabilityPct?: number;
  /** FAO-56 reference evapotranspiration today (mm), when the provider returns it. */
  et0Mm?: number;
}

export function describeWeatherCode(code: number, lang: 'en' | 'hi'): string {
  if (code === 0) return lang === 'hi' ? 'साफ़ आसमान' : 'Clear sky';
  if (code <= 3) return lang === 'hi' ? 'आंशिक बादल' : 'Partly cloudy';
  if (code <= 48) return lang === 'hi' ? 'कोहरा / धुंध' : 'Fog / Mist';
  if (code <= 57) return lang === 'hi' ? 'हल्की बूंदाबांदी' : 'Light drizzle';
  if (code <= 67) return lang === 'hi' ? 'वर्षा' : 'Rain';
  if (code <= 77) return lang === 'hi' ? 'बर्फ / ओले' : 'Sleet / Snow';
  if (code <= 82) return lang === 'hi' ? 'तेज़ बौछारें' : 'Rain showers';
  return lang === 'hi' ? 'आंधी / गरज-चमक' : 'Thunderstorm';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Malformed Open-Meteo response: missing ${field}.`);
  }
  return value;
}

function readNumberSeries(
  record: Record<string, unknown>,
  field: string,
  expectedLength: number
): number[] | null {
  const value = record[field];
  if (!Array.isArray(value) || value.length !== expectedLength) return null;
  const numbers = value.map((item) => (typeof item === 'number' ? item : Number.NaN));
  return numbers.every(Number.isFinite) ? numbers : null;
}

export function normalizeOpenMeteoWeather(
  farmId: string,
  lat: number,
  lng: number,
  fetchedAt: string,
  payload: unknown,
  isStaleCache: boolean
): LiveWeatherData {
  if (!isRecord(payload) || !isRecord(payload.current) || !isRecord(payload.daily)) {
    throw new Error('Malformed Open-Meteo response.');
  }

  const current = payload.current;
  const daily = payload.daily;
  const dates = daily.time;
  if (!Array.isArray(dates) || dates.length === 0 || !dates.every((date) => typeof date === 'string')) {
    throw new Error('Malformed Open-Meteo response: missing daily forecast dates.');
  }

  const dailyFields = {
    tempMax: readNumberSeries(daily, 'temperature_2m_max', dates.length),
    tempMin: readNumberSeries(daily, 'temperature_2m_min', dates.length),
    rainfall: readNumberSeries(daily, 'precipitation_sum', dates.length),
    humidity: readNumberSeries(daily, 'relative_humidity_2m_max', dates.length),
    wind: readNumberSeries(daily, 'wind_speed_10m_max', dates.length),
    weatherCode: readNumberSeries(daily, 'weather_code', dates.length),
  };
  if (Object.values(dailyFields).some((series) => series === null)) {
    throw new Error('Malformed Open-Meteo response: incomplete daily forecast.');
  }

  const dailyProbability = readNumberSeries(
    daily,
    'precipitation_probability_max',
    dates.length
  );
  const dailyEt0 = readNumberSeries(daily, 'et0_fao_evapotranspiration', dates.length);

  const dailyPoints: DailyForecastPoint[] = dates.map((dateStr, i) => {
    const precipProb = dailyProbability?.[i];
    const et0 = dailyEt0?.[i];
    return {
      date: dateStr,
      tempMaxC: dailyFields.tempMax![i],
      tempMinC: dailyFields.tempMin![i],
      rainfallMm: dailyFields.rainfall![i],
      humidityMaxPct: dailyFields.humidity![i],
      windMaxKmh: dailyFields.wind![i],
      weatherCode: dailyFields.weatherCode![i],
      ...(Number.isFinite(precipProb) ? { precipProbabilityPct: Number(precipProb) } : {}),
      ...(Number.isFinite(et0) ? { et0Mm: Number(Number(et0).toFixed(2)) } : {}),
    };
  });

  const hourly = isRecord(payload.hourly) ? payload.hourly : null;
  const hourlyDates = hourly?.time;
  const hourlyTemp = hourly && Array.isArray(hourlyDates)
    ? readNumberSeries(hourly, 'temperature_2m', hourlyDates.length)
    : null;
  const hourlyHumidity = hourly && Array.isArray(hourlyDates)
    ? readNumberSeries(hourly, 'relative_humidity_2m', hourlyDates.length)
    : null;
  const hourlyRainfall = hourly && Array.isArray(hourlyDates)
    ? readNumberSeries(hourly, 'precipitation', hourlyDates.length)
    : null;
  const hourlyWind = hourly && Array.isArray(hourlyDates)
    ? readNumberSeries(hourly, 'wind_speed_10m', hourlyDates.length)
    : null;
  const hourlyWeatherCode = hourly && Array.isArray(hourlyDates)
    ? readNumberSeries(hourly, 'weather_code', hourlyDates.length)
    : null;
  const hourlyProbability =
    hourly && Array.isArray(hourlyDates)
      ? readNumberSeries(hourly, 'precipitation_probability', hourlyDates.length)
      : null;

  const hasValidHourly =
    Array.isArray(hourlyDates) &&
    hourlyDates.length > 0 &&
    hourlyDates.every((time) => typeof time === 'string') &&
    [hourlyTemp, hourlyHumidity, hourlyRainfall, hourlyWind, hourlyWeatherCode].every(
      (series) => series !== null
    );
  const hourlyPoints: HourlyForecastPoint[] = hasValidHourly
    ? hourlyDates.map((timeStr, i) => {
        const precipProb = hourlyProbability?.[i];
        return {
          time: timeStr,
          tempC: hourlyTemp![i],
          humidityPct: hourlyHumidity![i],
          rainfallMm: hourlyRainfall![i],
          windKmh: hourlyWind![i],
          weatherCode: hourlyWeatherCode![i],
          ...(Number.isFinite(precipProb)
            ? { precipProbabilityPct: Number(precipProb) }
            : {}),
        };
      })
    : [];

  return {
    farmId,
    lat,
    lng,
    provider: 'Open-Meteo Weather API',
    fetchedAt,
    isStaleCache,
    currentTempC: readNumber(current.temperature_2m, 'current.temperature_2m'),
    humidityPct: readNumber(current.relative_humidity_2m, 'current.relative_humidity_2m'),
    rainfallMm: readNumber(current.precipitation, 'current.precipitation'),
    windKmh: readNumber(current.wind_speed_10m, 'current.wind_speed_10m'),
    weatherCode: readNumber(current.weather_code, 'current.weather_code'),
    daily: dailyPoints,
    ...(hourlyPoints.length ? { hourly: hourlyPoints } : {}),
    ...(dailyPoints[0]?.precipProbabilityPct !== undefined
      ? { precipProbabilityPct: dailyPoints[0].precipProbabilityPct }
      : {}),
    ...(dailyPoints[0]?.et0Mm !== undefined ? { et0Mm: dailyPoints[0].et0Mm } : {}),
  };
}

export async function fetchFarmWeather(
  farmId: string,
  lat: number,
  lng: number
): Promise<LiveWeatherData> {
  let lastError: Error = new Error('Live weather unavailable');
  const query = new URLSearchParams({ lat: String(lat), lng: String(lng) });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let res: Response;
    try {
      res = await fetch(`/api/weather?${query}`, {
        signal: AbortSignal.timeout(8000),
      });
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Live weather unavailable');
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        continue;
      }
      break;
    }

    if (!res.ok) {
      lastError = new Error(`Weather service returned HTTP ${res.status}`);
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        continue;
      }
      break;
    }

    try {
      const payload: unknown = await res.json();
      if (!isRecord(payload)) throw new Error('Malformed weather service response.');
      const fetchedAt =
        typeof payload.fetchedAt === 'string' ? payload.fetchedAt : new Date().toISOString();
      const normalized = normalizeOpenMeteoWeather(
        farmId,
        lat,
        lng,
        fetchedAt,
        payload.data,
        false
      );
      await saveWeatherCache(farmId, normalized);
      return normalized;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Live weather unavailable');
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }
  }

  // Never reuse a snapshot from a different field location.
  try {
    const cached = await loadWeatherCache<LiveWeatherData>(farmId);
    const sameLocation =
      cached &&
      Math.abs(cached.lat - lat) <= 0.001 &&
      Math.abs(cached.lng - lng) <= 0.001;
    if (sameLocation && cached.daily?.length) {
      return {
        ...cached,
        isStaleCache: true,
      };
    }
  } catch {
    // IndexedDB may be unavailable in restricted/private browsing contexts.
  }

  throw lastError;
}
