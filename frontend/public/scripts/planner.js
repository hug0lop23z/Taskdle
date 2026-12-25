import {priority,duration,score,propose} from './planning.mjs';

const $ = id=>document.getElementById(id);
const dialog=$('workspace');
const html=escHtml;
const day = d=>isoDate(d.getFullYear(),d.getMonth(),d.getDate());
const today=()=>day(new Date());
const key=()=> 'planner:'+ownerKey();
const read=()=>JSON.parse(localStorage.getItem(key()) || '{"meta":{},"templates":[],"done":{},"focus":{},"goals":{}}');
function save(fn) {
  const data=read();
  fn(data);
  localStorage.setItem(key(),JSON.stringify(data));
  renderedTaskSignatures.clear();
  renderTareas();
}
function tasks() {
  const {meta}=read();
  const open=new Set(allTasks.filter(t=>t.estado!=='COMPLETADA').map(t=>t.id));
  return allTasks.map(t=>({...t,...meta[t.id],blocked:open.has(meta[t.id]?.depends)}));
}
const item=id=>tasks().find(t=>t.id===id);
const states={PENDIENTE:'Pendiente',EN_PROGRESO:'En progreso',COMPLETADA:'Completada'};
const option=(id,label,selected)=>`<option value="${id}" ${selected?'selected':''}>${html(label)}</option>`;
const link=t=>`<button data-task="${t.id}">${html(t.titulo)}</button>`;
const action=(id,label)=>`<button data-panel="${id}">${label}</button>`;
function panel(title,body) {
  dialog.innerHTML=`<header><h2 id="panel-title">${html(title)}</h2><button aria-label="Cerrar" data-close>✕</button></header>${body}`;
  if (!dialog.open) dialog.showModal();
  document.body.classList.add('workspace-open');
  dialog.scrollTop=0;
}
function filter(list) {
  const query=$('find-task').value.trim().toLowerCase();
  const sort=$('sort-task').value;
  const {meta}=read();
  const result=list.filter(t=>[t.titulo,t.descripcion,meta[t.id]?.tag,...(t.subtareas||[]).map(s=>s.titulo)]
    .join(' ').toLowerCase().includes(query));
  const order={
    title:(a,b)=>a.titulo.localeCompare(b.titulo,'es'),
    deadline:(a,b)=>(Date.parse(a.fechaLimite)||Infinity)-(Date.parse(b.fechaLimite)||Infinity),
    priority:(a,b)=>priority[b.prioridad]-priority[a.prioridad],
    custom:(a,b)=>(meta[a.id]?.rank??9999)-(meta[b.id]?.rank??9999)
  };
  return order[sort]?result.sort(order[sort]):result;
}
function button(t) {
  if(t.id<0) return '<small>Pendiente de sincronización</small>';
  const m=read().meta[t.id] || {};
  const color=/^#[\da-f]{6}$/i.test(m.color)?m.color:'var(--border)';
  return `<button class="organize" style="--tag:${color}" data-task="${t.id}">${html(m.tag || 'Organizar')} · ${duration(m)} min${m.depends?' · Dependencia':''}</button>`;
}
function spin() {
  const pending=tasks().filter(t=>t.estado!=='COMPLETADA');
  if($('spin-mode').value==='random') return pending;
  const time=+$('spin-time').value;
  const energy=+$('spin-energy').value;
  const eligible=pending.filter(t=>!t.blocked && duration(t)<=time);
  const sorted=eligible.sort((a,b)=>score(b,time,energy)-score(a,time,energy));
  return sorted.slice(0,3).flatMap((t,i)=>Array(3-i).fill(t));
}
async function activity(path,method='GET',body) {
  const r=await fetch(API_BASE+'/api/actividad/'+path,{method,headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok) throw Error(r.status===401?'Vuelve a iniciar sesión para acceder a la actividad.':'No se pudo acceder a la actividad.');
  return r.json();
}
function details(id) {
  const t=item(id);
  if(!t) return toast('Tarea no disponible','warning');
  panel(t.titulo,`<p>${html(t.descripcion)} · ${states[t.estado]}</p>
    ${t.blocked?`<p>Falta completar ${html(item(t.depends)?.titulo)}.</p>`:''}
    <form id="settings"><div class="p-row">
    <label>Etiqueta <input name="tag" maxlength="35" value="${html(t.tag)}"></label>
    <label>Color <input name="color" type="color" value="${html(t.color || '#52796f')}"></label>
    <label>Minutos <input name="minutes" type="number" min="1" max="1440" required value="${duration(t)}"></label>
    <label>Energía <select name="energy">${['Baja','Media','Alta'].map((l,i)=>option(i+1,l,(t.energy||2)===i+1)).join('')}</select></label>
    <label>Posición <input name="rank" type="number" min="1" max="9999" value="${t.rank||''}"></label>
    <label>Depende de <select name="depends">${option(0,'Ninguna')+allTasks.filter(x=>x.id>0 && x.id!==id).map(x=>option(x.id,x.titulo,t.depends===x.id)).join('')}</select></label>
    </div><button class="accent">Guardar preferencias</button></form>
    <small>Preferencias personales en este dispositivo. Las dependencias se aplican al planificador y a la ruleta inteligente.</small>
    <div class="p-row"><button id="template">Guardar plantilla</button><button id="complete">Completar</button>
    ${t.editable!==false?'<button id="reschedule">Editar fechas</button>':''}
    <button id="later">Avisar en 10 min</button>
    ${calendarLink(t)}</div>
    <h3>Actividad compartida</h3>
    <form id="comment" class="p-row"><input name="message" aria-label="Comentario" placeholder="Escribe un comentario" maxlength="2000" required><button>Comentar</button></form>
    <label>Adjuntar archivo (máx. 250 KB)<input type="file" id="attachment"></label>
    <div id="events">Cargando…</div>`);
  $('settings').onsubmit=e=>{
    e.preventDefault();
    const m=Object.fromEntries(new FormData(e.target));
    for(const k of ['energy','depends','minutes','rank']) m[k]=+m[k]||null;
    const seen=new Set([id]);
    const {meta}=read();
    for(let n=m.depends;n;n=meta[n]?.depends) {
      if(seen.has(n)) return toast('Esta dependencia forma un ciclo','error');
      seen.add(n);
    }
    save(d=>d.meta[id]=m);
    dialog.close();
  };
  $('template').onclick=()=>{
    save(d=>d.templates.push({titulo:t.titulo,descripcion:t.descripcion,prioridad:t.prioridad,steps:t.subtareas?.map(s=>s.titulo)||[]}));
    panels.templates();
  };
  $('complete').onclick=async()=>{dialog.close();await cambiarEstado(id,'COMPLETADA',{});};
  if($('reschedule')) $('reschedule').onclick=()=>{dialog.close();editarTarea(id);};
  $('later').onclick=()=>{save(d=>d.reminder={id,when:Date.now()+600000});$('later').textContent='Aviso programado · mantén la app abierta';};
  const box=$('events');
  async function events() {
    try {
      const rows=await activity(id);
      box.replaceChildren();
      for(const row of rows) {
        const node=document.createElement('div');
        node.className='entry';
        node.textContent=row.autor+' · '+new Date(row.creado).toLocaleString('es')+' · ';
        if(row.tipo==='adjunto') {
          const [name,data]=row.contenido.split('\n');
          const a=document.createElement('a');
          a.download=name;
          a.href='data:application/octet-stream;base64,'+data;
          a.textContent='Descargar '+name;
          node.append(a);
        } else node.append(row.contenido);
        box.append(node);
      }
      if(!rows.length) box.textContent='Sin actividad todavía';
    } catch(e) { box.textContent=e.message; }
  }
  async function post(tipo,contenido) {
    try { await activity(id,'POST',{tipo,contenido}); await events(); return true; }
    catch(e) { box.textContent=e.message; return false; }
  }
  $('comment').onsubmit=async e=>{
    e.preventDefault();
    if(await post('comentario',e.target.message.value)) e.target.reset();
  };
  $('attachment').onchange=async e=>{
    const f=e.target.files[0];
    if(!f || f.size>256000 || !f.size) { box.textContent='Selecciona un archivo de 1 byte a 250 KB.'; return; }
    const reader=new FileReader();
    reader.onload=()=>post('adjunto',f.name+'\n'+reader.result.split(',')[1]);
    reader.readAsDataURL(f);
  };
  events();
}
function calendarLink(t) {
  const start=Date.parse(t.inicioProgramado || t.fechaLimite);
  if(!start) return '';
  const end=Date.parse(t.finProgramado)||start+duration(t)*60000;
  const stamp=ms=>new Date(ms).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
  const query=new URLSearchParams({action:'TEMPLATE',text:t.titulo,dates:stamp(start)+'/'+stamp(end)});
  return `<a rel="noopener noreferrer" target="_blank" href="https://calendar.google.com/calendar/render?${query}">Añadir a Google Calendar</a>`;
}

const panels={
  more() {
    panel('Herramientas',`<p class="mobile-only">En la lista, desliza una tarjeta a la derecha para completarla o a la izquierda para eliminarla con confirmación.</p><div class="p-row">${action('timer','Pomodoro')+action('stats','Estadísticas y logros')+action('templates','Plantillas')+action('trash','Papelera')}</div>`);
  },
  templates() {
    panel('Plantillas personales',read().templates.map((t,i)=>`<div class="entry p-row">${html(t.titulo)}<button data-use="${i}">Usar</button><button data-remove="${i}">Quitar</button></div>`).join('') || '<p>Abre Organizar en una tarea y pulsa Guardar plantilla.</p>');
  },
  async trash() {
    panel('Papelera','<p id="trash">Cargando…</p>');
    const box=$('trash');
    try {
      const rows=await activity('papelera');
      box.innerHTML=Object.entries(rows).map(([id,title])=>`<span class="p-row">${html(title)} <button data-restore="${+id}">Restaurar</button></span>`).join('') || 'No hay tareas propias en la papelera.';
    } catch(e) { box.textContent=e.message; }
  },
  today() {
    const goals=read().goals[today()] || [];
    const list=tasks().filter(t=>goals.includes(t.id) || t.vencida || [t.inicioProgramado,t.fechaLimite].some(d=>d && day(new Date(d))===today()));
    const done=list.filter(t=>t.estado==='COMPLETADA').length;
    const mins=list.reduce((n,t)=>n+(t.estado==='COMPLETADA'?0:duration(t)),0);
    panel('Mi día',`<p>${done} de ${list.length} completadas · ${mins} min pendientes</p>
      <progress max="${list.length||1}" value="${done}"></progress>
      <form id="goal" class="p-row"><select aria-label="Objetivo" name="task">${tasks().filter(t=>t.estado!=='COMPLETADA' && !goals.includes(t.id)).map(t=>option(t.id,t.titulo)).join('')}</select><button>Añadir objetivo (${goals.length}/3)</button></form>
      ${list.map(t=>`<div class="entry p-row">${goals.includes(t.id)?`<button data-unpin="${t.id}">★ Quitar</button>`:''}${link(t)} ${states[t.estado]} ${t.vencida?' · Vencida':''}
      ${t.inicioProgramado?' · '+new Date(t.inicioProgramado).toLocaleTimeString('es',{timeStyle:'short'}):''}</div>`).join('') || '<p>Sin tareas para hoy.</p>'}`);
    $('goal').onsubmit=e=>{
      e.preventDefault();
      if(goals.length>=3 || !e.target.task.value) return;
      save(d=>d.goals[today()]=[...goals,+e.target.task.value]);
      panels.today();
    };
  },
  board() {
    const previousLane = dialog.querySelector('.board')?.scrollLeft || 0;
    panel('Tablero',`<div class="board">${Object.entries(states).map(([state,label])=>`<section tabindex="0" class="lane" data-state="${state}"><h3>${label}</h3>
      ${filter(tasks()).filter(t=>t.estado===state).map(t=>`<div class="entry" draggable="true" data-id="${t.id}">${link(t)}
      <select aria-label="Cambiar estado">${Object.entries(states).map(([k,v])=>option(k,v,k===state)).join('')}</select></div>`).join('')}</section>`).join('')}</div>`);
    const board = dialog.querySelector('.board');
    if (matchMedia('(pointer:coarse)').matches) {
      board.querySelectorAll('[draggable]').forEach(card=>card.draggable=false);
    }
    board.scrollLeft = previousLane;
    const move=async(id,state)=>{
      if(!item(id) || item(id).estado===state) return;
      await cambiarEstado(id,state,{});
      panels.board();
    };
    dialog.querySelectorAll('.lane').forEach(lane=>{
      lane.ondragover=e=>e.preventDefault();
      lane.ondrop=e=>{e.preventDefault();move(+e.dataTransfer.getData('task'),lane.dataset.state);};
      lane.querySelectorAll('.entry').forEach(el=>{
        el.ondragstart=e=>e.dataTransfer.setData('task',el.dataset.id);
        el.querySelector('select').onchange=e=>move(+el.dataset.id,e.target.value);
      });
    });
  },
  plan,stats,timer
};

function plan() {
  const start=Math.ceil(Date.now()/900000)*900000;
  panel('Planificar',`<p>Elige tu disponibilidad. Se respetan los bloques existentes, las dependencias y las fechas límite.</p>
    <form class="p-row" id="availability">
    <label>Desde<input name="from" type="datetime-local" required value="${toLocalDateTimeInput(new Date(start))}"></label>
    <label>Hasta<input name="to" type="datetime-local" required value="${toLocalDateTimeInput(new Date(start+7200000))}"></label>
    <label>Energía<select name="energy"><option value="1">Baja</option><option selected value="2">Media</option><option value="3">Alta</option></select></label>
    <button>Proponer bloques</button></form><section id="proposal"></section>`);
  $('availability').oninput=()=>$('proposal').replaceChildren();
  $('availability').onsubmit=e=>{
    e.preventDefault();
    const f=e.target;
    const blocks=propose(tasks(),Date.parse(f.from.value),Date.parse(f.to.value),+f.energy.value);
    const fmt=n=>new Date(n).toLocaleString('es',{dateStyle:'short',timeStyle:'short'});
    $('proposal').innerHTML=blocks.length?blocks.map(b=>`<p>${fmt(b.start)} – ${fmt(b.end)} · ${html(b.task.titulo)}</p>`).join('')+'<button id="apply-plan">Guardar en calendario</button>':'No caben tareas disponibles en esta franja.';
    if(!blocks.length) return;
    const user=currentUser;
    $('apply-plan').onclick=async ev=>{
      ev.target.disabled=true;
      let saved=0;
      try {
        for(const b of blocks) {
          if(user!==currentUser || !navigator.onLine || (await changeQueue()).length) break;
          const body={usuario:user,inicioProgramado:new Date(b.start).toISOString(),finProgramado:new Date(b.end).toISOString()};
          const r=await apiFetch(API_BASE+'/api/tareas/'+b.task.id+'/planificacion',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
          if(!r.ok || !(await r.json()).ok) break;
          saved++;
        }
      } finally {
        dialog.close();
        toast(saved+' de '+blocks.length+' bloques guardados',saved===blocks.length?'success':'warning');
        await loadTareas();
      }
    };
  };
}
function track(t) {
  save(d=>{
    if(t.estado==='COMPLETADA') d.done[t.id]={day:today(),onTime:!t.fechaLimite?null:Date.now()<=Date.parse(t.fechaLimite)};
    else delete d.done[t.id];
  });
}
function stats() {
  const d=read();
  const records=Object.values(d.done);
  const days=Array.from({length:28},(_,i)=>{
    const date=new Date();
    date.setDate(date.getDate()-27+i);
    return day(date);
  });
  const count=dates=>records.filter(r=>dates.includes(r.day)).length;
  const timed=records.filter(r=>r.onTime!==null);
  const rate=timed.length?Math.round(timed.filter(r=>r.onTime).length*100/timed.length)+'%':'Sin datos';
  const totals=days.map(a=>count([a]));
  const best=days[totals.indexOf(Math.max(...totals))];
  const active=new Set(records.map(r=>r.day));
  const date=new Date();
  let streak=0;
  if(!active.has(today())) date.setDate(date.getDate()-1);
  while(active.has(day(date))) {streak++;date.setDate(date.getDate()-1);}
  panel('Productividad',`<p>Últimos 7 días · ${count(days.slice(-7))} completadas frente a ${count(days.slice(-14,-7))} la semana anterior.</p>
    <p>${Object.values(d.focus).reduce((a,b)=>a+b,0)} min de concentración · En plazo: ${rate}</p>
    <h3>Últimos 28 días</h3><div class="heat">${days.map((a,i)=>`<span class="${totals[i]?'active':''}" title="${a}">${a.slice(-2)} · ${totals[i]}</span>`).join('')}</div>
    <p>Día · tareas completadas. ${Math.max(...totals)?'Mejor día: '+best:''}</p>
    <h3>Racha de ${streak} días</h3><p>${records.length?'★ Primer paso':'Completa una tarea para tu primer logro'} ${records.length>=10?' · ★ Diez tareas':''} ${streak>=3?' · ★ Constancia':''}</p>
    <small>Actividad registrada en este dispositivo desde la actualización.</small>`);
}
function timer() {
  panel('Pomodoro',`<button data-close>Minimizar</button><div class="clock" id="clock">25:00</div><div class="p-row"><button data-min="25">Iniciar 25 min</button><button data-min="5">Descansar 5 min</button><button data-min="0">Cancelar</button></div><p>El contador sigue al cerrar este panel.</p>`);
  tick();
}
function tick() {
  if(!currentUser) return;
  const {clock,reminder}=read();
  if(reminder && reminder.when<=Date.now()) {
    save(d=>delete d.reminder);
    if(item(reminder.id)) {
      toast('Recordatorio · '+item(reminder.id).titulo);
      if(window.Notification?.permission==='granted') navigator.serviceWorker?.ready.then(reg=>reg.showNotification(item(reminder.id).titulo,{data:{taskId:reminder.id}}));
    }
  }
  const seconds=clock?Math.max(0,Math.ceil((clock.end-Date.now())/1000)):1500;
  const value=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  if($('clock')) $('clock').textContent=value;
  $('mini-clock').hidden=!clock || !seconds;
  if(clock) $('mini-clock').textContent=(clock.minutes===25?'Foco':'Pausa')+' · '+value;
  if(clock && !seconds) {
    save(d=>{
      if(clock.minutes===25) d.focus[today()]=(d.focus[today()]||0)+25;
      delete d.clock;
    });
    toast(clock.minutes===25?'Sesión completada':'Fin del descanso');
  }
}
document.addEventListener('click',async e=>{
  const btn=e.target.closest('button');
  if(!btn) return;
  const a=btn.dataset;
  if(a.task) return details(+a.task);
  if(a.panel) return panels[a.panel]();
  if(!dialog.contains(btn)) return;
  if('close' in a) dialog.close();
  if(a.min) {
    save(d=>d.clock=+a.min?{minutes:+a.min,end:Date.now()+a.min*60000}:null);
    tick();
  }
  if(a.restore) {
    try { await activity(a.restore,'PUT'); await loadTareas(); panels.trash(); }
    catch(err) { $('trash').textContent=err.message; }
  }
  if(a.unpin) { save(d=>d.goals[today()]=d.goals[today()].filter(id=>id!==+a.unpin)); panels.today(); }
  if(a.remove) { save(d=>d.templates.splice(+a.remove,1)); panels.templates(); }
  if(a.use) {
    const t=read().templates[a.use];
    dialog.close();
    openModal();
    $('m-titulo').value=t.titulo;
    $('m-desc').value=t.descripcion || '';
    $('m-prio').value=t.prioridad;
    t.steps.forEach(step=>addSubtareaInput(step));
  }
});
$('find-task').oninput=renderTareas;
$('sort-task').onchange=renderTareas;
function reset() {
  dialog.close();
  $('mini-clock').hidden=true;
  dialog.replaceChildren();
  $('find-task').value='';
  $('sort-task').value='default';
  $('ruleta-result').replaceChildren();
  renderedTaskSignatures.clear();
}
let intent=new URLSearchParams(location.search);
let fromWorker=false;
function consumeIntent() {
  const id=Number(intent.get('task'));
  if(!id || !item(id)) return;
  const action=intent.get('action');
  const trusted=fromWorker;
  fromWorker=false;
  intent=new URLSearchParams();
  history.replaceState(null,'',location.pathname);
  details(id);
  if(action==='edit' && $('reschedule')) $('reschedule').click();
  if(action==='later') trusted ? $('later').click() : $('later').focus();
  if(action==='complete') trusted ? $('complete').click() : $('complete').focus();
}
navigator.serviceWorker?.addEventListener('message',e=>{
  fromWorker=true;
  intent=new URLSearchParams(e.data);
  consumeIntent();
});
window.planner={button,filter,spin,track,reset,consumeIntent};
setInterval(tick,1000);
if(currentUser) {renderedTaskSignatures.clear();renderTareas();consumeIntent();}
