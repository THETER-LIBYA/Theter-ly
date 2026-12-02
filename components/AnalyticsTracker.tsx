'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

const VISITOR_KEY = 'zp_analytics_vid';
const SESSION_KEY = 'zp_analytics_sid';
const SESSION_TS_KEY = 'zp_analytics_sid_ts';
const SESSION_REF_KEY = 'zp_analytics_ref';
const SESSION_UTM_KEY = 'zp_analytics_utm';
const PWA_LOGGED_KEY = 'zp_pwa_installed_logged';
const SESSION_IDLE_MS = 30 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 60 * 1000;

function generateSafeId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
    }
  } catch {
    // Fallback below
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function getClientOsHint(): string {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/win/.test(ua)) return 'windows';
  if (/mac/.test(ua)) return 'macos';
  if (/linux/.test(ua)) return 'linux';
  return 'other';
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const displayModeMatch =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches);
  const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(displayModeMatch || iosStandalone);
}

function getOrCreateVisitorAndSession(): {
  visitorId: string;
  sessionId: string;
  isNewSession: boolean;
  referrer: string | null;
  utmSource: string | null;
} {
  let visitorId = '';
  try {
    visitorId = window.localStorage.getItem(VISITOR_KEY) || '';
    if (!visitorId || visitorId.length < 8) {
      visitorId = generateSafeId('v');
      window.localStorage.setItem(VISITOR_KEY, visitorId);
    }
  } catch {
    visitorId = generateSafeId('v');
  }

  let sessionId = '';
  let isNewSession = false;
  let referrer: string | null = null;
  let utmSource: string | null = null;
  const now = Date.now();

  try {
    const existingSid = window.sessionStorage.getItem(SESSION_KEY) || '';
    const lastTs = Number(window.sessionStorage.getItem(SESSION_TS_KEY) || '0');

    if (!existingSid || !Number.isFinite(lastTs) || now - lastTs > SESSION_IDLE_MS) {
      sessionId = generateSafeId('s');
      isNewSession = true;
      window.sessionStorage.setItem(SESSION_KEY, sessionId);

      const rawRef = typeof document !== 'undefined' ? document.referrer || '' : '';
      if (rawRef) {
        window.sessionStorage.setItem(SESSION_REF_KEY, rawRef.slice(0, 450));
        referrer = rawRef.slice(0, 450);
      }

      const sp = new URLSearchParams(window.location.search);
      const utm = sp.get('utm_source') || sp.get('ref') || sp.get('source') || '';
      if (utm) {
        window.sessionStorage.setItem(SESSION_UTM_KEY, utm.slice(0, 60));
        utmSource = utm.slice(0, 60);
      }
    } else {
      sessionId = existingSid;
      referrer = window.sessionStorage.getItem(SESSION_REF_KEY) || null;
      utmSource = window.sessionStorage.getItem(SESSION_UTM_KEY) || null;
    }

    window.sessionStorage.setItem(SESSION_TS_KEY, String(now));
  } catch {
    sessionId = generateSafeId('s');
    isNewSession = true;
  }

  return { visitorId, sessionId, isNewSession, referrer, utmSource };
}

async function sendAnalyticsEvent(payload: Record<string, unknown>, useBeacon = false): Promise<void> {
  try {
    const json = JSON.stringify(payload);
    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([json], { type: 'application/json' });
      navigator.sendBeacon('/api/analytics/track', blob);
      return;
    }
    await fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: json,
      keepalive: true,
    });
  } catch {
    // Non-critical analytics should never throw to user
  }
}

export function AnalyticsTracker() {
  const pathname = usePathname();
  const lastLoggedPageRef = useRef<string>('');
  const currentPathRef = useRef<string>(pathname || '/');

  useEffect(() => {
    currentPathRef.current = pathname || '/';
  }, [pathname]);

  // Track pageviews across public/customer routes (exclude /admin)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!pathname || pathname.startsWith('/admin')) return;

    const { visitorId, sessionId, isNewSession, referrer, utmSource } =
      getOrCreateVisitorAndSession();
    const isStandalone = detectStandaloneMode();
    const clientOsHint = getClientOsHint();

    const dedupKey = `${sessionId}:${pathname}`;
    if (lastLoggedPageRef.current !== dedupKey) {
      lastLoggedPageRef.current = dedupKey;
      void sendAnalyticsEvent({
        visitorId,
        sessionId,
        eventType: 'pageview',
        isNewSession,
        path: pathname,
        referrer,
        utmSource,
        isStandalone,
        clientOsHint,
      });
    }

    // If opened in standalone PWA mode and installation wasn't logged yet (e.g., iOS Add to Home Screen)
    try {
      if (isStandalone && window.localStorage.getItem(PWA_LOGGED_KEY) !== '1') {
        window.localStorage.setItem(PWA_LOGGED_KEY, '1');
        void sendAnalyticsEvent({
          visitorId,
          sessionId,
          eventType: 'pwa_install',
          path: pathname,
          referrer,
          utmSource,
          isStandalone: true,
          clientOsHint,
        });
      }
    } catch {
      // Ignore storage failures
    }
  }, [pathname]);

  // Listen for browser appinstalled event + live heartbeats
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!pathname || pathname.startsWith('/admin')) return;

    const onAppInstalled = () => {
      const { visitorId, sessionId, referrer, utmSource } = getOrCreateVisitorAndSession();
      const clientOsHint = getClientOsHint();
      try {
        if (window.localStorage.getItem(PWA_LOGGED_KEY) === '1') return;
        window.localStorage.setItem(PWA_LOGGED_KEY, '1');
      } catch {
        // Proceed anyway
      }
      void sendAnalyticsEvent({
        visitorId,
        sessionId,
        eventType: 'pwa_install',
        path: currentPathRef.current || '/',
        referrer,
        utmSource,
        isStandalone: true,
        clientOsHint,
      });
    };

    const sendHeartbeat = () => {
      if (document.visibilityState !== 'visible') return;
      const activePath = currentPathRef.current || '/';
      if (activePath.startsWith('/admin')) return;
      const { visitorId, sessionId, referrer, utmSource } = getOrCreateVisitorAndSession();
      void sendAnalyticsEvent({
        visitorId,
        sessionId,
        eventType: 'heartbeat',
        path: activePath,
        referrer,
        utmSource,
        isStandalone: detectStandaloneMode(),
        clientOsHint: getClientOsHint(),
      });
    };

    window.addEventListener('appinstalled', onAppInstalled);
    const intervalId = window.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('appinstalled', onAppInstalled);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [pathname]);

  return null;
}
