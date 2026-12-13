const fs=require('fs'), {chromium}=require('playwright-core'),assert=require('assert/strict');
const guestEmail='team.member.sf@example.test';
const hash=email=>require('node:crypto').createHash('sha256').update(email).digest('hex');
const app='https://sf.local/';
const mockAuth=`
export const getAuth=()=>({}),browserLocalPersistence={},setPersistence=async()=>{},signOut=async()=>{},createUserWithEmailAndPassword=()=>{},sendEmailVerification=()=>{},sendPasswordResetEmail=()=>{};
export const signInWithEmailAndPassword=async(a,email)=>{sessionStorage.setItem('email',email); return {user:a.currentUser={email,uid:email,emailVerified:true,getIdToken:async()=>'test'}}}
export const onAuthStateChanged=(a,f)=>{const email=sessionStorage.getItem('email'); if(email)signInWithEmailAndPassword(a,email).then(r=>f(r.user));else f(null)}
`;
const database=`
export const getDatabase=()=>({}),ref=(_,path)=>path, push=p=>({key:'id1'}),child=(p,k)=>p+'/'+k;
export function onValue(path,fn,fail){
 if(path!=='taskAssignments/team,member,sf@example,test')throw Error('unexpected path');
 if(location.search==='?deny'){fail();return ()=>{}}
 window.send=()=>fn({val:()=>JSON.parse(localStorage.getItem('data')||'{}')});
 window.addEventListener('storage',send);send();return ()=>window.removeEventListener('storage',send);
}
export async function set(p,t){
 let a=JSON.parse(localStorage.getItem('data')||'{}'),k=p.split('/');
 if(k.length===3){if(t)a[k[2]]=t;else delete a[k[2]]}else a[k[2]].done=t;
 localStorage.setItem('data',JSON.stringify(a));send()
}
export const remove=p=>set(p,null);
`;
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const ctx=await browser.newContext();
 const admin=await ctx.newPage(),guest=await ctx.newPage(),errors=[],bad=[],writes=[];
 const payload={projects:[{id:1,name:'Prueba',steps:[{name:'Privada',done:true}]},{id:2,name:'Prueba'},{id:90001,name:'Nexora Store'}],tasks:[],activity:[],name:'Stiven'};
 for(const p of [admin,guest]){p.setDefaultTimeout(6500);p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 await p.route('**/*',r=>{
  let url=new URL(r.request().url()),f=url.pathname.split('/').pop()||'index.html';
  if(p===guest&&(/workspaces|businesses|nexora-live/.test(url.href)))bad.push(f);
  if(url.host.endsWith('firebaseio.com')){
   if(r.request().method()==='PUT'){writes.push(r.request().postDataJSON());Object.assign(payload,JSON.parse(writes.at(-1).payload))}
   return r.fulfill({json:{revision:4,payload:JSON.stringify(payload)}})
  }
  if(url.host==='www.gstatic.com')return r.fulfill({contentType:'text/javascript',body:f==='firebase-database.js'?database:f==='firebase-auth.js'?mockAuth:'export const initializeApp=()=>({})'});
  if(f==='access.js'){
   const source=fs.readFileSync(f,'utf8').replace(/(collaboratorSlots = new Map\(\[\[")[0-9a-f]{64}/,(_,start)=>start+hash(guestEmail));
   return r.fulfill({contentType:'text/javascript',body:source});
  }
  if(url.host==='sf.local'&&/^[a-z-]+\.(js|html)$/.test(f)&&fs.existsSync(f))return r.fulfill({contentType:f.endsWith('.js')?'text/javascript':'text/html',body:fs.readFileSync(f)});
  return r.abort()
 });
 }
 const btn=(p,name)=>p.getByRole('button',{name,exact:true});
 const login=async(p,name)=>{await p.goto(app);await p.fill('#identifier',name);await p.fill('#password','test');await p.click('#accessSubmit')};
 const fits=async(p,selector)=>{assert.ok(await p.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector+' overflow')};
 await guest.setViewportSize({width:360,height:760});
 await login(guest,guestEmail);
 await guest.waitForSelector('#assignedWorkspace');
 await login(admin,'stiven');
 const pct=admin.locator('[data-sf-project="1"] .sf-project-pct');
 assert.equal(await pct.innerText(),'100%');
 await btn(admin,'Asignar tareas').click();
 await admin.fill('#assignmentManager input[type=email]','other@example.test');
 await btn(admin,'Vincular a Nexora').click();
 await admin.getByText(/El correo no coincide/).waitFor();
 await admin.fill('#assignmentManager input[type=email]',guestEmail);
 await btn(admin,'Vincular a Nexora').click();
 await admin.selectOption('dialog#assignmentManager select','1');
 await admin.fill('#assignmentManager input:not([type=email])','Tarea <prueba>');
 await btn(admin,'Asignar a Nexora').click();
 await btn(admin,'Cerrar').click();
 await btn(guest,'Completar').waitFor();
 await fits(guest,'#assignedWorkspace');assert.equal(await guest.locator('.shell').isVisible(),false);
 assert.equal(await pct.innerText(),'50%');
 assert.equal(await admin.locator('[data-sf-project="2"] .sf-project-pct').innerText(),'—');
 assert.equal(await guest.getByText('Privada').count(),0);
 assert.equal(await guest.locator('#assignedWorkspace button').count(),2);
 await admin.click('[data-sf-project="1"]');
 await admin.fill('#step-1','borrador');
 await btn(guest,'Completar').click();
 const detail=admin.locator('details[open] .project-progress span');
 await admin.waitForFunction(()=>document.querySelector('details[open] .project-progress span')?.textContent==='100%');
 assert.equal(await admin.inputValue('#step-1'),'borrador');
 await guest.reload();
 await guest.getByText('Completada',{exact:true}).waitFor();
 assert.equal(await btn(guest,'Reabrir').count(),0);
 await btn(admin,'Asignar tareas').click();
 await btn(admin,'Reabrir').click();
 await btn(admin,'Cerrar').click();
 await admin.waitForFunction(()=>document.querySelector('details[open] .project-progress span')?.textContent==='50%');
 await admin.click('[data-step-add="1"]');
 await admin.waitForTimeout(100);
 assert.equal(await detail.innerText(),'33%');
 assert.equal(writes.length,2);assert.ok(!writes[1].payload.includes('Tarea <prueba>'));
 await admin.setViewportSize({width:360,height:760});
 await fits(admin,'.top');
 await btn(admin,'Asignar tareas').click();
 await fits(admin,'#assignmentManager');
 admin.on('dialog',d=>d.accept());await btn(admin,'Quitar').click();
 await guest.getByText('No hay tareas asignadas.').waitFor();
 await btn(admin,'Cerrar').click();
 assert.equal(await detail.innerText(),'50%');
 await guest.goto(app+'?deny');await guest.getByText(/No se pudieron consultar/).waitFor();
 await admin.goto(app+'?deny');await admin.getByText(/Avance parcial/).waitFor();
 await btn(admin,'Asignar tareas').click();assert.ok(await btn(admin,'Asignar a Nexora').isDisabled());
 assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);
 console.log('OK: alias y correo, roles, privacidad, avances, borrador, recarga, retiro, permisos denegados, pantallas de 360 y 1280 px.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
