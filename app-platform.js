(() => {
  "use strict";

  const menu = document.getElementById("mobileMenu");
  const more = document.getElementById("sfMore");
  const guide = document.getElementById("installGuide");
  const installAction = document.getElementById("confirmInstall");
  const installStatus = document.getElementById("installStatus");
  const side = document.querySelector(".side");
  const standalone = matchMedia("(display-mode: standalone)");
  const platform =
    navigator.userAgentData?.platform || navigator.platform || "";
  const ua = navigator.userAgent;
  const isAppleMobile =
    /iPad|iPhone|iPod/i.test(ua) ||
    (/Mac/i.test(platform) && navigator.maxTouchPoints > 1);
  const isAndroid =
    !isAppleMobile && (/Android/i.test(platform) || /Android/i.test(ua));
  const isWindows =
    !isAppleMobile &&
    !isAndroid &&
    !/Windows Phone|Win32; x86/i.test(ua) &&
    (/^Win/i.test(platform) || /Windows NT/i.test(ua));
  const download = isAndroid
    ? "SF-Community.apk"
    : isWindows
      ? "SF-Community.exe"
      : "";
  const label = isAppleMobile
    ? "Añadir a pantalla de inicio"
    : download
      ? "Descargar"
      : "Instalar app";

  function refreshInstallControls() {
    for (const button of document.querySelectorAll("[data-sf-install]")) {
      button.hidden = !download && installed();
      const title = label;
      button.title = title;
      button.setAttribute("aria-label", title);
      const bold = button.querySelector("b");
      if (bold) bold.textContent = label;
      else {
        const icon = button.querySelector("span");
        if (icon)
          button.replaceChildren(icon, document.createTextNode(" " + label));
        else button.textContent = label;
      }
    }
    installAction.hidden =
      !!download || isAppleMobile || installed() || !installEvent;
  }

  function installed() {
    return justInstalled || standalone.matches || navigator.standalone === true;
  }
  let installEvent = null;
  let justInstalled = false;

  function downloadFile() {
    const a = document.createElement("a");
    a.href = "./descargas/" + download;
    a.download = download;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function showInstallGuide() {
    if (!download && installed()) return;
    document.getElementById("installTitle").textContent = isAppleMobile
      ? "SF Community en iOS"
      : "Instalar SF Community";
    let instructions;
    if (download) {
      instructions = isAndroid
        ? ["Descarga el APK y ábrelo en Android 8 o posterior."]
        : [
            "Descarga el EXE para Windows de 64 bits. Requiere Microsoft WebView2.",
          ];
    } else if (isAppleMobile) {
      instructions = [
        "Para usar la versión web, abre esta página en Safari y toca Compartir.",
        "Selecciona Añadir a la pantalla de inicio.",
        "Activa Abrir como app web si aparece y toca Añadir.",
      ];
    } else if (installEvent) {
      instructions = [
        "Toca Instalar y confirma en la ventana de tu navegador.",
      ];
    } else {
      instructions = [
        "Usa SF Community en el navegador o escanea el código con tu celular.",
      ];
    }
    const steps = document.getElementById("installSteps");
    steps.replaceChildren(
      ...instructions.map((text) => {
        const item = document.createElement("li");
        item.textContent = text;
        return item;
      }),
    );
    document.getElementById("installFromPhone").hidden =
      isAppleMobile || isAndroid;
    refreshInstallControls();
    if (download) {
      installAction.hidden = false;
      installAction.textContent = label;
    }
    installStatus.textContent = "";
    if (!guide.open) guide.showModal();
  }

  async function requestInstallation() {
    if (download) {
      downloadFile();
      return;
    }
    if (isAppleMobile) {
      showInstallGuide();
      return;
    }
    const promptEvent = installEvent;
    if (!promptEvent) {
      showInstallGuide();
      return;
    }
    installEvent = null;
    installAction.hidden = true;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        if (guide.open) guide.close();
      } else if (guide.open) {
        showInstallGuide();
        installStatus.textContent =
          "Puedes instalarla más adelante desde el navegador.";
      }
    } catch {
      showInstallGuide();
    }
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installEvent = event;
    refreshInstallControls();
    if (guide.open) showInstallGuide();
  });
  window.addEventListener("appinstalled", () => {
    justInstalled = true;
    installEvent = null;
    refreshInstallControls();
    if (guide.open) guide.close();
  });
  standalone.addEventListener?.("change", refreshInstallControls);
  installAction.addEventListener("click", requestInstallation);

  document.addEventListener("click", (event) => {
    const installButton = event.target.closest("[data-sf-install]");
    if (installButton) {
      if (menu.open) menu.close();
      requestInstallation();
      return;
    }
    if (event.target.closest("[data-close-sheet]")) {
      event.target.closest("dialog").close();
    }
  });

  function primaryDestination(control) {
    if (control.dataset.page)
      return ["home", "projects", "work"].includes(control.dataset.page);
    return ["home", "projects", "tasks"].includes(control.dataset.view);
  }

  function scrollToContent() {
    requestAnimationFrame(() => {
      const heading = document.querySelector("#content h1");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      window.scrollTo(0, 0);
    });
  }

  function openMenu() {
    const destinations = document.getElementById("menuDestinations");
    destinations.replaceChildren();
    // The active workspace constructs its navigation after sign-in.
    for (const source of side.querySelectorAll(
      ".nav > button, .nav > a[href]",
    )) {
      if (primaryDestination(source)) continue;
      const link = source.tagName === "A";
      const option = document.createElement(link ? "a" : "button");
      const label = source.querySelector("b")?.textContent || source.title;
      const icon = document.createElement("span");
      icon.setAttribute("aria-hidden", "true");
      const glyph = source.querySelector("span svg, :scope > svg");
      if (glyph) icon.append(glyph.cloneNode(true));
      else icon.textContent = source.querySelector("span")?.textContent || "›";
      option.append(icon, document.createTextNode(label));
      if (source.classList.contains("active"))
        option.setAttribute("aria-current", "page");
      if (link) {
        option.href = source.href;
        option.target = "_blank";
        option.rel = "noopener noreferrer";
        option.addEventListener("click", () => menu.close());
      } else {
        option.type = "button";
        option.addEventListener("click", () => {
          menu.close();
          source.click();
          scrollToContent();
        });
      }
      destinations.append(option);
    }
    more.setAttribute("aria-expanded", "true");
    menu.showModal();
  }
  more.addEventListener("click", openMenu);
  menu.addEventListener("close", () =>
    more.setAttribute("aria-expanded", "false"),
  );
  document.getElementById("menuLogout").addEventListener("click", () => {
    menu.close();
    document.getElementById("logout").click();
  });
  side.addEventListener("click", (event) => {
    const target = event.target.closest("#nav > button");
    if (target && more.getClientRects().length && primaryDestination(target))
      scrollToContent();
  });

  for (const sheet of [guide, menu]) {
    sheet.addEventListener("click", (event) => {
      if (event.target !== sheet) return;
      const box = sheet.getBoundingClientRect();
      if (
        event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom
      )
        sheet.close();
    });
  }

  const viewport = window.visualViewport;
  function fitKeyboard() {
    if (!viewport) return;
    document.documentElement.style.setProperty(
      "--sf-visible-height",
      viewport.height + "px",
    );
    const editing = document.activeElement?.matches(
      "input:not([type=checkbox]), textarea, select",
    );
    document.documentElement.classList.toggle(
      "sf-typing",
      Boolean(editing && viewport.height + 110 < window.innerHeight),
    );
  }
  // On rotation WebKit can resize its layout and visual viewports in separate frames.
  let layoutFrame;
  function fitNavigation() {
    cancelAnimationFrame(layoutFrame);
    let remaining = 4;
    function measure() {
      if (!viewport || side.closest("[hidden]")) return;
      const style = getComputedStyle(side);
      const current = parseFloat(style.bottom) || 0;
      const offset =
        side.getBoundingClientRect().bottom -
        (viewport.offsetTop + viewport.height);
      const target = current + offset;
      const gap =
        style.position === "fixed" &&
        viewport.scale === 1 &&
        target > 0 &&
        target < 110
          ? target
          : 0;
      if (Math.abs(gap - current) > 0.5 || style.position !== "fixed") {
        document.documentElement.style.setProperty("--sf-nav-gap", gap + "px");
      }
      if (--remaining > 0) layoutFrame = requestAnimationFrame(measure);
    }
    layoutFrame = requestAnimationFrame(measure);
  }
  viewport?.addEventListener("resize", fitKeyboard);
  viewport?.addEventListener("resize", fitNavigation);
  viewport?.addEventListener("scroll", fitNavigation);
  window.addEventListener("resize", fitNavigation);
  new MutationObserver(fitNavigation).observe(
    document.querySelector(".shell"),
    { attributes: true, attributeFilter: ["hidden"] },
  );
  document.addEventListener("focusin", fitKeyboard);
  document.addEventListener("focusout", () =>
    requestAnimationFrame(fitKeyboard),
  );

  const connectionNotice = document.getElementById("networkNotice");
  function showConnection() {
    connectionNotice.hidden = navigator.onLine;
  }
  window.addEventListener("online", showConnection);
  window.addEventListener("offline", showConnection);
  showConnection();
  fitKeyboard();
  refreshInstallControls();
  more.hidden = false;
  document.documentElement.classList.add("sf-handset-controls");
  if (new URLSearchParams(location.search).get("instalar") === "1")
    showInstallGuide();
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker
      .register("./sw.js")
      .catch((error) =>
        console.warn(
          "SF Community: registro de la vista sin conexión",
          error.name,
        ),
      );
  }
})();

(() => {
  const field = document.getElementById("password");
  const toggle = document.getElementById("togglePassword");
  function showPassword(visible) {
    field.type = visible ? "text" : "password";
    toggle.title = visible ? "Ocultar contraseña" : "Mostrar contraseña";
    toggle.setAttribute("aria-label", toggle.title);
  }
  toggle.addEventListener("click", () =>
    showPassword(field.type === "password"),
  );
  const hidePassword = () => showPassword(false);
  field.form.addEventListener("submit", hidePassword);
  field.form.addEventListener("reset", hidePassword);
  window.addEventListener("pagehide", hidePassword);
})();
