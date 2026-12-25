    const appSplash = document.getElementById('app-splash');
    if (appSplash) {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.setTimeout(() => {
        appSplash.classList.add('is-leaving');
        window.setTimeout(() => appSplash.remove(), 450);
      }, reducedMotion ? 450 : 2200);
    }

    function icon(name, className = '') {
      return `<svg class="icon ${className}" aria-hidden="true" focusable="false"><use href="#icon-${name}"></use></svg>`;
    }

    function updateThemeIcons() {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const name = isDark ? 'sun' : 'moon';
      document.querySelectorAll('#btn-theme-auth, #btn-theme').forEach(button => {
        const use = button.querySelector('use');
        if (use) use.setAttribute('href', `#icon-${name}`);
      });
      const palette = document.documentElement.dataset.palette;
      document.querySelectorAll('.palette-option').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.palette === palette));
      });
      document.getElementById('btn-contrast').setAttribute(
        'aria-pressed',
        String(document.documentElement.dataset.contrast === 'high')
      );
      document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement)
        .getPropertyValue('--bg').trim();
    }

    function toggleUserMenu(forceClose = false) {
      const menu = document.getElementById('user-menu');
      const isOpen = !forceClose && !menu.classList.contains('open');
      menu.classList.toggle('open', isOpen);
      document.getElementById('user-menu-trigger').setAttribute('aria-expanded', isOpen);
    }

    let lastCompactMode = null;
    function syncResponsiveDisclosures() {
      const compactMode = window.matchMedia('(max-width: 640px)').matches;
      if (compactMode === lastCompactMode) return;
      lastCompactMode = compactMode;

      document.querySelectorAll('.task-details').forEach(disclosure => {
        if (!compactMode) {
          disclosure.open = true;
        } else {
          disclosure.open = expandedTaskDetails.has(Number(disclosure.dataset.taskId));
        }
      });
    }

    // ── Configuración de API ──────────────────────────────────────────────────
    const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
                     ? 'http://localhost:8080'
                     : (window.location.hostname.endsWith('vercel.app') ? '' : (localStorage.getItem('api_url') || 'https://taskdle.onrender.com'));

    // ── Service Worker & Offline Sync ───────────────────────────
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(err => console.error('SW Error:', err));
      });
    }

    window.addEventListener('online', syncOfflineTasks);

    function saveCache() {
       if (currentUser) localStorage.setItem('cachedTasks_' + currentUser, JSON.stringify(allTasks));
    }

    async function apiFetch(url, options = {}) {
      if (!navigator.onLine) {
        if (options.method && options.method !== 'GET') {
           const id = new Date().getTime();
           let queue = JSON.parse(localStorage.getItem('offlineQueue') || '[]');
           queue.push({ id, url, options });
           localStorage.setItem('offlineQueue', JSON.stringify(queue));
           toast('Registrado sin conexión (se enviará al reconectar)', 'warning');
           return { ok: true, json: async () => ({ ok: true, offline: true, tempId: -id }) };
        }
        return { ok: false, json: async () => ({ ok: false, error: 'Offline' }) };
      }
      try {
        return await fetch(url, options);
      } catch(e) {
        return { ok: false, json: async () => ({ ok: false, error: 'Network' }) };
      }
    }

    async function syncOfflineTasks() {
      let queue = JSON.parse(localStorage.getItem('offlineQueue') || '[]');
      if (queue.length === 0) return;
      
      toast(`Sincronizando ${queue.length} cambios...`, 'info');
      let success = 0;
      for (const item of queue) {
        try {
           const res = await fetch(item.url, item.options);
           if(res.ok) success++;
        } catch(e) {}
      }
      localStorage.removeItem('offlineQueue');
      toast(`Sincronización completada (${success}/${queue.length})`, 'success');
      if (currentUser) loadTareas();
    }

    function setPushNotificationButton(enabled, message, disabled = false) {
      pushNotificationsEnabled = enabled;
      const button = document.getElementById('btn-notifications');
      const label = document.getElementById('notifications-label');
      if (!button || !label) return;
      button.disabled = disabled;
      button.title = message || '';
      label.textContent = message || (enabled ? 'Desactivar notificaciones' : 'Activar notificaciones');
    }

    async function fetchNotificationApi(path, options = {}) {
      const response = await fetch(API_BASE + path, {
        cache: 'no-store',
        ...options
      });
      const data = await response.json();
      if (!response.ok || data.ok === false) {
        throw new Error(data.mensaje || 'No se pudo actualizar la configuración de notificaciones');
      }
      return data;
    }

    function encodePushApplicationKey(value) {
      const padding = '='.repeat((4 - value.length % 4) % 4);
      const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
      const raw = atob(base64);
      return Uint8Array.from(raw, character => character.charCodeAt(0));
    }

    function samePushApplicationKey(subscription, publicKey) {
      const currentKey = subscription.options.applicationServerKey;
      if (!currentKey) return true;
      const current = new Uint8Array(currentKey);
      const expected = encodePushApplicationKey(publicKey);
      return current.length === expected.length
        && current.every((value, index) => value === expected[index]);
    }

    async function syncPushNotificationState() {
      const user = currentUser;
      if (!user) return;
      if (!('Notification' in window) || !('serviceWorker' in navigator)
          || !('PushManager' in window)) {
        setPushNotificationButton(false, 'Notificaciones no disponibles en este navegador', true);
        return;
      }
      if (Notification.permission === 'denied') {
        setPushNotificationButton(false, 'Notificaciones bloqueadas en los ajustes del navegador', true);
        return;
      }

      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          setPushNotificationButton(false);
          return;
        }
        const status = await fetchNotificationApi(
          `/api/notificaciones/estado?usuario=${encodeURIComponent(user)}&endpoint=${encodeURIComponent(subscription.endpoint)}`
        );
        if (currentUser === user) setPushNotificationButton(status.subscribed);
      } catch (error) {
        console.error('No se pudo consultar el estado de las notificaciones', error);
        if (currentUser === user) setPushNotificationButton(false, 'No se pudo comprobar el estado; pulsa para reintentar');
      }
    }

    async function togglePushNotifications() {
      if (!currentUser || pushNotificationBusy) return;
      const button = document.getElementById('btn-notifications');
      const label = document.getElementById('notifications-label');
      pushNotificationBusy = true;
      button.disabled = true;
      label.textContent = 'Actualizando…';

      try {
        if (!('Notification' in window) || !('serviceWorker' in navigator)
            || !('PushManager' in window)) {
          throw new Error('Este navegador no admite notificaciones push');
        }

        if (pushNotificationsEnabled) {
          const registration = await navigator.serviceWorker.ready;
          const subscription = await registration.pushManager.getSubscription();
          if (!subscription) {
            setPushNotificationButton(false);
            return;
          }
          try {
            await fetchNotificationApi('/api/notificaciones/suscripciones', {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ usuario: currentUser, endpoint: subscription.endpoint })
            });
          } finally {
            await subscription.unsubscribe();
          }
          setPushNotificationButton(false);
          toast('Notificaciones desactivadas en este dispositivo', 'success');
          return;
        }

        let permission = Notification.permission;
        if (permission === 'default') permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          throw new Error(permission === 'denied'
            ? 'Activa las notificaciones desde los ajustes del navegador'
            : 'No se concedió permiso para enviar notificaciones');
        }

        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        const config = await fetchNotificationApi('/api/notificaciones/config');
        if (!config.enabled || !config.publicKey) {
          throw new Error('Las notificaciones todavía no están configuradas en el servidor');
        }

        let activeSubscription = subscription;
        if (activeSubscription && !samePushApplicationKey(activeSubscription, config.publicKey)) {
          await fetchNotificationApi('/api/notificaciones/suscripciones', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ usuario: currentUser, endpoint: activeSubscription.endpoint })
          });
          await activeSubscription.unsubscribe();
          activeSubscription = null;
        }
        if (!activeSubscription) {
          activeSubscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: encodePushApplicationKey(config.publicKey)
          });
        }

        const keys = activeSubscription.toJSON().keys;
        await fetchNotificationApi('/api/notificaciones/suscripciones', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            usuario: currentUser,
            endpoint: activeSubscription.endpoint,
            p256dh: keys.p256dh,
            auth: keys.auth
          })
        });
        setPushNotificationButton(true);
        toast('Notificaciones activadas en este dispositivo', 'success');
      } catch (error) {
        console.error('No se pudieron actualizar las notificaciones push', error);
        setPushNotificationButton(false);
        toast(error.message || 'No se pudieron actualizar las notificaciones', 'error');
      } finally {
        pushNotificationBusy = false;
        if (currentUser) {
          button.disabled = !('Notification' in window) || !('serviceWorker' in navigator)
            || !('PushManager' in window) || Notification.permission === 'denied';
        }
      }
    }

    async function removePushSubscriptionForLogout(user) {
      if (!user || !('serviceWorker' in navigator)) return;
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription) return;
        try {
          await fetchNotificationApi('/api/notificaciones/suscripciones', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ usuario: user, endpoint: subscription.endpoint })
          });
        } catch (error) {
          console.error('No se pudo borrar la suscripción push del servidor', error);
        }
        await subscription.unsubscribe();
      } catch (error) {
        console.error('No se pudo desactivar la suscripción push al cerrar sesión', error);
      }
    }

