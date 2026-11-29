'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const cleaned = (base64String || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\s+/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function sameApplicationServerKey(
  existingKey: ArrayBuffer | null | undefined,
  expectedKey: Uint8Array
): boolean {
  if (!existingKey) return true;
  const existingBytes = new Uint8Array(existingKey);
  if (existingBytes.length !== expectedKey.length) return false;
  for (let i = 0; i < existingBytes.length; i += 1) {
    if (existingBytes[i] !== expectedKey[i]) return false;
  }
  return true;
}

export interface UsePWAOptions {
  userId?: string | null;
  scope?: 'user' | 'admin';
}

export function usePWA(options?: UsePWAOptions) {
  const userId = options?.userId ?? null;
  const scope: 'user' | 'admin' = options?.scope ?? 'user';

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [swRegistration, setSwRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>('default');
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [serverSubscribedCount, setServerSubscribedCount] = useState(0);
  const [syncingPush, setSyncingPush] = useState(false);

  const syncedKeyRef = useRef<string>('');

  const syncSubscriptionForActor = useCallback(
    async (reg: ServiceWorkerRegistration, activeUserId: string | null) => {
      if (!('pushManager' in reg)) return;

      try {
        const keyRes = await fetch('/api/push/vapid-key', { cache: 'no-store' });
        if (!keyRes.ok) return;
        const { publicKey } = (await keyRes.json()) as { publicKey: string };
        const expectedBytes = urlBase64ToUint8Array(publicKey);
        if (expectedBytes.length !== 65 || expectedBytes[0] !== 0x04) {
          return;
        }

        let sub = await reg.pushManager.getSubscription();
        if (sub && !sameApplicationServerKey(sub.options?.applicationServerKey, expectedBytes)) {
          await sub.unsubscribe().catch(() => false);
          sub = null;
        }

        // Automatically bind PushSubscription when permission is already granted
        if (!sub && activeUserId && Notification.permission === 'granted') {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: expectedBytes.buffer,
          });
        }

        if (sub && activeUserId) {
          const syncKey = `${scope}:${activeUserId}:${sub.endpoint}`;
          if (syncedKeyRef.current !== syncKey) {
            const json = sub.toJSON();
            if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
              const saveRes = await fetch('/api/push/subscribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  endpoint: json.endpoint,
                  keys: json.keys,
                  scope,
                  autoSync: true,
                }),
              });
              if (saveRes.ok) {
                const saveData = (await saveRes.json().catch(() => ({}))) as {
                  preservedAdminScope?: boolean;
                };
                if (saveData.preservedAdminScope && scope === 'user') {
                  // Admin subscription is preserved for this shared browser; do not misreport user push
                  setIsPushSubscribed(false);
                } else {
                  syncedKeyRef.current = syncKey;
                  setIsPushSubscribed(true);
                }
              } else {
                setIsPushSubscribed(false);
              }
            }
          }

          // Always confirm exact server-side registration count for this scope/endpoint
          const checkRes = await fetch(
            `/api/push/subscribe?scope=${scope}&endpoint=${encodeURIComponent(sub.endpoint)}`,
            { cache: 'no-store' }
          );
          if (checkRes.ok) {
            const checkData = (await checkRes.json()) as {
              subscribedCount?: number;
              adminTotalSubscriptions?: number;
              currentDeviceRegistered?: boolean;
            };
            const count =
              scope === 'admin'
                ? checkData.adminTotalSubscriptions ?? checkData.subscribedCount ?? 0
                : checkData.subscribedCount ?? 0;
            setServerSubscribedCount(count);
            setIsPushSubscribed(Boolean(checkData.currentDeviceRegistered));
          }
        } else if (activeUserId) {
          const checkRes = await fetch(`/api/push/subscribe?scope=${scope}`, { cache: 'no-store' });
          if (checkRes.ok) {
            const checkData = (await checkRes.json()) as {
              subscribedCount?: number;
              adminTotalSubscriptions?: number;
            };
            setServerSubscribedCount(
              scope === 'admin'
                ? checkData.adminTotalSubscriptions ?? checkData.subscribedCount ?? 0
                : checkData.subscribedCount ?? 0
            );
          }
          setIsPushSubscribed(false);
        } else {
          setIsPushSubscribed(Boolean(sub && !activeUserId));
        }
      } catch {
        // Ignore transient sync errors in restricted frames
      }
    },
    [scope]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    queueMicrotask(() => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);

      const ua = window.navigator.userAgent.toLowerCase();
      setIsIOS(/iphone|ipad|ipod/.test(ua));
      setIsOnline(navigator.onLine);

      const hasPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
      setPushSupported(hasPush);
      if ('Notification' in window) {
        setPushPermission(Notification.permission);
      }
    });

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then(async (reg) => {
          reg.update().catch(() => undefined);
          setSwRegistration(reg);
          if (reg.waiting) {
            setUpdateAvailable(true);
          }
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                setUpdateAvailable(true);
              }
            });
          });

          const readyReg = await navigator.serviceWorker.ready;
          if (readyReg.waiting) {
            readyReg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          await syncSubscriptionForActor(readyReg, userId);
        })
        .catch(() => {
          // Ignore SW registration error in restricted frames
        });
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [userId, syncSubscriptionForActor]);

  const installApp = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const applyUpdate = useCallback(() => {
    if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
      window.location.reload();
    }
  }, [swRegistration]);

  const subscribeToPush = useCallback(async () => {
    if (!pushSupported) return { ok: false, error: 'المتصفح لا يدعم إشعارات الدفع الفوري' };
    setSyncingPush(true);
    try {
      const permission = await Notification.requestPermission();
      setPushPermission(permission);
      if (permission !== 'granted') {
        return {
          ok: false,
          error:
            permission === 'denied'
              ? 'صلاحية الإشعارات محظورة في المتصفح. افتح إعدادات الموقع في المتصفح واسمح بالإشعارات ثم أعد المحاولة.'
              : 'لم يتم منح صلاحية الإشعارات من المتصفح.',
        };
      }

      const reg = await navigator.serviceWorker.ready;
      const keyRes = await fetch('/api/push/vapid-key', { cache: 'no-store' });
      if (!keyRes.ok) {
        return { ok: false, error: 'تعذر جلب مفتاح الإشعارات من الخادم' };
      }
      const { publicKey } = (await keyRes.json()) as { publicKey: string };
      const expectedBytes = urlBase64ToUint8Array(publicKey);
      if (expectedBytes.length !== 65 || expectedBytes[0] !== 0x04) {
        return { ok: false, error: 'مفتاح الإشعارات المستلم من الخادم غير صالح' };
      }

      const existing = await reg.pushManager.getSubscription();
      if (existing && !sameApplicationServerKey(existing.options?.applicationServerKey, expectedBytes)) {
        await existing.unsubscribe().catch(() => false);
      }

      const subscription =
        (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: expectedBytes.buffer,
        }));

      const json = subscription.toJSON();
      const saveRes = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
          scope,
          autoSync: false,
        }),
      });

      if (!saveRes.ok) {
        const errData = (await saveRes.json().catch(() => ({}))) as { error?: string };
        return { ok: false, error: errData.error || 'تعذر حفظ اشتراك الإشعارات' };
      }

      if (userId && json.endpoint) {
        syncedKeyRef.current = `${scope}:${userId}:${json.endpoint}`;
      }
      setIsPushSubscribed(true);
      await syncSubscriptionForActor(reg, userId);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر تفعيل الإشعارات الفورية على هذا المتصفح',
      };
    } finally {
      setSyncingPush(false);
    }
  }, [pushSupported, userId, scope, syncSubscriptionForActor]);

  const unsubscribeFromPush = useCallback(async () => {
    const reg = swRegistration || (await navigator.serviceWorker.ready.catch(() => null));
    if (!reg) return;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe();
      await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint, scope }),
      });
    }
    syncedKeyRef.current = '';
    setIsPushSubscribed(false);
    if (reg) await syncSubscriptionForActor(reg, userId);
  }, [swRegistration, scope, syncSubscriptionForActor, userId]);

  const refreshPushStatus = useCallback(async () => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const reg = swRegistration || (await navigator.serviceWorker.ready.catch(() => null));
    if (reg) {
      syncedKeyRef.current = '';
      await syncSubscriptionForActor(reg, userId);
    }
  }, [swRegistration, syncSubscriptionForActor, userId]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isOnline,
    updateAvailable,
    pushSupported,
    pushPermission,
    isPushSubscribed,
    serverSubscribedCount,
    syncingPush,
    installApp,
    applyUpdate,
    subscribeToPush,
    unsubscribeFromPush,
    refreshPushStatus,
  };
}
