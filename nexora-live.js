import { limaDay as dayKey } from "./lima.js";
// Read-only Nexora integration. No order or customer writes, no copies in SF workspace.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  setPersistence,
  inMemoryPersistence,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  onSnapshot,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const app = initializeApp(
  {
    apiKey: "AIzaSyAczzzSLjr88OKKv7IcrSD9w_fvuGOQmFQ",
    authDomain: "nexora-store-sf.firebaseapp.com",
    projectId: "nexora-store-sf",
    appId: "1:205234333693:web:7967c3f368d71a5eb95b94",
  },
  "nexora-read-only",
);
const auth = getAuth(app),
  db = getFirestore(app);
const allowed = new Set([
  "fdfa84d286b20859462391bedf4848923c4be7a62c5a21064973fd919655cedd",
  "2675cab45e96ab1511349afcd04098663feca8655dabf477c250602b66120057",
]);
const verified = new WeakMap();
async function verifyAccount(user) {
  if (!user?.emailVerified || !user.email) return false;
  const email = user.email.toLowerCase();
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(email),
  );
  const ok = allowed.has(
    [...new Uint8Array(hash)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join(""),
  );
  if (ok) verified.set(user, email);
  return ok;
}
const isAdmin = (u) =>
  !!u?.emailVerified && !!u.email && verified.get(u) === u.email.toLowerCase();
const money = (cents) =>
  new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(
    cents / 100,
  );
const labels = {
  pending: "Pendiente",
  verified: "Verificado",
  processing: "En proceso",
  completed: "Completado",
  cancelled: "Cancelado",
};
const monthKey = (date) => dayKey(date).slice(0, 7);
let root = null,
  active = false,
  stopUsers = null,
  epoch = 0,
  members = new Map(),
  listeners = new Map(),
  waiting = new Set(),
  errors = new Set(),
  usersReady = false,
  usersError = "",
  message = "",
  ready = false,
  connecting = false;
const session = setPersistence(auth, inMemoryPersistence)
  .then(() => {
    ready = true;
    draw();
  })
  .catch(() => {
    message = "No se pudo iniciar la sesión independiente de Nexora.";
    draw();
  });
function node(tag, cls, value) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (value !== undefined) e.textContent = value;
  return e;
}
function button(label, fn, cls = "secondary") {
  const e = node("button", cls, label);
  e.type = "button";
  e.onclick = fn;
  return e;
}
function tile(label, value) {
  const t = node("div", "tile");
  t.append(node("p", "", label), node("div", "num", value));
  return t;
}
function stop() {
  epoch++;
  stopUsers?.();
  stopUsers = null;
  listeners.forEach((fn) => fn());
  listeners.clear();
  members.clear();
  waiting.clear();
  errors.clear();
  usersReady = false;
  usersError = "";
  baseline = false;
  known.clear();
  knownClients.clear();
  alerts = [];
}
function draw() {
  if (!root?.isConnected || !active) return;
  root.replaceChildren();
  const toolbar = node("div", "airow");
  toolbar.append(node("h2", "", "Nexora · Actividad en tiempo real"));
  const account = auth.currentUser;
  if (!isAdmin(account)) {
    const info = node("div", "item");
    const text = node("div", "grow");
    text.append(
      node("b", "", "Conectar cuenta administradora"),
      node(
        "p",
        "",
        "Inicia sesión con tu cuenta MVP de Nexora. SF no guardará tus contraseñas ni copiará tus datos.",
      ),
    );
    const connect = button(
      connecting ? "Conectando…" : "Conectar Nexora con Google",
      connectAccount,
      "primary",
    );
    connect.disabled = connecting || !ready;
    info.append(text, connect);
    root.append(toolbar, info);
    if (message) root.append(node("p", "ainote", message));
    if (account) root.append(button("Cambiar cuenta", disconnect));
    return;
  }
  toolbar.append(
    node("span", "tag", "Solo lectura"),
    button("Desconectar Nexora", disconnect),
  );
  root.append(toolbar);
  if (message) root.append(node("p", "ainote", message));
  if (usersError) {
    root.append(
      node("p", "item", usersError),
      button("Reintentar", () => subscribe(account)),
    );
    return;
  }
  if (!usersReady || waiting.size || errors.size) {
    root.append(
      node(
        "p",
        "item",
        errors.size
          ? "No se pudieron consultar todos los pedidos. Los indicadores se ocultan para evitar cifras incompletas."
          : "Consultando clientes y pedidos…",
      ),
    );
    if (errors.size)
      root.append(button("Reintentar", () => subscribe(account)));
    return;
  }
  renderDashboard();
}

