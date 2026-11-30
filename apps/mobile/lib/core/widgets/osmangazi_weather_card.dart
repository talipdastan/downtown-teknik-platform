import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../theme/app_theme.dart';

class OsmangaziWeatherData {
  final double temperature;
  final double apparentTemperature;
  final double minNext12hTemp;
  final double windSpeed;
  final int humidity;
  final double precipitation;
  final int maxRainProbNext12h;
  final int weatherCode;

  const OsmangaziWeatherData({
    required this.temperature,
    required this.apparentTemperature,
    required this.minNext12hTemp,
    required this.windSpeed,
    required this.humidity,
    required this.precipitation,
    required this.maxRainProbNext12h,
    required this.weatherCode,
  });

  bool get hasFrostWarning => temperature <= 4.0 || minNext12hTemp <= 4.0;

  bool get hasHeavyRainWarning {
    const heavyCodes = {63, 65, 67, 80, 81, 82, 95, 96, 99};
    return heavyCodes.contains(weatherCode) ||
        precipitation >= 2.0 ||
        maxRainProbNext12h >= 70;
  }

  bool get hasStrongWindWarning => windSpeed >= 45.0;

  String get conditionLabel {
    if (weatherCode == 0) return 'Açık';
    if (weatherCode <= 3) return 'Parçalı Bulutlu';
    if (weatherCode == 45 || weatherCode == 48) return 'Sisli';
    if (weatherCode >= 51 && weatherCode <= 57) return 'Çiseleme';
    if (weatherCode == 61) return 'Hafif Yağmurlu';
    if (weatherCode == 63 || weatherCode == 65) return 'Şiddetli Yağmur';
    if (weatherCode == 66 || weatherCode == 67) return 'Dondurucu Yağmur';
    if (weatherCode >= 71 && weatherCode <= 77) return 'Kar Yağışlı';
    if (weatherCode >= 80 && weatherCode <= 82) return 'Sağanak Yağış';
    if (weatherCode >= 85 && weatherCode <= 86) return 'Kar Sağanağı';
    if (weatherCode >= 95) return 'Gök Gürültülü Sağanak';
    return 'Bulutlu';
  }

  IconData get conditionIcon {
    if (weatherCode == 0) return Icons.wb_sunny_rounded;
    if (weatherCode <= 3) return Icons.wb_cloudy_rounded;
    if (weatherCode >= 71 && weatherCode <= 86) return Icons.ac_unit_rounded;
    if (weatherCode >= 95) return Icons.thunderstorm_rounded;
    if (weatherCode >= 51) return Icons.umbrella_rounded;
    return Icons.cloud_rounded;
  }
}

final osmangaziWeatherProvider =
    FutureProvider.autoDispose<OsmangaziWeatherData?>((ref) async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 6);
  try {
    final uri = Uri.parse(
      'https://api.open-meteo.com/v1/forecast'
      '?latitude=40.1885&longitude=29.0610'
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m'
      '&hourly=temperature_2m,precipitation_probability'
      '&forecast_days=2&timezone=Europe%2FIstanbul',
    );
    final req = await client.getUrl(uri);
    final res = await req.close();
    if (res.statusCode != 200) return null;
    final body = await res.transform(utf8.decoder).join();
    final json = jsonDecode(body) as Map<String, dynamic>;
    final current = json['current'] as Map<String, dynamic>?;
    if (current == null) return null;

    final temp = (current['temperature_2m'] as num?)?.toDouble() ?? 0;
    final apparent =
        (current['apparent_temperature'] as num?)?.toDouble() ?? temp;
    final humidity = (current['relative_humidity_2m'] as num?)?.toInt() ?? 0;
    final precip = (current['precipitation'] as num?)?.toDouble() ?? 0;
    final code = (current['weather_code'] as num?)?.toInt() ?? 0;
    final wind = (current['wind_speed_10m'] as num?)?.toDouble() ?? 0;

    // Önümüzdeki 12 saatteki en düşük sıcaklık ve en yüksek yağış ihtimali
    double minNext12 = temp;
    int maxRainProb = 0;
    final hourly = json['hourly'] as Map<String, dynamic>?;
    if (hourly != null) {
      final times = (hourly['time'] as List?)?.cast<String>() ?? const [];
      final temps = (hourly['temperature_2m'] as List?) ?? const [];
      final probs = (hourly['precipitation_probability'] as List?) ?? const [];
      final now = DateTime.now();
      int checked = 0;
      for (int i = 0; i < times.length && checked < 12; i++) {
        final dt = DateTime.tryParse(times[i]);
        if (dt == null || dt.isBefore(now)) continue;
        checked++;
        if (i < temps.length && temps[i] is num) {
          final t = (temps[i] as num).toDouble();
          if (t < minNext12) minNext12 = t;
        }
        if (i < probs.length && probs[i] is num) {
          final p = (probs[i] as num).toInt();
          if (p > maxRainProb) maxRainProb = p;
        }
      }
    }

    return OsmangaziWeatherData(
      temperature: temp,
      apparentTemperature: apparent,
      minNext12hTemp: minNext12,
      windSpeed: wind,
      humidity: humidity,
      precipitation: precip,
      maxRainProbNext12h: maxRainProb,
      weatherCode: code,
    );
  } catch (_) {
    return null;
  } finally {
    client.close(force: true);
  }
});

