    // ── Auto-Sincronización en Tiempo Real (Tareas Compartidas) ──
    let autoSyncTimer = null;
    let isSyncing = false;

    function startAutoSync() {
      stopAutoSync();
      autoSyncTimer = setInterval(syncBackground, 30000);
    }

    function stopAutoSync() {
      if (autoSyncTimer) {
        clearInterval(autoSyncTimer);
        autoSyncTimer = null;
      }
    }

    async function syncBackground() {
      if (!currentUser || isSyncing || pendingDeadlineWrites > 0 || !navigator.onLine) return;
      if (document.hidden || syncing || (await changeQueue()).length) return; // no gastar peticiones si la pestaña está oculta

      isSyncing = true;
      const mutationVersion = taskMutationVersion;
      try {
        const res = await apiFetch(API_BASE + `/api/tareas?usuario=${encodeURIComponent(currentUser)}&cursor=${taskCursor || 'initial'}`);
        if (!res.ok) { isSyncing = false; return; }
        const delta = await res.json();
        if (mutationVersion !== taskMutationVersion || pendingDeadlineWrites > 0) return;

        if (Array.isArray(delta)) {
          allTasks=delta;
          saveCache();
          renderTaskSnapshot();
          return;
        }
        if (!Array.isArray(delta.changed)) return;
        taskCursor = delta.cursor;
        if (delta.reset || delta.changed.length || delta.removed.length) {
          const byId = new Map(delta.reset ? [] : allTasks.map(t=>[t.id,t]));
          delta.removed.forEach(id=>byId.delete(id));
          delta.changed.forEach(t=>byId.set(t.id,t));
          const newTasks = Array.from(byId.values());
          // Detectar si han entrado tareas nuevas (por ejemplo compartidas por otro usuario)
          const oldIds = new Set(allTasks.map(t => t.id));
          const recienLlegadas = newTasks.filter(t => !oldIds.has(t.id));

          if (recienLlegadas.length > 0 && allTasks.length > 0) {
            const t = recienLlegadas[0];
            toast(`Nueva tarea recibida: "${t.titulo}"`, 'info');
          }

          allTasks = newTasks;
          saveCache();

          const validIds = new Set(allTasks.map(t => t.id));
          for (const id of selectedTaskIds) {
             if (!validIds.has(id)) selectedTaskIds.delete(id);
          }
          updateBulkBar();
          renderUpcomingDays();
          renderTareas();
          if (activeView === 'calendar') renderCalendar();
        }
      } catch (ignored) {
      } finally {
        isSyncing = false;
      }
    }

    // Al volver a la pestaña o darle foco, sincronizar al instante
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && currentUser) syncBackground();
    });
    window.addEventListener('focus', () => {
      if (currentUser) syncBackground();
    });

