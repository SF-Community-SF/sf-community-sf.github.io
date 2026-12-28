import { limaDay } from "./lima.js";
async function assist(open) {
  const prompt = document.getElementById("aiPrompt"),
    status = document.getElementById("aiStatus");
  const text = prompt.value;
  const link = document.createElement("a");
  link.href =
    document.getElementById("aiModel").value === "chatgpt"
      ? "https://chatgpt.com/"
      : "https://claude.ai/";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Abrir asistente";
  if (text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      prompt.focus();
      prompt.select();
      status.textContent = "Copia el texto seleccionado manualmente. ";
      if (open) status.append(link);
      return;
    }
    status.textContent = "Mensaje copiado. ";
  } else status.textContent = open ? "" : "Escribe un mensaje para copiarlo.";
  if (open && status.isConnected) {
    status.append("Si no se abre la pestaña, pulsa aquí. ", link);
    link.click();
  }
}

window.startWorkspace = function (
  initial,
  persist,
  accountName,
  { indexAssignments, projectStatus },
  teamReview,
) {
  const $ = (id) => document.getElementById(id);
  const defaults = {
    projects: [
      { id: 1, name: "SF Community", category: "Desarrollo web", done: false },
      { id: 2, name: "Identidad visual de SF", category: "Diseño", done: true },
    ],
    tasks: [],
    activity: [],
    name: accountName,
  };
  let db = initial || defaults;
  let teamTasks = [],
    assignments = new Map(),
    assignmentWarning = "Cargando tareas de Nexora…";
  const status = (p) => projectStatus(p, assignments);
  const projectOptions = () =>
    db.projects.map(({ id, name }) => ({ id: String(id), name }));
  function receiveAssignments(entries, warning = "") {
    teamTasks = entries;
    assignments = indexAssignments(db.projects, entries);
    if (view === "tasks") {
      assignmentWarning = warning;
      render();
      return;
    }
    assignmentWarning = warning;
    if (view !== "projects" && view !== "home") return;
    if (view === "home" && !$("content").querySelector(".sf-home")) return;
    const drafts = [...$("content").querySelectorAll("[data-step-add]")].map(
      (button) => {
        const input = $("step-" + button.dataset.stepAdd);
        return {
          id: input.id,
          open: input.closest("details").open,
          value: input.value,
          focus: input === document.activeElement,
          start: input.selectionStart,
          end: input.selectionEnd,
        };
      },
    );
    render();
    for (const draft of drafts) {
      const input = $(draft.id);
      if (!input) continue;
      input.closest("details").open = draft.open;
      input.value = draft.value;
      if (draft.focus) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(draft.start, draft.end);
      }
    }
  }
  db.name =
    typeof db.name === "string" && db.name.trim()
      ? db.name.trim().slice(0, 50)
      : accountName.slice(0, 50);
  let view = "home",
    mode = "projects";
  // The notice belongs to this workspace session, not to a shared account or database.
  let policyRemaining = 5000;
  let policyLastVisible = null;
  let policyDismissed = false;
  let policyClock;
  function syncPolicyNotice() {
    const now = performance.now();
    if (policyLastVisible !== null)
      policyRemaining = Math.max(0, policyRemaining - (now - policyLastVisible));
    const box = $("sfPolicyNotice");
    const visible = view === "home" && !policyDismissed && box &&
      !document.querySelector(".shell").hidden && !document.hidden;
    policyLastVisible = visible && policyRemaining > 0 ? now : null;
    if (box) {
      const wait = box.querySelector("[data-policy-wait]");
      const close = box.querySelector("[data-policy-dismiss]");
      const ready = policyRemaining <= 0;
      if (wait) {
        wait.hidden = ready;
        if (!ready) wait.textContent = "Cerrar en " + Math.ceil(policyRemaining / 1000) + " s";
      }
      if (close) {
        close.hidden = !ready;
        close.disabled = !ready;
      }
    }
    if (policyRemaining <= 0 && policyClock) {
      clearInterval(policyClock);
      policyClock = null;
    }
  }
  function policyNotice() {
    if (policyDismissed)
      return '<div class="sf-policy-reopen"><button type="button" data-policy-reopen class="secondary"><span aria-hidden="true">!</span> Ver aviso de uso responsable</button></div>';
    const ready = policyRemaining <= 0;
    return '<aside id="sfPolicyNotice" class="sf-console-policy" aria-label="Aviso de uso responsable"><div class="sf-policy-header"><span class="sf-policy-icon" aria-hidden="true">!</span><div class="sf-policy-title"><strong>Aviso de uso responsable</strong><small>Información confidencial · normas de acceso</small></div><span class="sf-policy-wait" data-policy-wait' + (ready ? " hidden" : "") + '>Cerrar en ' + Math.ceil(policyRemaining / 1000) + ' s</span><button type="button" class="sf-policy-close" data-policy-dismiss' + (ready ? "" : " hidden disabled") + ' aria-label="Cerrar aviso de uso responsable"><span aria-hidden="true">×</span> Cerrar</button></div><p>SF Community es una plataforma exclusiva para trabajadores y miembros autorizados que manejan información sensible. Cada usuario es responsable del uso de sus permisos. Cualquier intento de divulgar información confidencial sin autorización dará lugar a la revocación inmediata del acceso y podrá conllevar sanciones o restricciones adicionales según las normas internas. Usa la plataforma correctamente y cumple con tus tareas.</p></aside>';
  }
  policyClock = setInterval(syncPolicyNotice, 200);
  document.addEventListener("visibilitychange", syncPolicyNotice);
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  function save() {
    persist(JSON.stringify(db));
  }
  function log(t) {
    db.activity.unshift({ text: t, date: new Date().toISOString() });
    db.activity = db.activity.slice(0, 100);
  }
  function head(title, sub, action = "") {
    return (
      '<div class="head"><div><h1>' +
      title +
      "</h1><p>" +
      sub +
      "</p></div>" +
      action +
      "</div>"
    );
  }
  function addButton(k) {
    return (
      '<button class="primary" data-add="' +
      k +
      '">＋ ' +
      (k === "projects" ? "Nuevo proyecto" : "Nueva tarea") +
      "</button>"
    );
  }
  function projectDetail(x) {
    const { steps, shared, n, total, pct, known } = status(x);
    const id = esc(x.id);
    return (
      '<div class="project-progress"><b>Avance del proyecto</b><span>' +
      (known ? pct + "%" : "Sin evaluar") +
      "</span></div>" +
      '<div class="progress-track"><div style="width:' +
      pct +
      '%"></div></div><p>' +
      n +
      " de " +
      total +
      " actividades completadas</p>" +
      "<h2>Avances y pendientes</h2>" +
      steps
        .map(
          (t, i) =>
            '<label class="project-step"><input type="checkbox" class="check" data-step="' +
            id +
            ":" +
            i +
            '" ' +
            (t.done ? "checked" : "") +
            "><span>" +
            esc(t.name) +
            '</span><span class="tag">' +
            (t.done ? "Completado" : "Pendiente") +
            '</span><button type="button" class="del" data-step-delete="' +
            id +
            ":" +
            i +
            '" aria-label="Eliminar actividad">×</button></label>',
        )
        .join("") +
      shared
        .map(
          (t) =>
            '<div class="project-step sf-shared"><span aria-hidden="true">' +
            (t.done ? "✓" : "○") +
            "</span><span>" +
            esc(t.name) +
            '<small>Nexora</small></span><span class="tag">' +
            (t.done ? "Completada" : "Pendiente") +
            "</span></div>",
        )
        .join("") +
      (!total ? "<p>Agrega actividades para calcular el avance.</p>" : "") +
      '<div class="airow"><input class="search" id="step-' +
      id +
      '" placeholder="Añadir actividad pendiente" maxlength="150"><button class="nexora-card-button" data-step-add="' +
      id +
      '">＋ Añadir</button></div>' +
      '<p class="ainote">El avance incluye las actividades del proyecto y los trabajos asignados a Nexora.</p>' +
      '<button class="secondary" type="button" data-delete="projects:' +
      id +
      '">Eliminar proyecto</button>'
    );
  }
  function refreshProject(id) {
    render();
    const input = $("step-" + id);
    if (input) {
      input.closest("details").open = true;
    }
  }
  function rows(k, limit = 100) {
    const q = $("search").value.toLowerCase();
    let a = db[k]
      .filter((x) => x.name.toLowerCase().includes(q))
      .slice(0, limit);
    if (k === "projects" && view === "projects")
      return (
        '<div class="list">' +
        (a
          .map(
            (x) =>
              '<details class="item project-only"><summary><div class="grow"><b>' +
              esc(x.name) +
              "</b><br><small>" +
              esc(x.category || "Proyecto") +
              '</small></div><span class="project-chevron">⌄</span></summary><div class="project-detail">' +
              projectDetail(x) +
              "</div></details>",
          )
          .join("") || '<div class="empty">No hay proyectos.</div>') +
        "</div>"
      );
    return (
      '<div class="list">' +
      (a
        .map(
          (x) =>
            '<div class="item"><label class="task-toggle-target"><input type="checkbox" class="check" aria-label="Marcar completado" data-toggle="' +
            k +
            ":" +
            x.id +
            '" ' +
            (x.done ? "checked" : "") +
            '></label><div class="grow"><b class="' +
            (x.done ? "done" : "") +
            '">' +
            esc(x.name) +
            "</b>" +
            "<br><small>" +
            esc(x.category || "Tarea personal") +
            '</small></div><span class="tag">' +
            (x.done ? "Completado" : "Pendiente") +
            '</span><button class="del" data-delete="' +
            k +
            ":" +
            x.id +
            '" aria-label="Eliminar">×</button></div>',
        )
        .join("") || '<div class="empty">No hay elementos.</div>') +
      "</div>"
    );
  }
  function sfHome(db, esc, businesses, q) {
    const projects = db.projects,
      tasks = db.tasks,
      activities = db.activity;
    const ps = projects.map((p) => ({ p, ...status(p) }));
    const pending = tasks.filter((t) => !t.done),
      finished = ps.filter((x) => x.complete).length,
      doneTasks = tasks.filter((t) => t.done).length;
    const allCount = projects.length + tasks.length,
      allDone = finished + doneTasks,
      pct = allCount ? Math.round((allDone / allCount) * 100) : 0;
    const query = q.trim().toLowerCase(),
      match = (x) =>
        String(x.name || "")
          .toLowerCase()
          .includes(query);
    const dayKey = (d) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Lima",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(d);
    const now = new Date(),
      days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getTime() - (6 - i) * 86400000);
        return {
          label: new Intl.DateTimeFormat("es-PE", {
            timeZone: "America/Lima",
            weekday: "short",
          }).format(d),
          count: activities.filter((a) => {
            const dt = new Date(a.date);
            return Number.isFinite(dt.getTime()) && dayKey(dt) === dayKey(d);
          }).length,
        };
      });
    const max = Math.max(1, ...days.map((d) => d.count)),
      weekly = days.reduce((a, d) => a + d.count, 0);
    const nav = (v, label, primary = false) =>
      '<button type="button" class="' +
      (primary ? "primary" : "secondary") +
      '" data-sf-nav="' +
      v +
      '">' +
      label +
      "</button>";
    const add = (k, label) =>
      '<button type="button" class="secondary" data-add="' +
      k +
      '">' +
      label +
      "</button>";
    const metric = (label, value, detail, icon) =>
      '<article class="sf-metric"><span class="sf-metric-icon" aria-hidden="true">' +
      icon +
      "</span><p>" +
      label +
      "</p><strong>" +
      value +
      "</strong><small>" +
      detail +
      "</small></article>";
    const projectRows = ps
      .filter((x) => match(x.p))
      .slice(0, 6)
      .map(
        (x) =>
          '<button class="sf-project-row" type="button" data-sf-project="' +
          esc(x.p.id) +
          '" data-progress-state="' + (x.complete ? "done" : x.known ? "active" : "unknown") +
          '"><span class="sf-project-mark" aria-hidden="true">▱</span><span class="sf-project-info"><b>' +
          esc(x.p.name) +
          "</b><small>" +
          esc(x.p.category || "Proyecto") +
          " · " +
          (x.total
            ? x.n + " de " + x.total + " actividades"
            : x.complete
              ? "Completado"
              : "Sin actividades") +
          '</small><span class="sf-track"><span style="width:' +
          x.pct +
          '%"></span></span></span><span class="sf-project-pct">' +
          (x.known ? x.pct + "%" : "—") +
          '</span><span aria-hidden="true">›</span></button>',
      )
      .join("");
    const taskRows = pending
      .filter(match)
      .slice(0, 5)
      .map(
        (t) =>
          '<label class="sf-task-row"><input type="checkbox" class="check" data-toggle="tasks:' +
          esc(t.id) +
          '"><span>' +
          esc(t.name) +
          "</span></label>",
      )
      .join("");
    const recent = activities
      .slice(0, 5)
      .map((a) => {
        const date = new Date(a.date);
        return (
          '<div class="sf-event"><span aria-hidden="true"></span><div><b>' +
          esc(a.text) +
          "</b><small>" +
          esc(
            Number.isFinite(date.getTime())
              ? date.toLocaleString("es-PE", {
                  timeZone: "America/Lima",
                  dateStyle: "medium",
                  timeStyle: "short",
                })
              : "Fecha no disponible",
          ) +
          "</small></div></div>"
        );
      })
      .join("");
    return (
      '<div class="sf-home"><section class="sf-welcome sf-console-welcome sf-hud"><div class="sf-console-strip"><span><i aria-hidden="true"></i> SF / CENTRAL DE OPERACIONES</span><span class="sf-console-badge">ACCESO ADMINISTRATIVO</span></div><div class="sf-console-heading"><span class="sf-eyebrow">CONSOLA / RESUMEN OPERATIVO</span><h1>Hola, ' +
      esc(db.name) +
      '</h1><p class="sf-console-date">' +
      esc(
        now.toLocaleDateString("es-PE", {
          timeZone: "America/Lima",
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
      ) +
      '</p><div class="sf-hud-meta"><span><b>' + projects.length + '</b> PROYECTOS</span><span><b>' + pending.length + '</b> PENDIENTES</span></div></div><div class="sf-hud-telemetry"><img class="sf-hud-logo" src="assets/sf-logo.webp" alt="SF" width="64" height="64"><div class="sf-hud-reading"><span>AVANCE GLOBAL</span><div class="sf-hud-dial" style="--sf-score:' + pct + '%" role="img" aria-label="Avance global: ' + pct + ' por ciento"><div><strong>' + pct + '<small>%</small></strong></div></div><span>' + allDone + '/' + allCount + ' FINALIZADOS</span></div></div>' + policyNotice() + '<div class="sf-console-actionbar"><span class="sf-action-caption">OPERACIONES / CREAR</span><div class="sf-quick sf-console-actions">' +
      add("projects", "＋ Proyecto") +
      add("tasks", "＋ Tarea") +
      '<button class="primary" data-biz-action="new" data-biz-value="">＋ Empresa</button></div></div></section><div class="sf-metrics">' +
      metric(
        "Proyectos activos",
        projects.length - finished,
        projects.length + " proyectos en total",
        "▱",
      ) +
      metric(
        "Proyectos completados",
        finished,
        "Según avance registrado",
        "✓",
      ) +
      metric(
        "Tareas pendientes",
        pending.length,
        doneTasks + " tareas completadas",
        "◷",
      ) +
      metric(
        "Avance global",
        pct + "%",
        allDone + " de " + allCount + " elementos finalizados",
        "◉",
      ) +
      '</div><div class="sf-dashboard-grid"><section class="sf-panel"><div class="sf-panel-head"><div><h2>Mis proyectos</h2><p>Avance según actividades registradas</p></div>' +
      nav("projects", "Ver todos") +
      "</div>" +
      (projectRows || '<p class="sf-empty">No hay proyectos que mostrar.</p>') +
      '</section><section class="sf-panel"><div class="sf-panel-head"><div><h2>Próximas acciones</h2><p>' +
      pending.length +
      " tareas pendientes</p></div>" +
      nav("tasks", "Mis trabajos") +
      "</div>" +
      (taskRows ||
        '<p class="sf-empty">' +
          (query
            ? "No hay tareas que coincidan."
            : "No tienes tareas pendientes.") +
          "</p>") +
      '<div class="sf-panel-actions">' +
      add("tasks", "＋ Añadir tarea") +
      '</div></section></div><div class="sf-dashboard-grid"><section class="sf-panel"><div class="sf-panel-head"><div><h2>Actividad de los últimos 7 días</h2><p>' +
      weekly +
      ' acciones registradas</p></div></div><div class="sf-week" aria-label="Actividad semanal">' +
      days
        .map(
          (d) =>
            '<div class="sf-day"><b>' +
            d.count +
            '</b><div class="sf-bar-slot"><span style="height:' +
            (d.count / max) * 100 +
            '%"></span></div><small>' +
            esc(d.label) +
            "</small></div>",
        )
        .join("") +
      '</div></section><section class="sf-panel"><div class="sf-panel-head"><div><h2>Actividad reciente</h2><p>Historial de tu espacio</p></div>' +
      nav("activity", "Historial") +
      "</div>" +
      (recent || '<p class="sf-empty">Aún no hay actividad registrada.</p>') +
      '</section></div><div class="sf-finance">' +
      businesses.summary() +
      '<div class="sf-panel-actions">' +
      nav("businessFinance", "Finanzas generales") +
      nav("nexora", "Consultar Nexora Store", true) +
      '</div></div><section class="sf-shortcuts"><h2>Accesos rápidos</h2><div class="sf-quick">' +
      nav("companies", "Mis empresas") +
      nav("bookmarks", "Mis enlaces") +
      nav("team", "Equipo") +
      nav("ai", "SF Intelligence") +
      nav("settings", "Configuración") +
      "</div></section></div>"
    );
  }
  function savedLinks() {
    if (view !== "privacy")
      return Array.isArray(db.sfBookmarks) ? db.sfBookmarks : [];
    if (Array.isArray(db.sfSources)) return db.sfSources;
    const options = [
      {
        id: "google-security",
        name: "Google · Seguridad de la cuenta",
        url: "https://myaccount.google.com/security-checkup",
      },
      {
        id: "google-removal",
        name: "Google · Retirada de datos personales",
        url: "https://support.google.com/websearch/answer/9673730?hl=es",
      },
      {
        id: "cisa",
        name: "CISA · Seguridad digital",
        url: "https://www.cisa.gov/secure-our-world",
      },
    ];
    const ids = Array.isArray(db.sfResourceIds) ? db.sfResourceIds : [];
    return options.filter((x) => ids.includes(x.id));
  }
  function saveLinks(links) {
    if (view === "privacy") db.sfSources = links;
    else db.sfBookmarks = links;
    save();
    render();
  }
  function bookmarkUrl(raw) {
    try {
      const u = new URL(raw.trim());
      return ["http:", "https:"].includes(u.protocol) &&
        !u.username &&
        !u.password &&
        u.href.length <= 1200
        ? u.href
        : "";
    } catch {
      return "";
    }
  }
  function bookmarksPage() {
    const sources = view === "privacy",
      links = savedLinks();
    const q = $("search").value.trim().toLowerCase();
    const title = sources
      ? head(
          "Privacidad",
          "Revisa tu huella digital y protege tu información personal.",
        )
      : head(
          "Mis enlaces",
          "Favoritos personales de tu espacio de trabajo.",
          '<button type="button" class="primary" id="sfBookmarkAdd">＋ Fuente</button>',
        );
    return (
      title +
      '<section class="nx-section">' +
      (sources ? "<h2>Añadir fuente</h2>" : "") +
      '<form id="sfBookmarkForm" ' +
      (sources ? 'class="sf-source-entry"' : "hidden") +
      ">" +
      '<input type="hidden" id="sfBookmarkId">' +
      '<label>Nombre del enlace<input class="search" id="sfBookmarkName" required maxlength="80" placeholder="Nombre de la página"></label>' +
      '<label>URL<input class="search" type="url" id="sfBookmarkUrl" required maxlength="1200" placeholder="https://ejemplo.com"></label>' +
      '<label>URL del logo (opcional)<input class="search" type="url" id="sfBookmarkLogo" maxlength="1200" placeholder="https://ejemplo.com/logo.png"></label>' +
      '<div class="airow"><button type="submit" id="sfBookmarkSubmit" class="primary">' +
      (sources ? "＋ Fuente" : "Guardar fuente") +
      "</button>" +
      '<button type="button" id="sfBookmarkCancel" class="secondary" ' +
      (sources ? "hidden" : "") +
      ">Cancelar</button></div>" +
      '<p role="status" id="sfBookmarkError"></p></form>' +
      '<div class="biz-grid">' +
      (links
        .filter((x) => String(x.name).toLowerCase().includes(q))
        .map((x) => {
          const url = bookmarkUrl(String(x.url || "")),
            logo = bookmarkUrl(String(x.logo || ""));
          return (
            '<article class="biz-company"><div class="biz-company-top">' +
            (logo && logo.startsWith("https:")
              ? '<img class="sf-bookmark-logo" src="' +
                esc(logo) +
                '" alt="" loading="lazy" referrerpolicy="no-referrer">'
              : '<span class="biz-symbol" aria-hidden="true">' +
                esc(String(x.name).slice(0, 1).toUpperCase()) +
                "</span>") +
            '<div class="grow"><h2>' +
            esc(x.name) +
            "</h2><p>" +
            esc(url) +
            '</p></div></div><div class="airow">' +
            (url
              ? '<a class="secondary" href="' +
                esc(url) +
                '" target="_blank" rel="noopener noreferrer">Abrir ↗</a>'
              : "") +
            '<button type="button" class="secondary" data-sf-bookmark-edit="' +
            esc(x.id) +
            '">Editar</button><button type="button" class="secondary" data-sf-bookmark-delete="' +
            esc(x.id) +
            '">Eliminar</button></div></article>'
          );
        })
        .join("") || '<p class="empty">No hay enlaces para mostrar.</p>') +
      "</div></section>"
    );
  }
  function openBookmark(x) {
    const form = $("sfBookmarkForm");
    form.hidden = false;
    if (view === "privacy") {
      $("sfBookmarkSubmit").textContent = "Guardar cambios";
      $("sfBookmarkCancel").hidden = false;
    }
    $("sfBookmarkId").value = x?.id || "";
    $("sfBookmarkName").value = x?.name || "";
    $("sfBookmarkUrl").value = x?.url || "";
    $("sfBookmarkLogo").value = x?.logo || "";
    $("sfBookmarkError").textContent = "";
    $("sfBookmarkName").focus();
  }
  function render() {
    updateProfileHeader();
    let p = db.projects,
      t = db.tasks,
      all = [...p, ...t],
      done = all.filter((x) => x.done).length,
      pct = all.length ? Math.round((done / all.length) * 100) : 0;
    let h = "";
    if (view === "home") {
      h = sfHome(db, esc, businesses, $("search").value);
    } else if (
      ["companies", "business", "businessFinance", "team"].includes(view)
    ) {
      h = businesses.render(view);
    } else if (view === "projects" || view === "tasks") {
      h =
        head(
          view === "projects" ? "Mis proyectos" : "Mis trabajos",
          "Organiza tu espacio de trabajo.",
          addButton(view),
        ) +
        (view === "tasks"
          ? teamReview(teamTasks, $("search").value) + "<h2>Mis tareas</h2>"
          : "") +
        rows(view);
    } else if (view === "nexora") {
      const sales = db.nexoraSales || [],
        today = limaDay(),
        month = today.slice(0, 7),
        filtered = sales.filter((x) => x.date.slice(0, 7) === month),
        sum = (k) => filtered.reduce((a, x) => a + Number(x[k] || 0), 0),
        money = (n) => "S/ " + n.toFixed(2);
      h =
        head(
          "Nexora Store",
          "Empresa · Centro de control de la tienda",
          '<a class="secondary" href="https://nexorastoresf.github.io/" target="_blank" rel="noopener noreferrer">Abrir tienda ↗</a>',
        ) +
        '<section id="nexoraLive" aria-label="Datos de Nexora" style="margin-bottom:22px"><p>Cargando conexión con Nexora…</p></section><details><summary style="cursor:pointer;padding:12px 0;font-weight:700">Registro financiero manual (independiente de Nexora)</summary><div class="grid">' +
        [
          ["Ventas", filtered.length],
          ["Ingresos", money(sum("revenue"))],
          ["Costos", money(sum("cost"))],
          ["Ganancia bruta", money(sum("revenue") - sum("cost"))],
        ]
          .map(
            (x) =>
              '<div class="tile"><p>' +
              x[0] +
              '</p><div class="num" style="font-size:clamp(18px,2vw,28px)">' +
              x[1] +
              "</div></div>",
          )
          .join("") +
        '</div><p class="ainote">Registro manual independiente. No se suma a las ventas sincronizadas. La ganancia bruta no incluye otros gastos.</p><br><div class="aibox"><h2>Registrar venta</h2><div class="airow"><label>Fecha <input class="search" type="date" id="saleDate" value="' +
        today +
        '"></label><label>Ingreso (S/) <input class="search" type="number" min="0" step="0.01" id="saleRevenue" placeholder="0.00"></label><label>Costo (S/) <input class="search" type="number" min="0" step="0.01" id="saleCost" placeholder="0.00"></label><button class="primary" id="saleSave">Guardar venta</button></div><p id="saleStatus" role="status"></p></div><br><h2>Historial de ventas</h2><div class="list">' +
        (sales
          .slice()
          .reverse()
          .map(
            (x) =>
              '<div class="item"><div class="grow"><b>' +
              esc(x.date) +
              "</b><br><small>Ingreso " +
              money(x.revenue) +
              " · Costo " +
              money(x.cost) +
              '</small></div><span class="tag">' +
              money(x.revenue - x.cost) +
              '</span><button class="del" data-sale-delete="' +
              x.id +
              '" aria-label="Eliminar venta">×</button></div>',
          )
          .join("") || '<div class="empty">Sin ventas registradas.</div>') +
        "</div></details>";
    } else if (view === "ai") {
      h =
        head(
          "SF Intelligence",
          "Tu espacio para trabajar con inteligencia artificial.",
        ) +
        '<div class="aihero"><img src="assets/sf-logo.webp" alt="SF"><h2>¿En qué te ayudo, ' +
        esc(db.name) +
        '?</h2><p>Programa, organiza tus ideas y desarrolla tus proyectos.</p><div class="aisuggestions"><button data-prompt="Ayúdame a organizar mis proyectos.">Organizar proyectos</button><button data-prompt="Ayúdame a programar mi página web.">Programar</button><button data-prompt="Dame ideas para un nuevo proyecto.">Crear ideas</button></div></div><div class="aibox"><div class="airow"><label for="aiModel">Asistente</label><select id="aiModel"><option value="chatgpt">ChatGPT · OpenAI</option><option value="claude">Claude · Anthropic</option></select><span class="tag">Acceso externo</span></div><textarea id="aiPrompt" placeholder="Escribe tu mensaje..."></textarea><div class="airow"><button class="primary" id="aiOpen">Abrir asistente ↗</button><button class="secondary" id="aiCopy">Copiar mensaje</button></div><p class="ainote" id="aiStatus" role="status">La conexión API aún no está configurada. Puedes copiar tu mensaje y abrir el asistente oficial para continuar allí.</p></div>';
    } else if (view === "privacy" || view === "bookmarks") {
      h = bookmarksPage();
    } else if (view === "activity") {
      h =
        head("Actividad", "Historial de cambios realizados en tu cuenta.") +
        '<div class="list">' +
        (db.activity
          .map(
            (a) =>
              '<div class="item"><div class="grow">' +
              esc(a.text) +
              "<br><small>" +
              new Date(a.date).toLocaleString("es-PE") +
              "</small></div></div>",
          )
          .join("") || '<div class="empty">Todavía no hay actividad.</div>') +
        "</div>";
    } else {
      h =
        head("Configuración", "Personaliza tu espacio SF.") +
        '<div class="item"><div class="grow"><b>Mi perfil</b><p>Cambia tu nombre visible y tu foto de perfil.</p><button class="primary" id="saveProfile">Editar perfil</button></div></div><br><div class="item"><div class="grow"><b>Animación del fondo</b><p>Ondas luminosas, degradados dinámicos y partículas flotantes.</p></div><button class="secondary" id="toggleAurora" type="button" aria-pressed="' +
        String(db.backgroundMotion !== false) +
        '">' +
        (db.backgroundMotion === false ? "Activar" : "Pausar") +
        '</button></div><br><a class="secondary" href="./?vista=portafolio">Ver portafolio original ↗</a><p style="margin-top:18px">Tu sesión está protegida con Firebase.</p>';
    }
    if (
      (view === "home" || view === "projects" || view === "tasks") &&
      assignmentWarning
    )
      h =
        '<p class="sf-assignment-warning" role="status">' +
        esc(assignmentWarning) +
        "</p>" +
        h;
    $("content").innerHTML = h;
    syncPolicyNotice();
    renderProjectNav();
    const live = $("nexoraLive");
    if (live) {
      const mountNexora = (element) =>
        window.sfNexoraLive.mount(element, db.nexoraFinance || {}, (next) => {
          db.nexoraFinance = next;
          save();
        });
      if (window.sfNexoraLive) mountNexora(live);
      else
        import("./nexora-live.js?v=privacy2")
          .then(() => {
            const current = $("nexoraLive");
            if (current) mountNexora(current);
          })
          .catch(() => {
            const current = $("nexoraLive");
            if (current)
              current.textContent =
                "No se pudo cargar la conexión con Nexora. Recarga el panel.";
          });
    } else window.sfNexoraLive?.unmount();
  }
  function renderProjectNav() {
    const el = $("projectSubnav");
    el.innerHTML =
      db.projects
        .map(
          (p) =>
            '<button data-project-open="' +
            esc(p.id) +
            '" title="' +
            esc(p.name) +
            '"><span class="project-dot" aria-hidden="true"></span><span class="project-label">' +
            esc(p.name) +
            "</span></button>",
        )
        .join("") || "<p>Sin proyectos</p>";
  }
  function go(v) {
    view = v;
    document
      .querySelectorAll("[data-view]")
      .forEach((b) =>
        b.classList.toggle(
          "active",
          b.dataset.view === v ||
            (["business", "nexora"].includes(v) &&
              b.dataset.view === "companies"),
        ),
      );
    render();
  }
  $("nav").onclick = (e) => {
    if (e.target.closest("#projectExpand")) {
      if ($("sfMore").getClientRects().length) {
        $("search").value = "";
        go("projects");
        return;
      }
      const b = $("projectExpand"),
        open = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", String(open));
      $("projectSubnav").classList.toggle("hidden", !open);
      if (open) go("projects");
      return;
    }
    const p = e.target.closest("[data-project-open]");
    if (p) {
      $("search").value = "";
      go("projects");
      const input = $("step-" + p.dataset.projectOpen);
      if (input) {
        const detail = input.closest("details");
        detail.open = true;
        detail.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      return;
    }
    let b = e.target.closest("[data-view]");
    if (b) go(b.dataset.view);
  };
  document.querySelector(".sf-tracking-nav").onclick = (e) => {
    const b = e.target.closest("[data-view]");
    if (b) {
      $("search").value = "";
      go(b.dataset.view);
    }
  };
  document.querySelector(".nav.external").addEventListener("click", (e) => {
    if (e.target.closest('[data-view="bookmarks"]')) {
      $("search").value = "";
      go("bookmarks");
    }
  });
  $("content").addEventListener("click", (e) => {
    if (!["bookmarks", "privacy"].includes(view)) return;
    const b = e.target.closest("button");
    if (!b) return;
    if (b.id === "sfBookmarkAdd") openBookmark();
    if (b.id === "sfBookmarkCancel") {
      if (view === "privacy") render();
      else $("sfBookmarkForm").hidden = true;
    }
    if (b.dataset.sfBookmarkEdit)
      openBookmark(savedLinks().find((x) => x.id === b.dataset.sfBookmarkEdit));
    if (b.dataset.sfBookmarkDelete && confirm("¿Eliminar este enlace?")) {
      saveLinks(
        savedLinks().filter((x) => x.id !== b.dataset.sfBookmarkDelete),
      );
    }
  });
  $("content").addEventListener("submit", (e) => {
    if (
      e.target.id !== "sfBookmarkForm" ||
      !["bookmarks", "privacy"].includes(view)
    )
      return;
    e.preventDefault();
    const name = $("sfBookmarkName").value.trim(),
      url = bookmarkUrl($("sfBookmarkUrl").value);
    const rawLogo = $("sfBookmarkLogo").value.trim(),
      logo = rawLogo ? bookmarkUrl(rawLogo) : "";
    const msg = $("sfBookmarkError");
    if (!name || !url || (rawLogo && (!logo || !logo.startsWith("https:")))) {
      msg.textContent =
        "Escribe un nombre y una URL HTTP o HTTPS válida. El logo debe usar HTTPS.";
      return;
    }
    const id = $("sfBookmarkId").value,
      links = savedLinks();
    if (view === "bookmarks" && !id && links.length >= 50) {
      msg.textContent = "Límite de 50 favoritos.";
      return;
    }
    const item = {
      id: id || crypto.randomUUID(),
      name: name.slice(0, 80),
      url,
      logo,
    };
    $("search").value = "";
    saveLinks(
      id ? links.map((x) => (x.id === id ? item : x)) : [...links, item],
    );
  });
  $("search").oninput = () => render();
  $("content").onclick = (e) => {
    if (e.target.closest("[data-policy-dismiss]")) {
      syncPolicyNotice();
      if (policyRemaining > 0) return;
      policyDismissed = true;
      render();
      $("content").querySelector("[data-policy-reopen]")?.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest("[data-policy-reopen]")) {
      policyDismissed = false;
      render();
      $("content").querySelector("[data-policy-dismiss]")?.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest("[data-manage-work]")) {
      $("sfManageWork")?.click();
      return;
    }
    const quick = e.target.closest("[data-sf-nav]");
    if (quick) {
      $("search").value = "";
      go(quick.dataset.sfNav);
      return;
    }
    const project = e.target.closest("[data-sf-project]");
    if (project) {
      $("search").value = "";
      go("projects");
      const input = $("step-" + project.dataset.sfProject);
      if (input) {
        const detail = input.closest("details");
        detail.open = true;
        detail.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      return;
    }
    if (businesses.click(e)) return;
    let a = e.target.closest("[data-add]"),
      d = e.target.closest("[data-delete]");
    if (a) {
      mode = a.dataset.add;
      $("modalTitle").textContent =
        mode === "projects" ? "Nuevo proyecto" : "Nueva tarea";
      $("typeLabel").classList.toggle("hidden", mode === "tasks");
      $("form").reset();
      $("modal").showModal();
    }
    if (d) {
      let [k, id] = d.dataset.delete.split(":");
      let x = db[k].find((x) => x.id == id);
      if (
        x &&
        confirm(
          k === "projects"
            ? "¿Eliminar el proyecto «" +
                x.name +
                "» y sus actividades? Se conservarán las empresas, las ventas y los trabajos asignados."
            : "¿Eliminar " + x.name + "?",
        )
      ) {
        db[k] = db[k].filter((x) => x.id != id);
        log("Eliminaste " + x.name);
        save();
        render();
      }
    }
    if (e.target.dataset.stepAdd) {
      let id = e.target.dataset.stepAdd,
        x = db.projects.find((p) => String(p.id) === id),
        input = $("step-" + id),
        name = input.value.trim();
      if (x && name) {
        (x.steps || (x.steps = [])).push({ name, done: false });
        log("Agregaste una actividad a " + x.name);
        save();
        refreshProject(id);
      }
      return;
    }
    if (e.target.dataset.stepDelete) {
      e.preventDefault();
      let [id, i] = e.target.dataset.stepDelete.split(":"),
        x = db.projects.find((p) => String(p.id) === id);
      if (x && confirm("¿Eliminar actividad?")) {
        x.steps.splice(Number(i), 1);
        save();
        refreshProject(id);
      }
      return;
    }
    if (e.target.dataset.nexora) {
      go("nexora");
      return;
    }
    if (e.target.id === "saleSave") {
      let date = $("saleDate").value,
        a = $("saleRevenue").value,
        b = $("saleCost").value;
      if (
        !date ||
        a === "" ||
        b === "" ||
        !Number.isFinite(Number(a)) ||
        !Number.isFinite(Number(b)) ||
        Number(a) < 0 ||
        Number(b) < 0
      ) {
        $("saleStatus").textContent =
          "Completa la fecha, ingreso y costo con valores válidos.";
        return;
      }
      (db.nexoraSales || (db.nexoraSales = [])).push({
        id: Date.now(),
        date,
        revenue: Number(a),
        cost: Number(b),
      });
      save();
      render();
    }
    if (e.target.dataset.saleDelete && confirm("¿Eliminar esta venta?")) {
      db.nexoraSales = db.nexoraSales.filter(
        (x) => String(x.id) !== e.target.dataset.saleDelete,
      );
      save();
      render();
    }
    if (e.target.dataset.prompt) {
      $("aiPrompt").value = e.target.dataset.prompt;
      $("aiPrompt").focus();
    }
    if (e.target.id === "aiCopy" || e.target.id === "aiOpen") {
      void assist(e.target.id === "aiOpen");
      return;
    }
    if (e.target.id === "saveProfile") {
      openProfileDialog();
    }
    if (e.target.id === "toggleAurora") {
      db.backgroundMotion = db.backgroundMotion === false;
      applyAurora();
      save();
      render();
    }
  };
  $("content").onchange = (e) => {
    if (e.target.dataset.step) {
      let [id, i] = e.target.dataset.step.split(":"),
        x = db.projects.find((p) => String(p.id) === id);
      if (x && x.steps[i]) {
        x.steps[i].done = e.target.checked;
        log("Actualizaste el avance de " + x.name);
        save();
        refreshProject(id);
      }
      return;
    }
    if (e.target.dataset.toggle) {
      let [k, id] = e.target.dataset.toggle.split(":");
      let x = db[k].find((x) => x.id == id);
      if (x) {
        x.done = e.target.checked;
        log((x.done ? "Completaste " : "Reabriste ") + x.name);
        save();
        render();
      }
    }
  };
  $("cancel").onclick = () => $("modal").close();
  $("form").onsubmit = (e) => {
    e.preventDefault();
    let name = $("name").value.trim();
    if (!name) return;
    db[mode].push({
      id: Date.now(),
      name,
      category: mode === "projects" ? $("category").value : "Tarea personal",
      done: false,
    });
    log("Creaste " + name);
    save();
    $("modal").close();
    render();
  };
  const businesses = window.createSFBusinesses(db, save, log, go, esc);
  const defaultAvatar = "assets/sf-logo.webp";
  const aurora = document.querySelector(".sf-aurora");
  function applyAurora() {
    aurora.classList.toggle("is-paused", db.backgroundMotion === false);
  }
  applyAurora();
  const validPhoto = (p) =>
    typeof p === "string" &&
    p.length <= 45000 &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p);
  function updateProfileHeader() {
    $("headerProfileName").textContent = db.name;
    $("headerAvatar").src = validPhoto(db.photo) ? db.photo : defaultAvatar;
  }
  let draftPhoto = "",
    photoVersion = 0;
  function openProfileDialog() {
    photoVersion++;
    draftPhoto = validPhoto(db.photo) ? db.photo : "";
    $("profilePreview").src = draftPhoto || defaultAvatar;
    $("profileNameInput").value = db.name;
    $("profileFile").value = "";
    $("profileMessage").textContent = "";
    $("profileSave").disabled = false;
    $("profileModal").showModal();
  }
  $("openProfile").onclick = openProfileDialog;
  $("closeProfile").onclick = () => $("profileModal").close();
  $("profileModal").addEventListener("close", () => {
    photoVersion++;
  });
  $("removePhoto").onclick = () => {
    photoVersion++;
    draftPhoto = "";
    $("profilePreview").src = defaultAvatar;
    $("profileFile").value = "";
    $("profileSave").disabled = false;
    $("profileMessage").textContent = "";
  };
  $("profileFile").onchange = async () => {
    const file = $("profileFile").files[0];
    if (!file) return;
    const version = ++photoVersion;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      $("profileMessage").textContent =
        "Elige una foto JPG, PNG o WebP de hasta 10 MB.";
      $("profileSave").disabled = false;
      return;
    }
    $("profileSave").disabled = true;
    $("profileMessage").textContent = "Preparando foto…";
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (!img.naturalWidth || !img.naturalHeight) throw Error("invalid-image");
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 160;
      const ctx = canvas.getContext("2d"),
        side = Math.min(img.naturalWidth, img.naturalHeight);
      ctx.fillStyle = "#152b3e";
      ctx.fillRect(0, 0, 160, 160);
      ctx.drawImage(
        img,
        (img.naturalWidth - side) / 2,
        (img.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        160,
        160,
      );
      let photo = canvas.toDataURL("image/jpeg", 0.78);
      if (!validPhoto(photo)) photo = canvas.toDataURL("image/jpeg", 0.55);
      if (!validPhoto(photo)) throw Error("photo-too-large");
      if (version !== photoVersion) return;
      draftPhoto = photo;
      $("profilePreview").src = photo;
      $("profileMessage").textContent =
        "Foto lista. Guarda los cambios para aplicarla.";
    } catch {
      if (version === photoVersion)
        $("profileMessage").textContent =
          "No se pudo abrir la foto. Prueba con otra imagen.";
    } finally {
      URL.revokeObjectURL(url);
      if (version === photoVersion) $("profileSave").disabled = false;
    }
  };
  $("profileForm").onsubmit = (e) => {
    e.preventDefault();
    if ($("profileSave").disabled) return;
    const name = $("profileNameInput").value.trim();
    if (!name) {
      $("profileMessage").textContent = "Escribe un nombre visible.";
      return;
    }
    db.name = name.slice(0, 50);
    if (draftPhoto) db.photo = draftPhoto;
    else delete db.photo;
    save();
    $("profileModal").close();
    render();
  };
  render();
  if (new URLSearchParams(location.search).get("vista") === "portafolio") {
    const frame = document.createElement("iframe");
    frame.title = "Portafolio SF";
    frame.style.cssText =
      "display:block;width:100%;height:80vh;border:0;background:white";
    frame.setAttribute(
      "sandbox",
      "allow-popups allow-popups-to-escape-sandbox",
    );
    frame.src = "./portfolio-view.html";
    const back = document.createElement("a");
    back.href = "./";
    back.className = "secondary";
    back.textContent = "Volver al panel";
    $("content").replaceChildren(back, frame);
  }
  return {
    projectOptions,
    receiveAssignments,
    get recipient() {
      return db.assignmentRecipient || "";
    },
    rememberRecipient(email) {
      db.assignmentRecipient = email;
      save();
    },
  };
};
