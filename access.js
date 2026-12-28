import { createWorkspaceSync } from "./workspace-sync.js";
import { panelData, teamReview } from "./shared-panel.js?v=5";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const app = initializeApp({
  apiKey: "AIzaSyD3rl-4-C0A4lV9X7t_eAissGVw_W1EUd8",
  authDomain: "sf-community-4d712.firebaseapp.com",
  projectId: "sf-community-4d712",
  appId: "1:1054298836328:web:924c5e23697b80612a1add",
});
const auth = getAuth(app);
const endpoint =
  "https://sf-community-4d712-default-rtdb.firebaseio.com/workspaces/";
const el = (id) => document.getElementById(id);
const form = el("accessForm");
const notice = el("notice");
const pending = el("syncStatus");
let mode = "login";
let busy = false;
let opened = false;
let openedUid = null;
let stopTasks = () => {};
let sync = null;
const loginAttemptsKey = "sf-login-attempts-v2";
const legacyAttemptsKey = "sf-login-attempts-v1";
const loginLimit = 3;
const emptyAttempts = () => ({ failures: 0, blocked: false });
let attempts = emptyAttempts();
let persistentAttempts = true;
let authReady = false;
const lockedPrefix = "Acceso bloqueado.";
function getAttempts() {
  if (persistentAttempts) {
    try {
      const raw = localStorage.getItem(loginAttemptsKey);
      if (raw === null) {
        // Preserve an active lock or recent failure count from the old policy.
        // A temporary lock that had already expired is not reinstated.
        const legacy = JSON.parse(localStorage.getItem(legacyAttemptsKey) || "null");
        const now = Date.now();
        const active = Number(legacy?.blockedUntil) > now;
        const recent = !legacy?.blockedUntil &&
          Number(legacy?.lastFailure) > now - 15 * 60 * 1000;
        const failures = active ? loginLimit :
          recent ? Math.min(loginLimit - 1, Math.max(0, Number(legacy?.failures) || 0)) : 0;
        writeAttempts({ failures, blocked: active });
      } else {
        const saved = JSON.parse(raw);
        attempts = saved && Number.isInteger(saved.failures) &&
          saved.failures >= 0 && saved.failures <= loginLimit &&
          typeof saved.blocked === "boolean"
          ? { failures: saved.failures, blocked: saved.blocked || saved.failures >= loginLimit }
          : emptyAttempts();
      }
    } catch {
      persistentAttempts = false;
    }
  }
  return attempts;
}
function writeAttempts(next) {
  attempts = next;
  if (!persistentAttempts) return;
  try {
    localStorage.setItem(loginAttemptsKey, JSON.stringify(next));
  } catch {
    persistentAttempts = false;
  }
}
function recordLoginFailure() {
  const state = getAttempts();
  if (state.blocked) return;
  const failures = Math.min(loginLimit, state.failures + 1);
  writeAttempts({ failures, blocked: failures >= loginLimit });
}
function refreshLoginGuard() {
  if (opened) return false;
  const locked = getAttempts().blocked;
  el("identifier").disabled = locked;
  el("password").disabled = mode === "reset" || locked;
  el("togglePassword").disabled = locked;
  el("accessSubmit").disabled = !authReady || busy || locked;
  if (locked) {
    const text = lockedPrefix + " Se detectaron 3 intentos fallidos de inicio de sesión. El bloqueo de este navegador no tiene vencimiento automático.";
    if (notice.textContent !== text) notice.textContent = text;
  } else if (notice.textContent.startsWith(lockedPrefix)) {
    notice.textContent = "";
  }
  return locked;
}
window.addEventListener("storage", (event) => {
  if (event.key === loginAttemptsKey || event.key === null) refreshLoginGuard();
});
setInterval(refreshLoginGuard, 1000);
function showSync(state, cached) {
  const messages = {
    saving: "Guardando…",
    saved: "",
    pending:
      "Cambios pendientes. Se volverán a enviar cuando vuelva la conexión.",
    shared: "Tu espacio está guardado. Falta actualizar el panel compartido.",
    conflict:
      "Otra sesión guardó una versión diferente. Descarga tu copia antes de abrir la versión del servidor.",
  };
  const local = cached
    ? " Borrador en esta pestaña. No la cierres."
    : " No cierres ni recargues esta pestaña.";
  pending.textContent =
    messages[state] + (["pending", "conflict"].includes(state) ? local : "");
  el("retryPanel").hidden = !["pending", "shared"].includes(state);
  el("downloadDraft").hidden = !["pending", "conflict"].includes(state);
  el("useServer").hidden = state !== "conflict";
}
el("downloadDraft").onclick = () => {
  if (!sync?.pending) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([sync.payload], { type: "application/json" }),
  );
  link.download = "SF-Community-copia-privada.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};
