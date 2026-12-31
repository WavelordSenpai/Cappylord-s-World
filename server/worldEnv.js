// ============================================================================
// CAPPYLORD — server/worldEnv.js
// Real America/Port_of_Spain (Tunapuna, Trinidad) time, day phase, light level,
// seasonal calendar (dry/rainy/mango — never snow), and live free Open-Meteo
// weather with cached seasonal fallback. Pure environment facts only.
// ============================================================================

import { getTrinidadNow } from './needs.js';

const TUNAPUNA_LAT = 10.642;
const TUNAPUNA_LON = -61.387;
const WEATHER_CACHE_MS = 15 * 60_000;

let cachedWeather = null;
let cachedAtMs = 0;

export function getTrinidadSeason(dateStr) {
  const month = Number(String(dateStr || '').slice(5, 7)) || (new Date().getUTCMonth() + 1);
  const isDry = month >= 1 && month <= 4;
  const isMango = month >= 5 && month <= 9;
  return {
    season: isDry ? 'dry_season' : 'rainy_season',
    mangoSeason: isMango,
    month,
  };
}

export function getDayLightState(trinidadNow) {
  const mins = trinidadNow.minutesOfDay; // 0..1439
  // Trinidad sits near 10.6°N: sunrise ~06:00 AST, sunset ~18:10 AST year-round
  let dayPhase = 'day';
  let lightLevel = 0.92;
  let sunState = 'bright_day';

  if (mins < 5 * 60 + 25 || mins >= 19 * 60 + 10) {
    dayPhase = 'night';
    lightLevel = 0.14;
    sunState = 'night';
  } else if (mins < 6 * 60 + 35) {
    dayPhase = 'sunrise';
    lightLevel = 0.45 + ((mins - (5 * 60 + 25)) / 70) * 0.35;
    sunState = 'sunrise';
  } else if (mins < 10 * 60 + 30) {
    dayPhase = 'morning';
    lightLevel = 0.88;
    sunState = 'morning_bright';
  } else if (mins < 15 * 60 + 30) {
    dayPhase = 'noon';
    lightLevel = 1.0;
    sunState = 'hot_sun';
  } else if (mins < 17 * 60 + 30) {
    dayPhase = 'afternoon';
    lightLevel = 0.82;
    sunState = 'warm_afternoon';
  } else {
    dayPhase = 'sunset';
    lightLevel = Math.max(0.2, 0.72 - ((mins - (17 * 60 + 30)) / 100) * 0.52);
    sunState = 'sunset_orange';
  }

  return {
    dayPhase,
    sunState,
    lightLevel: Math.round(lightLevel * 100) / 100,
    isNight: dayPhase === 'night',
    isSunset: dayPhase === 'sunset',
    isSunrise: dayPhase === 'sunrise',
    lightsOn: dayPhase === 'night' || dayPhase === 'sunset' || dayPhase === 'sunrise',
  };
}

function fallbackWeatherForTrinidad(trinidadNow) {
  const { season } = getTrinidadSeason(trinidadNow.date);
  const h = trinidadNow.hour;
  const seed = Number(trinidadNow.date.slice(8, 10) || 1) + Math.floor(h / 3);
  const mod = seed % 10;
  let weather = 'sunny';
  if (season === 'rainy_season') {
    if (mod <= 2) weather = 'rain';
    else if (mod <= 5) weather = 'cloudy';
    else weather = 'sunny';
  } else {
    if (mod === 0) weather = 'cloudy';
    else weather = 'sunny';
  }
  return {
    weather,
    tempC: h >= 11 && h <= 15 ? 30 : h >= 19 || h < 6 ? 24 : 27,
    windKph: 11,
    cloudCover: weather === 'rain' ? 88 : weather === 'cloudy' ? 62 : 20,
    precipitationMm: weather === 'rain' ? 2.4 : 0,
    source: 'seasonal_fallback',
  };
}

function mapWmoCodeToWeather(code, precipitation, cloudCover) {
  if (precipitation > 0.2 || (code >= 51 && code <= 99)) return 'rain';
  if (cloudCover >= 60 || code === 3 || code === 2 || code === 45 || code === 48) return 'cloudy';
  return 'sunny';
}

export async function getRealTrinidadWeather(trinidadNow = getTrinidadNow(), forceRefresh = false) {
  const nowMs = Date.now();
  if (!forceRefresh && cachedWeather && nowMs - cachedAtMs < WEATHER_CACHE_MS) {
    return cachedWeather;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${TUNAPUNA_LAT}&longitude=${TUNAPUNA_LON}` +
      `&current=temperature_2m,precipitation,cloud_cover,weather_code,wind_speed_10m` +
      `&timezone=America%2FPort_of_Spain`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const cur = data?.current || {};
    const tempC = Number.isFinite(cur.temperature_2m) ? Math.round(cur.temperature_2m * 10) / 10 : 27;
    const precipitationMm = Number.isFinite(cur.precipitation) ? Number(cur.precipitation) : 0;
    const cloudCover = Number.isFinite(cur.cloud_cover) ? Math.round(cur.cloud_cover) : 30;
    const windKph = Number.isFinite(cur.wind_speed_10m) ? Math.round(cur.wind_speed_10m) : 10;
    const wmoCode = Number.isFinite(cur.weather_code) ? Number(cur.weather_code) : 0;
    const weather = mapWmoCodeToWeather(wmoCode, precipitationMm, cloudCover);

    cachedWeather = {
      weather,
      tempC,
      windKph,
      cloudCover,
      precipitationMm,
      source: 'open-meteo',
    };
    cachedAtMs = nowMs;
    return cachedWeather;
  } catch {
    if (!cachedWeather) {
      cachedWeather = fallbackWeatherForTrinidad(trinidadNow);
      cachedAtMs = nowMs - WEATHER_CACHE_MS + 120_000; // retry in 2 min
    }
    return cachedWeather;
  } finally {
    clearTimeout(timer);
  }
}

export function getCachedEnvSnapshot(trinidadNow = getTrinidadNow(), timeOverride = 'auto') {
  const weatherInfo = cachedWeather || fallbackWeatherForTrinidad(trinidadNow);
  const seasonInfo = getTrinidadSeason(trinidadNow.date);
  let light = getDayLightState(trinidadNow);

  if (timeOverride === 'evening') {
    light = { ...light, dayPhase: 'night', sunState: 'night', lightLevel: 0.14, isNight: true, isSunset: false, isSunrise: false, lightsOn: true };
  } else if (timeOverride === 'golden') {
    light = { ...light, dayPhase: 'sunset', sunState: 'sunset_orange', lightLevel: 0.48, isNight: false, isSunset: true, isSunrise: false, lightsOn: true };
  } else if (timeOverride === 'day') {
    light = { ...light, dayPhase: 'noon', sunState: 'bright_day', lightLevel: 0.96, isNight: false, isSunset: false, isSunrise: false, lightsOn: false };
  }

  return {
    timezone: 'America/Port_of_Spain',
    location: 'Tunapuna, Trinidad',
    trinidadTime: trinidadNow.iso,
    displayTime: trinidadNow.displayTime,
    hour: trinidadNow.hour,
    ...light,
    weather: weatherInfo.weather,
    tempC: weatherInfo.tempC,
    windKph: weatherInfo.windKph,
    cloudCover: weatherInfo.cloudCover,
    precipitationMm: weatherInfo.precipitationMm,
    weatherSource: weatherInfo.source,
    season: seasonInfo.season,
    mangoSeason: seasonInfo.mangoSeason,
    timeOverride: timeOverride || 'auto',
  };
}