/// Ana ekranda Bursa / Osmangazi anlık hava durumu + don (+4°C altı) ve sağanak uyarı kartı.
class OsmangaziWeatherCard extends ConsumerWidget {
  const OsmangaziWeatherCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncWeather = ref.watch(osmangaziWeatherProvider);

    return asyncWeather.when(
      loading: () => const SizedBox.shrink(),
      error: (_, __) => const SizedBox.shrink(),
      data: (w) {
        if (w == null) return const SizedBox.shrink();
        final hasAlert = w.hasFrostWarning || w.hasHeavyRainWarning || w.hasStrongWindWarning;

        return Card(
          margin: const EdgeInsets.only(bottom: 10),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      decoration: BoxDecoration(
                        color: w.hasFrostWarning
                            ? const Color(0xFFE0F2FE)
                            : w.hasHeavyRainWarning
                                ? const Color(0xFFFEF3C7)
                                : AppColors.turquoiseSoft,
                        borderRadius: BorderRadius.circular(11),
                      ),
                      child: Icon(
                        w.hasFrostWarning ? Icons.ac_unit_rounded : w.conditionIcon,
                        color: w.hasFrostWarning
                            ? const Color(0xFF0369A1)
                            : w.hasHeavyRainWarning
                                ? const Color(0xFFB45309)
                                : AppColors.accentTurquoise,
                        size: 21,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'BURSA / OSMANGAZİ HAVA DURUMU',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.5,
                              color: AppColors.textSecondary,
                            ),
                          ),
                          const SizedBox(height: 1),
                          Text(
                            '${w.conditionLabel} · Nem %${w.humidity} · Rüzgar ${w.windSpeed.round()} km/s',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w600,
                              color: AppColors.textPrimary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          '${w.temperature.toStringAsFixed(1)}°C',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w900,
                            color: w.hasFrostWarning
                                ? const Color(0xFF0369A1)
                                : AppColors.primaryNavy,
                          ),
                        ),
                        Text(
                          '12s en düşük ${w.minNext12hTemp.toStringAsFixed(0)}°',
                          style: const TextStyle(
                            fontSize: 10,
                            color: AppColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                if (hasAlert) ...[
                  const SizedBox(height: 8),
                  if (w.hasFrostWarning)
                    _WeatherAlertBanner(
                      icon: Icons.ac_unit_rounded,
                      bg: const Color(0xFFE0F2FE),
                      border: const Color(0xFF7DD3FC),
                      fg: const Color(0xFF0C4A6E),
                      text:
                          'DON UYARISI (+4°C Altı): Dış hat boruları, chiller ve açık alan tesisatlarını kontrol edin.',
                    ),
                  if (w.hasHeavyRainWarning)
                    Padding(
                      padding: EdgeInsets.only(top: w.hasFrostWarning ? 6 : 0),
                      child: _WeatherAlertBanner(
                        icon: Icons.umbrella_rounded,
                        bg: const Color(0xFFFEF3C7),
                        border: const Color(0xFFFCD34D),
                        fg: const Color(0xFF78350F),
                        text:
                            'SAĞANAK YAĞIŞ UYARISI (Yağış olasılığı %${w.maxRainProbNext12h}): Çatı giderleri ve drenaj pompalarını kontrol edin.',
                      ),
                    ),
                  if (w.hasStrongWindWarning)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: _WeatherAlertBanner(
                        icon: Icons.air_rounded,
                        bg: const Color(0xFFFFE4E6),
                        border: const Color(0xFFFDA4AF),
                        fg: const Color(0xFF9F1239),
                        text:
                            'KUVVETLİ RÜZGAR (${w.windSpeed.round()} km/s): Çatı ve dış cephe ekipmanlarını kontrol edin.',
                      ),
                    ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}

class _WeatherAlertBanner extends StatelessWidget {
  final IconData icon;
  final Color bg;
  final Color border;
  final Color fg;
  final String text;

  const _WeatherAlertBanner({
    required this.icon,
    required this.bg,
    required this.border,
    required this.fg,
    required this.text,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 7),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 15, color: fg),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              text,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                color: fg,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
