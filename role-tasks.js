import {memberPanel, attribution} from "./shared-panel.js?v=5";
import { getDatabase, ref, onValue, push, child, set, remove, update, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

const dbURL = "https://sf-community-4d712-default-rtdb.firebaseio.com";
const inbox = email => "taskAssignments/" + email.replaceAll(".", ",");
const element = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
function button(text, action, cls = "secondary") {
  const node = element("button", text, cls);
  node.type = "button"; node.addEventListener("click", action);
  return node;
}
function statusLine() {
  const p = element("p");
  p.setAttribute("role", "status"); p.setAttribute("aria-live", "polite");
  return p;
}
function taskEntries(snapshot) {
    const data = snapshot.val() || {};
    return Object.entries(data).filter(([, t]) => t && typeof t.project === "string" && typeof t.name === "string" && typeof t.done === "boolean")
      .map(([id,t]) => {
        // The live schema accepts only name, project and done. Keep the project ID in the key.
        const match = /^p([0-9]+)_/.exec(id);
        return [id,{...t,task:t.name,projectId:match?.[1]}];
      });
}
function bindList(app, email, list, status, workspace, controls = []) {
  const database = getDatabase(app, dbURL);
  const path = inbox(email);
  const tasksRef = ref(database, path);
  let available = false, saving = false;
  const beforeUnload = event => {
    if (saving) { event.preventDefault(); event.returnValue = ""; }
  };
  window.addEventListener("beforeunload", beforeUnload);
  const enable = value => { available = value; controls.forEach(c => c.disabled = !value); };
  enable(false);
  const run = async (control, action) => {
    if (!available || saving) return;
    saving = true;
    status.textContent = "Guardando…";
    control.disabled = true;
    try { await action(); status.textContent = ""; }
    catch { status.textContent = "No se pudo guardar. Comprueba los permisos y tu conexión."; }
    finally { saving = false; control.disabled = !available; }
  };
  status.textContent = "Cargando tareas…";
  const stop = onValue(tasksRef, snapshot => {
    enable(true);
    if (!saving) status.textContent = "";
    list.replaceChildren();
    const entries = taskEntries(snapshot);
    if (workspace) {
      const projects = workspace.projectOptions();
      const unlinked = entries.some(([, t]) => projects.filter(p =>
        t.projectId == null ? p.name === t.project : p.id === t.projectId).length !== 1);
      workspace.receiveAssignments(entries, unlinked ? "Hay tareas de Nexora sin proyecto único. Revísalas en Asignar tareas." : "");
    }
    if (!entries.length) list.append(element("p", "No hay tareas asignadas.", "empty"));
    for (const [id, task] of entries) {
      const row = element("div", undefined, "item");
      const info = element("div", undefined, "grow");
      info.append(element("b", task.task), element("p", task.project));
      if (attribution(task)) info.append(element("small", attribution(task)));
      row.append(info, element("span", task.done ? "Completada" : "Pendiente", "tag"));
      const toggle = button(task.done ? "Reabrir" : "Completar", () =>
        run(toggle, () => update(child(tasksRef,id), task.done
          ? {done:false,completedAt:null,byAdmin:null}
          : {done:true,completedAt:serverTimestamp(),byAdmin:true})), "primary");
      if (workspace || !task.done) row.append(toggle);
      if (workspace) {
        const del = button("Quitar", () => {
          if (confirm("¿Retirar esta tarea de Nexora?")) run(del, () => remove(ref(database, path + "/" + id)));
        });
        row.append(del);
      }
      list.append(row);
    }
  }, () => {
    enable(false); list.replaceChildren();
    workspace?.receiveAssignments([], "Avance parcial. No se pudieron consultar las tareas de Nexora.");
    status.textContent = "No se pudieron consultar las tareas. Revisa la configuración de acceso.";
  });
  return { tasksRef, run, stop() {
    stop(); window.removeEventListener("beforeunload", beforeUnload);
  } };
}
export function startAssignedWorkspace(app, email) {
  const db = getDatabase(app,dbURL);
  const tasks = ref(db,inbox(email));
  const panel = memberPanel(id => update(child(tasks,id),{done:true,completedAt:serverTimestamp()}));
  const stopPanel = onValue(ref(db,"sharedPanels/nexora"),snapshot => {
    try {
      const value = snapshot.val();
      if (!value) return panel.setData(null,"Esperando la primera sincronización de Stiven.");
      panel.setData(JSON.parse(value.payload));
    } catch { panel.setData(null,"No se pudo leer el resumen del equipo."); }
  }, () => panel.setData(null,"No se pudo consultar el panel compartido."));
  const stopWork = onValue(tasks,snapshot => panel.setWork(taskEntries(snapshot)),
    () => panel.setWork([],"No se pudieron consultar tus trabajos."));
  return () => {stopWork();stopPanel();panel.stop();};
}
export function addAssignmentManager(app, workspace, isRecipient) {
  const logout = document.getElementById("logout");
  const dialog = element("dialog");
  dialog.id = "assignmentManager";
  const title = element("h2", "Asignar tareas");
  title.id = "assignmentTitle";
  dialog.setAttribute("aria-labelledby", title.id);
  const sub = element("p", "Colaborador: Nexora. Puede consultar el panel y completar sus propios trabajos.");
  const form = element("form");
  const projectLabel = element("label", "Proyecto");
  const project = element("select");
  project.required = true; projectLabel.append(project);
  const taskLabel = element("label", "Nueva tarea asignada");
  const task = element("input");
  task.required = true; task.maxLength = 150; task.placeholder = "Escribe la tarea"; taskLabel.append(task);
  const add = element("button", "Asignar a Nexora", "primary"); add.type = "submit";
  form.append(projectLabel, taskLabel, add);
  const status = statusLine(), list = element("div", undefined, "list");
  const close = button("Cerrar", () => dialog.close());
  const header = element("div", undefined, "head");
  header.append(title, close);
  dialog.append(header, sub, form, status, list);
  document.body.append(dialog);
  let manager, stopped = false;
  const setup = element("form");
  const emailLabel = element("label", "Confirma el correo de Nexora una sola vez");
  const address = element("input");
  address.type = "email"; address.required = true; address.autocomplete = "off";
  address.placeholder = "Correo de la cuenta invitada";
  emailLabel.append(address);
  const connect = element("button", "Vincular a Nexora", "primary");
  connect.type = "submit";
  setup.append(emailLabel, connect);
  form.before(setup);
  form.hidden = true;
  async function link(email, remember) {
    if (manager || stopped) return;
    connect.disabled = true;
    const valid = await isRecipient(email);
    if (stopped) return;
    connect.disabled = false;
    if (!valid) {
      status.textContent = "El correo no coincide con la cuenta de Nexora invitada.";
      return;
    }
    if (remember) workspace.rememberRecipient(email);
    setup.hidden = true; form.hidden = false;
    manager = bindList(app, email, list, status, workspace, [add]);
  }
  setup.onsubmit = event => {
    event.preventDefault();
    link(address.value.trim().toLowerCase(), true);
  };
  if (workspace.recipient) link(workspace.recipient, false);
  else workspace.receiveAssignments([]);

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const selected = workspace.projectOptions().find(p => p.id === project.value);
    const description = task.value.trim();
    if (!manager || !selected || !/^[0-9]+$/.test(selected.id) || !description || selected.name.length > 180) {
      status.textContent = "Selecciona un proyecto válido y escribe la tarea.";
      return;
    }
    await manager.run(add, async () => {
      const key = "p" + selected.id + "_" + push(manager.tasksRef).key;
      await set(child(manager.tasksRef, key), {
        project: selected.name, name: description, done: false
      });
      task.value = "";
    });
  });
  const open = button("Asignar tareas", () => {
    const projects = workspace.projectOptions();
    project.replaceChildren(element("option", "Seleccionar proyecto"));
    project.firstChild.value = "";
    for (const p of projects) {
      const duplicate = projects.some(other => other.id !== p.id && other.name === p.name);
      const option = element("option", duplicate ? p.name + " · " + p.id : p.name);
      option.value = p.id;
      project.append(option);
    }
    dialog.showModal();
  });
  open.id = "sfManageWork";
  logout.before(open);
  return () => { stopped = true; manager?.stop(); };
}
