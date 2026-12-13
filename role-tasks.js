import { getDatabase, ref, onValue, push, set, remove } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

const dbURL = "https://sf-community-4d712-default-rtdb.firebaseio.com";
const slot = "nexora";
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
function bindList(app, list, status, admin, controls = []) {
  const database = getDatabase(app, dbURL);
  const tasksRef = ref(database, "assignedTasks/" + slot);
  let available = false;
  const enable = value => { available = value; controls.forEach(c => c.disabled = !value); };
  enable(false);
  const run = async (control, action) => {
    if (!available) return;
    control.disabled = true;
    try { await action(); status.textContent = ""; }
    catch { status.textContent = "No se pudo guardar. Comprueba los permisos y tu conexión."; }
    finally { control.disabled = !available; }
  };
  status.textContent = "Cargando tareas…";
  const stop = onValue(tasksRef, snapshot => {
    enable(true);
    status.textContent = "";
    list.replaceChildren();
    const data = snapshot.val() || {};
    const entries = Object.entries(data).filter(([, t]) => t && typeof t.project === "string" && typeof t.task === "string" && typeof t.done === "boolean");
    if (!entries.length) list.append(element("p", "No hay tareas asignadas.", "empty"));
    for (const [id, task] of entries) {
      const row = element("div", undefined, "item");
      const info = element("div", undefined, "grow");
      info.append(element("b", task.task), element("p", task.project));
      row.append(info, element("span", task.done ? "Completada" : "Pendiente", "tag"));
      const toggle = button(task.done ? "Reabrir" : "Completar", () =>
        run(toggle, () => set(ref(database, "assignedTasks/" + slot + "/" + id + "/done"), !task.done)), "primary");
      row.append(toggle);
      if (admin) {
        const del = button("Quitar", () => {
          if (confirm("¿Retirar esta tarea de Nexora?")) run(del, () => remove(ref(database, "assignedTasks/" + slot + "/" + id)));
        });
        row.append(del);
      }
      list.append(row);
    }
  }, () => {
    enable(false); list.replaceChildren();
    status.textContent = "No se pudieron consultar las tareas. Revisa la configuración de acceso.";
  });
  return { tasksRef, run, stop };
}
export function startAssignedWorkspace(app, user, logout) {
  document.querySelector(".shell").hidden = true;
  const main = element("main");
  main.id = "assignedWorkspace";
  main.style.cssText = "max-width:850px;margin:0 auto;padding:24px 12px";
  const card = element("section", undefined, "glass body");
  const head = element("div", undefined, "head");
  const titles = element("div");
  titles.append(element("h1", "Mis tareas"), element("p", "Solo las tareas que te asignaron."));
  head.append(titles, button("Salir", logout));
  const status = statusLine(), list = element("div", undefined, "list");
  card.append(head, status, list); main.append(card); document.body.append(main);
  bindList(app, list, status, false);
}
export function addAssignmentManager(app) {
  const logout = document.getElementById("logout");
  const dialog = element("dialog");
  dialog.id = "assignmentManager";
  const title = element("h2", "Asignar tareas");
  const sub = element("p", "Colaborador: Nexora. Solo recibirá el nombre del proyecto, la tarea y su estado.");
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
  dialog.append(title, sub, form, status, list, close);
  document.body.append(dialog);
  const manager = bindList(app, list, status, true, [add]);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const name = project.value, description = task.value.trim();
    if (!name || !description || name.length > 150) return;
    await manager.run(add, async () => {
      await set(push(manager.tasksRef), {project: name, task: description, done: false});
      task.value = "";
    });
  });
  const open = button("Asignar tareas", () => {
    const projects = window.sfAssignmentProjects?.() || [];
    project.replaceChildren(element("option", "Seleccionar proyecto"));
    project.firstChild.value = "";
    for (const p of projects) {
      const option = element("option", p); option.value = p; project.append(option);
    }
    dialog.showModal();
  });
  logout.before(open);
}