el("useServer").onclick = () => {
  if (
    confirm(
      "¿Descartar los cambios de esta pestaña y cargar la versión del servidor?",
    )
  ) {
    sync.discard();
    location.reload();
  }
};
window.addEventListener("online", () => {
  if (sync && !el("retryPanel").hidden) sync.retry();
});
window.addEventListener("beforeunload", (event) => {
  if (sync?.pending) {
    event.preventDefault();
    event.returnValue = "";
  }
});

function screen(next) {
  mode = next;
  form.reset();
  notice.textContent = "";
  const login = mode === "login";
  const recovery = mode === "reset";
  el("accessTitle").textContent = login
    ? "Iniciar sesión"
    : recovery
      ? "Recuperar contraseña"
      : "Crear mi cuenta";
  el("identifierLabel").textContent = login
    ? "Usuario de Gmail o correo"
    : "Correo electrónico";
  el("identifier").type = login ? "text" : "email";
  el("identifier").autocomplete = login ? "username" : "email";
  el("passwordRow").hidden = recovery;
  el("password").disabled = recovery;
  el("password").minLength = mode === "register" ? 8 : 1;
  el("password").autocomplete =
    mode === "register" ? "new-password" : "current-password";
  el("accessSubmit").textContent = login
    ? "Entrar"
    : recovery
      ? "Enviar enlace"
      : "Crear cuenta";
  el("accessHint").textContent = login
    ? "Usa tu correo completo o la parte de tu Gmail anterior a la arroba. Por seguridad, 3 intentos fallidos consecutivos bloquearán el acceso desde este navegador sin vencimiento automático. La sesión seguirá iniciada hasta que pulses Salir."
    : recovery
      ? "Te enviaremos un enlace para elegir otra contraseña."
      : "Tu usuario será la parte de tu Gmail que aparece antes de la arroba. Elige una contraseña de al menos 8 caracteres para SF Community.";
  for (const button of document.querySelectorAll("[data-access]"))
    button.hidden = button.dataset.access === mode;
  refreshLoginGuard();
}

async function request(user, method, data, shared = false, etag) {
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) throw Error("access-denied");
  const url = shared
    ? new URL("../sharedPanels/nexora.json", endpoint)
    : new URL(endpoint + encodeURIComponent(user.uid) + ".json");
  url.searchParams.set("auth", token);
  const options = { method, cache: "no-store", referrerPolicy: "no-referrer" };
  if (data) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(data);
  }
  options.headers ||= {};
  if (!shared) {
    options.headers["X-Firebase-ETag"] = "true";
    if (method === "PUT" && etag) options.headers["if-match"] = etag;
  }
  const controller = new AbortController();
  options.signal = controller.signal;
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch(url, options);
    if (response.status === 412) throw Error("conflict");
    if (!response.ok)
      throw Error(
        [401, 403].includes(response.status) ? "access-denied" : "sync-failed",
      );
    const record = await response.json();
    if (shared) return record;
    return { ...record, etag: response.headers.get("ETag") };
  } finally {
    clearTimeout(timer);
  }
}
async function publishPanel(user, data, version) {
  if (
    !data?.assignmentRecipient ||
    !version ||
    auth.currentUser?.uid !== user.uid
  )
    return;
  const digest = await emailDigest(
    data.assignmentRecipient.trim().toLowerCase(),
  );
  if (collaboratorSlots.get(digest) !== "nexora") return;
  await request(
    user,
    "PUT",
    { revision: version, payload: JSON.stringify(panelData(data)) },
    true,
  );
}

