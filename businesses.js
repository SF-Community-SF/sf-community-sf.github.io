import { limaDay as day } from "./lima.js";
window.createSFBusinesses = function (db, save, log, go, esc) {
  const $ = (id) => document.getElementById(id);
  db.companies = Array.isArray(db.companies) ? db.companies : [];
  let selected = null;
  const money = (n) =>
    new Intl.NumberFormat("es-PE", {
      style: "currency",
      currency: "PEN",
    }).format(n / 100);
  const uid = () => crypto.randomUUID();
  const get = (id) => db.companies.find((c) => c.id === id);
  const rows = (c) => c.ledger || [];
  const team = (c) => c.team || [];
  const records = (c) => c.records || [];
  const types = {
    income: "Ingreso",
    cost: "Costo",
    expense: "Gasto",
    investment: "Inversión",
  };
  const kinds = { client: "Cliente", product: "Producto", order: "Pedido" };
  const btn = (label, action, value = "", primary = false) =>
    '<button type="button" class="' +
    (primary ? "primary" : "secondary") +
    '" data-biz-action="' +
    esc(action) +
    '" data-biz-value="' +
    esc(value) +
    '">' +
    esc(label) +
    "</button>";
  const head = (title, sub, action = "") =>
    '<div class="head"><div><h1>' +
    esc(title) +
    "</h1><p>" +
    esc(sub) +
    "</p></div>" +
    action +
    "</div>";
  const grid = (items) =>
    '<div class="grid nx-grid">' +
    items
      .map(
        ([k, v]) =>
          '<div class="tile"><p>' +
          esc(k) +
          '</p><div class="num">' +
          esc(v) +
          "</div></div>",
      )
      .join("") +
    "</div>";
  const section = (title, body) =>
    '<section class="nx-section"><h2>' +
    esc(title) +
    "</h2>" +
    body +
    "</section>";
  const list = (items) =>
    '<div class="list">' +
    (items.join("") || '<p class="empty">Sin registros todavía.</p>') +
    "</div>";
  const item = (name, detail, end = "") =>
    '<div class="item"><div class="grow"><b>' +
    esc(name) +
    "</b><p>" +
    esc(detail) +
    "</p></div>" +
    end +
    "</div>";
  function stats(c) {
    const a = { sales: 0, cost: 0, expenses: 0, investment: 0 };
    for (const r of rows(c))
      if (r.date.slice(0, 7) === day().slice(0, 7))
        a[
          {
            income: "sales",
            cost: "cost",
            expense: "expenses",
            investment: "investment",
          }[r.type]
        ] += r.cents;
    return a;
  }
  function aggregate() {
    const month = day().slice(0, 7),
      nx = window.sfNexoraLive?.getMonthly?.();
    const a = db.companies.map((c) => ({
      name: c.name,
      ...stats(c),
      source: "Registro manual",
    }));
    a.unshift(
      nx && nx.month === month
        ? {
            name: "Nexora Store",
            sales: nx.sales,
            cost: nx.cost,
            expenses: nx.expenses,
            investment: null,
            source:
              "Última consulta de esta sesión: " +
              new Date(nx.at).toLocaleTimeString("es-PE"),
          }
        : {
            name: "Nexora Store",
            sales: null,
            cost: null,
            expenses: null,
            investment: null,
            source: "Abre Nexora y conecta su cuenta MVP",
          },
    );
    const total = { sales: 0, cost: 0, expenses: 0, investment: 0 };
    for (const r of a)
      for (const k of Object.keys(total))
        if (Number.isSafeInteger(r[k])) total[k] += r[k];
    return {
      a,
      total,
      partial: a.some(
        (r) => r.sales === null || r.cost === null || r.expenses === null,
      ),
    };
  }
  function summary() {
    const { total, partial } = aggregate();
    return section(
      "Mis empresas",
      grid([
        ["Empresas", db.companies.length + 1],
        ["Ingresos registrados", money(total.sales)],
        ["Costos y gastos", money(total.cost + total.expenses)],
        [
          "Resultado consolidado",
          partial
            ? "Incompleto"
            : money(total.sales - total.cost - total.expenses),
        ],
      ]) +
        '<p class="ainote">' +
        (partial
          ? "Totales parciales: faltan datos de Nexora o costos."
          : "Resultado según registros disponibles.") +
        "</p>" +
        btn("Ver empresas", "nav", "companies"),
    );
  }
  function companyList() {
    let q = $("search").value.trim().toLowerCase();
    let html =
      head(
        "Mis empresas",
        "Administra todos tus negocios desde SF Community.",
        btn("＋ Nueva empresa", "new", "", true),
      ) + '<div class="biz-grid">';
    const card = (name, category, description, id, source) =>
      '<article class="biz-company"><div class="biz-company-top"><div class="biz-symbol">' +
      esc(name.slice(0, 1).toUpperCase()) +
      '</div><div class="grow"><h2>' +
      esc(name) +
      "</h2><p>" +
      esc(category) +
      '</p></div><span class="tag">' +
      esc(source) +
      "</span></div><p>" +
      esc(description) +
      "</p>" +
      btn("Abrir empresa ↗", "open", id, true) +
      "</article>";
    if ("nexora store tienda digital".includes(q))
      html += card(
        "Nexora Store",
        "Tienda digital",
        "Clientes, pedidos, ventas y actividad.",
        "nexora",
        "Integración Firebase",
      );
    for (const c of db.companies)
      if ((c.name + " " + c.category).toLowerCase().includes(q))
        html += card(
          c.name,
          c.category,
          c.description || "Espacio empresarial independiente.",
          c.id,
          "Manual",
        );
    return (
      html +
      '</div><p class="ainote">Cada empresa tiene sus propios registros. Las conexiones externas necesitan una integración y autorización propias.</p>'
    );
  }
  function finances() {
    const { a, total, partial } = aggregate();
    const detail = list(
      a.map((r) =>
        item(
          r.name,
          r.source,
          '<div class="biz-fin-values"><span>Ingresos: <b>' +
            (r.sales === null ? "—" : money(r.sales)) +
            "</b></span><span>Costos y gastos: <b>" +
            (r.cost === null || r.expenses === null
              ? "—"
              : money(r.cost + r.expenses)) +
            "</b></span><span>Resultado: <b>" +
            (r.sales === null || r.cost === null || r.expenses === null
              ? "—"
              : money(r.sales - r.cost - r.expenses)) +
            "</b></span></div>",
        ),
      ),
    );
    return (
      head(
        "Finanzas generales",
        "Consolidación mensual · " + day().slice(0, 7),
      ) +
      grid([
        ["Ingresos registrados", money(total.sales)],
        ["Costos registrados", money(total.cost)],
        ["Gastos registrados", money(total.expenses)],
        [
          "Resultado",
          partial
            ? "Incompleto"
            : money(total.sales - total.cost - total.expenses),
        ],
      ]) +
      '<p class="ainote">' +
      (partial ? "Faltan datos; los totales son parciales. " : "") +
      "Inversiones manuales registradas: " +
      money(total.investment) +
      ". No se restan automáticamente del resultado.</p>" +
      section(
        "Por empresa",
        detail +
          '<p class="ainote">Nexora usa su última consulta de esta sesión. No se suman sus ventas manuales antiguas para evitar duplicados.</p>' +
          btn("Consultar Nexora", "open", "nexora"),
      )
    );
  }
  function teamPage() {
    return (
      head("Equipo", "Directorio de responsables por empresa.") +
      section(
        "Empresas",
        "<p>Los cargos son informativos. Este directorio no crea cuentas ni otorga permisos de acceso.</p>" +
          list([
            item(
              "Nexora Store",
              "Permisos gestionados en la tienda.",
              '<a class="secondary" href="https://nexorastoresf.github.io/admin.html" target="_blank" rel="noopener noreferrer">Panel MVP ↗</a>',
            ),
            ...db.companies.map((c) =>
              item(
                c.name,
                team(c).length + " integrante(s)",
                btn("Ver equipo", "open", c.id),
              ),
            ),
          ]),
      )
    );
  }
  function detail() {
    const c = get(selected);
    if (!c)
      return head(
        "Empresa no encontrada",
        "Vuelve a Mis empresas.",
        btn("Volver", "nav", "companies"),
      );
    const a = stats(c);
    const ledgerForm =
      '<form id="bizLedgerForm" class="airow"><input class="search" name="concept" placeholder="Concepto" aria-label="Concepto" required maxlength="100"><select class="search" name="type" aria-label="Tipo de movimiento"><option value="income">Ingreso</option><option value="cost">Costo</option><option value="expense">Gasto</option><option value="investment">Inversión</option></select><input class="search" name="amount" type="number" min=".01" max="10000000" step=".01" placeholder="S/" aria-label="Importe" required><input class="search" name="date" type="date" value="' +
      day() +
      '" max="' +
      day() +
      '" required aria-label="Fecha"><button class="primary">Registrar</button></form>';
    const teamForm =
      '<form id="bizTeamForm" class="airow"><input class="search" name="person" placeholder="Nombre" required maxlength="80" aria-label="Nombre"><input class="search" name="role" placeholder="Cargo o función" required maxlength="80" aria-label="Cargo"><button class="primary">Añadir</button></form>';
    const recordForm =
      '<form id="bizRecordForm" class="airow"><select class="search" name="kind" aria-label="Tipo de registro"><option value="client">Cliente</option><option value="product">Producto</option><option value="order">Pedido</option></select><input class="search" name="record" placeholder="Nombre o referencia" maxlength="100" required aria-label="Nombre o referencia"><input class="search" name="note" placeholder="Detalle / estado" maxlength="150" aria-label="Detalle"><button class="primary">Añadir</button></form>';
    return (
      head(c.name, c.category, btn("Editar empresa", "edit", c.id)) +
      btn("← Mis empresas", "nav", "companies") +
      "<p>" +
      esc(c.description || "") +
      "</p>" +
      grid([
        ["Ingresos del mes", money(a.sales)],
        ["Costos y gastos", money(a.cost + a.expenses)],
        ["Resultado registrado", money(a.sales - a.cost - a.expenses)],
        ["Inversiones", money(a.investment)],
      ]) +
      section(
        "Finanzas",
        '<p class="ainote">Movimientos manuales en soles.</p>' +
          ledgerForm +
          list(
            rows(c)
              .slice()
              .reverse()
              .map((r) =>
                item(
                  r.concept,
                  types[r.type] + " · " + r.date,
                  "<b>" +
                    money(r.cents) +
                    "</b>" +
                    btn("Eliminar", "delete-ledger", r.id),
                ),
              ),
          ),
      ) +
      section(
        "Equipo y responsables",
        '<p class="ainote">Cargos informativos, sin permisos de acceso.</p>' +
          teamForm +
          list(
            team(c).map((r) =>
              item(r.name, r.role, btn("Eliminar", "delete-team", r.id)),
            ),
          ),
      ) +
      section(
        "Clientes, productos y pedidos",
        '<p class="ainote">Registros manuales independientes. No son cobros automáticos.</p>' +
          recordForm +
          list(
            records(c)
              .slice()
              .reverse()
              .map((r) =>
                item(
                  r.name,
                  kinds[r.kind] + " · " + (r.note || "Sin detalle"),
                  btn("Eliminar", "delete-records", r.id),
                ),
              ),
          ),
      )
    );
  }
  function openEditor(id) {
    const c = get(id);
    $("businessForm").reset();
    $("businessEditId").value = c?.id || "";
    $("businessTitle").textContent = c ? "Editar empresa" : "Nueva empresa";
    $("businessName").value = c?.name || "";
    $("businessCategory").value = c?.category || "";
    $("businessDescription").value = c?.description || "";
    $("businessError").textContent = "";
    $("businessModal").showModal();
  }
  $("businessCancel").onclick = () => $("businessModal").close();
  $("businessForm").onsubmit = (e) => {
    e.preventDefault();
    const name = $("businessName").value.trim(),
      category = $("businessCategory").value.trim(),
      description = $("businessDescription").value.trim(),
      id = $("businessEditId").value;
    if (!name || !category) return;
    if (
      name.toLowerCase() === "nexora store" ||
      db.companies.some(
        (c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      $("businessError").textContent = "Ya existe una empresa con ese nombre.";
      return;
    }
    let c = get(id);
    if (c) Object.assign(c, { name, category, description });
    else {
      c = {
        id: uid(),
        name,
        category,
        description,
        ledger: [],
        team: [],
        records: [],
      };
      db.companies.push(c);
      log("Registraste la empresa " + name);
    }
    save();
    $("businessModal").close();
    selected = c.id;
    go("business");
  };
  function click(e) {
    const b = e.target.closest("[data-biz-action]");
    if (!b) return false;
    const a = b.dataset.bizAction,
      v = b.dataset.bizValue;
    if (a === "new" || a === "edit") {
      openEditor(v);
      return true;
    }
    if (a === "nav") {
      go(v);
      return true;
    }
    if (a === "open") {
      if (v === "nexora") go("nexora");
      else {
        selected = v;
        go("business");
      }
      return true;
    }
    if (a.startsWith("delete-")) {
      const c = get(selected),
        key = a.slice(7);
      if (
        c &&
        ["ledger", "team", "records"].includes(key) &&
        confirm("¿Eliminar este registro?")
      ) {
        c[key] = (c[key] || []).filter((r) => r.id !== v);
        save();
        go("business");
      }
      return true;
    }
    return false;
  }
  $("content").addEventListener("submit", (e) => {
    const id = e.target.id;
    if (!["bizLedgerForm", "bizTeamForm", "bizRecordForm"].includes(id)) return;
    e.preventDefault();
    const c = get(selected);
    if (!c) return;
    const d = new FormData(e.target),
      str = (k) => String(d.get(k) || "").trim();
    if (id === "bizLedgerForm") {
      const cents = Math.round(Number(str("amount")) * 100),
        type = str("type"),
        date = str("date");
      if (
        !str("concept") ||
        !Number.isSafeInteger(cents) ||
        cents <= 0 ||
        cents > 1000000000 ||
        !Object.hasOwn(types, type) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        date > day()
      )
        return;
      (c.ledger || (c.ledger = [])).push({
        id: uid(),
        concept: str("concept"),
        cents,
        type,
        date,
      });
    } else if (id === "bizTeamForm") {
      if (!str("person") || !str("role")) return;
      (c.team || (c.team = [])).push({
        id: uid(),
        name: str("person"),
        role: str("role"),
      });
    } else {
      if (!str("record") || !Object.hasOwn(kinds, str("kind"))) return;
      (c.records || (c.records = [])).push({
        id: uid(),
        kind: str("kind"),
        name: str("record"),
        note: str("note"),
      });
    }
    save();
    go("business");
  });
  return {
    summary,
    click,
    render: (view) =>
      view === "companies"
        ? companyList()
        : view === "businessFinance"
          ? finances()
          : view === "team"
            ? teamPage()
            : detail(),
  };
};
