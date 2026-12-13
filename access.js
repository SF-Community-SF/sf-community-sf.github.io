import {panelData, teamReview} from "./shared-panel.js?v=4";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, onAuthStateChanged,
  setPersistence, browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const app = initializeApp({
  apiKey: "AIzaSyD3rl-4-C0A4lV9X7t_eAissGVw_W1EUd8",
  authDomain: "sf-community-4d712.firebaseapp.com",
  projectId: "sf-community-4d712",
  appId: "1:1054298836328:web:924c5e23697b80612a1add"
});
const auth = getAuth(app);
const endpoint = "https://sf-community-4d712-default-rtdb.firebaseio.com/workspaces/";
const el = id => document.getElementById(id);
const form = el("accessForm");
const notice = el("notice");
const pending = el("syncStatus");
let mode = "login";
let busy = false;
let opened = false;
let openedUid = null;
let stopTasks = () => {};
let revision = 0;
let workspaceVersion = {};
let queue = Promise.resolve();
let writes = 0;
let failed = false;

function screen(next) {
  mode = next;
  form.reset();
  notice.textContent = "";
  const login = mode === "login";
  const recovery = mode === "reset";
  el("accessTitle").textContent = login ? "Iniciar sesión" : recovery ? "Recuperar contraseña" : "Crear mi cuenta";
  el("identifierLabel").textContent = login ? "Usuario" : "Correo electrónico";
  el("identifier").type = login ? "text" : "email";
  el("identifier").autocomplete = login ? "username" : "email";
  el("passwordRow").hidden = recovery;
  el("password").disabled = recovery;
  el("password").minLength = mode === "register" ? 8 : 1;
  el("password").autocomplete = mode === "register" ? "new-password" : "current-password";
  el("accessSubmit").textContent = login ? "Entrar" : recovery ? "Enviar enlace" : "Crear cuenta";
  el("accessHint").textContent = login ? "Puedes usar tu usuario o tu correo completo. La sesión seguirá iniciada en este navegador hasta que pulses Salir." : recovery ? "Te enviaremos un enlace para elegir otra contraseña." : "Tu usuario será la parte de tu Gmail que aparece antes de la arroba. Elige una contraseña de al menos 8 caracteres para SF Community.";
  for (const button of document.querySelectorAll("[data-access]")) button.hidden = button.dataset.access === mode;
}

async function request(user, method, data, shared = false) {
  const token = await user.getIdToken();
  const url = shared ? new URL("../sharedPanels/nexora.json", endpoint) : new URL(endpoint + encodeURIComponent(user.uid) + ".json");
  url.searchParams.set("auth", token);
  const options = { method, cache: "no-store", referrerPolicy: "no-referrer" };
  if (data) { options.headers = {"Content-Type":"application/json"}; options.body = JSON.stringify(data); }
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? "access-denied" : "sync-failed");
  return response.json();
}

let shareWarning = "";
async function publishPanel(user, data, version) {
  if (!data?.assignmentRecipient || !version || auth.currentUser?.uid !== user.uid) return;
  try {
    const digest = await emailDigest(data.assignmentRecipient.trim().toLowerCase());
    if (collaboratorSlots.get(digest) !== "nexora") return;
    await request(user, "PUT", {revision:version, payload:JSON.stringify(panelData(data))}, true);
    shareWarning = "";
  } catch {
    shareWarning = "El panel compartido no se actualizó. Recarga para volver a sincronizarlo.";
  }
  if (!writes && !failed) pending.textContent = shareWarning;
}

function persist(payload) {
  if (failed) return;
  const user = auth.currentUser;
  writes++;
  pending.textContent = "Guardando…";
  queue = queue.then(async () => {
    if (failed) return;
    await request(user, "PUT", {revision: revision + 1, payload, ...workspaceVersion});
    revision++;
    await publishPanel(user, JSON.parse(payload), revision);
  }).catch(() => {
    failed = true;
    pending.textContent = "No se guardaron los últimos cambios. Comprueba tu conexión o vuelve a abrir el panel si lo editaste en otro dispositivo.";
    document.querySelector(".shell").inert = true;
    el("retryPanel").hidden = false;
  }).finally(() => {
    writes--;
    if (!writes && !failed) pending.textContent = shareWarning;
  });
}