async function openWorkspace(user) {
  if (!user.emailVerified || !user.email) throw new Error("access-denied");
  const digest = await emailDigest(user.email.toLowerCase());
  if (!invitedDigests.has(digest)) throw new Error("access-denied");
  if (digest !== ownerDigest) {
    const slot = collaboratorSlots.get(digest);
    if (slot !== "nexora") throw new Error("access-denied");
    const { startAssignedWorkspace } = await import("./role-tasks.js?v=5");
    if (auth.currentUser?.uid !== user.uid) return;
    stopTasks = startAssignedWorkspace(app, user.email.toLowerCase());
    openedUid = user.uid;
    opened = true;
    el("gate").hidden = true;
    pending.textContent = "";
    el("retryPanel").hidden = true;
    return;
  }
  let saved = await request(user, "GET");
  if (auth.currentUser?.uid !== user.uid) return;
  const legacyKey = "sf-workspace-v2";
  const legacy = localStorage.getItem(legacyKey);
  if (!saved.payload && legacy) {
    JSON.parse(legacy);
    saved = await request(
      user,
      "PUT",
      { revision: 1, payload: legacy },
      false,
      saved.etag,
    );
  }
  if (legacy && saved.payload === legacy) localStorage.removeItem(legacyKey);
  if (auth.currentUser?.uid !== user.uid) return;
  const [, progress] = await Promise.all([
    import("./businesses.js?v=dates2"),
    import("./assignment-progress.js?v=2"),
  ]);
  if (auth.currentUser?.uid !== user.uid) return;
  sync = createWorkspaceSync({
    uid: user.uid,
    storage: sessionStorage,
    initial: saved,
    read: () => request(user, "GET"),
    write: (record, etag) => request(user, "PUT", record, false, etag),
    publish: (data, rev) => publishPanel(user, data, rev),
    notify: showSync,
  });
  const data = sync.payload ? JSON.parse(sync.payload) : null;
  const workspace = window.startWorkspace(
    data,
    sync.save,
    user.displayName || "Stiven",
    progress,
    teamReview,
  );
  openedUid = user.uid;
  opened = true;
  pending.textContent = "";
  el("retryPanel").hidden = true;
  el("gate").hidden = true;
  document.querySelector(".shell").hidden = false;
  sync.retry();
  import("./role-tasks.js?v=5")
    .then(({ addAssignmentManager }) => {
      if (auth.currentUser?.uid === user.uid) {
        stopTasks = addAssignmentManager(
          app,
          workspace,
          async (email) =>
            collaboratorSlots.get(await emailDigest(email)) === "nexora",
        );
      }
    })
    .catch(() => {
      workspace.receiveAssignments(
        [],
        "Avance parcial. No se pudieron cargar las tareas de Nexora. Recarga el panel.",
      );
    });
}
for (const button of document.querySelectorAll("[data-access]")) {
  button.onclick = () => {
    if (!busy) screen(button.dataset.access);
  };
}
el("retryPanel").onclick = () => (sync ? sync.retry() : location.reload());
el("logout").onclick = async () => {
  if (sync?.pending) await sync.retry();
  if (
    sync?.pending &&
    !confirm(
      "Aún hay cambios pendientes. Vuelve con la misma cuenta en esta pestaña para recuperarlos. ¿Salir?",
    )
  )
    return;
  sync = null;
  await signOut(auth);
  location.replace("./");
};

const ownerDigest =
  "2675cab45e96ab1511349afcd04098663feca8655dabf477c250602b66120057";
