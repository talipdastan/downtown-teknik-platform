'use client';

import { useQuery } from '@tanstack/react-query';
import { Cloud, CloudRain, MapPin, Snowflake, Sun, Wind } from 'lucide-react';

type WeatherState = {
  temperature: number;
  apparentTemperature: number;
  minNext12h: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
  maxRainProb: number;
  weatherCode: number;
  updatedAt: string;
};

const HEAVY_RAIN_CODES = new Set([63, 65, 67, 80, 81, 82, 95, 96, 99]);

function describeWeather(code: number): string {
  if (code === 0) return 'Açık';
  if (code <= 3) return 'Parçalı Bulutlu';
  if (code === 45 || code === 48) return 'Sisli';
  if (code >= 51 && code <= 57) return 'Çiseleme';
  if (code == 61) return 'Hafif Yağmurlu';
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
      'https://api.open-meteo.com/v1/forecast?latitude=40.1885&longitude=29.0610&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability&forecast_days=2&timezone=Europe%2FIstanbul'
    );
    if (!res.ok) return null;
    const json = await res.json();
    const c = json?.current;
    if (!c) return null;

    const temperature = Number(c.temperature_2m ?? 0);
    const apparentTemperature = Number(c.apparent_temperature ?? temperature);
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

    const now = new Date();
    const updatedAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    return {
      temperature,
      apparentTemperature,
      minNext12h,
      humidity: Number(c.relative_humidity_2m ?? 0),
      windSpeed: Number(c.wind_speed_10m ?? 0),
      precipitation: Number(c.precipitation ?? 0),
      maxRainProb,
      weatherCode: Number(c.weather_code ?? 0),
      updatedAt,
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
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-navy">
          <MapPin className="h-4 w-4 text-turquoise" />
          BURSA / OSMANGAZİ ANLIK HAVA DURUMU &amp; SAHA ALARMI
        </div>
        <div className="text-[11px] font-semibold text-slate-400">
          Son Veri: {w.updatedAt} · Otomatik İstasyon #OSM-01
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-xl ${
              hasFrost
                ? 'bg-sky-100 text-sky-700'
                : hasHeavyRain
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-turquoise-soft text-turquoise'
            }`}
          >
            <Icon className="h-6 w-6" />
          </div>
          <div>
            <div className={`text-3xl font-black leading-none tabular-nums ${hasFrost ? 'text-sky-700' : 'text-navy'}`}>
              {w.temperature.toFixed(1)}°C
            </div>
            <div className="mt-1 text-[11px] font-bold text-slate-500">
              {describeWeather(w.weatherCode)} · Hissedilen {w.apparentTemperature.toFixed(1)}°C
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-6 sm:gap-8">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              BAĞIL NEM
            </div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-800 tabular-nums">
              %{w.humidity}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              RÜZGAR
            </div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-800 tabular-nums">
              {Math.round(w.windSpeed)} km/s
            </div>
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              12S EN DÜŞÜK
            </div>
            <div className={`mt-0.5 text-sm font-extrabold tabular-nums ${hasFrost ? 'text-sky-700' : 'text-slate-800'}`}>
              {Math.round(w.minNext12h)}°C
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold ${
              hasHeavyRain
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-canvas text-slate-600'
            }`}
          >
            <CloudRain className="h-3.5 w-3.5" />
            Yağış Riski %{w.maxRainProb}
          </span>
        </div>
      </div>

      {(hasFrost || hasHeavyRain || hasStrongWind) && (
        <div className="mt-4 space-y-2">
          {hasFrost && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-2.5 text-xs text-sky-950">
              <div className="flex items-center gap-2 font-extrabold">
                <Snowflake className="h-4 w-4 shrink-0 text-sky-700" />
                DON UYARISI (+4°C Altı): Chiller, dış hat boruları, yangın hatları ve açık alan tesisatlarını kontrol edin.
              </div>
            </div>
          )}
          {hasHeavyRain && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs font-extrabold text-amber-900">
              <CloudRain className="h-4 w-4 shrink-0 text-amber-700" />
              SAĞANAK YAĞIŞ UYARISI (Olasılık %{w.maxRainProb}): Çatı giderleri, otopark drenaj pompaları ve teras su tahliyelerini kontrol edin.
            </div>
          )}
          {hasStrongWind && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-2.5 text-xs font-extrabold text-rose-900">
              <Wind className="h-4 w-4 shrink-0 text-rose-700" />
              KUVVETLİ RÜZGAR ({Math.round(w.windSpeed)} km/s): Çatı ekipmanları ve dış cephe sabitlemelerini kontrol edin.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
