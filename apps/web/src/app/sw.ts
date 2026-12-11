import { defaultCache } from '@serwist/next/worker';
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { Serwist } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
});

serwist.addEventListeners();

interface PushPayloadData {
  title?: string;
  body?: string;
  url?: string;
  roomCode?: string;
}

function sanitizeSameOriginPath(raw: unknown, fallback = '/friends'): string {
  if (typeof raw !== 'string') {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }
  try {
    const resolved = new URL(trimmed, self.location.origin);
    if (resolved.origin !== self.location.origin) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

self.addEventListener('push', (event: PushEvent) => {
  let payload: PushPayloadData = {
    title: 'Marmotte — Carte-52',
    body: 'Nouvelle invitation reçue.',
    url: '/friends',
  };

  if (event.data) {
    try {
      const parsed = event.data.json() as PushPayloadData;
      payload = { ...payload, ...parsed };
    } catch {
      const text = event.data.text();
      if (text) {
        payload.body = text;
      }
    }
  }

  const fallbackPath = payload.roomCode ? `/room/${payload.roomCode}` : '/friends';
  const targetUrl = sanitizeSameOriginPath(payload.url, fallbackPath);

  event.waitUntil(
    self.registration.showNotification(payload.title ?? 'Marmotte — Carte-52', {
      body: payload.body ?? '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: targetUrl },
    }),
  );
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const safePath = sanitizeSameOriginPath(event.notification.data?.url, '/friends');
  const targetUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            if (client.url === targetUrl) {
              return client.focus();
            }
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
