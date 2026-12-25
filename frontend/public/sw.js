const CACHE_NAME = 'taskdle-v2';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.map(k => caches.delete(k))
    ))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (event.request.url.includes('/api/')) return;

  // Network first: siempre intenta obtener la versión más reciente
  event.respondWith(
    fetch(event.request)
      .then(response => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

self.addEventListener('push', event => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch (error) {
    console.error('No se pudo interpretar la notificación push', error);
    return;
  }

  const title = typeof message.title === 'string' ? message.title : 'Taskdle';
  const options = {
    body: typeof message.body === 'string' ? message.body : 'Tienes una tarea pendiente.',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: Number.isInteger(message.taskId) ? `task-${message.taskId}` : undefined,
    data: { taskId: message.taskId }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow('./index.html');
  })());
});
