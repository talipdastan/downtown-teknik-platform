'use client';

import { useEffect } from 'react';

const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || '';
const RELEASE_VERSION = 'downtown-teknik-web@1.3.7';

function parseDsn(dsn: string): { endpoint: string; publicKey: string } | null {
  try {
    const u = new URL(dsn);
    const publicKey = u.username;
    const projectId = u.pathname.replace(/^\/+/, '').split('/')[0];
    if (!publicKey || !projectId) return null;
    return {
      publicKey,
      endpoint: `${u.protocol}//${u.host}/api/${projectId}/envelope/?sentry_key=${encodeURIComponent(
        publicKey
      )}&sentry_version=7`,
    };
  } catch {
    return null;
  }
}

function generateEventId(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Sıfır bağımlılıklı, Next.js 16 Turbopack uyumlu Sentry Envelope istemcisi.
 * `NEXT_PUBLIC_SENTRY_DSN` tanımlıysa yakalanmamış istemci hatalarını Sentry'ye iletir.
 */
export function captureWebException(
  err: unknown,
  context?: { source?: string; digest?: string }
): void {
  if (typeof window === 'undefined' || !SENTRY_DSN) return;
  const parsed = parseDsn(SENTRY_DSN);
  if (!parsed) return;

  const errorObj = err instanceof Error ? err : new Error(String(err ?? 'Bilinmeyen hata'));
  const eventId = generateEventId();
  const sentAt = new Date().toISOString();

  const header = JSON.stringify({
    event_id: eventId,
    sent_at: sentAt,
    dsn: SENTRY_DSN,
  });
  const itemHeader = JSON.stringify({ type: 'event' });
  const eventPayload = JSON.stringify({
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: 'error',
    release: RELEASE_VERSION,
    environment:
      window.location.hostname === 'localhost' ? 'development' : 'production',
    request: {
      url: window.location.href,
      headers: {
        'User-Agent': navigator.userAgent,
      },
    },
    tags: {
      source: context?.source ?? 'error-boundary',
      ...(context?.digest ? { digest: context.digest } : {}),
    },
    exception: {
      values: [
        {
          type: errorObj.name || 'Error',
          value: errorObj.message || 'Bilinmeyen uygulama hatası',
        },
      ],
    },
    extra: {
      stack: errorObj.stack ?? null,
    },
  });

  const body = `${header}\n${itemHeader}\n${eventPayload}`;

  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon(
        parsed.endpoint,
        new Blob([body], { type: 'text/plain;charset=UTF-8' })
      );
      return;
    }
    void fetch(parsed.endpoint, {
      method: 'POST',
      body,
      keepalive: true,
      mode: 'cors',
    });
  } catch {
    // Hata bildirimi asla uygulamayı bozmamalı
  }
}

export function SentryErrorListener() {
  useEffect(() => {
    if (!SENTRY_DSN) return;

    const onError = (event: ErrorEvent) => {
      captureWebException(event.error ?? event.message, {
        source: 'window.onerror',
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      captureWebException(event.reason, {
        source: 'unhandledrejection',
      });
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  return null;
}