window.addEventListener("beforeunload", event => {
  if (writes) { event.preventDefault(); event.returnValue = ""; }
});
async function openWorkspace(user) {
  if (!user.emailVerified || !user.email) throw new Error("access-denied");
  const digest = await emailDigest(user.email.toLowerCase());
  if (!invitedDigests.has(digest)) throw new Error("access-denied");
  if (digest !== ownerDigest) {
    const slot = collaboratorSlots.get(digest);
    if (slot !== "nexora") throw new Error("access-denied");
    const { startAssignedWorkspace } = await import("./role-tasks.js?v=4");
    if (auth.currentUser?.uid !== user.uid) return;
    stopTasks = startAssignedWorkspace(app, user.email.toLowerCase());
    openedUid = user.uid;
    opened = true;
    el("gate").hidden = true;
    pending.textContent = "";
    el("retryPanel").hidden = true;
    return;
  }
  const saved = await request(user, "GET");
  if (auth.currentUser?.uid !== user.uid) return;
  revision = saved?.revision || 0;
  workspaceVersion = saved?.accessVersion === 2 ? {accessVersion: 2} : {};
  const legacyKey = "sf-workspace-v2";
  const legacy = (await emailDigest(user.email.toLowerCase())) === ownerDigest ? localStorage.getItem(legacyKey) : null;
  let data = saved ? JSON.parse(saved.payload) : null;
  if (!data && legacy) {
    data = JSON.parse(legacy);
    await request(user, "PUT", {revision: 1, payload: legacy});
    revision = 1;
    localStorage.removeItem(legacyKey);
  } else if (saved && saved.payload === legacy) {
    localStorage.removeItem(legacyKey);
  }
  if (auth.currentUser?.uid !== user.uid) return;
  const [, progress] = await Promise.all([
    import("./businesses.js?v=1d7d3c4"),
    import("./assignment-progress.js?v=2")
  ]);
  if (auth.currentUser?.uid !== user.uid) return;
  if (saved) {
    const initialRevision = revision;
    queue = queue.then(() => publishPanel(user, JSON.parse(saved.payload), initialRevision));
  }
  const workspace = window.startWorkspace(data, persist, user.displayName || user.email.split("@")[0], progress, teamReview);
  openedUid = user.uid;
  opened = true;
  pending.textContent = "";
  el("retryPanel").hidden = true;
  el("gate").hidden = true;
  document.querySelector(".shell").hidden = false;
  import("./role-tasks.js?v=4").then(({addAssignmentManager}) => {
    if (auth.currentUser?.uid === user.uid) {
      stopTasks = addAssignmentManager(app, workspace, async email =>
        collaboratorSlots.get(await emailDigest(email)) === "nexora");
    }
  }).catch(() => { workspace.receiveAssignments([], "Avance parcial. No se pudieron cargar las tareas de Nexora. Recarga el panel."); });
}
for (const button of document.querySelectorAll("[data-access]")) {
  button.onclick = () => { if (!busy) screen(button.dataset.access); };
}
el("retryPanel").onclick = () => location.reload();
el("logout").onclick = async () => { await queue; await signOut(auth); location.replace("./"); };

const ownerDigest = "2675cab45e96ab1511349afcd04098663feca8655dabf477c250602b66120057";
const collaboratorSlots = new Map([["fdfa84d286b20859462391bedf4848923c4be7a62c5a21064973fd919655cedd", "nexora"]]);
const invitedDigests = new Set([ownerDigest, ...collaboratorSlots.keys()]);
async function emailDigest(email) {
  const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(email));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2,"0")).join("");
}
async function invited(email) {
  return invitedDigests.has(await emailDigest(email));
}
function friendly(error) {
  if (error.code === "auth/too-many-requests") return "Hubo varios intentos. Espera unos minutos y vuelve a probar.";
  if (error.code === "auth/network-request-failed" || error instanceof TypeError) return "No se pudo conectar. Comprueba tu conexión y vuelve a intentar.";
  if (error.code === "auth/weak-password" || error.code === "auth/password-does-not-meet-requirements") return "Elige una contraseña más larga.";
  if (error.code === "auth/email-already-in-use") return "Ya existe una cuenta. Inicia sesión o recupera tu contraseña.";
  if (error.message === "access-denied") return "Esta cuenta no tiene acceso al panel.";
  if (error.code === "auth/invalid-credential" || error.code === "auth/wrong-password" || error.code === "auth/user-not-found") return "Revisa tu usuario y contraseña.";
  return "No se pudo completar la operación. Vuelve a intentarlo.";
}

