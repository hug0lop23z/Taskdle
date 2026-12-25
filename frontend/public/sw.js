const CACHE_NAME = 'taskdle-v3';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k=>k.startsWith('taskdle-') && k!==CACHE_NAME).map(k => caches.delete(k))
    ))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (new URL(event.request.url).origin !== self.location.origin) return;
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
    actions: [{action:'complete',title:'Completar'}, {action:'later',title:'En 10 min'}, {action:'edit',title:'Reprogramar'}],
    data: { taskId: message.taskId }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const intent = {task: String(event.notification.data.taskId), action:event.action || 'open'};
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        client.postMessage(intent);
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow('./index.html?' + new URLSearchParams(intent));
  })());
});
