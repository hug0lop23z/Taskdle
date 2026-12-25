    // ── Modal ─────────────────────────────────────────────────────
    function openModal() {
      const overlay = document.getElementById('modal-overlay');
      editingTaskId = null;
      document.getElementById('modal-title').textContent = 'Nueva tarea';
      document.getElementById('modal-subtitle').textContent = 'Anota el siguiente paso, sin complicarlo.';
      document.getElementById('btn-crear').innerHTML = `${icon('check')} Crear tarea`;
      document.querySelector('#modal-overlay .modal-mark use').setAttribute('href', '#icon-check');
      document.getElementById('m-tipo').disabled = false;
      document.getElementById('m-recurrencia').disabled = false;
      document.getElementById('repeticion-row').style.display =
        document.getElementById('m-tipo').value === 'FECHA' ? '' : 'none';
      document.querySelectorAll('#modal-overlay .task-extra-item')[1].hidden = false;
      overlay.classList.add('open');
      document.body.classList.add('task-modal-open');
      overlay.querySelector('.modal').style.transform = '';
      document.getElementById('m-titulo').focus();
      document.getElementById('err-modal').classList.remove('visible');
    }

    function openModalForDate(date, time = '23:59', createPlannedBlock = false) {
      if (createPlannedBlock) {
        const start = new Date(`${date}T${time}`);
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        document.getElementById('m-tipo').value = 'SIMPLE';
        document.getElementById('m-inicio-programado').value = toLocalDateTimeInput(start.toISOString());
        document.getElementById('m-fin-programado').value = toLocalDateTimeInput(end.toISOString());
      } else {
        document.getElementById('m-tipo').value = 'FECHA';
        document.getElementById('m-fecha').value = date;
        document.getElementById('m-hora').value = time;
      }
      toggleFecha();
      openModal();
      document.getElementById('planning-extra-item').open = createPlannedBlock;
    }

    function closeModal() {
      const overlay = document.getElementById('modal-overlay');
      overlay.classList.remove('open');
      document.body.classList.remove('task-modal-open');
      overlay.querySelector('.modal').style.transform = '';
      document.getElementById('m-titulo').value = '';
      document.getElementById('m-desc').value = '';
      document.getElementById('m-compartir').value = '';
      document.getElementById('m-tipo').value = 'SIMPLE';
      document.getElementById('m-prio').value = 'MEDIA';
      document.getElementById('m-recurrencia').value = '';
      document.getElementById('m-fecha').value = '';
      document.getElementById('m-hora').value = '23:59';
      document.getElementById('m-inicio-programado').value = '';
      document.getElementById('m-fin-programado').value = '';
      document.getElementById('m-tipo').disabled = false;
      document.getElementById('m-recurrencia').disabled = false;
      document.getElementById('repeticion-row').style.display = 'none';
      document.querySelectorAll('#modal-overlay .task-extra-item')[1].hidden = false;
      editingTaskId = null;
      document.getElementById('fecha-row').classList.remove('visible');
      document.getElementById('repeticion-row').style.display = 'none';
      document.getElementById('subtareas-list').innerHTML = '';
      document.querySelectorAll('#modal-overlay .task-extra-item').forEach(section => {
        section.open = false;
      });
      document.getElementById('err-modal').classList.remove('visible');
    }

    function editarTarea(id) {
      const task = allTasks.find(item => item.id === id);
      if (!task || task.editable === false) {
        toast('Solo el propietario puede editar esta tarea', 'error');
        return;
      }

      document.getElementById('m-tipo').value = task.tipo;
      document.getElementById('m-prio').value = task.prioridad;
      document.getElementById('m-titulo').value = task.titulo;
      document.getElementById('m-desc').value = task.descripcion || '';
      document.getElementById('m-inicio-programado').value = toLocalDateTimeInput(task.inicioProgramado);
      document.getElementById('m-fin-programado').value = toLocalDateTimeInput(task.finProgramado);
      document.getElementById('subtareas-list').innerHTML = '';
      (task.subtareas || []).forEach(subtarea => addSubtareaInput(subtarea.titulo));
      document.getElementById('m-compartir').value = '';
      toggleFecha();
      if (task.fechaLimite) {
        const deadline = new Date(task.fechaLimite);
        const localDeadline = new Date(deadline.getTime() - deadline.getTimezoneOffset() * 60000);
        document.getElementById('m-fecha').value = localDeadline.toISOString().slice(0, 10);
        document.getElementById('m-hora').value = localDeadline.toISOString().slice(11, 16);
      } else {
        document.getElementById('m-fecha').value = '';
        document.getElementById('m-hora').value = '23:59';
      }

      openModal();
      editingTaskId = id;
      document.getElementById('modal-title').textContent = 'Editar tarea';
      document.getElementById('modal-subtitle').textContent = task.recurrenciaSerieId
        ? 'Los datos se aplicarán a las siguientes pendientes; el bloque horario solo a esta ocurrencia.'
        : 'Corrige los datos y guarda los cambios.';
      document.getElementById('btn-crear').innerHTML = `${icon('check')} Guardar cambios`;
      document.querySelector('#modal-overlay .modal-mark use').setAttribute('href', '#icon-edit');
      document.getElementById('m-recurrencia').value = '';
      document.getElementById('repeticion-row').style.display = 'none';
      document.querySelectorAll('#modal-overlay .task-extra-item')[1].hidden = true;
      document.getElementById('m-tipo').disabled = Boolean(task.recurrenciaSerieId);
      document.querySelectorAll('#modal-overlay .task-extra-item')[0].open = Boolean(task.descripcion);
      document.querySelectorAll('#modal-overlay .task-extra-item')[2].open = Boolean(task.subtareas && task.subtareas.length);
      document.getElementById('planning-extra-item').open = Boolean(task.inicioProgramado || task.finProgramado);
    }

    function startModalSheetDrag(event) {
      if (!window.matchMedia('(max-width: 480px)').matches) return;
      event.preventDefault();

      const modal = document.querySelector('#modal-overlay .modal');
      const startY = event.clientY;
      let offset = 0;
      modal.style.transition = 'none';

      const move = moveEvent => {
        offset = Math.max(0, moveEvent.clientY - startY);
        modal.style.transform = `translateY(${offset}px)`;
      };
      const finish = () => {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', finish);
        document.removeEventListener('pointercancel', finish);
        modal.style.removeProperty('transition');
        if (offset > 110) closeModal();
        else modal.style.removeProperty('transform');
      };

      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', finish);
      document.addEventListener('pointercancel', finish);
    }

    function toggleFecha() {
      const tipo = document.getElementById('m-tipo').value;
      document.getElementById('fecha-row').classList.toggle('visible', tipo === 'FECHA');
      document.getElementById('repeticion-row').style.display = tipo === 'FECHA' ? '' : 'none';
      if (tipo !== 'FECHA') document.getElementById('m-recurrencia').value = '';
    }

    async function doGuardarTarea() {
      const titulo = document.getElementById('m-titulo').value.trim();
      const desc = document.getElementById('m-desc').value.trim();
      const compartir = document.getElementById('m-compartir').value.trim();
      const tipo = document.getElementById('m-tipo').value;
      const prio = document.getElementById('m-prio').value;
      const fecha = document.getElementById('m-fecha').value;
      const hora = document.getElementById('m-hora').value;
      const inicioProgramado = document.getElementById('m-inicio-programado').value;
      const finProgramado = document.getElementById('m-fin-programado').value;
      const frecuenciaRepeticion = tipo === 'FECHA' ? document.getElementById('m-recurrencia').value : '';

      if (!titulo) { showErr('err-modal', 'El título es obligatorio'); return; }
      if (tipo === 'FECHA' && (!fecha || !hora)) { showErr('err-modal', 'Selecciona la fecha y hora límite'); return; }
      if (Boolean(inicioProgramado) !== Boolean(finProgramado)) {
        showErr('err-modal', 'Completa el inicio y el fin del bloque planificado.');
        return;
      }
      if (inicioProgramado && new Date(finProgramado) <= new Date(inicioProgramado)) {
        showErr('err-modal', 'La hora de fin debe ser posterior al inicio.');
        return;
      }

      const btn = document.getElementById('btn-crear');
      btn.disabled = true;
      btn.textContent = 'Guardando…';

      try {
        const subtareasInputs = document.querySelectorAll('.subtarea-input');
        const subtareas = Array.from(subtareasInputs).map(i => i.value.trim()).filter(v => v !== '').join('|');
        
        const body = {
          usuario: currentUser, tipo, titulo, descripcion: desc, prioridad: prio,
          compartirCon: compartir, subtareas,
          inicioProgramado: inicioProgramado ? new Date(inicioProgramado).toISOString() : null,
          finProgramado: finProgramado ? new Date(finProgramado).toISOString() : null
        };
        if (tipo === 'FECHA') {
          body.fechaLimite = new Date(`${fecha}T${hora}`).toISOString();
          if (frecuenciaRepeticion) {
            body.frecuenciaRepeticion = frecuenciaRepeticion;
            body.zonaHoraria = Intl.DateTimeFormat().resolvedOptions().timeZone;
          }
        }

        const isEditing = editingTaskId !== null;
        const taskId = editingTaskId;
        let res;
        if (isEditing && taskId < 0) {
          const queue = JSON.parse(localStorage.getItem('offlineQueue') || '[]');
          const queuedCreate = queue.find(item => item.id === -taskId && item.url === API_BASE + '/api/tareas');
          if (!queuedCreate) throw new Error('No se encontró la tarea sin sincronizar');
          const queuedBody = JSON.parse(queuedCreate.options.body);
          const queuedChanges = { ...body };
          delete queuedChanges.compartirCon;
          Object.assign(queuedBody, queuedChanges);
          if (tipo !== 'FECHA') {
            delete queuedBody.fechaLimite;
            delete queuedBody.frecuenciaRepeticion;
            delete queuedBody.zonaHoraria;
          }
          queuedCreate.options.body = JSON.stringify(queuedBody);
          localStorage.setItem('offlineQueue', JSON.stringify(queue));
          if (navigator.onLine) {
            await syncOfflineTasks();
            res = { ok: true, json: async () => ({ ok: true }) };
          } else {
            res = { ok: true, json: async () => ({ ok: true, offline: true }) };
          }
        } else {
          res = await apiFetch(
            isEditing
              ? API_BASE + `/api/tareas/${taskId}`
              : API_BASE + '/api/tareas',
            {
              method: isEditing ? 'PUT' : 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body)
            }
          );
        }
        const data = await res.json();
        if (data.ok) {
          closeModal();
          if (isEditing && data.offline) {
            actualizarCacheTarea(taskId, body);
            saveCache();
            renderUpcomingDays();
            renderTareas();
            toast('Cambios guardados para sincronizar', 'success');
          } else if (!isEditing && data.offline) {
             const subtArr = subtareas ? subtareas.split('|').map(s => ({titulo:s, completada:false})) : [];
             allTasks.unshift({
                id: data.tempId, titulo, descripcion: desc, tipo, prioridad: prio, estado: 'PENDIENTE',
                fechaCreacion: new Date().toLocaleDateString('es-ES', {day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}), 
                fechaLimite: body.fechaLimite || null,
                inicioProgramado: body.inicioProgramado,
                finProgramado: body.finProgramado,
                recurrenciaFrecuencia: frecuenciaRepeticion || null,
                recurrenciaActiva: Boolean(frecuenciaRepeticion),
                recurrenciaPuedeDetener: Boolean(frecuenciaRepeticion),
                subtareas: subtArr
             });
             saveCache();
             renderUpcomingDays();
             renderTareas();
          } else {
             await loadTareas();
          }
          if (!isEditing) {
             toast(frecuenciaRepeticion
               ? (data.offline ? 'Tarea recurrente guardada para sincronizar' : `Serie creada: ${data.ocurrencias} tareas programadas`)
               : 'Tarea creada ✓', 'success');
          } else if (!data.offline) {
             toast('Cambios guardados', 'success');
          }
        } else {
          showErr('err-modal', data.mensaje || (isEditing ? 'No se pudieron guardar los cambios' : 'Error al crear'));
        }
      } catch (e) {
        showErr('err-modal', e.message || 'Error de conexión');
      }
      btn.disabled = false;
      btn.innerHTML = editingTaskId === null
        ? `${icon('check')} Crear tarea`
        : `${icon('check')} Guardar cambios`;
    }

    function actualizarCacheTarea(id, cambios) {
      const task = allTasks.find(item => item.id === id);
      if (!task) return;
      const originalDeadline = task.fechaLimite ? new Date(task.fechaLimite) : null;
      const newDeadline = cambios.fechaLimite ? new Date(cambios.fechaLimite) : null;
      const localTimestamp = date => Date.UTC(
        date.getFullYear(), date.getMonth(), date.getDate(),
        date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds()
      );
      const shift = originalDeadline && newDeadline
        ? localTimestamp(newDeadline) - localTimestamp(originalDeadline)
        : 0;
      const shiftLocalDate = date => {
        const shifted = new Date(localTimestamp(date) + shift);
        return new Date(
          shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(),
          shifted.getUTCHours(), shifted.getUTCMinutes(), shifted.getUTCSeconds(),
          shifted.getUTCMilliseconds()
        );
      };
      const serieId = task.recurrenciaSerieId;
      const updates = allTasks.filter(item => item.id === id || (
        serieId && item.recurrenciaSerieId === serieId
        && item.recurrenciaIndice >= task.recurrenciaIndice
        && item.estado !== 'COMPLETADA'
      ));

      updates.forEach(item => {
        const dueDate = item.id === id
          ? newDeadline
          : item.fechaLimite && shift ? shiftLocalDate(new Date(item.fechaLimite)) : null;
        item.titulo = cambios.titulo;
        item.descripcion = cambios.descripcion;
        item.prioridad = cambios.prioridad;
        item.tipo = cambios.tipo;
        item.fechaLimite = dueDate ? dueDate.toISOString() : null;
        if (item.id === id) {
          item.inicioProgramado = cambios.inicioProgramado || null;
          item.finProgramado = cambios.finProgramado || null;
        }
        const titles = cambios.subtareas ? cambios.subtareas.split('|').filter(Boolean) : [];
        const previous = item.subtareas || [];
        const used = new Set();
        item.subtareas = titles.map(title => {
          const matchIndex = previous.findIndex((subtask, index) => !used.has(index) && subtask.titulo === title);
          if (matchIndex >= 0) used.add(matchIndex);
          return { titulo: title, completada: matchIndex >= 0 && previous[matchIndex].completada };
        });
      });
    }

