    // ── State ────────────────────────────────────────────────────
    let currentUser = null;
    let pushNotificationsEnabled = false;
    let pushNotificationBusy = false;
    let allTasks = [];
    let activeFilter = 'ALL';
    let calendarDate;
    let calendarMode = 'month';
    let activeView = 'list';
    let taskMutationVersion = 0;
    let pendingDeadlineWrites = 0;
    let popoverEl = null; // active popover element
    let popoverAnchor = null;
    let popoverDismissTimer = null;
    let selectedTaskIds = new Set();
    let isSelectMode = false;
    let groups = [];
    let taskBeingShared = null;
    let editingTaskId = null;
    let draggedTaskId = null;
    let draggedTaskMoveKind = null;
    const expandedTaskDetails = new Set();
    const renderedTaskSignatures = new Map();

    // ── Theme ────────────────────────────────────────────────────
    function toggleTheme() {
      document.documentElement.classList.add('theme-switching');
      
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (isDark) {
        document.documentElement.removeAttribute('data-theme');
        localStorage.setItem('theme', 'light');
      } else {
        document.documentElement.setAttribute('data-theme', 'dark');
        localStorage.setItem('theme', 'dark');
      }
      updateThemeIcons();

      setTimeout(() => {
        document.documentElement.classList.remove('theme-switching');
      }, 400);
    }

    function setColorPalette(palette) {
      const availablePalettes = ['sage', 'ocean', 'lavender', 'clay'];
      if (!availablePalettes.includes(palette)) {
        throw new RangeError(`Paleta de color no válida: ${palette}`);
      }

      document.documentElement.classList.add('theme-switching');
      document.documentElement.dataset.palette = palette;
      localStorage.setItem('palette', palette);
      updateThemeIcons();

      setTimeout(() => {
        document.documentElement.classList.remove('theme-switching');
      }, 400);
    }

    function toggleHighContrast() {
      document.documentElement.classList.add('theme-switching');

      const isHighContrast = document.documentElement.dataset.contrast === 'high';
      if (isHighContrast) {
        delete document.documentElement.dataset.contrast;
        localStorage.setItem('contrast', 'normal');
      } else {
        document.documentElement.dataset.contrast = 'high';
        localStorage.setItem('contrast', 'high');
      }
      updateThemeIcons();

      setTimeout(() => {
        document.documentElement.classList.remove('theme-switching');
      }, 400);
    }

    updateThemeIcons();
    syncResponsiveDisclosures();
    window.addEventListener('resize', syncResponsiveDisclosures);
    document.addEventListener('click', event => {
      if (popoverEl && event.target instanceof Element
        && !popoverEl.contains(event.target)
        && !event.target.closest('.upcoming-more-count, .cal-more-count')) {
        dismissPopover();
      }
      const menu = document.getElementById('user-menu');
      if (menu.classList.contains('open') && !menu.contains(event.target)) toggleUserMenu(true);
      const filters = document.getElementById('filters-disclosure');
      if (filters.open && !filters.contains(event.target)) filters.open = false;
      const viewActions = document.getElementById('view-actions');
      if (viewActions.open && !viewActions.contains(event.target)) viewActions.open = false;
    });
    document.addEventListener('toggle', event => {
      const details = event.target;
      if (details.matches('.task-details') && window.matchMedia('(max-width: 768px)').matches) {
        const taskId = Number(details.dataset.taskId);
        if (details.open) expandedTaskDetails.add(taskId);
        else expandedTaskDetails.delete(taskId);
      }
    }, true);

    // ── Auth ─────────────────────────────────────────────────────
    function showTab(tab) {
      document.getElementById('panel-login').style.display = tab === 'login' ? '' : 'none';
      document.getElementById('panel-registro').style.display = tab === 'registro' ? '' : 'none';
      document.getElementById('tab-login').classList.toggle('active', tab === 'login');
      document.getElementById('tab-registro').classList.toggle('active', tab === 'registro');
      document.getElementById('err-login').classList.remove('visible');
      document.getElementById('err-registro').classList.remove('visible');
    }

    async function doLogin() {
      const user = document.getElementById('l-user').value.trim();
      const pass = document.getElementById('l-pass').value;
      if (!user || !pass) { showErr('err-login', 'Completa todos los campos'); return; }

      setBtnLoading('btn-login', 'login-label', true);
      try {
        const res = await apiFetch(API_BASE + '/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usuario: user, password: pass })
        });
        const data = await res.json();
        if (data.ok) {
          currentUser = data.usuario;
          if (data.token) localStorage.setItem('session:' + ownerKey(),data.token);
          enterDashboard();
        } else {
          if (data.error === 'Network' || !res.ok) {
            showErr('err-login', 'No se pudo conectar con el servidor (' + API_BASE + ')');
          } else {
            showErr('err-login', data.mensaje || 'Error al iniciar sesión');
          }
        }
      } catch (e) {
        showErr('err-login', 'Error de conexión con el servidor');
      }
      setBtnLoading('btn-login', 'login-label', false, 'Iniciar sesión');
    }

    async function doRegistro() {
      const user = document.getElementById('r-user').value.trim();
      const pass = document.getElementById('r-pass').value;
      const pass2 = document.getElementById('r-pass2').value;
      if (!user || !pass || !pass2) { showErr('err-registro', 'Completa todos los campos'); return; }
      if (pass !== pass2) { showErr('err-registro', 'Las contraseñas no coinciden'); return; }

      setBtnLoading('btn-registro', 'registro-label', true);
      try {
        const res = await apiFetch(API_BASE + '/api/registro', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usuario: user, password: pass })
        });
        const data = await res.json();
        if (data.ok) {
          currentUser = data.usuario;
          if (data.token) localStorage.setItem('session:' + ownerKey(),data.token);
          enterDashboard();
          toast('¡Cuenta creada! Bienvenido', 'success');
        } else {
          if (data.error === 'Network' || !res.ok) {
            showErr('err-registro', 'No se pudo conectar con el servidor (' + API_BASE + ')');
          } else {
            showErr('err-registro', data.mensaje || 'Error al registrar');
          }
        }
      } catch (e) {
        showErr('err-registro', 'Error de conexión con el servidor');
      }
      setBtnLoading('btn-registro', 'registro-label', false, 'Crear cuenta');
    }

    function doLogout() {
      toggleUserMenu(true);
      void removePushSubscriptionForLogout(currentUser);
      stopAutoSync();
      localStorage.removeItem('taskdle_user');
      localStorage.removeItem('session:' + ownerKey());
      taskCursor = '';
      taskMutationVersion++;
      window.planner?.reset();
      calendarModeChosen=false;
      document.getElementById('search-toggle').setAttribute('aria-expanded','false');
      document.getElementById('search-fields').classList.remove('expanded');
      currentUser = null;
      allTasks = [];
      exitSelectMode();
      document.getElementById('auth-page').style.display = 'flex';
      document.getElementById('dashboard-page').style.display = 'none';
      document.getElementById('dashboard-page').classList.remove('active');
      document.getElementById('l-user').value = '';
      document.getElementById('l-pass').value = '';
      showTab('login');
    }

    // ── Dashboard ─────────────────────────────────────────────────
    function enterDashboard() {
      if (currentUser) localStorage.setItem('taskdle_user', currentUser);
      document.getElementById('auth-page').style.display = 'none';
      document.getElementById('dashboard-page').style.display = 'flex';
      setTimeout(() => document.getElementById('dashboard-page').classList.add('active'), 10);
      document.getElementById('user-name-label').textContent = currentUser;
      document.getElementById('user-menu-heading').textContent = currentUser;
      document.getElementById('user-avatar').textContent = currentUser[0].toUpperCase();
      const now = new Date();
      calendarDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      syncOfflineTasks().finally(loadTareas);
      loadGroups();
      startAutoSync();
      syncPushNotificationState();
    }

    function renderTaskSnapshot() {
      window.planner?.consumeIntent();
      const validIds = new Set(allTasks.map(t => t.id));
      for (const id of selectedTaskIds) {
        if (!validIds.has(id)) selectedTaskIds.delete(id);
      }

      updateBulkBar();
      renderUpcomingDays();
      renderTareas();
      if (activeView === 'calendar') renderCalendar();
    }

    async function loadTareas() {
      if (pendingDeadlineWrites > 0) return;
      const mutationVersion = taskMutationVersion;
      const cacheKey = 'cachedTasks_' + currentUser;
      const queued = await changeQueue();
      if (mutationVersion !== taskMutationVersion || !currentUser) return;
      if (!navigator.onLine || queued.length) {
        allTasks = JSON.parse(localStorage.getItem(cacheKey) || '[]');
        renderTaskSnapshot();
        return;
      }

      let renderedCachedTasks = false;
      try {
        const cachedTasks = localStorage.getItem(cacheKey);
        if (cachedTasks !== null) {
          const parsedTasks = JSON.parse(cachedTasks);
          if (Array.isArray(parsedTasks)) {
            const cachedTasksChanged = JSON.stringify(allTasks) !== JSON.stringify(parsedTasks);
            const gridHasContent = document.getElementById('task-grid').childElementCount > 0;
            allTasks = parsedTasks;
            if (cachedTasksChanged || !gridHasContent) renderTaskSnapshot();
            renderedCachedTasks = true;
          } else {
            console.error('La caché de tareas no tiene un formato válido');
          }
        }
      } catch (e) {
        console.error('No se pudo recuperar la caché de tareas', e);
      }

      try {
        const res = await apiFetch(API_BASE + `/api/tareas?usuario=${encodeURIComponent(currentUser)}`);
        if (!res.ok) throw new Error('La solicitud de tareas no fue exitosa');
        const tasks = await res.json();
        if (!Array.isArray(tasks)) throw new Error('La respuesta de tareas no tiene un formato válido');
        if (mutationVersion !== taskMutationVersion || pendingDeadlineWrites > 0) return;
        taskCursor = '';
        const tasksChanged = JSON.stringify(allTasks) !== JSON.stringify(tasks);
        allTasks = tasks;
        if (!renderedCachedTasks || tasksChanged) {
          saveCache();
          renderTaskSnapshot();
        }
      } catch (e) {
        console.error('Error al cargar las tareas', e);
        toast(allTasks.length ? 'Sin conexión con el servidor; se muestran las tareas guardadas' : 'Error al cargar las tareas', 'error');
      }
    }

