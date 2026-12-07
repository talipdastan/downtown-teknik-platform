'use client';

import { useEffect, useId, useRef } from 'react';
import { createClient } from '@/core/supabase/client';

interface UseDebouncedRealtimeOptions {
  channelName: string;
  tables: string[];
  onRefresh: () => void | Promise<void>;
  delayMs?: number;
  maxWaitMs?: number;
  focusThrottleMs?: number;
  refreshOnFocus?: boolean;
  enabled?: boolean;
  onStatusChange?: (status: string) => void;
}

/**
 * Birden fazla tablodan (ör. `tickets` + `work_orders`) aynı milisaniyede gelen
 * Realtime olaylarını tek yenileme isteğinde birleştirir (debounce + maxWait),
 * bağlantı kopup tekrar kurulduğunda veriyi tazeler ve pencere odağı dönüşünde
 * throttle kontrollü sessiz tazeleme yapar.
 */
export function useDebouncedRealtime({
  channelName,
  tables,
  onRefresh,
  delayMs = 500,
  maxWaitMs = 3000,
  focusThrottleMs = 30000,
  refreshOnFocus = true,
  enabled = true,
  onStatusChange,
}: UseDebouncedRealtimeOptions) {
  const instanceId = useId();
  const refreshRef = useRef(onRefresh);
  const statusRef = useRef(onStatusChange);

  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    statusRef.current = onStatusChange;
  }, [onStatusChange]);

  const tablesKey = tables.join(',');

  useEffect(() => {
    if (!enabled) return;

    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let firstPendingAt: number | null = null;
    let lastRefreshedAt = 0;
    let hadDisconnect = false;

    const runRefresh = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      firstPendingAt = null;
      lastRefreshedAt = Date.now();
      Promise.resolve(refreshRef.current()).catch((err) => {
        console.error(`[Realtime:${channelName}] refresh failed:`, err);
      });
    };

    const scheduleRefresh = () => {
      const now = Date.now();
      if (firstPendingAt === null) {
        firstPendingAt = now;
      }
      if (now - firstPendingAt >= maxWaitMs) {
        runRefresh();
        return;
      }
      if (timer) clearTimeout(timer);
      const remainingMax = Math.max(0, maxWaitMs - (now - firstPendingAt));
      timer = setTimeout(runRefresh, Math.min(delayMs, remainingMax));
    };

    let channel = supabase.channel(`${channelName}:${instanceId}`);
    for (const table of tablesKey.split(',').filter(Boolean)) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        scheduleRefresh
      );
    }

    channel.subscribe((status, err) => {
      statusRef.current?.(status);
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        hadDisconnect = true;
        if (err) {
          console.warn(`[Realtime:${channelName}] status=${status}`, err);
        }
      } else if (status === 'SUBSCRIBED' && hadDisconnect) {
        hadDisconnect = false;
        scheduleRefresh();
      }
    });

    const onFocus = () => {
      if (!refreshOnFocus) return;
      if (Date.now() - lastRefreshedAt >= focusThrottleMs) {
        scheduleRefresh();
      }
    };
    if (refreshOnFocus) {
      window.addEventListener('focus', onFocus);
    }

    return () => {
      if (timer) clearTimeout(timer);
      if (refreshOnFocus) {
        window.removeEventListener('focus', onFocus);
      }
      supabase.removeChannel(channel);
    };
  }, [
    channelName,
    instanceId,
    tablesKey,
    delayMs,
    maxWaitMs,
    focusThrottleMs,
    refreshOnFocus,
    enabled,
  ]);
}
