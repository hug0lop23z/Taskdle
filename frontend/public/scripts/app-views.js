    // ── View Toggle ───────────────────────────────────────────────
    function showView(v) {
      if (activeView !== v) window.scrollTo(0,0);
      activeView = v;
      const dashboard = document.getElementById('dashboard-page');
      dashboard.dataset.view = v;
      const listView = document.getElementById('list-view');
      const calView = document.getElementById('calendar-view');
      const rulView = document.getElementById('ruleta-view');
      const filters = document.getElementById('filters-disclosure');
      document.querySelectorAll('.header-view-option').forEach(option => {
        option.setAttribute('aria-pressed', String(option.dataset.view === v));
      });
      const viewActions = document.getElementById('view-actions');
      viewActions.hidden = v !== 'list';
      if (viewActions.hidden) viewActions.open = false;
      filters.hidden = v !== 'list';
      if (filters.hidden) filters.open = false;
      document.getElementById('upcoming-section').hidden = v === 'calendar';
      if (v === 'list') {
        listView.style.display = '';
        calView.classList.remove('visible');
        rulView.classList.remove('visible');
      } else if (v === 'calendar') {
        listView.style.display = 'none';
        calView.classList.add('visible');
        rulView.classList.remove('visible');
        if (window.matchMedia('(max-width: 768px)').matches && !calendarModeChosen) {
          setCalendarMode('day',false);
        } else renderCalendar();
      } else {
        listView.style.display = 'none';
        calView.classList.remove('visible');
        rulView.classList.add('visible');
        document.getElementById('ruleta-result').innerHTML = `<div class="empty-state" style="padding:2rem 0">${icon('shuffle', 'empty-icon')}<p>Gira la ruleta para obtener tu próxima tarea.</p></div>`;
      }
      closeViewActions();
      dismissPopover();
    }

    function closeViewActions() {
      document.getElementById('view-actions').open = false;
    }

    function setFilter(btn) {
      document.querySelectorAll('.filter-btn[data-filter]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeFilter = btn.dataset.filter;
      document.getElementById('filters-disclosure').open = false;
      renderTareas();
    }

    function renderUpcomingDays() {
      const container = document.getElementById('upcoming-days');
      const today = new Date();
      const days = Array.from({ length: 7 }, (_, offset) =>
        new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)
      );
      const tasksByDay = new Map();

      allTasks.forEach(task => {
        if (!task.fechaLimite) return;
        const key = deadlineDateKey(task.fechaLimite);
        if (!key) return;
        if (!tasksByDay.has(key)) tasksByDay.set(key, []);
        tasksByDay.get(key).push(task);
      });

      const stateLabels = {
        PENDIENTE: 'Pendiente',
        EN_PROGRESO: 'En progreso',
        COMPLETADA: 'Completada'
      };

      container.innerHTML = days.map((date, offset) => {
        const key = isoDate(date.getFullYear(), date.getMonth(), date.getDate());
        const tasks = (tasksByDay.get(key) || [])
          .slice()
          .sort((a, b) => parseDeadline(a.fechaLimite) - parseDeadline(b.fechaLimite));
        tasksByDay.set(key, tasks);
        const weekday = offset === 0
          ? 'Hoy'
          : date.toLocaleDateString('es-ES', { weekday: 'long' });
        const dateLabel = date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
        const firstTask = tasks[0];
        const taskList = firstTask
          ? `<ul class="upcoming-task-list"><li class="upcoming-task ${firstTask.prioridad.toLowerCase()}${firstTask.estado === 'COMPLETADA' ? ' completed' : ''}" data-task-id="${escHtml(String(firstTask.id))}">
                <span class="upcoming-task-title">${escHtml(firstTask.titulo)}</span>
                <span class="upcoming-task-meta">
                  <time class="upcoming-task-time">${escHtml(formatDeadlineTime(firstTask.fechaLimite))}</time>
                  <span class="upcoming-task-state">${escHtml(stateLabels[firstTask.estado] || firstTask.estado)}</span>
                </span>
              </li></ul>
              ${tasks.length > 1 ? `<button class="upcoming-more-count" type="button" title="Mostrar ${tasks.length - 1} tareas más" aria-label="Mostrar ${tasks.length - 1} tareas más" aria-expanded="false">+${tasks.length - 1}</button>` : ''}`
          : '<p class="upcoming-empty">Sin tareas</p>';

        return `
          <article class="upcoming-day${offset === 0 ? ' today' : ''}" data-date="${key}" role="button" tabindex="0" aria-label="Crear tarea para el ${date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}">
            <div class="upcoming-day-header">
              <div>
                <h4>${weekday}</h4>
                <time datetime="${key}">${dateLabel}</time>
              </div>
              <span class="upcoming-day-count" aria-label="${tasks.length} tareas">${tasks.length}</span>
            </div>
            ${taskList}
          </article>
        `;
      }).join('');

      const tasksById = new Map(allTasks.map(task => [String(task.id), task]));
      container.querySelectorAll('.upcoming-day').forEach(day => {
        const createTaskForDay = () => openModalForDate(day.dataset.date);
        day.addEventListener('click', createTaskForDay);
        day.addEventListener('keydown', event => {
          if (event.target !== day || (event.key !== 'Enter' && event.key !== ' ')) return;
          event.preventDefault();
          createTaskForDay();
        });
        enableCalendarDrop(day);
        day.querySelectorAll('.upcoming-task').forEach(element => {
          const task = tasksById.get(element.dataset.taskId);
          if (task) enableCalendarTaskInteractions(element, task);
        });
        const moreButton = day.querySelector('.upcoming-more-count');
        if (moreButton) {
          enableMoreTasksPopover(moreButton, tasksByDay.get(day.dataset.date).slice(1)
            .map(task => ({ task, kind: 'deadline' })));
        }
      });
    }

    function renderTareas() {
      const grid = document.getElementById('task-grid');
      let tasks = window.planner?.filter(allTasks) ?? allTasks;
      if (activeFilter === 'VENCIDA') tasks = tasks.filter(t => t.vencida);
      else if (activeFilter !== 'ALL') tasks = tasks.filter(t => t.estado === activeFilter);

      if (tasks.length === 0) {
        const msg = activeFilter === 'ALL' && !allTasks.length
          ? 'Aún no tienes tareas. ¡Crea una con el botón ＋!'
          : 'No hay tareas para este filtro.';
        renderedTaskSignatures.clear();
        grid.innerHTML = `<div class="empty-state">${icon('clipboard', 'empty-icon')}<p>${msg}</p></div>`;
        return;
      }

      const emptyState = grid.querySelector('.empty-state');
      if (emptyState) emptyState.remove();
      const currentCards = new Map(
        Array.from(grid.querySelectorAll('.task-card'), card => [card.id, card])
      );

      tasks.forEach((task, index) => {
        const cardId = `card-${task.id}`;
        let card = currentCards.get(cardId);
        const signature = JSON.stringify(task);

        if (!card || renderedTaskSignatures.get(cardId) !== signature) {
          const template = document.createElement('template');
          template.innerHTML = taskCardHTML(task).trim();
          const updatedCard = template.content.firstElementChild;
          if (!updatedCard) throw new Error('No se pudo crear la tarjeta de tarea');
          if (card) card.replaceWith(updatedCard);
          card = updatedCard;
          renderedTaskSignatures.set(cardId, signature);
        }

        currentCards.delete(cardId);
        if (grid.children[index] !== card) {
          grid.insertBefore(card, grid.children[index] || null);
        }
      });

      currentCards.forEach((card, cardId) => {
        card.remove();
        renderedTaskSignatures.delete(cardId);
      });
    }

    function taskCardHTML(t) {
      const prioClass = t.prioridad.toLowerCase();
      const prioBadge = { ALTA: 'badge-alta', MEDIA: 'badge-media', BAJA: 'badge-baja' }[t.prioridad] || 'badge-media';
      const titleClass = t.estado === 'COMPLETADA' ? 'completada-title' : '';
      const cardClass = t.vencida ? 'vencida-card' : '';

      let metaInfo = `<span>${icon('calendar-date')} Creada: ${t.fechaCreacion}</span>`;
      const frecuenciaLabel = { DIARIA: 'cada día', SEMANAL: 'cada semana', MENSUAL: 'cada mes' };
      if (t.recurrenciaFrecuencia && t.recurrenciaActiva !== false) {
        metaInfo += `<span>${icon('repeat')} Se repite ${frecuenciaLabel[t.recurrenciaFrecuencia] || 'periódicamente'}</span>`;
      }
      if (t.fechaLimite) {
        if (t.vencida) {
          metaInfo += `<span class="vencida-tag">${icon('alert')} Vencida · ${formatDeadline(t.fechaLimite)}</span>`;
        } else if (t.estado !== 'COMPLETADA') {
          const dias = getDaysUntilDeadline(t.fechaLimite);
          const tag = dias === 0 ? '¡Vence hoy!'
            : dias === 1 ? 'Vence mañana'
              : `${dias} días restantes`;
          metaInfo += `<span>${icon('calendar-date')} Límite: ${formatDeadline(t.fechaLimite)} · ${tag}</span>`;
        } else {
          metaInfo += `<span class="ok-tag">${icon('check')} Completada · Límite: ${formatDeadline(t.fechaLimite)}</span>`;
        }
      }
      if (t.inicioProgramado && t.finProgramado) {
        metaInfo += `<span>${icon('calendar')} Planificada: ${formatDeadline(t.inicioProgramado)}–${formatDeadlineTime(t.finProgramado)}</span>`;
      }

      const stateLabel = { PENDIENTE: 'Pendiente', EN_PROGRESO: 'En progreso', COMPLETADA: 'Completada' };

      // Subtareas HTML
      let subtareasHtml = '';
      let subtareasResumen = '';
      if (t.subtareas && t.subtareas.length > 0) {
        const total = t.subtareas.length;
        const hechas = t.subtareas.filter(s => s.completada).length;
        const pct = Math.round((hechas / total) * 100);
        subtareasResumen = `${hechas}/${total} pasos`;
        
        let sList = t.subtareas.map((st, i) => `
          <label style="display:flex; align-items:center; gap:.5rem; font-size:.82rem; cursor:pointer;" onclick="event.stopPropagation()">
            <input type="checkbox" ${st.id == null ? 'disabled title="Sincroniza primero la tarea"' : ''} ${st.completada ? 'checked' : ''} onchange="toggleSubtarea(${t.id}, ${st.id}, this.checked)" style="accent-color:var(--primary); width:14px; height:14px;">
            <span style="${st.completada ? 'text-decoration:line-through;color:var(--muted);' : ''} flex:1; min-width:0; line-height:1.3; overflow-wrap:anywhere;">${escHtml(st.titulo)}</span>
          </label>
        `).join('');

        subtareasHtml = `
          <div style="margin-top:.6rem; padding-top:.6rem; border-top:1px dashed var(--border);">
            <div style="font-size:.72rem; color:var(--muted); margin-bottom:.4rem; display:flex; justify-content:space-between; font-weight:600;">
              <span>Sub-tareas</span>
              <span style="${hechas === total ? 'color:var(--success)' : ''}">${hechas}/${total} (${pct}%)</span>
            </div>
            <div style="width:100%; height:4px; background:var(--surface2); border-radius:99px; overflow:hidden; margin-bottom:.8rem;">
              <div style="height:100%; width:${pct}%; background:${hechas===total ? 'var(--success)' : 'var(--primary)'}; transition:width .4s ease, background-color .4s;"></div>
            </div>
            <div style="display:flex; flex-direction:column; gap:.4rem;">
              ${sList}
            </div>
          </div>
        `;
      }

      const detallesContenido = [
        t.descripcion ? `<div class="task-desc">${escHtml(t.descripcion)}</div>` : '',
        subtareasHtml
      ].filter(Boolean).join('');
      const detallesTitulo = subtareasHtml ? 'Detalles' : 'Descripción';
      const detallesHtml = detallesContenido ? `
        <details class="task-details" data-task-id="${t.id}" ${window.matchMedia('(max-width: 768px)').matches ? (expandedTaskDetails.has(Number(t.id)) ? 'open' : '') : 'open'}>
          <summary class="task-details-summary" onclick="this.parentElement.dataset.userToggled='true'">
            <span>${detallesTitulo}</span>
            ${subtareasResumen ? `<span class="task-details-count">${subtareasResumen}</span>` : ''}
            ${icon('chevron-down', 'task-details-chevron')}
          </summary>
          <div class="task-details-content">${detallesContenido}</div>
        </details>
      ` : '';
      const recurrenceAction = t.recurrenciaActiva && t.recurrenciaPuedeDetener
        ? `<button class="btn-delete" onclick="detenerRepeticion(${t.id})" title="Detener repetición" aria-label="Detener repetición">${icon('repeat')}</button>`
        : '';
      const editAction = t.editable === false ? ''
        : `<button class="btn-delete btn-edit" onclick="editarTarea(${t.id})" title="Editar tarea" aria-label="Editar tarea">${icon('edit')}</button>`;

      return `
  <div class="task-card ${prioClass} ${cardClass}" id="card-${t.id}">
    <div class="task-header">
      <input type="checkbox" class="task-checkbox" onchange="toggleTaskSelection(${t.id}, this)" ${selectedTaskIds.has(t.id) ? 'checked' : ''}>
      <div class="task-title ${titleClass}">${escHtml(t.titulo)}</div>
      <span class="badge ${prioBadge}">${t.prioridad}</span>
    </div>
    ${window.planner?.button(t) || ''}
    ${detallesHtml}
    <div class="task-meta">${metaInfo}</div>
    <div class="task-footer">
      <select aria-label="Estado de la tarea" class="state-select ${t.estado}" id="sel-${t.id}"
        onchange="cambiarEstado(${t.id}, this.value, this)">
        <option value="PENDIENTE"   ${t.estado === 'PENDIENTE' ? 'selected' : ''}>${stateLabel.PENDIENTE}</option>
        <option value="EN_PROGRESO" ${t.estado === 'EN_PROGRESO' ? 'selected' : ''}>${stateLabel.EN_PROGRESO}</option>
        <option value="COMPLETADA"  ${t.estado === 'COMPLETADA' ? 'selected' : ''}>${stateLabel.COMPLETADA}</option>
      </select>
      ${editAction}
      <button class="btn-delete" onclick="compartirTarea(${t.id})" title="Compartir tarea" aria-label="Compartir tarea" style="border-color: var(--primary); color: var(--primary);">${icon('share')}</button>
      ${recurrenceAction}
      <button class="btn-delete" onclick="eliminarTarea(${t.id})" title="Eliminar tarea" aria-label="Eliminar tarea">${icon('trash')}</button>
    </div>
  </div>`;
    }