let latestMonthly = null;
let tab = "overview",
  period = "month",
  filter = "all",
  searchText = "",
  finance = {},
  saveFinance = () => {},
  alerts = [],
  known = new Map(),
  knownClients = new Set(),
  baseline = false;
const dateText = (d) =>
  d?.toLocaleString("es-PE", { timeZone: "America/Lima" }) ||
  "Fecha no registrada";
const total = (orders) => orders.reduce((a, o) => a + (o.cents ?? 0), 0);
const hasPrice = (orders) => orders.every((o) => o.cents !== null);
const value = (orders) =>
  hasPrice(orders) ? money(total(orders)) : "Sin datos";
const completed = (orders) => orders.filter((o) => o.status === "completed");
function section(title, subtitle) {
  const e = node("section", "nx-section");
  e.append(node("h2", "", title));
  if (subtitle) e.append(node("p", "ainote", subtitle));
  return e;
}
function cards(items) {
  const g = node("div", "grid nx-grid");
  for (const [label, v] of items) g.append(tile(label, String(v)));
  return g;
}
function link(label, url) {
  const a = node("a", "secondary", label);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
function control(label, options, current, fn) {
  const wrapper = node("label", "nx-control", label);
  const select = node("select", "search");
  for (const [v, t] of options) {
    const opt = node("option", "", t);
    opt.value = v;
    select.append(opt);
  }
  select.value = current;
  select.onchange = () => {
    fn(select.value);
    draw();
  };
  wrapper.append(select);
  return wrapper;
}
function dayRange(n) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.now() - (n - 1 - i) * 86400000);
    return dayKey(d);
  });
}
function selected(orders) {
  const today = dayKey(new Date()),
    week = dayRange(7)[0];
  return orders.filter(
    (o) =>
      period === "all" ||
      (o.date &&
        (period === "today"
          ? dayKey(o.date) === today
          : period === "week"
            ? dayKey(o.date) >= week && dayKey(o.date) <= today
            : monthKey(o.date) === monthKey(new Date()))),
  );
}
function notices(all) {
  const current = new Map(all.map((o) => [o.key, o.status]));
  if (baseline) {
    for (const o of all) {
      if (!known.has(o.key))
        alerts.unshift({
          text: "Nuevo pedido: " + o.product,
          date: new Date(),
        });
      else if (known.get(o.key) !== o.status)
        alerts.unshift({
          text: o.product + " → " + (labels[o.status] || o.status),
          date: new Date(),
        });
    }
  }
  if (baseline) {
    for (const [uid, m] of members)
      if (!knownClients.has(uid))
        alerts.unshift({ text: "Nuevo cliente: " + m.name, date: new Date() });
  }
  knownClients = new Set(members.keys());
  baseline = true;
  known = current;
  alerts = alerts.slice(0, 40);
}
function chart(orders) {
  const e = section(
    "Evolución de ventas",
    "Pedidos completados · últimos 14 días · hora Perú",
  );
  const keys = dayRange(14),
    series = keys.map((k) =>
      completed(orders).filter((o) => o.date && dayKey(o.date) === k),
    );
  if (!series.every(hasPrice)) {
    e.append(
      node(
        "p",
        "empty",
        "Hay pedidos sin importe válido; no se muestra un gráfico incompleto.",
      ),
    );
    return e;
  }
  const vals = series.map(total),
    max = Math.max(1, ...vals),
    bars = node("div", "nx-bars");
  keys.forEach((k, i) => {
    const group = node("div", "nx-bar-group"),
      b = node("div", "nx-bar");
    b.style.height = (vals[i] ? Math.max(5, (vals[i] / max) * 100) : 2) + "%";
    b.title = k + " · " + money(vals[i]);
    b.setAttribute("aria-label", b.title);
    group.append(b);
    const col = node("div", "nx-chart-col");
    col.append(group, node("small", "", k.slice(8)));
    bars.append(col);
  });
  e.append(
    bars,
    node(
      "p",
      "ainote",
      vals.some(Boolean)
        ? "Total de los últimos 14 días: " +
            money(vals.reduce((a, b) => a + b, 0))
        : "Todavía no hay ventas completadas en estos días.",
    ),
  );
  return e;
}
function statuses(orders) {
  const e = section("Estado de los pedidos");
  const n = Math.max(1, orders.length);
  for (const k of Object.keys(labels)) {
    const count = orders.filter((o) => o.status === k).length,
      row = node("div", "nx-status-row"),
      track = node("div", "progress-track"),
      bar = node("div");
    bar.style.width = (count / n) * 100 + "%";
    track.append(bar);
    row.append(
      node("span", "", labels[k]),
      track,
      node("b", "", String(count)),
    );
    e.append(row);
  }
  return e;
}
function ordersList(orders, limit = 100) {
  const list = node("div", "list");
  for (const o of orders
    .slice()
    .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
    .slice(0, limit)) {
    const card = node("div", "item nx-order"),
      d = node("div", "grow");
    d.append(
      node("b", "", o.product),
      node(
        "p",
        "",
        [o.game, o.customer, dateText(o.date)].filter(Boolean).join(" · "),
      ),
      node(
        "small",
        "",
        o.payment === "wallet"
          ? "Saldo Nexora"
          : o.payment === "yape"
            ? "Yape"
            : "Método no indicado",
      ),
    );
    card.append(
      d,
      node("span", "tag", labels[o.status] || "Sin estado"),
      node("b", "", o.cents === null ? "—" : money(o.cents)),
    );
    list.append(card);
  }
  if (!orders.length)
    list.append(node("p", "empty", "No hay pedidos para mostrar."));
  if (orders.length > limit)
    list.append(
      node("p", "ainote", "Mostrando los " + limit + " pedidos más recientes."),
    );
  return list;
}
function productList(orders) {
  const group = new Map();
  for (const o of completed(orders)) {
    const key = o.game + " · " + o.product;
    const a = group.get(key) || [];
    a.push(o);
    group.set(key, a);
  }
  const list = node("div", "list");
  for (const [name, items] of [...group].sort(
    (a, b) => b[1].length - a[1].length,
  )) {
    const r = node("div", "item"),
      d = node("div", "grow");
    d.append(node("b", "", name), node("p", "", items.length + " venta(s)"));
    r.append(d, node("b", "", value(items)));
    list.append(r);
  }
  if (!group.size)
    list.append(
      node("p", "empty", "Aún no hay productos vendidos en este periodo."),
    );
  return list;
}
function persistFinance(next) {
  finance = next;
  saveFinance(next);
  draw();
}
function financePanel(all) {
  const e = section(
    "Finanzas y rentabilidad",
    "Registra los costos de compra por pedido y los gastos del negocio. Los importes manuales se guardan en tu espacio SF, no en Nexora.",
  );
  const month = monthKey(new Date()),
    sales = completed(all.filter((o) => o.date && monthKey(o.date) === month)),
    costs = finance.costs || {},
    expenses = Array.isArray(finance.expenses) ? finance.expenses : [],
    monthlyExpenses = expenses.filter(
      (x) => typeof x.date === "string" && x.date.slice(0, 7) === month,
    ),
    expenseTotal = monthlyExpenses.reduce(
      (a, x) => a + (Number.isSafeInteger(x.cents) ? x.cents : 0),
      0,
    ),
    costTotal = sales.reduce(
      (a, o) => a + (Number.isSafeInteger(costs[o.key]) ? costs[o.key] : 0),
      0,
    ),
    missing = sales.filter((o) => !Number.isSafeInteger(costs[o.key])).length;
  e.append(
    cards([
      ["Ventas del mes", value(sales)],
      ["Costos registrados", money(costTotal)],
      ["Gastos del mes", money(expenseTotal)],
      [
        "Resultado estimado",
        missing || !hasPrice(sales)
          ? "Pendiente"
          : money(total(sales) - costTotal - expenseTotal),
      ],
    ]),
    node(
      "p",
      "ainote",
      missing
        ? missing +
            " venta(s) sin costo registrado. No se calcula el resultado hasta completar los costos."
        : "Resultado basado en los costos y gastos que hayas registrado; no es una conciliación bancaria.",
    ),
  );
  const goal = section(
    "Meta mensual de ventas",
    "Define tu objetivo de facturación.",
  );
  const goalCents = Number.isSafeInteger(finance.goal) ? finance.goal : 0,
    form = node("form", "airow"),
    input = node("input", "search");
  input.type = "number";
  input.min = "0.01";
  input.max = "10000000";
  input.step = "0.01";
  input.required = true;
  input.placeholder = "Meta en soles";
  input.setAttribute("aria-label", "Meta mensual en soles");
  if (goalCents) input.value = (goalCents / 100).toFixed(2);
  const save = node("button", "primary", "Guardar meta");
  form.append(input, save);
  form.onsubmit = (ev) => {
    ev.preventDefault();
    persistFinance({ ...finance, goal: Math.round(Number(input.value) * 100) });
  };
  goal.append(form);
  if (goalCents && hasPrice(sales)) {
    const pct = (total(sales) / goalCents) * 100,
      track = node("div", "progress-track"),
      bar = node("div");
    bar.style.width = Math.min(100, pct) + "%";
    track.append(bar);
    goal.append(
      node(
        "p",
        "",
        value(sales) + " / " + money(goalCents) + " · " + pct.toFixed(1) + "%",
      ),
      track,
    );
  }
  e.append(goal);
  const c = section("Costos por venta completada");
  for (const o of sales
    .slice()
    .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))) {
    const form = node("form", "item"),
      d = node("div", "grow"),
      i = node("input", "search");
    d.append(
      node("b", "", o.product),
      node(
        "small",
        "",
        o.customer +
          " · " +
          dateText(o.date) +
          " · " +
          (o.cents === null ? "—" : money(o.cents)),
      ),
    );
    i.type = "number";
    i.min = "0";
    i.max = "10000000";
    i.step = ".01";
    i.required = true;
    i.placeholder = "Costo S/";
    i.setAttribute("aria-label", "Costo de " + o.product);
    i.style.maxWidth = "135px";
    if (Number.isSafeInteger(costs[o.key]))
      i.value = (costs[o.key] / 100).toFixed(2);
    form.append(d, i, node("button", "secondary", "Guardar"));
    form.onsubmit = (ev) => {
      ev.preventDefault();
      persistFinance({
        ...finance,
        costs: {
          ...(finance.costs || {}),
          [o.key]: Math.round(Number(i.value) * 100),
        },
      });
    };
    c.append(form);
  }
  if (!sales.length)
    c.append(
      node(
        "p",
        "empty",
        "Los costos podrán registrarse cuando existan ventas completadas.",
      ),
    );
  e.append(c);
  const x = section("Gastos del negocio");
  const ef = node("form", "airow"),
    name = node("input", "search"),
    amount = node("input", "search"),
    date = node("input", "search");
  name.placeholder = "Concepto";
  name.required = true;
  name.maxLength = 80;
  name.setAttribute("aria-label", "Concepto del gasto");
  amount.type = "number";
  amount.min = ".01";
  amount.max = "10000000";
  amount.step = ".01";
  amount.required = true;
  amount.placeholder = "S/";
  amount.setAttribute("aria-label", "Importe del gasto");
  date.type = "date";
  date.value = dayKey(new Date());
  date.required = true;
  date.max = dayKey(new Date());
  date.setAttribute("aria-label", "Fecha del gasto");
  ef.append(name, amount, date, node("button", "primary", "Agregar gasto"));
  ef.onsubmit = (ev) => {
    ev.preventDefault();
    if (!name.value.trim()) return;
    persistFinance({
      ...finance,
      expenses: [
        ...expenses,
        {
          id: crypto.randomUUID(),
          name: name.value.trim(),
          cents: Math.round(Number(amount.value) * 100),
          date: date.value,
        },
      ],
    });
  };
  x.append(ef);
  for (const expense of monthlyExpenses) {
    const row = node("div", "item"),
      d = node("div", "grow");
    d.append(node("b", "", expense.name), node("small", "", expense.date));
    row.append(
      d,
      node("b", "", money(expense.cents)),
      button(
        "Eliminar",
        () => {
          if (confirm("¿Eliminar este gasto de SF?"))
            persistFinance({
              ...finance,
              expenses: expenses.filter((v) => v.id !== expense.id),
            });
        },
        "secondary",
      ),
    );
    x.append(row);
  }
  if (!monthlyExpenses.length)
    x.append(node("p", "empty", "Sin gastos registrados este mes."));
  e.append(x);
  return e;
}
function renderDashboard() {
  const all = Array.from(members.values()).flatMap((m) => m.orders),
    orders = selected(all),
    sales = completed(orders);
  const monthlySales = completed(
    all.filter((o) => o.date && monthKey(o.date) === monthKey(new Date())),
  );
  const costs = finance.costs || {},
    expenses = Array.isArray(finance.expenses) ? finance.expenses : [];
  latestMonthly = {
    month: monthKey(new Date()),
    sales: hasPrice(monthlySales) ? total(monthlySales) : null,
    orders: monthlySales.length,
    customers: members.size,
    cost: monthlySales.every((o) => Number.isSafeInteger(costs[o.key]))
      ? monthlySales.reduce((a, o) => a + costs[o.key], 0)
      : null,
    expenses: expenses
      .filter(
        (x) =>
          typeof x.date === "string" &&
          x.date.slice(0, 7) === monthKey(new Date()),
      )
      .reduce((a, x) => a + (Number.isSafeInteger(x.cents) ? x.cents : 0), 0),
    at: Date.now(),
  };
  notices(all);
  const nav = node("div", "nx-tabs");
  for (const [key, label] of [
    ["overview", "Resumen"],
    ["orders", "Pedidos"],
    ["clients", "Clientes"],
    ["finance", "Finanzas"],
    ["products", "Productos"],
    ["activity", "Actividad"],
  ]) {
    const b = button(
      label +
        (key === "activity" && alerts.length ? " (" + alerts.length + ")" : ""),
      () => {
        tab = key;
        draw();
      },
      tab === key ? "primary" : "secondary",
    );
    b.setAttribute("aria-pressed", String(tab === key));
    nav.append(b);
  }
  root.append(nav);
  const tools = node("div", "airow nx-tools");
  if (["overview", "orders", "products"].includes(tab))
    tools.append(
      control(
        "Periodo",
        [
          ["today", "Hoy"],
          ["week", "Últimos 7 días"],
          ["month", "Este mes"],
          ["all", "Todo el historial"],
        ],
        period,
        (v) => (period = v),
      ),
    );
  tools.append(
    link("Panel MVP ↗", "https://nexorastoresf.github.io/admin.html"),
    link(
      "Atender pedidos ↗",
      "https://nexorastoresf.github.io/admin-pedidos.html",
    ),
  );
  root.append(tools);
  if (tab === "overview") {
    root.append(
      cards([
        ["Clientes registrados", members.size],
        [
          "Pedidos activos",
          all.filter((o) =>
            ["pending", "verified", "processing"].includes(o.status),
          ).length,
        ],
        ["Ventas completadas", sales.length],
        ["Valor de ventas", value(sales)],
      ]),
      node(
        "p",
        "ainote",
        "Ventas por fecha de creación del pedido. No representan ganancia ni depósitos bancarios.",
      ),
    );
    const g = node("div", "nx-charts");
    g.append(chart(all), statuses(orders));
    root.append(g);
    const recent = section("Pedidos recientes");
    recent.append(ordersList(orders, 5));
    root.append(recent);
    const a = section("Novedades de esta sesión");
    a.append(
      node(
        "p",
        "",
        alerts.length
          ? alerts[0].text
          : "Sin nuevos movimientos desde la conexión.",
      ),
    );
    root.append(a);
  } else if (tab === "orders") {
    const e = section(
      "Pedidos de Nexora",
      "Consulta estados y productos. Los cambios se realizan en el panel MVP oficial.",
    );
    const filters = node("div", "airow");
    filters.append(
      control(
        "Estado",
        [["all", "Todos"], ...Object.entries(labels)],
        filter,
        (v) => (filter = v),
      ),
    );
    const search = node("input", "search");
    search.type = "search";
    search.placeholder = "Buscar producto o cliente";
    search.value = searchText;
    search.setAttribute("aria-label", "Buscar pedido");
    const results = node("div");
    const refresh = () => {
      const q = searchText.toLowerCase();
      const filtered = orders.filter(
        (o) =>
          (filter === "all" || o.status === filter) &&
          [o.product, o.game, o.customer].join(" ").toLowerCase().includes(q),
      );
      results.replaceChildren(
        node("p", "ainote", filtered.length + " pedido(s)"),
        ordersList(filtered),
      );
    };
    search.oninput = () => {
      searchText = search.value;
      refresh();
    };
    filters.append(search);
    e.append(filters, results);
    refresh();
    root.append(e);
  } else if (tab === "clients") {
    const e = section(
      "Clientes registrados",
      "Historial de pedidos y compras completadas por cliente.",
    );
    const list = node("div", "list");
    for (const m of [...members.values()].sort(
      (a, b) => completed(b.orders).length - completed(a.orders).length,
    )) {
      const details = node("details", "item project-only"),
        summary = node("summary"),
        d = node("div", "grow");
      d.append(
        node("b", "", m.name),
        node(
          "small",
          "",
          m.orders.length +
            " pedidos · " +
            completed(m.orders).length +
            " compras",
        ),
      );
      summary.append(
        d,
        node("b", "", value(completed(m.orders))),
        node("span", "project-chevron", "⌄"),
      );
      details.append(summary);
      const body = node("div", "project-detail");
      body.append(
        node("p", "ainote", "Registro: " + dateText(m.joinedAt)),
        ordersList(m.orders, 30),
      );
      details.append(body);
      list.append(details);
    }
    if (!members.size)
      list.append(node("p", "empty", "No hay clientes registrados."));
    e.append(list);
    root.append(e);
  } else if (tab === "finance") root.append(financePanel(all));
  else if (tab === "products") {
    const e = section(
      "Productos más vendidos",
      "Ranking calculado de pedidos completados. No refleja el inventario ni permite editar precios.",
    );
    e.append(productList(orders));
    root.append(e);
  } else if (tab === "activity") {
    const e = section(
      "Actividad en tiempo real",
      "Avisos de nuevos clientes, pedidos y cambios de estado detectados desde que abriste esta sección.",
    );
    const list = node("div", "list");
    for (const a of alerts) {
      const r = node("div", "item"),
        d = node("div", "grow");
      d.append(node("b", "", a.text), node("small", "", dateText(a.date)));
      r.append(d);
      list.append(r);
    }
    if (!alerts.length)
      list.append(
        node(
          "p",
          "empty",
          "No se han detectado novedades durante esta sesión.",
        ),
      );
    e.append(list);
    const h = section(
      "Historial de pedidos",
      "Movimientos registrados por fecha de creación, no auditoría completa de la tienda.",
    );
    h.append(ordersList(all, 30));
    root.append(e, h);
  }
  root.append(
    node(
      "p",
      "ainote",
      "Conexión de solo lectura · se actualiza mientras esta sección está abierta.",
    ),
  );
}

