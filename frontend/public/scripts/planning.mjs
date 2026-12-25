export const priority = {ALTA:3,MEDIA:2,BAJA:1};
export const duration = t => t.minutes || 25;
const deadline = t => Date.parse(t.fechaLimite) || Infinity;

export function score(t, available, energy, now=Date.now()) {
  const hours = (deadline(t)-now)/3600000;
  const [day,month,year] = (t.fechaCreacion || '').split(/[ /,]/);
  const age = Math.max(0,(now-new Date(+year,month-1,+day))/86400000) || 0;
  return 35*Math.max(0,1-Math.max(0,hours)/168) + 25*priority[t.prioridad]/3
    + 20*Math.min(1,duration(t)/available) + 10*Math.min(1,age/14)
    + 10*(1-Math.abs(energy-(t.energy || 2))/2);
}

export function propose(tasks,start,end,energy) {
  const busy = tasks.filter(t=>t.inicioProgramado && t.finProgramado)
    .map(t=>[Date.parse(t.inicioProgramado),Date.parse(t.finProgramado)]).sort((a,b)=>a[0]-b[0]);
  const pending = tasks.filter(t=>t.id>0 && t.editable!==false && !t.inicioProgramado && !t.blocked && t.estado!=='COMPLETADA');
  const plan=[];
  let cursor=start;
  for (const [from,to] of [...busy,[end,end]]) {
    const limit=Math.min(end,from);
    while (cursor<limit) {
      const free=(limit-cursor)/60000;
      const candidates=pending.filter(t=>duration(t)<=free && cursor+duration(t)*60000<=deadline(t));
      const next=candidates.sort((a,b)=>score(b,free,energy,cursor)-score(a,free,energy,cursor))[0];
      if (!next) break;
      const finish=cursor+duration(next)*60000;
      plan.push({task:next,start:cursor,end:finish});
      pending.splice(pending.indexOf(next),1);
      cursor=finish;
    }
    cursor=Math.max(cursor,to);
    if(cursor>=end) break;
  }
  return plan;
}
