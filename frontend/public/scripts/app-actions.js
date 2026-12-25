    // ── CRUD Actions ──────────────────────────────────────────────
    async function cambiarEstado(id, estado, sel) {
      sel.className = `state-select ${estado}`;
      try {
        const res = await apiFetch(API_BASE + `/api/tareas/${id}/estado`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usuario: currentUser, estado })
        });
        const data = await res.json();
        if (data.ok) {
          const t = allTasks.find(x => x.id === id);
          if (t) { t.estado = estado; window.planner?.track(t); }
          saveCache();
          renderUpcomingDays();
          renderTareas();
          if (data.ocurrenciasCreadas === -1) {
             toast('Tarea completada, pero no se pudo programar la siguiente repetición', 'error');
          } else {
             toast('Estado actualizado ✓', 'success');
          }
          if (data.ocurrenciasCreadas > 0) await loadTareas();
        } else { renderedTaskSignatures.clear(); renderTareas(); toast('No se pudo actualizar','error'); }
      } catch (e) { toast('Error al actualizar', 'error'); }
    }

    async function eliminarTarea(id) {
      if (!confirm('¿Eliminar esta tarea? Las tareas propias irán a la papelera.')) return;
      try {
        const res = await apiFetch(API_BASE + `/api/tareas/${id}?usuario=${encodeURIComponent(currentUser)}`, {
          method: 'DELETE'
        });
        const data = await res.json();
        if (data.ok) {
          allTasks = allTasks.filter(t => t.id !== id);
          saveCache();
          renderUpcomingDays();
          renderTareas();
          if (!data.offline) toast('Tarea eliminada', 'success');
        }
      } catch (e) { toast('Error al eliminar', 'error'); }
    }

    async function detenerRepeticion(id) {
      if (!confirm('¿Detener esta repetición y quitar las próximas tareas programadas?')) return;
      const task = allTasks.find(item => item.id === id);
      if (!task || !task.recurrenciaFrecuencia) return;

      try {
        if (id < 0) {
          await changeQueue(queue => {
          const queuedCreate = queue.find(item => item.id === -id && item.url === API_BASE + '/api/tareas');
          if (!queuedCreate) throw new Error('No se encontró la tarea pendiente de sincronización');
          const queuedBody = JSON.parse(queuedCreate.options.body);
          delete queuedBody.frecuenciaRepeticion;
          delete queuedBody.zonaHoraria;
          queuedCreate.options.body = JSON.stringify(queuedBody);
          });
          task.recurrenciaFrecuencia = null;
          task.recurrenciaActiva = false;
          saveCache();
          renderTareas();
          toast('Repetición cancelada antes de sincronizar', 'success');
          return;
        }

        const res = await apiFetch(API_BASE + `/api/tareas/${id}/repeticion/detener`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usuario: currentUser })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.mensaje || 'No se pudo detener la repetición');

        if (data.offline) {
          const serieId = task.recurrenciaSerieId;
          const indice = task.recurrenciaIndice;
          allTasks = allTasks.filter(item => !(
            item.recurrenciaSerieId === serieId
            && item.recurrenciaIndice > indice
            && item.estado !== 'COMPLETADA'
          ));
          allTasks.filter(item => item.recurrenciaSerieId === serieId).forEach(item => {
            item.recurrenciaFrecuencia = null;
            item.recurrenciaSerieId = null;
            item.recurrenciaIndice = null;
            item.recurrenciaActiva = false;
          });
          saveCache();
          renderTareas();
          toast('Se detendrá al reconectar', 'success');
        } else {
          await loadTareas();
          toast('Repetición detenida', 'success');
        }
      } catch (e) {
        toast(e.message || 'No se pudo detener la repetición', 'error');
      }
    }

    async function compartirTarea(id) {
      taskBeingShared = id;
      document.getElementById('share-user').value = '';
      document.getElementById('share-modal-overlay').classList.add('open');
      await loadGroups();
      document.getElementById('share-modal-overlay').querySelector('input').focus();
    }

    function closeShareModal() {
      document.getElementById('share-modal-overlay').classList.remove('open');
      taskBeingShared = null;
    }

    async function compartirTareaUsuario() {
      const user = document.getElementById('share-user').value.trim();
      if (!taskBeingShared || !user) return;
      try {
        const res = await apiFetch(API_BASE + `/api/tareas/${taskBeingShared}/compartir`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usuario: currentUser, compartirCon: user.trim() })
        });
        const data = await res.json();
        if (data.ok) {
          toast(`Tarea compartida con ${user}`, 'success');
          closeShareModal();
        } else {
          toast(data.mensaje || 'Error al compartir. Verifica el usuario.', 'error');
        }
      } catch (e) {
        toast('Error de conexión', 'error');
      }
    }

    async function compartirTareaGrupo() {
      if (!taskBeingShared) return;
      const select = document.getElementById('share-group');
      const groupId = Number(select.value);
      if (!groupId) {
        toast('Selecciona un grupo', 'error');
        return;
      }
      try {
        const res = await apiFetch(API_BASE + `/api/grupos/${groupId}/tareas/${taskBeingShared}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usuario: currentUser })
        });
        const data = await res.json();
        if (data.ok) {
          toast('Tarea compartida con el grupo', 'success');
          closeShareModal();
        } else {
          toast(data.mensaje || 'No se pudo compartir con el grupo', 'error');
        }
      } catch (e) {
        toast('Error de conexión', 'error');
      }
    }

    function openGroupsModal() {
      document.getElementById('groups-modal-overlay').classList.add('open');
      document.getElementById('group-name').value = '';
      loadGroups();
      document.getElementById('group-name').focus();
    }

    function closeGroupsModal() {
      document.getElementById('groups-modal-overlay').classList.remove('open');
    }

    async function loadGroups() {
      if (!currentUser) return;
      try {
        const res = await apiFetch(API_BASE + `/api/grupos?usuario=${encodeURIComponent(currentUser)}`);
        const data = await res.json();
        if (!Array.isArray(data)) return;
        groups = data;
        renderGroups();
        const select = document.getElementById('share-group');
        const ownedGroups = groups.filter(group => group.propietario === currentUser);
        select.innerHTML = ownedGroups.length
          ? ownedGroups.map(group => `<option value="${group.id}">${escHtml(group.nombre)} (${group.miembros.length})</option>`).join('')
          : '<option value="">No tienes grupos propios</option>';
        document.getElementById('share-group-btn').disabled = ownedGroups.length === 0;
      } catch (e) {
        groups = [];
        renderGroups();
      }
    }

    function renderGroups() {
      const container = document.getElementById('groups-list');
      if (!groups.length) {
        container.innerHTML = '<div class="empty-state" style="padding:1.2rem"><p>Aún no tienes grupos.</p></div>';
        return;
      }
      container.innerHTML = groups.map(group => {
        const owner = group.propietario === currentUser;
        const memberRows = group.miembros.map(miembro => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:.5rem;padding:.35rem 0">
            <span>${escHtml(miembro)}</span>
            ${owner ? `<button class="btn-close" type="button" onclick="quitarMiembroGrupo(${group.id}, '${escHtml(miembro).replace(/'/g, '&#39;')}')" aria-label="Quitar a ${escHtml(miembro)}">${icon('close')}</button>` : ''}
          </div>`).join('');
        return `
          <section style="border:1px solid var(--border);border-radius:12px;padding:.8rem;background:var(--surface2)">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:.5rem">
              <div>
                <strong style="display:block">${escHtml(group.nombre)}</strong>
                <span style="color:var(--muted);font-size:.75rem">${owner ? 'Propietario' : `Compartido por ${escHtml(group.propietario)}`}</span>
              </div>
              ${owner ? `<button class="btn-close" type="button" onclick="eliminarGrupo(${group.id})" aria-label="Eliminar grupo">${icon('trash')}</button>` : ''}
            </div>
            ${owner ? `
              <div class="form-row" style="grid-template-columns:minmax(0,1fr) auto;margin-top:.7rem">
                <input type="text" id="member-${group.id}" placeholder="Usuario amigo" style="width:100%">
                <button class="btn-primary-modal" type="button" onclick="agregarMiembroGrupo(${group.id})" style="padding:.72rem">Añadir</button>
              </div>` : ''}
            <div style="margin-top:.55rem;border-top:1px solid var(--border);font-size:.82rem">${memberRows || '<p style="color:var(--muted);padding:.45rem 0">Sin miembros</p>'}</div>
          </section>`;
      }).join('');
    }

    async function crearGrupo() {
      const nombre = document.getElementById('group-name').value.trim();
      if (!nombre) {
        toast('Escribe el nombre del grupo', 'error');
        return;
      }
      const res = await apiFetch(API_BASE + '/api/grupos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: currentUser, nombre })
      });
      const data = await res.json();
      if (data.ok) {
        document.getElementById('group-name').value = '';
        await loadGroups();
        toast('Grupo creado', 'success');
      } else {
        toast(data.mensaje || 'No se pudo crear el grupo', 'error');
      }
    }

    async function agregarMiembroGrupo(grupoId) {
      const input = document.getElementById(`member-${grupoId}`);
      const miembro = input.value.trim();
      if (!miembro) return;
      const res = await apiFetch(API_BASE + `/api/grupos/${grupoId}/miembros`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: currentUser, miembro })
      });
      const data = await res.json();
      if (data.ok) {
        await loadGroups();
        toast('Amigo añadido al grupo', 'success');
      } else {
        toast(data.mensaje || 'No se pudo añadir al amigo', 'error');
      }
    }

    async function quitarMiembroGrupo(grupoId, miembro) {
      const res = await apiFetch(API_BASE + `/api/grupos/${grupoId}/miembros`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: currentUser, miembro })
      });
      const data = await res.json();
      if (data.ok) {
        await loadGroups();
        toast('Miembro retirado del grupo', 'success');
      } else {
        toast(data.mensaje || 'No se pudo retirar al miembro', 'error');
      }
    }

    async function eliminarGrupo(grupoId) {
      if (!confirm('¿Eliminar este grupo? Las tareas compartidas no se eliminarán.')) return;
      const res = await apiFetch(API_BASE + `/api/grupos/${grupoId}?usuario=${encodeURIComponent(currentUser)}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (data.ok) {
        await loadGroups();
        toast('Grupo eliminado', 'success');
      } else {
        toast('No se pudo eliminar el grupo', 'error');
      }
    }

    function toggleTaskSelection(id, checkbox) {
       if (checkbox.checked) selectedTaskIds.add(id);
       else selectedTaskIds.delete(id);
       updateBulkBar();
    }

    function addSubtareaInput(value = '') {
      const list = document.getElementById('subtareas-list');
      const div = document.createElement('div');
      div.className = 'subtask-row';
      div.innerHTML = `
        <input type="text" class="subtarea-input" placeholder="Ej: Comprar harina">
        <button type="button" class="btn-delete" onclick="this.parentElement.remove()" aria-label="Eliminar paso">${icon('close')}</button>
      `;
      div.querySelector('input').value = value;
      list.appendChild(div);
      div.querySelector('input').focus();
    }

    async function toggleSubtarea(id, subtareaId, completada) {
      try {
        const res = await apiFetch(API_BASE + `/api/tareas/${id}/subtarea`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usuario: currentUser, subtareaId, completada })
        });
        const data = await res.json();
        if (data.ok) {
           const task=allTasks.find(t=>t.id===id);
           if (task && data.nuevoEstado) window.planner?.track({...task,estado:data.nuevoEstado});
           if (task && data.offline) {
             const step=task.subtareas.find(st=>st.id===subtareaId);
             if (step) step.completada=completada;
             saveCache();
           }
           if (data.ocurrenciasCreadas === -1) {
               toast('Paso completado, pero no se pudo programar la siguiente repetición', 'error');
           } else if (data.nuevoEstado === 'COMPLETADA') {
               toast('Tarea auto-completada', 'success');
           }
           loadTareas();
        } else {
           toast('Error al actualizar paso', 'error');
        }
      } catch (e) { toast('Error de conexión', 'error'); }
    }

    function updateBulkBar() {
       const bar = document.getElementById('bulk-action-bar');
       const count = document.getElementById('bulk-count');
       if (selectedTaskIds.size > 0) {
           bar.style.display = 'flex';
           count.textContent = selectedTaskIds.size;
       } else {
           bar.style.display = 'none';
       }
    }

    async function borrarSeleccionadas() {
       if (!confirm(`¿Estás seguro de que deseas borrar ${selectedTaskIds.size} tareas?`)) return;
       
       const btn = document.querySelector('.btn-bulk-delete');
       btn.disabled = true;
       btn.textContent = 'Borrando...';
       
       try {
           let failed = 0, queued = 0;
        const ids = Array.from(selectedTaskIds);
           for (const id of ids) {
               const res = await apiFetch(API_BASE + `/api/tareas/${id}?usuario=${encodeURIComponent(currentUser)}`, { method: 'DELETE' });
            const result = res.ok ? await res.json() : null;
            if (!result?.ok) { failed++; continue; }
            if (result.offline) queued++;
               allTasks = allTasks.filter(t => t.id !== id);
           }
           saveCache();
           exitSelectMode();
           renderUpcomingDays();
           renderTareas();
           if (failed) toast(failed + ' tareas no se pudieron eliminar', 'error');
        else if (queued) toast(queued + ' eliminaciones pendientes de sincronizar','warning');
        else toast('Tareas eliminadas', 'success');
       } catch(e) {
           toast('Error al borrar. Algunas tareas podrían no haberse eliminado.', 'error');
           loadTareas();
       }
       btn.disabled = false;
       btn.innerHTML = `${icon('trash')} Borrar (<span id="bulk-count">${selectedTaskIds.size}</span>)`;
    }

    function toggleSelectMode() {
      isSelectMode = !isSelectMode;
      const btn = document.getElementById('btn-toggle-select');
      const btnAll = document.getElementById('btn-select-all');
      const grid = document.getElementById('task-grid');
      
      if (isSelectMode) {
          btn.classList.add('active');
          btn.textContent = 'Cancelar';
          btnAll.style.display = 'inline-block';
          grid.classList.add('select-mode');
      } else {
          exitSelectMode();
      }
    }

    function exitSelectMode() {
        isSelectMode = false;
        const btn = document.getElementById('btn-toggle-select');
        const btnAll = document.getElementById('btn-select-all');
        const grid = document.getElementById('task-grid');
        if(btn) {
           btn.classList.remove('active');
           btn.innerHTML = `${icon('select')} Seleccionar`;
        }
        if(btnAll) btnAll.style.display = 'none';
        if(grid) grid.classList.remove('select-mode');
        selectedTaskIds.clear();
        updateBulkBar();
        document.querySelectorAll('#task-grid .task-checkbox').forEach(cb => cb.checked = false);
    }
    
    function seleccionarTodas() {
        const checkboxes = document.querySelectorAll('#task-grid .task-checkbox');
        checkboxes.forEach(cb => {
            cb.checked = true;
            const card = cb.closest('.task-card');
            const id = Number(card.id.slice(5));
            selectedTaskIds.add(id);
        });
        updateBulkBar();
    }

