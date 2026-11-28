import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import eventEmitter from '../utils/EventEmitter';
import { CONNECTION_EVENTS } from '../utils/connectionMonitor';

// Push notifications trigger an immediate refresh, so polling is only the
// safety net for a missed push.
const ORDER_POLL_INTERVAL = 10000;
const MAX_BACKOFF = 60000;

// Emitted when an order push arrives while the app is open.
export const ORDERS_REFRESH_EVENT = 'ordersRefresh';

/**
 * Polls `fetchOrders` while `enabled`, one request at a time.
 *
 * - The next poll is scheduled only after the previous one finished, so slow
 *   responses never overlap.
 * - `fetchOrders` returns `false` on failure; failures back off (up to 60 s)
 *   instead of reloading the app. The connection banner reports the outage.
 * - Paused while the app is in the background (push notifications cover
 *   that); resuming refreshes at once.
 * - A push, the connection banner's retry, or `refresh()` fetches at once. If
 *   a request is in flight, one more runs right after it.
 */
export default function useOrderPolling(fetchOrders, { enabled, interval = ORDER_POLL_INTERVAL }) {
  const fetchRef = useRef(fetchOrders);
  fetchRef.current = fetchOrders;
  const refreshRef = useRef(() => {});

  useEffect(() => {
    if (!enabled) return undefined;

    let timer = null;
    let inFlight = false;
    let pending = false;
    let failures = 0;
    let stopped = false;
    let active = AppState.currentState === 'active';

    const schedule = (delay) => {
      clearTimeout(timer);
      timer = null;
      if (!stopped && active) {
        timer = setTimeout(tick, delay);
      }
    };

    async function tick() {
      if (stopped || global.isLoggedOut) return;
      inFlight = true;
      pending = false;
      let ok = false;
      try {
        ok = (await fetchRef.current()) !== false;
      } catch {
        ok = false;
      }
      inFlight = false;
      if (stopped) return;

      failures = ok ? 0 : failures + 1;
      if (pending) {
        schedule(0);
      } else {
        schedule(failures ? Math.min(interval * 2 ** failures, MAX_BACKOFF) : interval);
      }
    }

    const refreshNow = () => {
      if (stopped || !active) return;
      if (inFlight) {
        pending = true;
        return;
      }
      schedule(0);
    };
    refreshRef.current = refreshNow;

    schedule(0);

    const appStateSub = AppState.addEventListener('change', (next) => {
      const wasActive = active;
      active = next === 'active';
      if (active && !wasActive) {
        failures = 0;
        refreshNow();
      } else if (!active) {
        clearTimeout(timer);
        timer = null;
      }
    });
    const pushListener = eventEmitter.addEventListener(ORDERS_REFRESH_EVENT, refreshNow);
    const retryListener = eventEmitter.addEventListener(CONNECTION_EVENTS.RETRY, () => {
      failures = 0;
      refreshNow();
    });
    // Back online (device reconnected, or another request succeeded): don't
    // sit out the rest of a long backoff.
    const restoredListener = eventEmitter.addEventListener(CONNECTION_EVENTS.RESTORED, () => {
      if (failures > 0 && !inFlight) {
        failures = 0;
        refreshNow();
      }
    });
    const logoutListener = eventEmitter.addEventListener('forceLogout', () => {
      stopped = true;
      clearTimeout(timer);
    });

    return () => {
      stopped = true;
      clearTimeout(timer);
      refreshRef.current = () => {};
      appStateSub.remove();
      eventEmitter.removeEventListener(pushListener);
      eventEmitter.removeEventListener(retryListener);
      eventEmitter.removeEventListener(restoredListener);
      eventEmitter.removeEventListener(logoutListener);
    };
  }, [enabled, interval]);

  return useCallback(() => refreshRef.current(), []);
}
