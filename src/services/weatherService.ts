import type { DailyForecastPoint } from '../utils/riskEngine';
import { loadWeatherCache, saveWeatherCache } from './offlineDb';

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

function validateAndNormalizeOpenMeteo(
  farmId: string,
  lat: number,
  lng: number,
  fetchedAt: string,
  raw: Record<string, unknown>,
  isStaleCache: boolean
): LiveWeatherData {
  const current = raw.current as Record<string, number> | undefined;
  const daily = raw.daily as Record<string, unknown[]> | undefined;
  if (!current || !daily || !Array.isArray(daily.time)) {
    throw new Error('Malformed Open-Meteo response.');
  }

  const dailyPoints: DailyForecastPoint[] = daily.time.map((dateStr, i) => ({
    date: String(dateStr),
    tempMaxC: Number((daily.temperature_2m_max as number[])?.[i] ?? 0),
    tempMinC: Number((daily.temperature_2m_min as number[])?.[i] ?? 0),
    rainfallMm: Number((daily.precipitation_sum as number[])?.[i] ?? 0),
    humidityMaxPct: Number((daily.relative_humidity_2m_max as number[])?.[i] ?? 65),
    windMaxKmh: Number((daily.wind_speed_10m_max as number[])?.[i] ?? 10),
    weatherCode: Number((daily.weather_code as number[])?.[i] ?? 0),
  }));

  return {
    farmId,
    lat,
    lng,
    provider: 'Open-Meteo Weather API',
    fetchedAt,
    isStaleCache,
    currentTempC: Number(current.temperature_2m ?? 0),
    humidityPct: Number(current.relative_humidity_2m ?? 0),
    rainfallMm: Number(current.precipitation ?? 0),
    windKmh: Number(current.wind_speed_10m ?? 0),
    weatherCode: Number(current.weather_code ?? 0),
    daily: dailyPoints,
  };
}

export async function fetchFarmWeather(
  farmId: string,
  lat: number,
  lng: number
): Promise<LiveWeatherData> {
  try {
    const res = await fetch(`/api/weather?lat=${lat}&lng=${lng}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`Weather service returned HTTP ${res.status}`);
    }
    const payload = await res.json();
    const normalized = validateAndNormalizeOpenMeteo(
      farmId,
      lat,
      lng,
      payload.fetchedAt || new Date().toISOString(),
      payload.data,
      false
    );
    await saveWeatherCache(farmId, normalized);
    return normalized;
  } catch (err) {
    // Fallback strictly to previously cached real Open-Meteo snapshot (marked stale)
    const cached = await loadWeatherCache<LiveWeatherData>(farmId);
    if (cached && cached.daily?.length) {
      return {
        ...cached,
        isStaleCache: true,
      };
    }
    throw err instanceof Error ? err : new Error('Live weather unavailable');
  }
}