const collaboratorSlots = new Map([
  [
    "fdfa84d286b20859462391bedf4848923c4be7a62c5a21064973fd919655cedd",
    "nexora",
  ],
]);
const invitedDigests = new Set([ownerDigest, ...collaboratorSlots.keys()]);
async function emailDigest(email) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(email),
  );
  return [...new Uint8Array(hash)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
async function invited(email) {
  return invitedDigests.has(await emailDigest(email));
}
function friendly(error) {
  if (error.code === "auth/too-many-requests")
    return "Hubo varios intentos. Espera unos minutos y vuelve a probar.";
  if (
    error.code === "auth/network-request-failed" ||
    error instanceof TypeError
  )
    return "No se pudo conectar. Comprueba tu conexión y vuelve a intentar.";
  if (
    error.code === "auth/weak-password" ||
    error.code === "auth/password-does-not-meet-requirements"
  )
    return "Elige una contraseña más larga.";
  if (error.code === "auth/email-already-in-use")
    return "Ya existe una cuenta. Inicia sesión o recupera tu contraseña.";
  if (error.message === "access-denied")
    return "Esta cuenta no tiene acceso al panel.";
  if (
    error.code === "auth/invalid-credential" ||
    error.code === "auth/wrong-password" ||
    error.code === "auth/user-not-found"
  )
    return "Revisa tu usuario y contraseña.";
  return "No se pudo completar la operación. Vuelve a intentarlo.";
}

form.onsubmit = async (event) => {
  event.preventDefault();
  if (busy || !authReady || refreshLoginGuard()) return;
  busy = true;
  el("accessSubmit").disabled = true;
  let checkingCredentials = false;
  const input = el("identifier").value.trim().toLowerCase();
  const identifier = input;
  const email =
    mode === "login" && !identifier.includes("@")
      ? identifier + "@gmail.com"
      : identifier;
  const password = el("password").value;
  notice.textContent = "Un momento…";
  try {
    if (mode === "reset") {
      if (await invited(email)) await sendPasswordResetEmail(auth, email);
      screen("login");
      notice.textContent =
        "Si el correo está registrado, recibirás un enlace. Revisa también Spam.";
    } else if (mode === "register") {
      if (!(await invited(email))) throw new Error("access-denied");
      const { user } = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );
      await sendEmailVerification(user);
      await signOut(auth);
      if (activation) history.replaceState(null, "", location.pathname);
      screen("login");
      notice.textContent =
        "Abre el enlace de verificación en tu correo. Después entra con tu usuario y contraseña.";
    } else {
      checkingCredentials = true;
      if (!(await invited(email))) throw new Error("access-denied");
      const { user } = await signInWithEmailAndPassword(auth, email, password);
      checkingCredentials = false;
      if (getAttempts().blocked) return;
      writeAttempts(emptyAttempts());
      if (!user.emailVerified) {
        await sendEmailVerification(user);
        await signOut(auth);
        notice.textContent =
          "Verifica tu cuenta con el enlace que enviamos a tu correo y vuelve a entrar.";
      } else {
        await openWorkspace(user);
      }
    }
  } catch (error) {
    if (!opened && auth.currentUser) await signOut(auth).catch(() => {});
    const denied = checkingCredentials && (
      error.message === "access-denied" ||
      ["auth/invalid-credential", "auth/invalid-login-credentials",
       "auth/wrong-password", "auth/user-not-found", "auth/invalid-email",
       "auth/user-disabled"].includes(error.code)
    );
    if (denied) recordLoginFailure();
    notice.textContent = friendly(error);
    if (denied && !getAttempts().blocked) {
      const remaining = loginLimit - getAttempts().failures;
      notice.textContent += " Intentos restantes: " + remaining + ".";
    }
  } finally {
    busy = false;
    el("password").value = "";
    refreshLoginGuard();
  }
};

const activation = new URLSearchParams(location.search).get("activar") === "1";
screen(activation ? "register" : "login");
if (activation) {
  el("accessTitle").textContent = "Activar mi cuenta";
  el("accessHint").textContent =
    "Escribe tu Gmail invitado y elige una contraseña de al menos 8 caracteres para SF Community. Te enviaremos un enlace de verificación.";
  el("accessSubmit").textContent = "Activar cuenta";
}
notice.textContent = "Conectando con Firebase…";
try {
  await setPersistence(auth, browserLocalPersistence);
  onAuthStateChanged(auth, async (user) => {
    if (opened && user?.uid !== openedUid) {
      stopTasks();
      document.body.replaceChildren();
      location.replace("./");
      return;
    }
    authReady = true;
    if (busy || opened) return;
    if (refreshLoginGuard()) return;
    if (notice.textContent === "Conectando con Firebase…")
      notice.textContent = "";
    if (user?.emailVerified) {
      busy = true;
      try {
        notice.textContent = "Restaurando tu sesión…";
        if (!user.email || !(await invited(user.email.toLowerCase())))
          throw new Error("access-denied");
        await openWorkspace(user);
      } catch (error) {
        notice.textContent = friendly(error);
        if (
          error.message === "access-denied" ||
          [
            "auth/user-disabled",
            "auth/user-token-expired",
            "auth/invalid-user-token",
          ].includes(error.code)
        ) {
          await signOut(auth).catch(() => {});
        } else {
          notice.textContent =
            "Tu sesión sigue iniciada, pero no se pudo cargar el panel. Reintenta sin introducir tu contraseña.";
          pending.textContent = "No se pudo abrir el panel.";
          el("retryPanel").hidden = false;
        }
      } finally {
        busy = false;
      }
    }
    refreshLoginGuard();
  });
} catch {
  notice.textContent =
    "Permite el almacenamiento del navegador para conservar la sesión y recarga la página.";
  el("retryPanel").hidden = false;
  pending.textContent = "No se pudo activar la sesión persistente.";
}
