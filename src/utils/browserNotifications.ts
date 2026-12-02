export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

export interface BrowserNotificationEnvInput {
  hasWindow?: boolean;
  hasNotificationApi?: boolean;
  hasServiceWorker?: boolean;
  userAgent?: string;
}

export interface BrowserNotificationSupport {
  supported: boolean;
  reason?: 'no-window' | 'no-notification-api' | 'android-requires-service-worker';
  hasNotificationApi: boolean;
  hasServiceWorker: boolean;
  isAndroid: boolean;
}

export interface ServiceWorkerNotificationRegistrationLike {
  showNotification: (title: string, options?: NotificationOptions) => Promise<void>;
  active?: unknown;
}

export interface NotificationDispatchPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  tag?: string;
  data?: Record<string, unknown>;
}

export interface NotificationDispatchResult {
  delivered: boolean;
  channel?: 'service-worker' | 'window';
  reason?:
    | 'unsupported'
    | 'permission-not-granted'
    | 'service-worker-unavailable'
    | 'delivery-failed';
  errorMessage?: string;
}

export interface NotificationDispatchEnv {
  support?: BrowserNotificationSupport;
  permission?: BrowserNotificationPermission;
  getServiceWorkerRegistration?: () => Promise<
    ServiceWorkerNotificationRegistrationLike | null | undefined
  >;
  swReadyTimeoutMs?: number;
  createWindowNotification?: (title: string, options?: NotificationOptions) => void;
}

const DEFAULT_SW_READY_TIMEOUT_MS = 1500;

export function detectBrowserNotificationSupport(
  env?: BrowserNotificationEnvInput,
): BrowserNotificationSupport {
  const hasWindow = env?.hasWindow ?? typeof window !== 'undefined';
  const hasNotificationApi =
    env?.hasNotificationApi ?? (hasWindow && 'Notification' in window);
  const hasServiceWorker =
    env?.hasServiceWorker ??
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator);
  const userAgent =
    env?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isAndroid = /android/i.test(userAgent);

  if (!hasWindow) {
    return {
      supported: false,
      reason: 'no-window',
      hasNotificationApi: false,
      hasServiceWorker: false,
      isAndroid,
    };
  }

  if (!hasNotificationApi) {
    return {
      supported: false,
      reason: 'no-notification-api',
      hasNotificationApi: false,
      hasServiceWorker,
      isAndroid,
    };
  }

  if (isAndroid && !hasServiceWorker) {
    return {
      supported: false,
      reason: 'android-requires-service-worker',
      hasNotificationApi: true,
      hasServiceWorker: false,
      isAndroid: true,
    };
  }

  return {
    supported: true,
    hasNotificationApi: true,
    hasServiceWorker,
    isAndroid,
  };
}

export function readBrowserPermissionSafe(
  env?: BrowserNotificationEnvInput,
): BrowserNotificationPermission {
  const support = detectBrowserNotificationSupport(env);
  if (!support.supported) {
    return 'unsupported';
  }
  try {
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

async function resolveActiveServiceWorkerRegistration(
  timeoutMs: number,
  customGetter?: NotificationDispatchEnv['getServiceWorkerRegistration'],
): Promise<ServiceWorkerNotificationRegistrationLike | null> {
  const withTimeout = <T,>(promise: Promise<T>): Promise<T | null> =>
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), Math.max(50, timeoutMs));
      promise
        .then((res) => {
          clearTimeout(timer);
          resolve(res ?? null);
        })
        .catch(() => {
          clearTimeout(timer);
          resolve(null);
        });
    });

  if (customGetter) {
    const customReg = await withTimeout(customGetter());
    if (customReg && typeof customReg.showNotification === 'function') {
      return customReg;
    }
    return null;
  }

  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    if (typeof navigator.serviceWorker.getRegistration === 'function') {
      const existing = await withTimeout(navigator.serviceWorker.getRegistration());
      if (existing && existing.active && typeof existing.showNotification === 'function') {
        return existing;
      }
    }
    const readyReg = await withTimeout(navigator.serviceWorker.ready);
    if (readyReg && typeof readyReg.showNotification === 'function') {
      return readyReg;
    }
  } catch {
    return null;
  }

  return null;
}

export async function dispatchBrowserNotification(
  payload: NotificationDispatchPayload,
  env?: NotificationDispatchEnv,
): Promise<NotificationDispatchResult> {
  const support = env?.support ?? detectBrowserNotificationSupport();
  if (!support.supported) {
    return {
      delivered: false,
      reason: 'unsupported',
      errorMessage:
        support.reason === 'android-requires-service-worker'
          ? 'Android requires service worker support for browser notifications.'
          : 'Browser notifications are not supported in this browser or embedded view.',
    };
  }

  const permission = env?.permission ?? readBrowserPermissionSafe();
  if (permission !== 'granted') {
    return {
      delivered: false,
      reason: 'permission-not-granted',
      errorMessage:
        permission === 'denied'
          ? 'Notification permission is blocked in browser settings.'
          : 'Notification permission has not been granted yet.',
    };
  }

  const notificationOptions: NotificationOptions = {
    body: payload.body,
    icon: payload.icon ?? '/pwa-192x192.png',
    badge: payload.badge ?? '/pwa-192x192.png',
    tag: payload.tag,
    ...(payload.data ? {data: payload.data} : {}),
  };

  if (support.hasServiceWorker || env?.getServiceWorkerRegistration) {
    const registration = await resolveActiveServiceWorkerRegistration(
      env?.swReadyTimeoutMs ?? DEFAULT_SW_READY_TIMEOUT_MS,
      env?.getServiceWorkerRegistration,
    );

    if (registration) {
      try {
        await registration.showNotification(payload.title, notificationOptions);
        return {
          delivered: true,
          channel: 'service-worker',
        };
      } catch (error) {
        return {
          delivered: false,
          reason: 'delivery-failed',
          errorMessage:
            error instanceof Error
              ? error.message
              : 'Service worker could not display notification.',
        };
      }
    }

    if (support.isAndroid) {
      return {
        delivered: false,
        reason: 'service-worker-unavailable',
        errorMessage:
          'Active service worker not ready yet. On Android, notifications require the app service worker.',
      };
    }
  }

  try {
    if (env?.createWindowNotification) {
      env.createWindowNotification(payload.title, notificationOptions);
    } else {
      new Notification(payload.title, notificationOptions);
    }
    return {
      delivered: true,
      channel: 'window',
    };
  } catch (error) {
    return {
      delivered: false,
      reason: 'delivery-failed',
      errorMessage:
        error instanceof Error
          ? error.message
          : 'Your browser requires an active service worker to display notifications.',
    };
  }
}
