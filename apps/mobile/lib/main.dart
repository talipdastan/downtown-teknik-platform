import 'dart:ui';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_crashlytics/firebase_crashlytics.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/config/supabase_config.dart';
import 'core/notifications/notification_service.dart';
import 'core/router/app_router.dart';
import 'core/theme/app_theme.dart';

Future<void> _initFirebaseAndPushSafely() async {
  if (kIsWeb) return;
  try {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp();
    }
    // Uygulama tamamen kapalıyken gelen FCM mesajları için handler main() içinde kayıt edilmeli
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

    final crashlytics = FirebaseCrashlytics.instance;
    await crashlytics.setCrashlyticsCollectionEnabled(!kDebugMode);
    FlutterError.onError = (errorDetails) {
      crashlytics.recordFlutterFatalError(errorDetails);
    };
    PlatformDispatcher.instance.onError = (error, stack) {
      crashlytics.recordError(error, stack, fatal: true);
      return true;
    };
  } catch (_) {
    // Firebase yapılandırılmamış / test ortamında uygulamayı engelleme
  }
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.dark,
      systemNavigationBarColor: AppColors.white,
      systemNavigationBarIconBrightness: Brightness.dark,
    ),
  );
  await _initFirebaseAndPushSafely();
  await NotificationService.instance.init();
  await SupabaseConfig.initialize();

  runApp(
    const ProviderScope(
      child: AvmTechPlatformApp(),
    ),
  );
}

class AvmTechPlatformApp extends ConsumerWidget {
  const AvmTechPlatformApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);

    return MaterialApp.router(
      title: 'Downtown Teknik',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      themeMode: ThemeMode.light,
      routerConfig: router,
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: const [Locale('tr', 'TR')],
      locale: const Locale('tr', 'TR'),
      builder: (context, child) {
        final mq = MediaQuery.of(context);
        final rawSize = mq.size;
        const minTargetWidth = 376.0;
        if (rawSize.width > 0 && rawSize.width < minTargetWidth) {
          final scale = rawSize.width / minTargetWidth;
          final scaledHeight = rawSize.height / scale;
          final clamped = mq.textScaler.clamp(
            minScaleFactor: 0.85,
            maxScaleFactor: 0.96,
          );
          return FittedBox(
            fit: BoxFit.fill,
            alignment: Alignment.topCenter,
            child: SizedBox(
              width: minTargetWidth,
              height: scaledHeight,
              child: MediaQuery(
                data: mq.copyWith(
                  size: Size(minTargetWidth, scaledHeight),
                  padding: mq.padding / scale,
                  viewPadding: mq.viewPadding / scale,
                  viewInsets: mq.viewInsets / scale,
                  textScaler: clamped,
                ),
                child: child ?? const SizedBox.shrink(),
              ),
            ),
          );
        }
        final clamped = mq.textScaler.clamp(
          minScaleFactor: 0.85,
          maxScaleFactor: 0.96,
        );
        return MediaQuery(
          data: mq.copyWith(textScaler: clamped),
          child: child ?? const SizedBox.shrink(),
        );
      },
    );
  }
}