function subscribe(user) {
  stop();
  if (!active || !isAdmin(user)) return;
  const version = epoch;
  draw();
  stopUsers = onSnapshot(
    collection(db, "users"),
    (snap) => {
      if (version !== epoch) return;
      const ids = new Set(snap.docs.map((d) => d.id));
      for (const [uid, unsubscribe] of listeners)
        if (!ids.has(uid)) {
          unsubscribe();
          listeners.delete(uid);
          members.delete(uid);
          waiting.delete(uid);
          errors.delete(uid);
        }
      for (const member of snap.docs) {
        const uid = member.id,
          data = member.data(),
          name = String(data.displayName || "Usuario Nexora"),
          joinedAt = data.joinedAt?.toDate?.() || null;
        if (listeners.has(uid)) {
          const m = members.get(uid);
          m.name = name;
          m.joinedAt = joinedAt;
          for (const o of m.orders) o.customer = name;
          continue;
        }
        members.set(uid, { name, joinedAt, orders: [] });
        waiting.add(uid);
        listeners.set(
          uid,
          onSnapshot(
            collection(db, "users", uid, "orders"),
            (orders) => {
              if (version !== epoch || !members.has(uid)) return;
              // Keep only the minimum fields needed for aggregate monitoring.
              members.get(uid).orders = orders.docs.map((d) => {
                const o = d.data(),
                  date = o.createdAt?.toDate?.() || null;
                const price =
                  typeof o.price === "number" &&
                  Number.isFinite(o.price) &&
                  o.price >= 0
                    ? Math.round(o.price * 100)
                    : null;
                const cents =
                  Number.isSafeInteger(o.priceCents) && o.priceCents >= 0
                    ? o.priceCents
                    : price;
                return {
                  key: uid + "/" + d.id,
                  customer: members.get(uid).name,
                  product: String(o.product || "Producto"),
                  game: String(o.game || ""),
                  payment: String(o.paymentMethod || ""),
                  status: String(o.status || ""),
                  date:
                    date instanceof Date && Number.isFinite(date.getTime())
                      ? date
                      : null,
                  cents,
                };
              });
              waiting.delete(uid);
              errors.delete(uid);
              draw();
            },
            () => {
              if (version !== epoch) return;
              waiting.delete(uid);
              errors.add(uid);
              draw();
            },
          ),
        );
      }
      usersReady = true;
      usersError = "";
      draw();
    },
    () => {
      if (version !== epoch) return;
      usersError =
        "Firestore no autorizó la lectura de clientes o se perdió la conexión. Comprueba tu cuenta MVP y las reglas de Nexora.";
      draw();
    },
  );
}
async function connectAccount() {
  if (connecting) return;
  connecting = true;
  message = "";
  draw();
  try {
    await session;
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const result = await signInWithPopup(auth, provider);
    if (!(await verifyAccount(result.user))) {
      await signOut(auth);
      message = "Esta cuenta no tiene permisos MVP en Nexora.";
    }
  } catch (e) {
    message =
      e.code === "auth/unauthorized-domain"
        ? "Firebase aún no autoriza el dominio sf-community-sf.github.io. Añádelo a Authentication → Settings → Authorized domains del proyecto Nexora."
        : e.code === "auth/popup-closed-by-user"
          ? "Se cerró la ventana de acceso."
          : e.code === "auth/popup-blocked"
            ? "Permite las ventanas emergentes para conectar Nexora."
            : "No fue posible conectar la cuenta. Comprueba la sesión de Google y vuelve a intentar.";
  } finally {
    connecting = false;
    draw();
  }
}
async function disconnect() {
  latestMonthly = null;
  stop();
  message = "";
  try {
    await signOut(auth);
  } catch {
    message = "No se pudo cerrar la sesión de Nexora.";
  }
  draw();
}
onAuthStateChanged(auth, async (user) => {
  await verifyAccount(user);
  if (auth.currentUser !== user) return;
  if (!isAdmin(user)) latestMonthly = null;
  if (!active) return;
  stop();
  if (isAdmin(user)) subscribe(user);
  else draw();
});
window.sfNexoraLive = {
  getMonthly() {
    return isAdmin(auth.currentUser) && latestMonthly
      ? { ...latestMonthly }
      : null;
  },
  mount(element, settings, save) {
    root = element;
    if (settings !== undefined) finance = settings || {};
    if (typeof save === "function") saveFinance = save;
    if (!active) {
      active = true;
      if (isAdmin(auth.currentUser)) subscribe(auth.currentUser);
    }
    draw();
  },
  unmount() {
    active = false;
    stop();
    root = null;
  },
};
document.getElementById("logout")?.addEventListener("click", () => {
  stop();
  void signOut(auth).catch(() => {});
});
window.addEventListener("pagehide", () => window.sfNexoraLive.unmount());
window.addEventListener("pageshow", () => {
  const el = document.getElementById("nexoraLive");
  if (el) window.sfNexoraLive.mount(el);
});
