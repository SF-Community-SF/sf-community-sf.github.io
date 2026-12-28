const fs = require("fs"),
  { chromium, webkit, devices } = require("playwright-core"),
  assert = require("assert/strict");
const ownerEmail = "owner@example.test";
const guestEmail = "team.member.sf@example.test";
const hash = (email) =>
  require("node:crypto").createHash("sha256").update(email).digest("hex");
const app = "https://sf.local/";
const mockAuth = `
export const getAuth=()=>({}),browserLocalPersistence={},setPersistence=async()=>{},signOut=async()=>{},createUserWithEmailAndPassword=()=>{},sendEmailVerification=()=>{},sendPasswordResetEmail=()=>{};
export const signInWithEmailAndPassword=async(a,email,password)=>{if(password==='wrong')throw Object.assign(Error('invalid'),{code:'auth/invalid-credential'});if(password==='network')throw Object.assign(Error('offline'),{code:'auth/network-request-failed'});sessionStorage.setItem('email',email); return {user:a.currentUser={email,uid:email,emailVerified:true,getIdToken:async()=>'test'}}}
export const onAuthStateChanged=(a,f)=>{const email=sessionStorage.getItem('email'); if(email)signInWithEmailAndPassword(a,email).then(r=>f(r.user));else f(null)}
`;
const database = `
export const getDatabase=()=>({}),ref=(_,path)=>path, push=p=>({key:'id1'}),child=(p,k)=>p+'/'+k;
export function onValue(path,fn,fail){
 if(path==='sharedPanels/nexora'){
   const share=()=>fn({val:()=>JSON.parse(localStorage.getItem('shared')||'null')});
   window.addEventListener('storage',share);share();return ()=>window.removeEventListener('storage',share);
 }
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
export const serverTimestamp=()=>Date.now();
export const update=(p,t)=>set(p,{...JSON.parse(localStorage.getItem('data'))[p.split('/')[2]],...t});
`;
(async () => {
  const apple = process.env.SF_TEST_ENGINE === "webkit";
  const mobile = devices[apple ? "iPhone 13" : "Pixel 7"];
  const browser = apple
    ? await webkit.launch()
    : await chromium.launch({ channel: "chrome" });
  try {
    const ctx = await browser.newContext({
      ...mobile,
      viewport: { width: 1280, height: 800 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const admin = await ctx.newPage(),
      guest = await ctx.newPage(),
      otherDevice = await (await browser.newContext({ serviceWorkers: "block" })).newPage(),
      errors = [],
      bad = [],
      writes = [];
    let revision = 4,
      rejectWrite = false;
    const payload = {
      projects: [
        { id: 1, name: "Prueba", steps: [{ name: "Privada", done: true }] },
        { id: 2, name: "Prueba" },
        { id: 90001, name: "Nexora Store" },
      ],
      tasks: [{ id: 9, name: "Coordinar entrega", done: false }],
      activity: [{ text: "restricted", date: new Date().toISOString() }],
      sfBookmarks: [{ name: "restricted" }],
      nexoraSales: [
        {
          name: "restricted",
          id: 1,
          date: "2026-12-31",
          revenue: 35,
          cost: 10,
        },
        { id: 2, date: "2027-01-01", revenue: 28, cost: 1 },
      ],
      name: "Stiven",
    };
    for (const p of [admin, guest, otherDevice]) {
      p.setDefaultTimeout(12000);
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.log(e.message);
      });
      await p.route("**/*", async (r) => {
        let url = new URL(r.request().url()),
          f = url.pathname.split("/").pop() || "index.html";
        if (p === guest && /workspaces|businesses|nexora-live/.test(url.href))
          bad.push(f);
        if (url.host.endsWith("firebaseio.com")) {
          if (url.pathname === "/sharedPanels/nexora.json") {
            const body = r.request().postDataJSON();
            if (
              p === guest ||
              JSON.stringify(body).includes("restricted") ||
              body.payload.includes("assignmentRecipient")
            )
              bad.push("private");
            await p.evaluate(
              (message) =>
                localStorage.setItem("shared", JSON.stringify(message)),
              body,
            );
            return r.fulfill({ json: body });
          }
          if (r.request().method() === "PUT") {
            if (rejectWrite) return r.fulfill({ status: 503, body: "offline" });
            if (r.request().headers()["if-match"] !== '"' + revision + '"')
              return r.fulfill({ status: 412, body: "conflict" });
            revision++;
            writes.push(r.request().postDataJSON());
            Object.assign(payload, JSON.parse(writes.at(-1).payload));
          }
          return r.fulfill({
            headers: {
              "Access-Control-Expose-Headers": "ETag",
              ETag: '"' + revision + '"',
            },
            json: { revision, payload: JSON.stringify(payload) },
          });
        }
        if (url.host === "www.gstatic.com")
          return r.fulfill({
            contentType: "text/javascript",
            body:
              f === "firebase-database.js"
                ? database
                : f === "firebase-auth.js"
                  ? mockAuth
                  : "export const initializeApp=()=>({})",
          });
        if (f === "access.js") {
          const source = fs
            .readFileSync(f, "utf8")
            .replace(
              /(const ownerDigest\s*=\s*")[0-9a-f]{64}/,
              (_, start) => start + hash(ownerEmail),
            )
            .replace(
              /(collaboratorSlots\s*=\s*new Map\(\s*\[\s*\[\s*")[0-9a-f]{64}/,
              (_, start) => start + hash(guestEmail),
            );
          return r.fulfill({ contentType: "text/javascript", body: source });
        }
        if (url.host === "sf.local") {
          const file =
            url.pathname === "/" ? "index.html" : url.pathname.slice(1);
          const types = {
            css: "text/css",
            js: "text/javascript",
            html: "text/html",
            png: "image/png",
            webp: "image/webp",
            webmanifest: "application/manifest+json",
          };
          if (/^(assets\/)?[a-z0-9.-]+$/.test(file) && fs.existsSync(file))
            return r.fulfill({
              contentType: types[file.split(".").pop()],
              body: fs.readFileSync(file),
            });
        }
        return r.abort();
      });
    }
    const btn = (p, name) => p.getByRole("button", { name, exact: true });
    const login = async (p, name) => {
      await p.goto(app);
      await p.fill("#identifier", name);
      await p.fill("#password", "test");
      await p.click("#accessSubmit");
    };
    const fits = async (p, selector) => {
      assert.ok(
        await p
          .locator(selector)
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        selector + " overflow",
      );
    };
    await guest.setViewportSize({ width: 360, height: 760 });
    await guest.goto(app + "?instalar=1");
    const guide = guest.locator("#installGuide");
    await guide.waitFor();
    assert.match(
      await guide.innerText(),
      apple
        ? /Safari.*Compartir.*Añadir a la pantalla de inicio/s
        : /APK.*Android/s,
    );
    assert.equal(await guide.locator('a[href$=".zip"]').count(), 0);
    assert.ok(await guest.locator("#installFromPhone").isHidden());
    await btn(guest, "Cerrar instrucciones").click();
    await guest.goto(app);
    const loginAttempt = async (email, password) => {
      await guest.fill("#identifier", email);
      await guest.fill("#password", password);
      await guest.click("#accessSubmit");
    };
    await loginAttempt(guestEmail, "network");
    await guest.getByText(/No se pudo conectar/).waitFor();
    await loginAttempt("not-invited@example.test", "wrong");
    await guest.getByText(/Intentos restantes: 2/).waitFor();
    await loginAttempt(guestEmail, "wrong");
    await guest.getByText(/Intentos restantes: 1/).waitFor();
    await guest.reload();
    await loginAttempt(guestEmail, "wrong");
    await guest.getByText(/Acceso bloqueado/).waitFor();
    assert.ok(await guest.locator("#accessSubmit").isDisabled());
    assert.ok(await guest.locator("#identifier").isDisabled());
    assert.ok(await guest.locator("#password").isDisabled());
    await admin.goto(app);
    await admin.getByText(/Acceso bloqueado/).waitFor();
    assert.ok(await admin.locator("#accessSubmit").isDisabled());
    await otherDevice.goto(app);
    await otherDevice.locator("#accessSubmit:enabled").waitFor();
    assert.ok(await otherDevice.locator("#identifier").isEnabled());
    await guest.reload();
    await guest.getByText(/Acceso bloqueado/).waitFor();
    assert.ok(await guest.locator("#accessSubmit").isDisabled());
    await guest.evaluate(() => {
      const realNow = Date.now;
      Date.now = () => realNow() + 24 * 60 * 60 * 1000;
    });
    await guest.waitForTimeout(1200);
    assert.ok(await guest.locator("#accessSubmit").isDisabled());
    assert.match(await guest.locator("#notice").innerText(), /sin|no tiene vencimiento automático/);
    assert.doesNotMatch(await guest.locator("#notice").innerText(), /minutos|Vuelve a intentar/i);
    // Clear only the mocked browser test fixture to continue testing valid roles.
    await guest.evaluate(() => {
      localStorage.setItem("sf-login-attempts-v2", JSON.stringify({ failures: 0, blocked: false }));
    });
    await guest.locator("#accessSubmit:enabled").waitFor();
    await login(guest, guestEmail);
    await guest.waitForSelector(".sf-member .sf-home");
    await guest.locator("#sfMore").click();
    const guestMenu = guest.locator("#mobileMenu");
    assert.ok(
      await guestMenu
        .getByRole("button", {
          name: apple ? "Añadir a pantalla de inicio" : "Descargar",
        })
        .isVisible(),
    );
    assert.equal(
      await guestMenu
        .getByText(/Finanzas|Mis enlaces|Equipo|Asignar tareas/)
        .count(),
      0,
    );
    await guestMenu
      .getByRole("button", { name: "Tareas", exact: true })
      .click();
    await guest.getByRole("heading", { name: "Tareas", exact: true }).waitFor();
    await guest.locator('#nav [data-page="home"]').click();
    await admin.bringToFront();
    const policyStart = Date.now();
    await login(admin, ownerEmail);
    await admin.locator(".sf-console-welcome").waitFor();
    assert.equal(await admin.locator(".nav.external, [data-view=bookmarks], [data-sf-nav=bookmarks]").count(), 0);
    assert.equal(await admin.locator(".sf-console-policy").count(), 1);
    await admin.getByRole("img", { name: "Avance global: 25 por ciento" }).waitFor();
    const dismissPolicy = admin.getByRole("button", { name: "Cerrar aviso de uso responsable" });
    const reopenPolicy = admin.getByRole("button", { name: "Ver aviso de uso responsable" });
    assert.ok(await dismissPolicy.isHidden());
    await admin.waitForTimeout(2000);
    assert.ok(await dismissPolicy.isHidden());
    await dismissPolicy.waitFor();
    assert.ok(await dismissPolicy.isEnabled());
    assert.ok(Date.now() - policyStart >= 5000);
    await admin.emulateMedia({ reducedMotion: "no-preference" });
    assert.equal(await admin.locator(".sf-aurora").evaluate(el => getComputedStyle(el, "::before").animationName), "sf-executive-glow");
    assert.equal(await admin.locator(".sf-hud").evaluate(el => getComputedStyle(el, "::before").animationName), "sf-atmosphere-drift");
    assert.notEqual(await admin.locator(".sf-flux").evaluate(el => getComputedStyle(el).display), "none");
    await admin.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await admin.locator(".sf-aurora").evaluate(el => getComputedStyle(el, "::before").animationName), "none");
    assert.equal(await admin.locator(".sf-hud").evaluate(el => getComputedStyle(el, "::before").animationName), "none");
    await dismissPolicy.click();
    await reopenPolicy.waitFor();
    await admin.setViewportSize({ width: 390, height: 844 });
    await fits(admin, ".sf-console-welcome");
    await fits(admin, ".sf-console-actions");
    await fits(admin, ".sf-metric-progress");
    await admin.fill("#search", "Prueba");
    await admin.fill("#search", "");
    await reopenPolicy.waitFor();
    await reopenPolicy.click();
    await admin.getByText("SF Community es una plataforma exclusiva", { exact: false }).waitFor();
    await dismissPolicy.click();
    await reopenPolicy.waitFor();
    await admin.setViewportSize({ width: 1280, height: 800 });
    const pct = admin.locator('[data-sf-project="1"] .sf-project-pct');
    assert.equal(await pct.innerText(), "100%");
    await btn(admin, "Asignar tareas").click();
    await admin.fill(
      "#assignmentManager input[type=email]",
      "other@example.test",
    );
    await btn(admin, "Vincular a Nexora").click();
    await admin.getByText(/El correo no coincide/).waitFor();
    await admin.fill("#assignmentManager input[type=email]", guestEmail);
    await btn(admin, "Vincular a Nexora").click();
    await admin.selectOption("dialog#assignmentManager select", "1");
    await admin.fill(
      "#assignmentManager input:not([type=email])",
      "Tarea <prueba>",
    );
    await btn(admin, "Asignar a Nexora").click();
    await btn(admin, "Cerrar").click();
    await btn(guest, "Completar").waitFor();
    await fits(guest, ".sf-member");
    await fits(guest, "#content");
    await guest.getByText("Coordinar entrega").waitFor();
    assert.equal(
      await guest
        .locator(
          '#content [data-add],#content [data-delete],#content input, #sfManageWork, #assignmentManager, [data-view="businessFinance"]',
        )
        .count(),
      0,
    );
    await guest.locator('#nav [data-page="projects"]').click();
    await guest.locator('details[data-project="1"] summary').click();
    await guest.getByText("Privada", { exact: true }).waitFor();
    assert.equal(
      await guest
        .locator('details[data-project="1"] .sf-project-pct')
        .innerText(),
      "50%",
    );
    await guest.locator('#nav [data-page="work"]').click();
    await guest
      .getByRole("heading", { name: "Mis trabajos", exact: true })
      .waitFor();
    await fits(guest, ".sf-work-row");
    await fits(guest, "#nav");
    assert.equal(await pct.innerText(), "50%");
    assert.equal(
      await admin.locator('[data-sf-project="2"] .sf-project-pct').innerText(),
      "—",
    );
    assert.equal(await guest.locator("[data-complete]").count(), 1);
    await admin.click('[data-sf-project="1"]');
    await admin.fill("#step-1", "borrador");
    await btn(guest, "Completar").click();
    const detail = admin.locator("details[open] .project-progress span");
    await admin.waitForFunction(
      () =>
        document.querySelector("details[open] .project-progress span")
          ?.textContent === "100%",
    );
    assert.equal(await admin.inputValue("#step-1"), "borrador");
    await guest.reload();
    await guest.locator('#nav [data-page="work"]').click();
    await guest.getByText("Completada", { exact: true }).waitFor();
    await guest.locator('[data-filter="pending"]').click();
    assert.equal(await guest.locator(".sf-work-row").count(), 0);
    await guest.locator('[data-filter="all"]').click();
    await guest.setViewportSize({ width: 1280, height: 800 });
    assert.equal(await btn(guest, "Reabrir").count(), 0);
    await btn(admin, "Asignar tareas").click();
    await btn(admin, "Reabrir").click();
    await btn(admin, "Cerrar").click();
    await admin.waitForFunction(
      () =>
        document.querySelector("details[open] .project-progress span")
          ?.textContent === "50%",
    );
    await admin.click('[data-step-add="1"]');
    await admin.waitForFunction(
      () => !document.querySelector("#syncStatus").textContent,
    );
    assert.equal(await detail.innerText(), "33%");
    assert.equal(writes.length, 2);
    assert.ok(!writes[1].payload.includes("Tarea <prueba>"));
    await admin.locator('#nav [data-view="tasks"]').click();
    await admin.getByText("Trabajos de Nexora").waitFor();
    await btn(guest, "Completar").click();
    await admin
      .locator(".sf-review")
      .getByText(/Nexora · /)
      .waitFor();
    await admin.locator('#nav [data-view="home"]').click();
    await admin.click('[data-sf-project="1"]');
    await admin.setViewportSize({ width: 360, height: 760 });
    await fits(admin, ".top");
    await fits(admin, "html");
    await fits(guest, "html");
    await admin.locator('#nav [data-view="projects"]').click();
    await admin
      .getByRole("heading", { name: "Mis proyectos", exact: true })
      .waitFor();
    await admin.locator("#sfMore").click();
    const adminMenu = admin.locator("#mobileMenu");
    assert.ok(
      await adminMenu
        .getByRole("button", { name: "Finanzas generales" })
        .isVisible(),
    );
    assert.equal(await adminMenu.getByText(/Mis enlaces|GitHub/).count(), 0);
    await adminMenu.getByRole("button", { name: "Privacidad", exact: true }).click();
    await admin.getByRole("heading", { name: "Privacidad", exact: true }).waitFor();
    await admin.locator('#nav [data-view="projects"]').click();
    await admin
      .locator("summary")
      .filter({ hasText: "Prueba" })
      .first()
      .click();
    for (const selector of [
      "#sfMore",
      '#nav [data-view="projects"]',
      '#nav [data-view="tasks"]',
    ]) {
      const box = await admin.locator(selector).boundingBox();
      assert.ok(
        box && box.height >= 44 && box.width >= 44,
        selector + " touch size",
      );
    }
    await btn(admin, "Asignar tareas").click();
    await fits(admin, "#assignmentManager");
    admin.on("dialog", (d) => d.accept());
    await btn(admin, "Quitar").click();
    await guest.getByText("No hay trabajos asignados.").waitFor();
    await btn(admin, "Cerrar").click();
    assert.equal(await detail.innerText(), "50%");
    await guest.locator('#nav [data-page="home"]').click();
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [844, 390],
      [768, 1024],
      [1280, 800],
    ]) {
      await guest.setViewportSize({ width, height });
      await fits(guest, "html");
      if (width <= 760 || height <= 540) {
        await guest.locator("#sfMore").waitFor();
        // Mobile WebKit may finish resizing its visual viewport after setViewportSize.
        await guest.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            ),
        );
        await guest
          .waitForFunction(
            () => {
              const v = window.visualViewport;
              return (
                Math.abs(
                  document.querySelector(".side").getBoundingClientRect()
                    .bottom - (v ? v.offsetTop + v.height : innerHeight),
                ) <= 1
              );
            },
            null,
            { timeout: 2500 },
          )
          .catch(() => {});
        const geometry = await guest.locator(".side").evaluate((bar) => {
          const rect = bar.getBoundingClientRect(),
            v = window.visualViewport;
          return {
            bottom: rect.bottom,
            offset: getComputedStyle(bar).bottom,
            clientHeight: document.documentElement.clientHeight,
            scale: v?.scale,
            top: rect.top,
            position: getComputedStyle(bar).position,
            visibleBottom: v ? v.offsetTop + v.height : innerHeight,
            innerHeight,
            innerWidth,
          };
        });
        assert.equal(geometry.position, "fixed");
        assert.ok(
          geometry.top > 0 &&
            Math.abs(geometry.bottom - geometry.visibleBottom) <= 1,
          "bottom bar at " +
            width +
            "x" +
            height +
            " " +
            JSON.stringify(geometry),
        );
      }
    }
    await admin.setViewportSize({ width: 1280, height: 800 });
    await admin.clock.setFixedTime(new Date("2027-01-01T03:00:00Z"));
    await admin.evaluate(() => {
      window.sfNexoraLive = { mount() {}, unmount() {} };
    });
    await admin.locator('[data-view="companies"]').click();
    await admin.locator('[data-biz-value="nexora"]').click();
    await admin.locator("#content details summary").click();
    assert.equal(await admin.inputValue("#saleDate"), "2026-12-31");
    assert.deepEqual(
      await admin.locator("#content details .num").allTextContents(),
      ["1", "S/ 35.00", "S/ 10.00", "S/ 25.00"],
    );
    await admin.locator('[data-view="ai"]').click();
    await admin.evaluate(() => {
      window.events = [];
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          async writeText(value) {
            await Promise.resolve();
            window.events.push(value);
          },
        },
      });
      HTMLAnchorElement.prototype.click = function () {
        window.events.push(this.href);
      };
    });
    await admin.fill("#aiPrompt", "mensaje de prueba");
    await admin.click("#aiOpen");
    await admin.waitForFunction(() => window.events.length === 2);
    assert.deepEqual(await admin.evaluate(() => window.events), [
      "mensaje de prueba",
      "https://chatgpt.com/",
    ]);
    await admin.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", { value: undefined }),
    );
    await admin.click("#aiOpen");
    await admin.locator("#aiStatus a").waitFor();
    assert.equal(await admin.evaluate(() => window.events.length), 2);
    await admin.locator("[data-view=privacy]").click();
    await admin
      .getByRole("heading", { name: "Privacidad", exact: true })
      .waitFor();
    await admin.locator("#projectExpand").click();
    await admin.locator('[data-project-open="90001"]').click();
    rejectWrite = true;
    await admin.locator('[data-delete="projects:90001"]').click();
    await admin.locator("#retryPanel").waitFor();
    assert.equal(await admin.locator('[data-project-open="90001"]').count(), 0);
    assert.ok(!(await admin.locator(".shell").evaluate((el) => el.inert)));
    assert.ok(
      await admin.evaluate(() =>
        Object.keys(sessionStorage).some((k) => k.startsWith("sf:pending:")),
      ),
    );
    rejectWrite = false;
    await admin.locator("#retryPanel").click();
    await admin.waitForFunction(
      () => !document.querySelector("#syncStatus").textContent,
    );
    assert.ok(!payload.projects.some((p) => p.id === 90001));
    await admin.reload();
    await admin.locator(".sf-home").waitFor();
    assert.equal(await admin.locator('[data-project-open="90001"]').count(), 0);
    await guest.goto(app + "?deny");
    await guest.getByText(/No se pudieron consultar tus trabajos/).waitFor();
    await admin.goto(app + "?deny");
    await admin.getByText(/Avance parcial/).waitFor();
    await btn(admin, "Asignar tareas").click();
    assert.ok(await btn(admin, "Asignar a Nexora").isDisabled());
    // Independent desktop context: pointer follows the mouse, then respects reduced motion.
    await otherDevice.bringToFront();
    await otherDevice.emulateMedia({ reducedMotion: "no-preference" });
    await login(otherDevice, ownerEmail);
    await otherDevice.locator(".sf-home").waitFor();
    const metricHover = otherDevice.locator(".sf-metric").first();
    await metricHover.waitFor({ state: "visible" });
    await otherDevice.waitForTimeout(250);
    const bounds = await metricHover.boundingBox();
    assert.ok(bounds);
    await otherDevice.mouse.move(bounds.x + 20, bounds.y + 20);
    await otherDevice.waitForFunction(() => document.querySelector(".sf-metric.sf-pointer-active"));
    const firstX = await metricHover.evaluate(el => el.style.getPropertyValue("--sf-pointer-x"));
    await otherDevice.mouse.move(bounds.x + 90, bounds.y + 40);
    await otherDevice.waitForFunction(previous => {
      const el = document.querySelector(".sf-metric.sf-pointer-active");
      return el && el.style.getPropertyValue("--sf-pointer-x") !== previous;
    }, firstX);
    assert.ok(await otherDevice.locator(".sf-pointer-light.sf-pointer-visible").count());
    await otherDevice.emulateMedia({ reducedMotion: "reduce" });
    await otherDevice.waitForFunction(() => !document.querySelector(".sf-pointer-active"));
    assert.equal(await otherDevice.locator(".sf-pointer-light").evaluate(el => getComputedStyle(el).display), "none");
    assert.deepEqual(bad, []);
    assert.deepEqual(errors, []);
    console.log(
      (apple ? "WebKit / iPhone" : "Chromium / Android") +
        " OK: instalación, navegación táctil, panel compartido, Mis trabajos, atribución, correo, roles, privacidad, avances, borrador, recarga, retiro, permisos denegados, pantallas de 320 a 1280 px y modo horizontal.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
