import {swipeAction} from './gesture.mjs';

const $ = id=>document.getElementById(id);
const compact = matchMedia('(max-width: 768px)');
compact.addListener(()=>{
  if (activeView==='calendar' && currentUser) {
    if (!calendarModeChosen) setCalendarMode(compact.matches?'day':'month',false);
    else renderCalendar();
  }
});
const search = $('search-fields');
const toggle = $('search-toggle');
function setSearch(open) {
  search.classList.toggle('expanded',open);
  toggle.setAttribute('aria-expanded',String(open));
  if (open) {
    $('find-task').focus({preventScroll:true});
    search.scrollIntoView({block:'nearest'});
  } else {
    $('find-task').value='';
    renderTareas();
    toggle.focus();
  }
}
toggle.onclick=()=>setSearch(!search.classList.contains('expanded'));
search.onkeydown=e=>{if(e.key==='Escape' && compact.matches) setSearch(false);};
$('workspace').addEventListener('close',()=>document.body.classList.remove('workspace-open'));
$('jump-today').onclick=()=>{
  calendarDate=new Date();
  setCalendarMode('day');
  scrollDayTo(calendarDate.getHours());
};
$('jump-date').onchange=e=>{
  const date=parseDeadline(e.target.value);
  if(date) { calendarDate=date; setCalendarMode('day'); }
};
$('jump-hour').onclick=()=>scrollDayTo(new Date().getHours());

const week=$('week-toggle');
function expandWeek(expanded) {
  week.setAttribute('aria-expanded',String(expanded));
  $('upcoming-days').classList.toggle('expanded',expanded);
}
expandWeek(localStorage.getItem('taskdle-week-expanded')==='true');
week.onclick=()=>{
  const expanded=week.getAttribute('aria-expanded')!=='true';
  expandWeek(expanded);
  localStorage.setItem('taskdle-week-expanded',String(expanded));
};

const grid=$('task-grid');
let drag;
grid.addEventListener('pointerdown',e=>{
  if (!compact.matches || isSelectMode || e.pointerType!=='touch' || !e.isPrimary) return;
  const card=e.target.closest('.task-card');
  if (!card || e.target.closest('button,input,select,summary,label,a')) return;
  const id=Number(card.id.slice(5));
  if(id<=0) return;
  drag={id,card,x:e.clientX,y:e.clientY,pointer:e.pointerId};
});
grid.addEventListener('pointermove',e=>{
  if (drag?.pointer!==e.pointerId) return;
  const {card,x,y}=drag;
  const dx=e.clientX-x,dy=e.clientY-y;
  if (!drag.active) {
    if(Math.abs(dy)>10 && Math.abs(dy)>Math.abs(dx)) {drag=null;return;}
    if(Math.abs(dx)<12 || Math.abs(dx)<2*Math.abs(dy)) return;
    drag.active=true;
    card.setPointerCapture(e.pointerId);
  }
  card.dataset.swipe=dx>0?'Completar':'Eliminar';
  card.classList.toggle('ready',Boolean(swipeAction(dx,dy,card.offsetWidth)));
});
function finish(e) {
  if (drag?.pointer!==e.pointerId) return;
  const {card,id,x,y,active}=drag;
  drag=null;
  delete card.dataset.swipe;
  card.classList.remove('ready');
  if (!active || e.type!=='pointerup' || !card.isConnected) return;
  const action=swipeAction(e.clientX-x,e.clientY-y,card.offsetWidth);
  if (action==='delete') eliminarTarea(id);
  if (action==='complete' && allTasks.find(t=>t.id===id)?.estado!=='COMPLETADA') {
    cambiarEstado(id,'COMPLETADA',card.querySelector('.state-select'));
  }
}
for (const type of ['pointerup','pointercancel','lostpointercapture']) grid.addEventListener(type,finish);
