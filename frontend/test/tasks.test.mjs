import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {propose,score} from '../public/scripts/planning.mjs';

const task={id:1,prioridad:'MEDIA',minutes:30};
const minute=60000;
const script=name=>readFileSync(new URL('../public/scripts/'+name+'.js',import.meta.url),'utf8');

test('respeta bloques, dependencias, propietario y fin de disponibilidad',()=>{
  const plan=propose([task,{...task,id:2,blocked:true},{...task,id:3,editable:false},
    {...task,id:4,inicioProgramado:new Date(10*minute),finProgramado:new Date(25*minute)}],0,60*minute,2);
  assert.deepEqual(plan,[{task,start:25*minute,end:55*minute}]);
});
test('evita tareas que no acabarían a tiempo',()=>{
  assert.equal(propose([{...task,fechaLimite:new Date(minute)}],0,60*minute,2).length,0);
});
test('prioriza urgencia y energía',()=>{
  assert.ok(score({...task,fechaLimite:new Date(60000)},30,2,0)>score(task,30,2,0));
  assert.ok(score({...task,energy:1},30,1)>score({...task,energy:3},30,1));
});
test('borrado parcial mantiene la tarea rechazada',async()=>{
  const noop=()=>{};
  const ctx=vm.createContext({confirm:()=>true,document:{querySelector:()=>({})},selectedTaskIds:new Set([1,2]),
    API_BASE:'',currentUser:'ana',allTasks:[{id:1},{id:2}],saveCache:noop,exitSelectMode:noop,renderUpcomingDays:noop,
    renderTareas:noop,icon:noop,toast:noop,loadTareas:noop,apiFetch:async url=>({ok:url.includes('/1?'),json:async()=>({ok:true})})});
  vm.runInContext(script('app-actions'),ctx);
  await ctx.borrarSeleccionadas();
  assert.deepEqual(ctx.allTasks,[{id:2}]);
});
test('la cola retiene los cambios fallidos y no repite los confirmados',async()=>{
  const queue=[{id:1,url:'a'},{id:2,url:'b'}];
  const ctx=vm.createContext({API_BASE:'',currentUser:'ana',navigator:{onLine:true},toast:()=>{},queue,
    send:async url=>Response.json({ok:url==='a'},{status:url==='a'?200:500})});
  vm.runInContext(script('outbox')+`
    migrateQueue=async()=>{};
    changeQueue=async fn=>{fn?.(queue);return queue};
    requestWrite=send;
    scheduleRetry=()=>{};
  `,ctx);
  await ctx.syncOfflineTasks();
  assert.deepEqual(queue,[{id:2,url:'b'}]);
});

test('buscador, orden y ruleta respetan las preferencias de la cuenta',async()=>{
  const elements={'find-task':{value:'dam'},'sort-task':{value:'priority'},'spin-time':{value:30},'spin-mode':{value:'smart'},'spin-energy':{value:2}};
  const tasks=[{...task,titulo:'Java',subtareas:[]},{...task,id:2,titulo:'Inglés',prioridad:'ALTA'}];
  const ctx=vm.createContext({
    document:{getElementById:id=>elements[id],addEventListener(){}},
    window:{},navigator:{},location:{search:''},URLSearchParams,setInterval(){},
    currentUser:null,allTasks:tasks,ownerKey:()=>'demo',escHtml:s=>s||'',
    localStorage:{getItem:()=>JSON.stringify({meta:{1:{tag:'DAM'},2:{depends:1}}})},
    renderTareas(){},...await import('../public/scripts/planning.mjs')
  });
  vm.runInContext(script('planner').replace(/^import .*$/m,''),ctx);
  const planner=ctx.window.planner;
  assert.equal(planner.filter(tasks).length,1);
  elements['find-task'].value='';
  assert.equal(planner.filter(tasks)[0].id,2);
  assert.ok(planner.spin().every(t=>t.id===1));
  elements['spin-mode'].value='random';
  assert.equal(planner.spin().length,2);
});
