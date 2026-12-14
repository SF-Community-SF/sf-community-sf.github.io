import {indexAssignments,projectStatus} from "./assignment-progress.js?v=2";

const array = value => Array.isArray(value) ? value : [];
const label = value => typeof value === 'string' ? value : '';
const step = t => ({name:label(t.name),done:t.done===true});

// Build the public-to-the-team view from an allowlist. Do not send the private workspace.
export function panelData(data) {
  return {
    projects:array(data.projects).map(p=>({
      id:String(p.id),name:label(p.name),category:label(p.category),
      done:p.done===true,steps:array(p.steps).map(step)
    })),
    tasks:array(data.tasks).map(step)
  };
}

const esc = value => String(value??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[c]);
const empty = text => '<p class="sf-empty">'+esc(text)+'</p>';
const navButton = (page,name,cls='secondary') =>
  '<button type="button" class="'+cls+'" data-page="'+page+'">'+name+'</button>';
const metric = (name,value,detail,icon) =>
  '<article class="sf-metric"><span class="sf-metric-icon" aria-hidden="true">'+icon+'</span><p>'+name+'</p><strong>'+value+'</strong><small>'+detail+'</small></article>';
const section = (title,body,action='') =>
  '<section class="sf-panel"><div class="sf-panel-head"><h2>'+title+'</h2>'+action+'</div>'+body+'</section>';