form.onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  el("accessSubmit").disabled = true;
  const input = el("identifier").value.trim().toLowerCase();
  const identifier = mode === "login" && input === "stiven" ? "stiven20eduu" : input;
  const email = mode === "login" && !identifier.includes("@") ? identifier + "@gmail.com" : identifier;
  const password = el("password").value;
  notice.textContent = "Un momento…";
  try {
    if (mode === "reset") {
      if (await invited(email)) await sendPasswordResetEmail(auth,email);
      screen("login");
      notice.textContent = "Si el correo está registrado, recibirás un enlace. Revisa también Spam.";
    } else if (mode === "register") {
      if (!await invited(email)) throw new Error("access-denied");
      const {user} = await createUserWithEmailAndPassword(auth,email,password);
      await sendEmailVerification(user);
      await signOut(auth);
      if (activation) history.replaceState(null, "", location.pathname);
      screen("login");
      notice.textContent = "Abre el enlace de verificación en tu correo. Después entra con tu usuario y contraseña.";
    } else {
      if (!await invited(email)) throw new Error("access-denied");
      const {user} = await signInWithEmailAndPassword(auth,email,password);
      if (!user.emailVerified) {
        await sendEmailVerification(user);
        await signOut(auth);
        notice.textContent = "Verifica tu cuenta con el enlace que enviamos a tu correo y vuelve a entrar.";
      } else {
        await openWorkspace(user);
      }
    }
  } catch (error) {
    if (!opened && auth.currentUser) await signOut(auth).catch(() => {});
    notice.textContent = friendly(error);
  } finally {
    busy = false;
    el("accessSubmit").disabled = false;
    el("password").value = "";
  }
};

const activation = new URLSearchParams(location.search).get("activar") === "1";
screen(activation ? "register" : "login");
if (activation) {
  el("accessTitle").textContent = "Activar mi cuenta";
  el("accessHint").textContent = "Escribe tu Gmail invitado y elige una contraseña de al menos 8 caracteres para SF Community. Te enviaremos un enlace de verificación.";
  el("accessSubmit").textContent = "Activar cuenta";
}
notice.textContent = "Conectando con Firebase…";
try {
  await setPersistence(auth, browserLocalPersistence);
  onAuthStateChanged(auth,async user => {
    if (opened && user?.uid !== openedUid) {
      stopTasks();
      document.body.replaceChildren();
      location.replace("./");
      return;
    }
    if (busy || opened) return;
    if (notice.textContent === "Conectando con Firebase…") notice.textContent = "";
    if (user?.emailVerified) {
      busy = true;
      try {
        notice.textContent = "Restaurando tu sesión…";
        if (!user.email || !await invited(user.email.toLowerCase())) throw new Error("access-denied");
        await openWorkspace(user);
      } catch (error) {
        notice.textContent = friendly(error);
        if (error.message === "access-denied" || ["auth/user-disabled","auth/user-token-expired","auth/invalid-user-token"].includes(error.code)) {
          await signOut(auth).catch(() => {});
        } else {
          notice.textContent = "Tu sesión sigue iniciada, pero no se pudo cargar el panel. Reintenta sin introducir tu contraseña.";
          pending.textContent = "No se pudo abrir el panel.";
          el("retryPanel").hidden = false;
        }
      } finally { busy = false; }
    }
    el("accessSubmit").disabled = false;
  });
} catch {
  notice.textContent = "Permite el almacenamiento del navegador para conservar la sesión y recarga la página.";
  el("retryPanel").hidden = false;
  pending.textContent = "No se pudo activar la sesión persistente.";
}
