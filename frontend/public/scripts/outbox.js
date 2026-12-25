// Cola por cuenta. Cada cambio se confirma en IndexedDB antes de actualizar la interfaz.
let database, retryTimer, syncing = false, retryDelay = 3000;
let taskCursor = '';
const ownerKey = () => JSON.stringify([API_BASE,currentUser]);
const authHeaders = () => ({Authorization:'Bearer ' + localStorage.getItem('session:' + ownerKey())});

function openOutbox() {
  if (database) return database;
  return database = new Promise((resolve,reject) => {
    const req = indexedDB.open('taskdle-sync',1);
    req.onupgradeneeded = () => req.result.createObjectStore('changes');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function changeQueue(update, key = ownerKey()) {
  const db = await openOutbox();
  return new Promise((resolve,reject) => {
    const tx = db.transaction('changes',update ? 'readwrite' : 'readonly');
    const store = tx.objectStore('changes');
    const req = store.get(key);
    let list;
    req.onsuccess = () => {
      list = req.result || [];
      if (update) {
        update(list);
        store.put(list,key);
      }
    };
    tx.onabort = () => reject(tx.error || Error('No se guardó el cambio'));
    tx.oncomplete = () => {
      if (key === ownerKey()) {
        const status = document.getElementById('sync-status');
        status.hidden = !list.length;
        status.textContent = list.length + ' por sincronizar · Reintentar';
      }
      resolve(list);
    };
  });
}

async function migrateQueue() {
  const old = JSON.parse(localStorage.getItem('offlineQueue') || '[]');
  const mine = old.filter(item => {
    if (!item.url.startsWith(API_BASE + '/api/tareas')) return false;
    const user = JSON.parse(item.options.body || '{}').usuario || new URL(item.url,location.href).searchParams.get('usuario');
    return user === currentUser;
  });
  if (mine.length) {
    await changeQueue(q => mine.forEach(x => { if (!q.some(y => y.id === x.id)) q.push(x); }));
    localStorage.setItem('offlineQueue',JSON.stringify(old.filter(x => !mine.includes(x))));
  }
}

async function requestWrite(url,options) {
  return fetch(url,{...options,headers:{...options.headers,...authHeaders()}});
}

async function apiFetch(url, options = {}) {
  const write = options.method && options.method !== 'GET' && url.startsWith(API_BASE+'/api/tareas');
  const failure = {ok:false,json:async()=>({ok:false,error:'Network'})};
  if (!write) {
    try { return await fetch(url,options); } catch { return failure; }
  }
  taskMutationVersion++;
  taskCursor = '';
  const temp = url.match(/\/tareas\/(-\d+)(?:[/?]|$)/);
  if (temp && options.method === 'DELETE') {
    await changeQueue(q => {
      for (let i=q.length-1;i>=0;i--) {
        if (q[i].id === -Number(temp[1]) || q[i].url.split(/[/?]/).includes(temp[1])) q.splice(i,1);
      }
    });
    return {ok:true,json:async()=>({ok:true})};
  }
  if (navigator.onLine && !temp && !(await changeQueue()).length) {
    try { return await requestWrite(url,options); }
    catch { if (navigator.onLine && options.method==='POST') return failure; }
  }
  const id = Date.now()*1000 + Math.floor(Math.random()*1000);
  await changeQueue(q => q.push({id,url,options}));
  toast('Cambio pendiente de sincronización','warning');
  if (navigator.onLine) scheduleRetry();
  return {ok:true,json:async()=>({ok:true,offline:true,tempId:-id})};
}

function scheduleRetry() {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(syncOfflineTasks,retryDelay);
  retryDelay = Math.min(120000,retryDelay*2);
}

async function syncOfflineTasks() {
  if (!currentUser || syncing) return;
  const key=ownerKey();
  if (navigator.locks) {
    return navigator.locks.request('taskdle:'+key,()=>key===ownerKey() && flushChanges());
  }
  return flushChanges();
}

async function flushChanges() {
  if (!currentUser || syncing) return;
  const key = ownerKey();
  syncing = true;
  try {
    await migrateQueue();
    let queue = await changeQueue(null,key);
    if (!queue.length || !navigator.onLine) return;
    while (queue.length && key===ownerKey()) {
      const item = queue[0];
      const res = await requestWrite(item.url,item.options);
      const result = res.ok ? await res.json() : null;
      if (!result?.ok) {
        if (res.status>=500 || res.status===429) scheduleRetry();
        else if (res.status>=400 && res.status<500 && res.status!==401 && key===ownerKey()) {
          const discard=confirm('El servidor ha rechazado el cambio ('+res.status+'). ¿Descartar esta operación local? Cancelar la conserva para reintentar.');
          if (discard) {
            queue=await changeQueue(q=>{
              const i=q.findIndex(x=>x.id===item.id);
              if(i!==-1) q.splice(i,1);
            },key);
            continue;
          }
        }
        toast('Cambio pendiente. Revisa la conexión o vuelve a iniciar sesión','error');
        return;
      }

      queue = await changeQueue(q => {
        const index = q.findIndex(x=>x.id===item.id);
        if (index!==-1) q.splice(index,1);
        if (result.id) for (const x of q) x.url=x.url.replace('/tareas/-'+item.id+'/', '/tareas/'+result.id+'/');
      },key);
    }
    if (key===ownerKey()) {
      retryDelay=3000;
      taskCursor='';
      await loadTareas();
    }
  } catch {
    scheduleRetry();
    toast('Hay cambios sin sincronizar','warning');
  } finally { syncing=false; }
}
