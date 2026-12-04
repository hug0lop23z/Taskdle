    // ── Ruleta ───────────────────────────────────────────────────
    function tirarRuleta() {
      const tasks = allTasks.filter(t => t.estado !== 'COMPLETADA');
      const resultDiv = document.getElementById('ruleta-result');
      const btn = document.getElementById('btn-spin');
      
      if (tasks.length === 0) {
        resultDiv.innerHTML = `<div class="empty-state" style="padding:2rem 0">${icon('check', 'empty-icon')}<p>¡No tienes tareas pendientes! Tómate un descanso.</p></div>`;
        return;
      }

      btn.disabled = true;
      let spins = 0;
      const maxSpins = 15 + Math.floor(Math.random() * 10);
      
      const doSpin = () => {
        const randomTask = tasks[Math.floor(Math.random() * tasks.length)];
        resultDiv.innerHTML = taskCardHTML(randomTask);
        spins++;
        
        if (spins < maxSpins) {
           const delay = 50 + (spins * spins * 0.5); 
           setTimeout(doSpin, delay);
        } else {
           btn.disabled = false;
        }
      };
      doSpin();
    }

    // ── Utility ───────────────────────────────────────────────────
    function showErr(id, msg) {
      const el = document.getElementById(id);
      el.textContent = msg;
      el.classList.add('visible');
    }

    function setBtnLoading(btnId, labelId, loading, resetText) {
      const btn = document.getElementById(btnId);
      const label = document.getElementById(labelId);
      btn.disabled = loading;
      label.innerHTML = loading ? '<span class="spinner"></span>' : resetText;
    }

    function escHtml(s) {
      return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function toast(msg, type = 'success') {
      const c = document.getElementById('toast-container');
      const t = document.createElement('div');
      t.className = `toast ${type}`;
      t.textContent = msg;
      c.appendChild(t);
      setTimeout(() => t.remove(), 3000);
    }

    // ── Exportación ────────────────────────────────────────────────
    function exportarCSV() {
      if (allTasks.length === 0) {
        toast('No hay tareas para exportar', 'error');
        return;
      }
      
      let csvContent = `data:text/csv;charset=utf-8,\n`;
      csvContent += "ID;Titulo;Tipo;Prioridad;Estado;Creacion;Limite;Subtareas\n";

      allTasks.forEach(t => {
        const title = t.titulo.replace(/;/g, ',');
        const subt = t.subtareas ? `${t.subtareas.filter(s => s.completada).length}/${t.subtareas.length}` : '0/0';
        const limit = t.fechaLimite ? formatDeadline(t.fechaLimite) : '';
        
        let row = `${t.id};"${title}";${t.tipo};${t.prioridad};${t.estado};${t.fechaCreacion};${limit};${subt}`;
        csvContent += row + "\n";
      });

      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `tareas_${currentUser}_${new Date().getTime()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast('Exportando CSV...', 'success');
    }

    function exportarPDF() {
      if (allTasks.length === 0) {
        toast('No hay tareas para exportar', 'error');
        return;
      }

      toast('Preparando PDF...', 'success');
      const win = window.open('', '_blank');
      let html = `
        <html>
        <head>
          <title>Reporte de Tareas - ${currentUser}</title>
          <style>
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #26332e; line-height: 1.5; padding: 2rem; max-width: 800px; margin: auto; }
            h1 { color: #52796f; border-bottom: 2px solid #e3e9e4; padding-bottom: .5rem; }
            table { width: 100%; border-collapse: collapse; margin-top: 1rem; }
            th, td { border: 1px solid #dfe6e0; padding: .5rem; text-align: left; }
            th { background-color: #f1f4f1; }
            .badge { font-size: .8rem; padding: 2px 6px; border-radius: 4px; background: #f1f4f1; }
            @media print {
              body { padding: 0; }
              button { display: none; }
            }
          </style>
        </head>
        <body>
          <h1>Resumen de Tareas de ${currentUser}</h1>
          <p>Generado el: ${new Date().toLocaleString()}</p>
          <button onclick="window.print()" style="padding: 10px 20px; background: #52796f; color: white; border: none; border-radius: 5px; cursor: pointer; margin-bottom: 20px;">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/></svg>
            Imprimir / Guardar como PDF
          </button>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Título</th>
                <th>Estado</th>
                <th>Prioridad</th>
                <th>Creada</th>
                <th>Límite</th>
              </tr>
            </thead>
            <tbody>
      `;
      
      allTasks.forEach(t => {
        const st = t.subtareas && t.subtareas.length > 0 ? `<br><small>${t.subtareas.filter(s=>s.completada).length}/${t.subtareas.length} pasos completados</small>` : '';
        html += `
          <tr>
            <td>${t.id}</td>
            <td><strong>${escHtml(t.titulo)}</strong>${st}</td>
            <td>${t.estado}</td>
            <td>${t.prioridad}</td>
            <td>${t.fechaCreacion.split(' ')[0]}</td>
            <td>${t.fechaLimite ? formatDeadline(t.fechaLimite) : '-'}</td>
          </tr>
        `;
      });

      html += `
            </tbody>
          </table>
          <script>
            window.onload = () => { setTimeout(() => window.print(), 500); }
          <\/script>
        </body>
        </html>
      `;
      win.document.write(html);
      win.document.close();
    }

    // ── Keyboard shortcuts ────────────────────────────────────────
    document.getElementById('modal-overlay').addEventListener('click', event => {
      if (event.target === event.currentTarget) closeModal();
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && document.getElementById('user-menu').classList.contains('open')) {
        toggleUserMenu(true);
        document.getElementById('user-menu-trigger').focus();
      }
      if (e.key === 'Escape' && document.getElementById('filters-disclosure').open) {
        document.getElementById('filters-disclosure').open = false;
        document.querySelector('.filters-summary').focus();
      }
      if (e.key === 'Escape' && document.getElementById('view-actions').open) {
        closeViewActions();
        document.querySelector('.view-actions-summary').focus();
      }
      if (e.key === 'Escape' && document.getElementById('header-view-menu').open) {
        document.getElementById('header-view-menu').open = false;
        document.getElementById('header-view-summary').focus();
      }
      if (e.key === 'Enter') {
        if (document.getElementById('panel-login').style.display !== 'none'
          && document.getElementById('auth-page').style.display !== 'none') doLogin();
        else if (document.getElementById('panel-registro').style.display !== 'none'
          && document.getElementById('auth-page').style.display !== 'none') doRegistro();
      }
      if (e.key === 'Escape' && document.getElementById('modal-overlay').classList.contains('open')) closeModal();
      if (e.key === 'Escape' && document.getElementById('groups-modal-overlay').classList.contains('open')) closeGroupsModal();
      if (e.key === 'Escape' && document.getElementById('share-modal-overlay').classList.contains('open')) closeShareModal();
    });

    // ── Restaurar sesión automáticamente al recargar la página ───
    const savedUser = localStorage.getItem('taskdle_user');
    if (savedUser) {
      currentUser = savedUser;
      enterDashboard();
    }
