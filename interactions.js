// Local, decorative pointer effects. No identifiers, networking, or persistence.
(() => {
  const motion = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  const ambient = document.querySelector(".sf-aurora");
  if (!ambient) return;
  const light = document.createElement("span");
  light.className = "sf-pointer-light";
  light.setAttribute("aria-hidden", "true");
  ambient.appendChild(light);
  const surfaces = ".sf-console-welcome, .sf-metric, .sf-panel, .sf-shortcuts, .nx-section, .biz-company, .access-card, .top";
  let current = null, pending = null, frame = 0;
  function reset() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    pending = null;
    current?.classList.remove("sf-pointer-active");
    current = null;
    light.classList.remove("sf-pointer-visible");
  }
  function draw() {
    frame = 0;
    const point = pending;
    pending = null;
    if (!motion.matches || !point) { reset(); return; }
    const surface = point.surface?.isConnected ? point.surface : null;
    const bounds = surface?.getBoundingClientRect();
    // Read layout once before touching visual styles; batch moves to one animation frame.
    if (current !== surface) {
      current?.classList.remove("sf-pointer-active");
      current = surface;
      if (current) current.classList.add("sf-pointer-surface", "sf-pointer-active");
    }
    light.style.setProperty("--sf-pointer-x", point.x + "px");
    light.style.setProperty("--sf-pointer-y", point.y + "px");
    light.classList.add("sf-pointer-visible");
    if (current && bounds) {
      const x = Math.max(0, Math.min(bounds.width, point.x - bounds.left));
      const y = Math.max(0, Math.min(bounds.height, point.y - bounds.top));
      current.style.setProperty("--sf-pointer-x", x + "px");
      current.style.setProperty("--sf-pointer-y", y + "px");
    }
  }
  document.addEventListener("pointermove", (event) => {
    if (!motion.matches || event.pointerType !== "mouse") return;
    pending = {
      x: event.clientX, y: event.clientY,
      surface: event.target instanceof Element ? event.target.closest(surfaces) : null,
    };
    if (!frame) frame = requestAnimationFrame(draw);
  }, { passive: true });
  document.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) reset();
  });
  window.addEventListener("blur", reset);
  document.addEventListener("visibilitychange", () => { if (document.hidden) reset(); });
  if (motion.addEventListener) motion.addEventListener("change", reset);
  else if (motion.addListener) motion.addListener(reset);
})();
