// Read-only Nexora integration. No order or customer writes, no copies in SF workspace.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, setPersistence, browserSessionPersistence, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore, collection, onSnapshot } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const app=initializeApp({
 apiKey:"AIzaSyAczzzSLjr88OKKv7IcrSD9w_fvuGOQmFQ",
 authDomain:"nexora-store-sf.firebaseapp.com",
 projectId:"nexora-store-sf",
 appId:"1:205234333693:web:7967c3f368d71a5eb95b94"
},"nexora-read-only");
const auth=getAuth(app), db=getFirestore(app);
const allowed=new Set(["nexora.store.sf@gmail.com","stiven20eduu@gmail.com"]);
const isAdmin=u=>!!u?.emailVerified&&allowed.has(u.email?.toLowerCase());
const money=cents=>new Intl.NumberFormat("es-PE",{style:"currency",currency:"PEN"}).format(cents/100);
const labels={pending:"Pendiente",verified:"Verificado",processing:"En proceso",completed:"Completado",cancelled:"Cancelado"};
const monthFormat=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Lima",year:"numeric",month:"2-digit"});
const monthKey=date=>monthFormat.formatToParts(date).filter(p=>p.type==="year"||p.type==="month").map(p=>p.value).join("-");
let root=null,active=false,stopUsers=null,epoch=0,members=new Map(),listeners=new Map(),waiting=new Set(),errors=new Set(),usersReady=false,usersError="",message="",ready=false,connecting=false;
const session=setPersistence(auth,browserSessionPersistence).then(()=>{ready=true;draw()}).catch(()=>{message="No se pudo habilitar el almacenamiento de sesión.";draw()});
function node(tag,cls,value){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e}
function button(label,fn,cls="secondary"){const e=node("button",cls,label);e.type="button";e.onclick=fn;return e}
function tile(label,value){const t=node("div","tile");t.append(node("p","",label),node("div","num",value));return t}
function stop(){epoch++;stopUsers?.();stopUsers=null;listeners.forEach(fn=>fn());listeners.clear();members.clear();waiting.clear();errors.clear();usersReady=false;usersError="";}
function draw(){
 if(!root?.isConnected||!active)return;
 root.replaceChildren();
 const toolbar=node("div","airow");toolbar.append(node("h2","","Nexora · Actividad en tiempo real"));
 const account=auth.currentUser;
 if(!isAdmin(account)){
  const info=node("div","item");const text=node("div","grow");text.append(node("b","","Conectar cuenta administradora"),node("p","","Inicia sesión con tu cuenta MVP de Nexora. SF no guardará tus contraseñas ni copiará tus datos."));
  const connect=button(connecting?"Conectando…":"Conectar Nexora con Google",connectAccount,"primary");connect.disabled=connecting||!ready;info.append(text,connect);root.append(toolbar,info);
  if(message)root.append(node("p","ainote",message));
  if(account)root.append(button("Cambiar cuenta",disconnect));
  return;
 }
 toolbar.append(node("span","tag","Solo lectura"),button("Desconectar Nexora",disconnect));
 root.append(toolbar);
 if(message)root.append(node("p","ainote",message));
 if(usersError){root.append(node("p","item",usersError),button("Reintentar",()=>subscribe(account)));return}
 if(!usersReady||waiting.size||errors.size){
  root.append(node("p","item",errors.size?"No se pudieron consultar todos los pedidos. Los indicadores se ocultan para evitar cifras incompletas.":"Consultando clientes y pedidos…"));
  if(errors.size)root.append(button("Reintentar",()=>subscribe(account)));return;
 }
 const all=Array.from(members.values()).flatMap(m=>m.orders);
 const thisMonth=monthKey(new Date());
 const monthly=all.filter(o=>o.date&&monthKey(o.date)===thisMonth);
 const completed=monthly.filter(o=>o.status==="completed");
 const validPrices=completed.every(o=>o.cents!==null);
 const sum=completed.reduce((a,o)=>a+(o.cents||0),0);
 const grid=node("div","grid");
 grid.append(tile("Clientes registrados",String(members.size)),tile("Pedidos activos",String(all.filter(o=>["pending","verified","processing"].includes(o.status)).length)),tile("Ventas completadas · mes",String(completed.length)),tile("Valor de ventas · mes",validPrices?money(sum):"Sin datos"));
 root.append(grid,node("p","ainote","Ventas por fecha de creación del pedido (hora Perú). El valor de pedidos completados no equivale a ganancia ni a depósitos bancarios."));
 const counts=node("div","grid");counts.style.marginTop="14px";
 for(const status of ["pending","processing","completed","cancelled"])counts.append(tile(labels[status]+" · histórico",String(all.filter(o=>o.status===status).length)));
 root.append(counts,node("p","ainote","La ganancia real necesita costos de compra y otros gastos; no se estima automáticamente."));
 const list=node("div","list");root.append(node("h2","","Últimos pedidos"),list);
 const recent=all.slice().sort((a,b)=>(b.date?.getTime()||0)-(a.date?.getTime()||0)).slice(0,15);
 for(const order of recent){
  const card=node("div","item"),desc=node("div","grow");
  desc.append(node("b","",order.product),node("p","",[order.game,order.date?.toLocaleString("es-PE",{timeZone:"America/Lima"})].filter(Boolean).join(" · ")));
  card.append(desc,node("span","tag",labels[order.status]||"Sin estado"),node("b","",order.cents===null?"—":money(order.cents)));list.append(card);
 }
 if(!recent.length)list.append(node("p","empty","Todavía no hay pedidos registrados."));
 root.append(node("p","ainote","Las novedades se actualizan automáticamente mientras esta sección está abierta."));
}
function subscribe(user){
 stop();if(!active||!isAdmin(user))return;const version=epoch;draw();
 stopUsers=onSnapshot(collection(db,"users"),snap=>{
  if(version!==epoch)return;
  const ids=new Set(snap.docs.map(d=>d.id));
  for(const [uid,unsubscribe] of listeners)if(!ids.has(uid)){unsubscribe();listeners.delete(uid);members.delete(uid);waiting.delete(uid);errors.delete(uid);}
  for(const uid of ids){
   if(listeners.has(uid))continue;
   members.set(uid,{orders:[]});waiting.add(uid);
   listeners.set(uid,onSnapshot(collection(db,"users",uid,"orders"),orders=>{
    if(version!==epoch||!members.has(uid))return;
    // Keep only the minimum fields needed for aggregate monitoring.
    members.get(uid).orders=orders.docs.map(d=>{
     const o=d.data(), date=o.createdAt?.toDate?.()||null;
     const price=typeof o.price==="number"&&Number.isFinite(o.price)&&o.price>=0?Math.round(o.price*100):null;
     const cents=Number.isSafeInteger(o.priceCents)&&o.priceCents>=0?o.priceCents:price;
     return {product:String(o.product||"Producto"),game:String(o.game||""),status:String(o.status||""),date:date instanceof Date&&Number.isFinite(date.getTime())?date:null,cents};
    });waiting.delete(uid);errors.delete(uid);draw();
   },()=>{if(version!==epoch)return;waiting.delete(uid);errors.add(uid);draw()}));
  }
  usersReady=true;usersError="";draw();
 },()=>{if(version!==epoch)return;usersError="Firestore no autorizó la lectura de clientes o se perdió la conexión. Comprueba tu cuenta MVP y las reglas de Nexora.";draw()});
}
async function connectAccount(){
 if(connecting)return;connecting=true;message="";draw();
 try{await session;const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:"select_account"});const result=await signInWithPopup(auth,provider);if(!isAdmin(result.user)){await signOut(auth);message="Esta cuenta no tiene permisos MVP en Nexora."}}
 catch(e){message=e.code==="auth/unauthorized-domain"?"Firebase aún no autoriza el dominio sf-community-sf.github.io. Añádelo a Authentication → Settings → Authorized domains del proyecto Nexora.":e.code==="auth/popup-closed-by-user"?"Se cerró la ventana de acceso.":e.code==="auth/popup-blocked"?"Permite las ventanas emergentes para conectar Nexora.":"No fue posible conectar la cuenta. Comprueba la sesión de Google y vuelve a intentar.";}
 finally{connecting=false;draw()}
}
async function disconnect(){stop();message="";try{await signOut(auth)}catch{message="No se pudo cerrar la sesión de Nexora."}draw()}
onAuthStateChanged(auth,user=>{if(!active)return;stop();if(isAdmin(user))subscribe(user);else draw()});
window.sfNexoraLive={
 mount(element){root=element;if(!active){active=true;if(isAdmin(auth.currentUser))subscribe(auth.currentUser)}draw()},
 unmount(){active=false;stop();root=null}
};
document.getElementById("logout")?.addEventListener("click",()=>{stop();void signOut(auth).catch(()=>{})});
window.addEventListener("pagehide",()=>window.sfNexoraLive.unmount());
window.addEventListener("pageshow",()=>{const el=document.getElementById("nexoraLive");if(el)window.sfNexoraLive.mount(el)});
const existing=document.getElementById("nexoraLive");if(existing)window.sfNexoraLive.mount(existing);
