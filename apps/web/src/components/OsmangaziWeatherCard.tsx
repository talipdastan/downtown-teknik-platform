'use client';

import { useQuery } from '@tanstack/react-query';
import { Cloud, CloudRain, Snowflake, Sun, Wind } from 'lucide-react';

type WeatherState = {
  temperature: number;
  minNext12h: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
  maxRainProb: number;
  weatherCode: number;
};

const HEAVY_RAIN_CODES = new Set([63, 65, 67, 80, 81, 82, 95, 96, 99]);

function describeWeather(code: number): string {
  if (code === 0) return 'Açık';
  if (code <= 3) return 'Parçalı Bulutlu';
  if (code === 45 || code === 48) return 'Sisli';
  if (code >= 51 && code <= 57) return 'Çiseleme';
  if (code === 61) return 'Hafif Yağmurlu';
  if (code === 63 || code === 65) return 'Şiddetli Yağmur';
  if (code === 66 || code === 67) return 'Dondurucu Yağmur';
  if (code >= 71 && code <= 77) return 'Kar Yağışlı';
  if (code >= 80 && code <= 82) return 'Sağanak Yağış';
  if (code >= 85 && code <= 86) return 'Kar Sağanağı';
  if (code >= 95) return 'Gök Gürültülü Sağanak';
  return 'Bulutlu';
}

async function fetchOsmangaziWeather(): Promise<WeatherState | null> {
  try {
    const res = await fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=40.1885&longitude=29.0610&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability&forecast_days=2&timezone=Europe%2FIstanbul'
    );
    if (!res.ok) return null;
    const json = await res.json();
    const c = json?.current;
    if (!c) return null;

    const temperature = Number(c.temperature_2m ?? 0);
    let minNext12h = temperature;
    let maxRainProb = 0;

    const times: string[] = json?.hourly?.time ?? [];
    const temps: number[] = json?.hourly?.temperature_2m ?? [];
    const probs: number[] = json?.hourly?.precipitation_probability ?? [];
    const nowMs = Date.now();
    let checked = 0;
    for (let i = 0; i < times.length && checked < 12; i++) {
      const tMs = Date.parse(times[i]);
      if (Number.isNaN(tMs) || tMs < nowMs) continue;
      checked++;
      if (typeof temps[i] === 'number' && temps[i] < minNext12h) minNext12h = temps[i];
      if (typeof probs[i] === 'number' && probs[i] > maxRainProb) maxRainProb = probs[i];
    }

    return {
      temperature,
      minNext12h,
      humidity: Number(c.relative_humidity_2m ?? 0),
      windSpeed: Number(c.wind_speed_10m ?? 0),
      precipitation: Number(c.precipitation ?? 0),
      maxRainProb,
      weatherCode: Number(c.weather_code ?? 0),
    };
  } catch {
    return null;
  }
}

export default function OsmangaziWeatherCard() {
  const { data: w } = useQuery({
    queryKey: ['weather', 'bursa-osmangazi'],
    queryFn: fetchOsmangaziWeather,
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  if (!w) return null;

  const hasFrost = w.temperature <= 4 || w.minNext12h <= 4;
  const hasHeavyRain =
    HEAVY_RAIN_CODES.has(w.weatherCode) || w.precipitation >= 2 || w.maxRainProb >= 70;
  const hasStrongWind = w.windSpeed >= 45;

  const Icon = hasFrost
    ? Snowflake
    : w.weatherCode === 0
      ? Sun
      : w.weatherCode >= 51
        ? CloudRain
        : Cloud;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-xl ${
              hasFrost
                ? 'bg-sky-100 text-sky-700'
                : hasHeavyRain
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-teal-50 text-teal-700'
            }`}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              BURSA / OSMANGAZİ ANLIK HAVA DURUMU
            </div>
            <div className="text-sm font-bold text-slate-800">
              {describeWeather(w.weatherCode)} · Nem %{w.humidity} · Rüzgar {Math.round(w.windSpeed)} km/s
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className={`text-2xl font-black ${hasFrost ? 'text-sky-700' : 'text-navy'}`}>
            {w.temperature.toFixed(1)}°C
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            12s en düşük: {Math.round(w.minNext12h)}°C
          </div>
        </div>
      </div>

      {(hasFrost || hasHeavyRain || hasStrongWind) && (
        <div className="mt-3 space-y-2">
          {hasFrost && (
            <div className="flex items-center gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-extrabold text-sky-900">
              <Snowflake className="h-4 w-4 shrink-0" />
              DON UYARISI (+4°C Altı): Chiller, dış hat boruları ve açık alan tesisatlarını kontrol edin.
            </div>
          )}
          {hasHeavyRain && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-900">
              <CloudRain className="h-4 w-4 shrink-0" />
              SAĞANAK YAĞIŞ UYARISI (Olasılık %{w.maxRainProb}): Çatı giderleri ve drenaj pompalarını kontrol edin.
            </div>
          )}
          {hasStrongWind && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-900">
              <Wind className="h-4 w-4 shrink-0" />
              KUVVETLİ RÜZGAR ({Math.round(w.windSpeed)} km/s): Çatı ve dış cephe ekipmanlarını kontrol edin.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
