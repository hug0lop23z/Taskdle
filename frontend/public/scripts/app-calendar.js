    // ── Calendar ──────────────────────────────────────────────────
    const MONTHS_ES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

    function toLocalDateTimeInput(value) {
      if (!value) return '';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return '';
      return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }

    function calendarEntryStart(entry) {
      return parseDeadline(entry.kind === 'planned'
        ? entry.task.inicioProgramado
        : entry.task.fechaLimite);
    }

    let calendarModeChosen = false;
    function setCalendarMode(mode, chosen = true) {
      calendarModeChosen = chosen;
      calendarMode = mode;
      document.querySelectorAll('.cal-view-btn').forEach(button => {
        const selected = button.dataset.calendarMode === mode;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', selected);
      });
      renderCalendar();
    }

    function navigateCalendar(direction) {
      if (calendarMode === 'month') {
        const year = calendarDate.getFullYear();
        const month = calendarDate.getMonth() + direction;
        const day = calendarDate.getDate();
        calendarDate = new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
      } else {
        const days = calendarMode === 'week' ? 7 : 1;
        calendarDate.setDate(calendarDate.getDate() + direction * days);
      }
      renderCalendar();
    }

    function startOfCalendarWeek(date) {
      const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      return start;
    }

    function parseDeadline(value) {
      if (!value) return null;
      const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
      if (dateOnly) {
        return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 23, 59);
      }
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date;
    }

    function deadlineDateKey(value) {
      const date = parseDeadline(value);
      return date ? isoDate(date.getFullYear(), date.getMonth(), date.getDate()) : null;
    }

    function getDaysUntilDeadline(value) {
      const deadline = parseDeadline(value);
      if (!deadline) return 0;
      const now = new Date();
      const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
      const deadlineUtc = Date.UTC(deadline.getFullYear(), deadline.getMonth(), deadline.getDate());
      return Math.round((deadlineUtc - todayUtc) / 86400000);
    }

    function formatDeadline(value) {
      const date = parseDeadline(value);
      return date ? date.toLocaleString('es-ES', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }) : value;
    }

    function formatDeadlineTime(value) {
      const date = parseDeadline(value);
      return date ? date.toLocaleTimeString('es-ES', {
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }) : '';
    }

    function renderCalendar() {
      document.getElementById('jump-date').value = deadlineDateKey(calendarDate);
      document.getElementById('jump-hour').hidden = calendarMode !== 'day';
      const calYear = calendarDate.getFullYear();
      const calMonth = calendarDate.getMonth();
      const grid = document.getElementById('cal-grid');
      const weekdays = document.getElementById('cal-weekdays');
      const savedScroll = grid.scrollTop;
      if (calendarMode !== 'day') delete grid.dataset.date;
      grid.innerHTML = '';
      grid.className = `cal-grid cal-grid-${calendarMode}`;
      weekdays.hidden = calendarMode !== 'month';

      // Show planned blocks and keep distinct due dates visible as deadline markers.
      const taskMap = {};
      const addCalendarEntry = (dateValue, task, kind) => {
        const dateKey = deadlineDateKey(dateValue);
        if (!dateKey) return;
        taskMap[dateKey] = taskMap[dateKey] || [];
        taskMap[dateKey].push({ task, kind });
      };
      allTasks.forEach(t => {
        if (t.inicioProgramado && t.finProgramado) {
          addCalendarEntry(t.inicioProgramado, t, 'planned');
          if (t.fechaLimite && deadlineDateKey(t.fechaLimite) !== deadlineDateKey(t.inicioProgramado)) {
            addCalendarEntry(t.fechaLimite, t, 'deadline');
          }
        } else if (t.fechaLimite) {
          addCalendarEntry(t.fechaLimite, t, 'deadline');
        }
      });
      Object.values(taskMap).forEach(entries => {
        entries.sort((a, b) => calendarEntryStart(a) - calendarEntryStart(b));
      });

      const today = new Date();
      const todayStr = isoDate(today.getFullYear(), today.getMonth(), today.getDate());

      if (calendarMode === 'week') {
        const weekStart = startOfCalendarWeek(calendarDate);
        const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
        const formatDate = date => date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
        document.getElementById('cal-title').textContent = `${formatDate(weekStart)} – ${formatDate(weekEnd)}`;
        for (let i = 0; i < 7; i++) {
          const date = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i);
          appendCalendarDay(grid, date, taskMap, todayStr, false, true);
        }
        return;
      }

      if (calendarMode === 'day') {
        document.getElementById('cal-title').textContent = calendarDate.toLocaleDateString('es-ES', {
          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        });
        appendCalendarDayTimeline(grid, calendarDate, taskMap);
        if (grid.dataset.date !== deadlineDateKey(calendarDate)) {
          grid.dataset.date = deadlineDateKey(calendarDate);
          const first = taskMap[grid.dataset.date]?.[0];
          const hour = grid.dataset.date === todayStr ? today.getHours() : first ? calendarEntryStart(first).getHours() : 8;
          scrollDayTo(hour);
        } else grid.scrollTop = savedScroll;
        return;
      }

      document.getElementById('cal-title').textContent = `${MONTHS_ES[calMonth]} ${calYear}`;

      // First day of the month (week starts on Monday)
      const firstDay = new Date(calYear, calMonth, 1);
      let startDow = firstDay.getDay(); // 0=Sun
      startDow = (startDow === 0) ? 6 : startDow - 1; // shift: Mon=0 … Sun=6

      const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
      const daysInPrev = new Date(calYear, calMonth, 0).getDate();
      const totalCells = Math.ceil((startDow + daysInMonth) / 7) * 7;

      for (let i = 0; i < totalCells; i++) {
        let day, month, year, otherMonth = false;
        if (i < startDow) {
          // Previous month fill
          day = daysInPrev - startDow + 1 + i;
          month = calMonth - 1; year = calYear;
          if (month < 0) { month = 11; year--; }
          otherMonth = true;
        } else if (i >= startDow + daysInMonth) {
          // Next month fill
          day = i - startDow - daysInMonth + 1;
          month = calMonth + 1; year = calYear;
          if (month > 11) { month = 0; year++; }
          otherMonth = true;
        } else {
          day = i - startDow + 1;
          month = calMonth; year = calYear;
        }

        appendCalendarDay(grid, new Date(year, month, day), taskMap, todayStr, otherMonth);
      }
    }

    function appendCalendarDay(grid, date, taskMap, todayStr, otherMonth, showWeekday = false) {
      const dateStr = isoDate(date.getFullYear(), date.getMonth(), date.getDate());
      const entries = taskMap[dateStr] || [];
      const cell = document.createElement('div');
      cell.className = 'cal-cell'
        + (otherMonth ? ' other-month' : '')
        + (dateStr === todayStr ? ' today' : '')
        + (entries.length ? ' has-tasks' : '');
      cell.dataset.date = dateStr;
      cell.setAttribute('role', 'button');
      cell.tabIndex = 0;
      const dateLabel = date.toLocaleDateString('es-ES', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
      });
      const mobileMonth = calendarMode === 'month' && matchMedia('(max-width: 768px)').matches;
      cell.setAttribute('aria-label', mobileMonth
        ? `Abrir ${dateLabel}, ${entries.length} eventos`
        : `Crear tarea para el ${dateLabel}`);
      const selectDate = () => {
        if (!mobileMonth) return openModalForDate(dateStr);
        calendarDate = new Date(date);
        setCalendarMode('day');
      };
      cell.addEventListener('click', selectDate);
      cell.addEventListener('keydown', event => {
        if (event.target === cell && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          selectDate();
        }
      });
      enableCalendarDrop(cell);

      const numEl = document.createElement('div');
      numEl.className = 'cal-day-num';
      numEl.textContent = showWeekday
        ? date.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })
        : date.getDate();
      cell.appendChild(numEl);

      if (mobileMonth) {
        if (entries.length) {
          const count = document.createElement('span');
          count.className = 'day-count';
          count.textContent = entries.length;
          cell.appendChild(count);
        }
        grid.appendChild(cell);
        return;
      }
      const compactMonth = calendarMode === 'month';
      const compactWeek = calendarMode === 'week';
      const visibleEntryLimit = compactMonth
        ? 1
        : compactWeek
          ? (window.matchMedia('(max-width: 768px)').matches ? 1 : 2)
          : entries.length;
      const visibleEntries = entries.slice(0, visibleEntryLimit);
      visibleEntries.forEach(entry => {
        cell.appendChild(createCalendarPill(entry));
      });

      if (entries.length > visibleEntryLimit) {
        const more = document.createElement('button');
        more.className = 'cal-more-count';
        more.type = 'button';
        more.textContent = `+${entries.length - visibleEntryLimit}`;
        more.title = `Mostrar ${entries.length - visibleEntryLimit} tareas más`;
        more.setAttribute('aria-label', `Mostrar ${entries.length - visibleEntryLimit} tareas más`);
        more.setAttribute('aria-expanded', 'false');
        enableMoreTasksPopover(more, entries.slice(visibleEntryLimit));
        cell.appendChild(more);
      }

      grid.appendChild(cell);
    }

    function appendCalendarDayTimeline(grid, date, taskMap) {
      const dateKey = isoDate(date.getFullYear(), date.getMonth(), date.getDate());
      const timeline = document.createElement('div');
      timeline.className = 'cal-day-timeline';
      timeline.dataset.date = dateKey;
      const entries = taskMap[dateKey] || [];
      const plannedBlocks = entries
        .filter(entry => entry.kind === 'planned')
        .map(entry => {
          const start = calendarEntryStart(entry);
          const end = parseDeadline(entry.task.finProgramado);
          if (!start || !end) return null;
          const startMinute = start.getHours() * 60 + start.getMinutes();
          const endMinute = deadlineDateKey(end) === dateKey
            ? end.getHours() * 60 + end.getMinutes()
            : 24 * 60;
          return endMinute > startMinute ? { entry, startMinute, endMinute } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);
      const deadlineEntries = entries
        .filter(entry => entry.kind === 'deadline')
        .sort((a, b) => calendarEntryStart(a) - calendarEntryStart(b));

      for (let hour = 0; hour < 24; hour++) {
        const hourText = `${String(hour).padStart(2, '0')}:00`;
        const row = document.createElement('div');
        row.className = 'cal-hour-row';
        row.dataset.date = dateKey;
        row.dataset.hour = String(hour);
        row.setAttribute('role', 'button');
        row.tabIndex = 0;
        row.setAttribute('aria-label', `Crear tarea el ${date.toLocaleDateString('es-ES')} a las ${hourText}`);
        row.addEventListener('click', () => openModalForDate(dateKey, hourText, true));
        row.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openModalForDate(dateKey, hourText, true);
          }
        });

        const label = document.createElement('div');
        label.className = 'cal-hour-label';
        label.textContent = hourText;
        row.appendChild(label);

        const taskContainer = document.createElement('div');
        taskContainer.className = 'cal-hour-tasks';
        const hourDeadlines = deadlineEntries.filter(entry =>
          calendarEntryStart(entry).getHours() === hour
        );
        if (hourDeadlines.length) {
          row.classList.add('has-deadlines');
          const firstDeadlineTime = calendarEntryStart(hourDeadlines[0]);
          const markerPosition = `min(max(calc(${firstDeadlineTime.getMinutes() / 60 * 100}% - .75rem), 2px), calc(100% - 1.75rem))`;
          const hasMore = hourDeadlines.length > 1;
          const pill = createCalendarPill(hourDeadlines[0]);
          pill.classList.add('cal-deadline-overlay');
          pill.style.top = markerPosition;
          pill.style.left = 'auto';
          pill.style.right = hasMore ? '2.1rem' : '.35rem';
          pill.style.width = hasMore
            ? 'calc(min(72%, 24rem) - 2rem)'
            : 'min(72%, 24rem)';
          taskContainer.appendChild(pill);

          if (hasMore) {
            const more = document.createElement('button');
            more.className = 'cal-more-count cal-hour-more-count';
            more.type = 'button';
            more.textContent = `+${hourDeadlines.length - 1}`;
            more.title = `Mostrar ${hourDeadlines.length - 1} tareas más`;
            more.setAttribute('aria-label', `Mostrar ${hourDeadlines.length - 1} tareas más`);
            more.setAttribute('aria-expanded', 'false');
            more.style.top = markerPosition;
            enableMoreTasksPopover(more, hourDeadlines.slice(1));
            taskContainer.appendChild(more);
          }
        }
        row.appendChild(taskContainer);
        timeline.appendChild(row);
      }

      const eventLayer = document.createElement('div');
      eventLayer.className = 'cal-day-events';
      const clusters = [];
      plannedBlocks.forEach(block => {
        let cluster = clusters[clusters.length - 1];
        if (!cluster || block.startMinute >= cluster.endMinute) {
          cluster = { blocks: [], endMinute: block.endMinute };
          clusters.push(cluster);
        }
        cluster.blocks.push(block);
        cluster.endMinute = Math.max(cluster.endMinute, block.endMinute);
      });

      clusters.forEach(cluster => {
        const laneEnds = [];
        cluster.blocks.forEach(block => {
          let lane = laneEnds.findIndex(endMinute => endMinute <= block.startMinute);
          if (lane === -1) lane = laneEnds.length;
          laneEnds[lane] = block.endMinute;
          block.lane = lane;
        });
        const laneCount = laneEnds.length;
        cluster.blocks.forEach(block => {
          block.laneSpan = 1;
          while (block.lane + block.laneSpan < laneCount) {
            const nextLane = block.lane + block.laneSpan;
            const laneIsOccupied = cluster.blocks.some(other =>
              other.lane === nextLane
              && other.startMinute < block.endMinute
              && other.endMinute > block.startMinute
            );
            if (laneIsOccupied) break;
            block.laneSpan++;
          }
        });
        cluster.blocks.forEach(block => {
          const pill = createCalendarPill(block.entry);
          pill.classList.add('cal-timeline-event');
          if (block.endMinute - block.startMinute < 45) {
            pill.classList.add('cal-timeline-event-compact');
          }
          pill.style.top = `${block.startMinute / (24 * 60) * 100}%`;
          pill.style.height = `${(block.endMinute - block.startMinute) / (24 * 60) * 100}%`;
          pill.style.left = `calc(${block.lane / laneCount * 100}% + 3px)`;
          pill.style.width = `calc(${block.laneSpan * 100 / laneCount}% - 6px)`;
          eventLayer.appendChild(pill);
        });
      });
      timeline.appendChild(eventLayer);
      enableCalendarDrop(timeline);
      grid.appendChild(timeline);
    }

    function calendarDropHour(target, clientY) {
      if (!target.classList.contains('cal-day-timeline')) return target.dataset.hour;
      const firstRow = target.querySelector('.cal-hour-row');
      if (!firstRow) return undefined;
      const hourHeight = firstRow.getBoundingClientRect().height;
      if (!hourHeight) return undefined;
      const timelineTop = target.getBoundingClientRect().top + target.clientTop;
      return String(Math.min(23, Math.max(0, Math.floor((clientY - timelineTop) / hourHeight))));
    }

    function enableCalendarDrop(target) {
      const clearDragHighlight = () => {
        target.classList.remove('drag-over');
        target.querySelectorAll('.cal-hour-row.drag-over').forEach(row => row.classList.remove('drag-over'));
      };
      const getDropTarget = clientY => {
        if (!target.classList.contains('cal-day-timeline')) return target;
        const hour = calendarDropHour(target, clientY);
        return target.querySelector(`.cal-hour-row:nth-child(${Number(hour) + 1})`) || target;
      };
      target.addEventListener('dragover', event => {
        if (draggedTaskId === null) return;
        event.preventDefault();
        clearDragHighlight();
        getDropTarget(event.clientY).classList.add('drag-over');
      });
      target.addEventListener('dragleave', event => {
        if (!target.contains(event.relatedTarget)) clearDragHighlight();
      });
      target.addEventListener('drop', event => {
        event.preventDefault();
        clearDragHighlight();
        const taskId = Number(event.dataTransfer.getData('text/plain')) || draggedTaskId;
        const dropTarget = getDropTarget(event.clientY);
        moveTaskDeadline(
          taskId,
          target.dataset.date,
          dropTarget.dataset.hour,
          !target.classList.contains('upcoming-day') && draggedTaskMoveKind === 'planned'
        );
      });
    }

    function enableTouchCalendarDrag(pill, task, moveKind) {
      pill.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'touch') return;

        const startX = event.clientX;
        const startY = event.clientY;
        const dayScroller = pill.closest('.upcoming-days');
        let isDragging = false;
        let dropTarget = null;
        let lastPointer = null;
        let autoScrollFrame = null;
        const timer = setTimeout(() => {
          isDragging = true;
          draggedTaskId = task.id;
          draggedTaskMoveKind = moveKind;
          pill.classList.add('dragging');
          if (dayScroller) dayScroller.classList.add('task-dragging');
        }, 450);

        const clearDropTarget = () => {
          if (dropTarget) dropTarget.classList.remove('drag-over');
          dropTarget = null;
        };
        const stopAutoScroll = () => {
          if (autoScrollFrame !== null) cancelAnimationFrame(autoScrollFrame);
          autoScrollFrame = null;
        };
        const updateDropTarget = () => {
          const target = lastPointer
            ? document.elementFromPoint(lastPointer.x, lastPointer.y)
              ?.closest('.cal-cell, .cal-hour-row, .cal-day-timeline, .upcoming-day')
            : null;
          if (target === dropTarget) return;
          clearDropTarget();
          dropTarget = target;
          if (dropTarget) dropTarget.classList.add('drag-over');
        };
        const autoScroll = () => {
          autoScrollFrame = null;
          if (!isDragging || !dayScroller || !lastPointer) return;
          const bounds = dayScroller.getBoundingClientRect();
          const edge = 40;
          const maxScroll = dayScroller.scrollWidth - dayScroller.clientWidth;
          const direction = lastPointer.x <= bounds.left + edge && dayScroller.scrollLeft > 0
            ? -1
            : lastPointer.x >= bounds.right - edge && dayScroller.scrollLeft < maxScroll
              ? 1
              : 0;
          if (!direction) return;
          dayScroller.scrollLeft += direction * 12;
          updateDropTarget();
          autoScrollFrame = requestAnimationFrame(autoScroll);
        };
        const finish = upEvent => {
          clearTimeout(timer);
          stopAutoScroll();
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', finish);
          document.removeEventListener('pointercancel', cancel);
          if (isDragging) {
            const target = document.elementFromPoint(upEvent.clientX, upEvent.clientY)
                ?.closest('.cal-cell, .cal-hour-row, .cal-day-timeline, .upcoming-day');
            clearDropTarget();
            pill.classList.remove('dragging');
            if (dayScroller) dayScroller.classList.remove('task-dragging');
            draggedTaskId = null;
            draggedTaskMoveKind = null;
            if (target) {
              moveTaskDeadline(
                task.id,
                target.dataset.date,
                calendarDropHour(target, upEvent.clientY),
                !target.classList.contains('upcoming-day') && moveKind === 'planned'
              );
            }
            upEvent.preventDefault();
          }
        };
        const cancel = () => {
          clearTimeout(timer);
          stopAutoScroll();
          clearDropTarget();
          pill.classList.remove('dragging');
          if (dayScroller) dayScroller.classList.remove('task-dragging');
          draggedTaskId = null;
          draggedTaskMoveKind = null;
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', finish);
          document.removeEventListener('pointercancel', cancel);
        };
        const move = moveEvent => {
          if (!isDragging) {
            if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 10) clearTimeout(timer);
            return;
          }
          moveEvent.preventDefault();
          lastPointer = { x: moveEvent.clientX, y: moveEvent.clientY };
          updateDropTarget();
          if (dayScroller) {
            const bounds = dayScroller.getBoundingClientRect();
            const maxScroll = dayScroller.scrollWidth - dayScroller.clientWidth;
            const atScrollableEdge = (
              lastPointer.x <= bounds.left + 40 && dayScroller.scrollLeft > 0
            ) || (
              lastPointer.x >= bounds.right - 40 && dayScroller.scrollLeft < maxScroll
            );
            if (atScrollableEdge && autoScrollFrame === null) {
              autoScrollFrame = requestAnimationFrame(autoScroll);
            } else if (!atScrollableEdge) {
              stopAutoScroll();
            }
          }
        };

        document.addEventListener('pointermove', move, { passive: false });
        document.addEventListener('pointerup', finish);
        document.addEventListener('pointercancel', cancel);
      });
    }

    async function moveTaskDeadline(taskId, dateKey, hour, movePlannedBlock = true) {
      if (!dateKey) return;
      const task = allTasks.find(item => item.id === taskId);
      if (!task) return;
      const hasPlannedBlock = movePlannedBlock && task.inicioProgramado && task.finProgramado;
      const currentValue = hasPlannedBlock ? task.inicioProgramado : task.fechaLimite;
      if (!currentValue) return;
      const currentDate = parseDeadline(currentValue);
      if (!currentDate) return;
      const previousDeadline = task.fechaLimite;
      const previousStart = task.inicioProgramado;
      const previousEnd = task.finProgramado;
      const duration = hasPlannedBlock
        ? new Date(task.finProgramado).getTime() - currentDate.getTime()
        : 0;

      const [year, month, day] = dateKey.split('-').map(Number);
      const targetDate = new Date(
        year,
        month - 1,
        day,
        hour === undefined ? currentDate.getHours() : Number(hour),
        hour === undefined ? currentDate.getMinutes() : 0,
        hour === undefined ? currentDate.getSeconds() : 0,
        hour === undefined ? currentDate.getMilliseconds() : 0
      );
      if (targetDate.getTime() === currentDate.getTime()) return;

      dismissPopover();
      taskMutationVersion++;
      pendingDeadlineWrites++;
      if (hasPlannedBlock) {
        task.inicioProgramado = targetDate.toISOString();
        task.finProgramado = new Date(targetDate.getTime() + duration).toISOString();
      } else {
        task.fechaLimite = targetDate.toISOString();
      }
      saveCache();
      renderTaskSnapshot();

      try {
        if (taskId < 0) {
          await changeQueue(queue => {
          const queuedCreate = queue.find(item => item.id === -taskId && item.url === API_BASE + '/api/tareas');
          if (!queuedCreate) throw new Error('No se pudo encontrar la tarea pendiente de sincronización');
          const queuedBody = JSON.parse(queuedCreate.options.body);
          if (hasPlannedBlock) {
            queuedBody.inicioProgramado = task.inicioProgramado;
            queuedBody.finProgramado = task.finProgramado;
          } else {
            queuedBody.fechaLimite = task.fechaLimite;
          }
          queuedCreate.options.body = JSON.stringify(queuedBody);
          });
          toast(hasPlannedBlock
            ? 'Bloque actualizado; se sincronizará al reconectar'
            : 'Fecha límite actualizada; se sincronizará al reconectar', 'success');
          return;
        }

        const res = await apiFetch(API_BASE + `/api/tareas/${taskId}/${hasPlannedBlock ? 'planificacion' : 'fecha'}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(hasPlannedBlock
            ? { usuario: currentUser, inicioProgramado: task.inicioProgramado, finProgramado: task.finProgramado }
            : { usuario: currentUser, fechaLimite: task.fechaLimite })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.mensaje || 'No se pudo actualizar la planificación');
        toast(data.offline ? 'Cambio guardado; se sincronizará al reconectar'
          : hasPlannedBlock ? 'Bloque horario actualizado' : 'Fecha límite actualizada', 'success');
      } catch (e) {
        task.fechaLimite = previousDeadline;
        task.inicioProgramado = previousStart;
        task.finProgramado = previousEnd;
        saveCache();
        renderTaskSnapshot();
        toast(e.message || 'No se pudo actualizar la planificación', 'error');
      } finally {
        pendingDeadlineWrites--;
      }
    }

    function enableCalendarTaskInteractions(element, task, showDetails = true, moveKind = 'deadline') {
      element.draggable = true;
      element.setAttribute('aria-label', moveKind === 'planned'
        ? `${task.titulo}. Arrastra para cambiar el bloque horario.`
        : `${task.titulo}. Arrastra para cambiar la fecha límite.`);
      element.addEventListener('dragstart', event => {
        draggedTaskId = task.id;
        draggedTaskMoveKind = moveKind;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(task.id));
        element.classList.add('dragging');
      });
      element.addEventListener('dragend', () => {
        draggedTaskId = null;
        draggedTaskMoveKind = null;
        element.classList.remove('dragging');
        document.querySelectorAll('.drag-over').forEach(target => target.classList.remove('drag-over'));
        if (popoverAnchor?.matches('.upcoming-more-count, .cal-more-count')) {
          schedulePopoverDismiss();
        }
      });
      enableTouchCalendarDrag(element, task, moveKind);
      element.addEventListener('click', event => event.stopPropagation());
      if (showDetails) {
        element.addEventListener('mouseenter', event => showPopover(event, task));
        element.addEventListener('mouseleave', dismissPopover);
      }
    }

    function createCalendarPill(entry) {
      const task = entry.task;
      const moveKind = entry.kind;
      const pill = document.createElement('div');
      const prio = task.prioridad.toLowerCase();
      const done = task.estado === 'COMPLETADA';
      pill.className = `cal-pill ${prio}${done ? ' completada' : ''}`;
      pill.title = task.titulo;
      enableCalendarTaskInteractions(pill, task, true, moveKind);

      const title = document.createElement('span');
      title.className = 'cal-pill-title';
      title.textContent = task.titulo;
      pill.appendChild(title);

      const time = moveKind === 'planned'
        ? `${formatDeadlineTime(task.inicioProgramado)}–${formatDeadlineTime(task.finProgramado)}`
        : formatDeadlineTime(task.fechaLimite);
      if (time) {
        const timeLabel = document.createElement('span');
        timeLabel.className = 'cal-pill-time';
        timeLabel.textContent = time;
        pill.appendChild(timeLabel);
      }

      return pill;
    }

    function isoDate(y, m, d) {
      return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }

    function enableMoreTasksPopover(button, tasks) {
      const supportsHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
      button.addEventListener('mouseenter', event => {
        if (supportsHover) {
          cancelPopoverDismiss();
          showMoreTasksPopover(tasks, button);
        }
      });
      button.addEventListener('mouseleave', () => {
        if (supportsHover && popoverAnchor === button) schedulePopoverDismiss();
      });
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (supportsHover && event.detail !== 0) return;
        if (popoverAnchor === button) dismissPopover();
        else showMoreTasksPopover(tasks, button);
      });
    }

    function showMoreTasksPopover(tasks, anchor) {
      dismissPopover();
      const pop = document.createElement('div');
      pop.className = 'cal-popover cal-more-popover';
      pop.addEventListener('mouseenter', cancelPopoverDismiss);
      pop.addEventListener('mouseleave', schedulePopoverDismiss);
      const heading = document.createElement('strong');
      heading.textContent = `${tasks.length} tareas más`;
      pop.appendChild(heading);

      const stateLabels = { PENDIENTE: 'Pendiente', EN_PROGRESO: 'En progreso', COMPLETADA: 'Completada' };
      const priorityLabels = { ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' };
      const list = document.createElement('ul');
      list.className = 'cal-more-list';
      tasks.forEach(task => {
        const item = document.createElement('li');
        const calendarEntry = task.task ? task : { task, kind: task.inicioProgramado ? 'planned' : 'deadline' };
        const entryTask = calendarEntry.task;
        item.className = `cal-more-item ${String(entryTask.prioridad || '').toLowerCase()}`;
        item.dataset.taskId = String(entryTask.id);
        const title = document.createElement('span');
        title.className = 'cal-more-task-title';
        title.textContent = entryTask.titulo;
        const meta = document.createElement('span');
        meta.className = 'cal-more-task-meta';
        meta.textContent = [
          calendarEntry.kind === 'planned'
            ? `${formatDeadlineTime(entryTask.inicioProgramado)}–${formatDeadlineTime(entryTask.finProgramado)}`
            : formatDeadlineTime(entryTask.fechaLimite),
          stateLabels[entryTask.estado] || entryTask.estado,
          priorityLabels[entryTask.prioridad] || entryTask.prioridad
        ].filter(Boolean).join(' · ');
        item.append(title, meta);
        enableCalendarTaskInteractions(item, entryTask, false, calendarEntry.kind);
        list.appendChild(item);
      });
      pop.appendChild(list);
      document.body.appendChild(pop);
      popoverEl = pop;
      popoverAnchor = anchor;
      anchor.setAttribute('aria-expanded', 'true');
      positionPopover(pop, anchor);
    }

    function showPopover(e, t) {
      dismissPopover();
      const pop = document.createElement('div');
      pop.className = 'cal-popover';
      const stateLabel = { PENDIENTE: 'Pendiente', EN_PROGRESO: 'En progreso', COMPLETADA: 'Completada' };
      const prioLabel = { ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' };
      const deadlineInfo = t.fechaLimite
        ? `<span>${icon('calendar-date')} Límite: ${formatDeadline(t.fechaLimite)}</span>`
        : '';
      const plannedInfo = t.inicioProgramado && t.finProgramado
        ? `<span>${icon('calendar')} Planificada: ${formatDeadline(t.inicioProgramado)}–${formatDeadlineTime(t.finProgramado)}</span>`
        : '';
      pop.innerHTML = `
    <strong>${escHtml(t.titulo)}</strong>
    <span>${prioLabel[t.prioridad] || t.prioridad}</span>
    <span>${stateLabel[t.estado] || t.estado}</span>
    ${deadlineInfo}
    ${plannedInfo}
    ${t.descripcion ? `<span style="margin-top:.3rem;color:var(--text);font-size:.75rem">${escHtml(t.descripcion)}</span>` : ''}
  `;
      document.body.appendChild(pop);
      popoverEl = pop;
  popoverAnchor = e.currentTarget || e.target;
  positionPopover(pop, popoverAnchor);
    }

    function positionPopover(pop, anchor) {
  const rect = anchor.getBoundingClientRect();
      const margin = 12;
      const maxLeft = Math.max(margin, window.innerWidth - pop.offsetWidth - margin);
      const maxTop = Math.max(margin, window.innerHeight - pop.offsetHeight - margin);
      let left = rect.right + 8;
      let top = rect.top;
      if (left + pop.offsetWidth > window.innerWidth - margin) left = rect.left - pop.offsetWidth - 8;
      left = Math.min(Math.max(left, margin), maxLeft);
      top = Math.min(Math.max(top, margin), maxTop);
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
    }

    function schedulePopoverDismiss() {
      cancelPopoverDismiss();
      popoverDismissTimer = setTimeout(() => {
        popoverDismissTimer = null;
        if (draggedTaskId === null) dismissPopover();
      }, 180);
    }

    function cancelPopoverDismiss() {
      if (popoverDismissTimer !== null) clearTimeout(popoverDismissTimer);
      popoverDismissTimer = null;
    }

    function dismissPopover() {
      cancelPopoverDismiss();
      if (popoverEl) { popoverEl.remove(); popoverEl = null; }
      if (popoverAnchor?.matches('.upcoming-more-count, .cal-more-count')) {
        popoverAnchor.setAttribute('aria-expanded', 'false');
      }
      popoverAnchor = null;
    }


    function scrollDayTo(hour) {
      if (!window.matchMedia('(max-width: 768px)').matches) return;
      const grid = document.getElementById('cal-grid');
      const row = grid.querySelector('.cal-hour-row');
      if (row) grid.scrollTop = Math.max(0,hour-1) * row.getBoundingClientRect().height;
    }