const date = ms => new Date(ms).toLocaleString('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'short'});
export function attribution(task) {
  if(!task.done||!Number.isFinite(task.completedAt))return '';
  return (task.byAdmin?'Stiven':'Nexora')+' · '+date(task.completedAt);
}
function row(t,detail='',action=''){
  return '<div class="item sf-work-row"><div class="grow"><b>'+esc(t.name)+'</b>'+
    (detail?'<small>'+esc(detail)+'</small>':'')+'</div><span class="tag'+(t.done?' sf-work-done':'')+'">'+
    (t.done?'Completada':'Pendiente')+'</span>'+action+'</div>';
}
export function teamReview(entries,query=''){
  const tasks=entries.map(([,task])=>task);
  const complete=tasks.filter(t=>t.done).length;
  const shown=tasks.filter(t=>(t.name+' '+t.project).toLowerCase().includes(query.trim().toLowerCase()));
  const body=shown.sort((a,b)=>(b.completedAt||0)-(a.completedAt||0)).map(t=>
    row(t,[t.project,attribution(t)].filter(Boolean).join(' · '))).join('');
  return '<section class="sf-panel sf-review"><div class="sf-panel-head"><div><h2>Trabajos de Nexora</h2><p>'+
    complete+' de '+tasks.length+' completados · '+(tasks.length-complete)+' pendientes</p></div>'+
    '<button type="button" class="secondary" data-manage-work>Asignar tareas</button></div><div class="list">'+
    (body||empty(tasks.length?'Sin coincidencias.':'Aún no has asignado trabajos a Nexora.'))+'</div></section>';
}

export function memberPanel(onComplete) {
  const shell=document.querySelector('.shell');
  const content=document.getElementById('content'),search=document.getElementById('search');
  const nav=document.getElementById('nav');
  let page='home',data={projects:[],tasks:[]},entries=[],panelNotice='Cargando el panel…',workNotice='Cargando trabajos…';
  let saving=false,error='',filter='all';
  const pages=[['home','◫','Resumen'],['projects','▱','Proyectos'],['tasks','☷','Tareas'],['work','✓','Mis trabajos']];
  shell.classList.add('sf-member');
  shell.querySelector('.brand small').textContent='Equipo SF';
  shell.querySelector('.bottom').textContent='SF Community · Colaborador';
  shell.querySelectorAll('.sf-tracking-nav, .nav.external, .label').forEach(el=>el.remove());
  nav.innerHTML=pages.map(([key,icon,name])=>'<button type="button" data-page="'+key+'" aria-label="'+name+'" title="'+name+'"><span aria-hidden="true">'+icon+'</span><b>'+name+'</b></button>').join('');
  const badge=document.createElement('div');
  badge.className='sf-member-badge';
  badge.innerHTML='<b>Nexora</b><small>Colaborador</small>';
  document.getElementById('openProfile').replaceWith(badge);
  const confirmation=document.createElement('dialog');
  confirmation.className='utility-sheet sf-completion-dialog';
  confirmation.setAttribute('aria-labelledby','sfCompletionTitle');
  confirmation.setAttribute('aria-describedby','sfCompletionTask sfCompletionHelp');
  confirmation.innerHTML='<header class="sheet-header"><h2 id="sfCompletionTitle">¿Completar este trabajo?</h2></header>'+
    '<p id="sfCompletionTask"></p><p id="sfCompletionHelp">Si lo marcas por error, Stiven tendrá que reabrirlo.</p>'+
    '<form method="dialog" class="sheet-actions">'+
    '<button type="submit" class="secondary" value="cancel" autofocus>Cancelar</button>'+
    '<button type="submit" class="primary" value="complete">Confirmar</button></form>';
  const taskSummary=confirmation.querySelector('#sfCompletionTask');
  shell.append(confirmation);
  let requestedCompletion=null;
  search.placeholder='Buscar proyectos o trabajos…';
  content.setAttribute('aria-label','Panel de Nexora');
  const render=()=>{
    const expanded=new Set([...content.querySelectorAll('details[open]')].map(el=>el.dataset.project));
    const q=search.value.trim().toLowerCase();
    const matches=v=>String(v).toLowerCase().includes(q);
    const assignments=indexAssignments(data.projects,entries);
    const projects=data.projects.map(p=>({p,...projectStatus(p,assignments)}));
    const visible=projects.filter(x=>matches(x.p.name)||[...x.steps,...x.shared].some(t=>matches(t.name)));
    const finished=projects.filter(x=>x.complete).length;
    const tasksDone=data.tasks.filter(t=>t.done).length;
    const total=projects.length+data.tasks.length;
    const overall=total?Math.round((finished+tasksDone)*100/total):0;
    const own=entries.filter(([,t])=>matches(t.project+' '+t.name));
    const completed=entries.filter(([,t])=>t.done).length;
    const pending=entries.length-completed;
    const list=(body,fallback)=>'<div class="list">'+(body||empty(fallback))+'</div>';
    const workRows=(show,limit)=>list(own.filter(([,t])=>show==='all'||(show==='done')===t.done)
      .sort((a,b)=>Number(a[1].done)-Number(b[1].done)).slice(0,limit).map(([key,t])=>
      row(t,[t.project,attribution(t)].filter(Boolean).join(' · '),t.done?'':(
        '<button type="button" class="primary" data-complete="'+esc(key)+'" '+(saving?'disabled':'')+'>Completar</button>'))).join(''),
      q?'Sin coincidencias.':show==='done'?'Aún no has completado trabajos.':pending===0&&entries.length?'Estás al día.':'No hay trabajos asignados.');
    const projectRows=limit=>visible.slice(0,limit).map(x=>{
      const id=esc(x.p.id);
      const detail=x.steps.map(t=>row(t)).join('')+x.shared.map(t=>row(t,'Nexora')).join('');
      return '<details data-project="'+id+'" '+(expanded.has(String(x.p.id))?'open':'')+'><summary class="sf-project-row"><span class="sf-project-mark">▱</span><span class="sf-project-info"><b>'+
        esc(x.p.name)+'</b><small>'+esc(x.p.category||'Proyecto')+' · '+x.n+' de '+x.total+' actividades</small><span class="sf-track"><span style="width:'+x.pct+'%"></span></span></span>'+
        '<span class="sf-project-pct">'+(x.known?x.pct+'%':'—')+'</span><span aria-hidden="true">⌄</span></summary>'+
        list(detail,'Sin actividades registradas.')+'</details>';
    }).join('')||empty(q?'Sin coincidencias.':'Sin proyectos para mostrar.');
    const taskRows=limit=>list(data.tasks.filter(t=>matches(t.name)).slice(0,limit).map(t=>row(t)).join(''),q?'Sin coincidencias.':'Sin tareas generales.');
    const heading=(title,sub)=>'<div><span class="sf-eyebrow">SF COMMUNITY / EQUIPO</span><h1>'+title+'</h1><p>'+sub+'</p></div>';
    let html='';
    if(page==='home'){
      html='<section class="sf-welcome"><div>'+heading('Hola, Nexora',pending===1?'Tienes un trabajo pendiente.':'Tienes '+pending+' trabajos pendientes.')+
        '<div class="sf-quick">'+navButton('work','Mis trabajos','primary')+navButton('projects','Ver proyectos')+'</div></div>'+
        '<div class="sf-hero-logo"><img src="assets/sf-logo.webp" alt="" width="100" height="100"></div></section>'+
        '<div class="sf-metrics">'+metric('Proyectos activos',projects.length-finished,projects.length+' en total','▱')+
        metric('Proyectos completados',finished,'Avance del equipo','✓')+metric('Mis pendientes',pending,completed+' trabajos completados','◷')+
        metric('Avance global',overall+'%',(finished+tasksDone)+' de '+total+' finalizados','◉')+'</div>'+
        '<div class="sf-dashboard-grid">'+section('Proyectos',projectRows(6),navButton('projects','Ver todos'))+
        section('Mis trabajos',workRows('all',4),navButton('work','Ver trabajos'))+'</div>'+
        section('Tareas generales',taskRows(5),navButton('tasks','Ver tareas'));
    }else if(page==='projects')html=heading('Proyectos','Abre un proyecto para consultar sus actividades y su avance.')+section('Proyectos del equipo',projectRows());
    else if(page==='tasks')html=heading('Tareas','Las tareas generales son de lectura. Completa las tuyas en Mis trabajos.')+section('Tareas generales',taskRows(),navButton('work','Mis trabajos'));
    else if(page==='work'){
      const filters=[['all','Todos',entries.length],['pending','Pendientes',pending],['done','Completados',completed]];
      html=heading('Mis trabajos','Aquí puedes completar las tareas que te asignó Stiven.')+
        '<div class="sf-work-filters" role="group" aria-label="Filtrar trabajos">'+filters.map(([key,title,n])=>'<button class="'+(filter===key?'primary':'secondary')+'" type="button" data-filter="'+key+'" aria-pressed="'+(filter===key)+'"><span>'+title+'</span><strong>'+n+'</strong></button>').join('')+'</div>'+
        section('Asignaciones de Nexora',workRows(filter));
    }
    const notices=[page==='work'?'':panelNotice,workNotice,error,saving?'Guardando…':''].filter(Boolean);
    content.innerHTML='<div class="sf-home">'+(notices.length?'<p role="status" class="sf-assignment-warning">'+esc(notices.join(' '))+'</p>':'')+html+'</div>';
    nav.querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.page===page);if(b.dataset.page===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  };
  shell.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.page){page=b.dataset.page;filter='all';search.value='';render();return}
    if(b.dataset.filter){
      filter=b.dataset.filter;
      render();
      content.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
      return;
    }
    const id=b.dataset.complete;
    if(!id||saving||confirmation.open)return;
    const task=entries.find(([key,t])=>key===id&&!t.done)?.[1];
    if(!task)return;
    requestedCompletion=id;
    taskSummary.textContent=[task.name,task.project].filter(Boolean).join(' · ');
    confirmation.returnValue='';
    confirmation.showModal();
  });
  confirmation.addEventListener('close',async ()=>{
    const id=requestedCompletion;
    requestedCompletion=null;
    if(confirmation.returnValue!=='complete'||!id||saving||!entries.some(([key,t])=>key===id&&!t.done))return;
    saving=true;error='';render();
    try{await onComplete(id)}catch{error='No se pudo completar el trabajo. Vuelve a intentarlo.'}
    finally{
      saving=false;render();
      if(content.contains(document.activeElement)||document.activeElement===document.body){
        const heading=content.querySelector('h1');
        if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
      }
    }
  });
  search.oninput=render;
  const warn=e=>{if(saving){e.preventDefault();e.returnValue=''}};
  window.addEventListener('beforeunload',warn);
  render();shell.hidden=false;
  return {
    setData(value,notice=''){data=panelData(value||{});panelNotice=notice;render()},
    setWork(value,notice=''){entries=value;workNotice=notice;render()},
    stop(){window.removeEventListener('beforeunload',warn)}
  };
}
