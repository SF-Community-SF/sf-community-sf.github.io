(() => {
  'use strict';

  const menu = document.getElementById('mobileMenu');
  const more = document.getElementById('sfMore');
  const guide = document.getElementById('installGuide');
  const installAction = document.getElementById('confirmInstall');
  const installStatus = document.getElementById('installStatus');
  const side = document.querySelector('.side');
  const standalone = matchMedia('(display-mode: standalone)');
  const isAppleMobile = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(navigator.userAgent);
  let installEvent = null;
  let justInstalled = false;

  function installed() {
    return justInstalled || standalone.matches || navigator.standalone === true;
  }

  function refreshInstallControls() {
    for (const button of document.querySelectorAll('[data-sf-install]')) {
      button.hidden = installed();
    }
    installAction.hidden = installed() || !installEvent;
  }

  function showInstallGuide() {
    if (installed()) return;
    let instructions;
    if (installEvent) {
      instructions = ['Toca Instalar y confirma en la ventana de tu navegador.'];
    } else if (isAppleMobile) {
      instructions = [
        'Abre esta página en Safari y toca Compartir. En algunas versiones está dentro de Más (…).',
        'Selecciona Agregar a inicio o Añadir a la pantalla de inicio.',
        'Si aparece Abrir como app web, actívalo. Toca Agregar.'
      ];
    } else if (isAndroid) {
      instructions = [
        'Abre esta página en Chrome y toca el menú ⋮.',
        'Elige Instalar aplicación o Agregar a la pantalla principal. Si ves Instalar y crear acceso directo, entra allí.',
        'Confirma con Instalar.'
      ];
    } else {
      instructions = ['En Chrome o Edge, abre el menú y busca la opción para instalar esta página como aplicación.'];
    }
    const steps = document.getElementById('installSteps');
    steps.replaceChildren(...instructions.map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
    document.getElementById('installFromPhone').hidden = isAppleMobile || isAndroid;
    refreshInstallControls();
    if (!guide.open) {
      installStatus.textContent = '';
      guide.showModal();
    }
  }

  async function requestInstallation() {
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
      if (choice.outcome === 'accepted') {
        if (guide.open) guide.close();
      } else if (guide.open) {
        showInstallGuide();
        installStatus.textContent = 'Puedes instalarla más adelante desde el navegador.';
      }
    } catch {
      showInstallGuide();
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installEvent = event;
    refreshInstallControls();
    if (guide.open) showInstallGuide();
  });
  window.addEventListener('appinstalled', () => {
    justInstalled = true;
    installEvent = null;
    refreshInstallControls();
    if (guide.open) guide.close();
  });
  standalone.addEventListener?.('change', refreshInstallControls);
  installAction.addEventListener('click', requestInstallation);

  document.addEventListener('click', event => {
    const installButton = event.target.closest('[data-sf-install]');
    if (installButton) {
      if (menu.open) menu.close();
      requestInstallation();
      return;
    }
    if (event.target.closest('[data-close-sheet]')) {
      event.target.closest('dialog').close();
    }
  });

  function primaryDestination(control) {
    if (control.dataset.page) return ['home', 'projects', 'work'].includes(control.dataset.page);
    return ['home', 'projects', 'tasks'].includes(control.dataset.view);
  }

  function scrollToContent() {
    requestAnimationFrame(() => {
      const heading = document.querySelector('#content h1');
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({preventScroll:true});
      }
      window.scrollTo(0, 0);
    });
  }

  function openMenu() {
    const destinations = document.getElementById('menuDestinations');
    destinations.replaceChildren();
    // The active workspace constructs its navigation after sign-in.
    for (const source of side.querySelectorAll('.nav > button, .nav > a[href]')) {
      if (primaryDestination(source)) continue;
      const link = source.tagName === 'A';
      const option = document.createElement(link ? 'a' : 'button');
      const label = source.querySelector('b')?.textContent || source.title;
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = source.querySelector('span')?.textContent || '›';
      option.append(icon, document.createTextNode(label));
      if (source.classList.contains('active')) option.setAttribute('aria-current', 'page');
      if (link) {
        option.href = source.href;
        option.target = '_blank';
        option.rel = 'noopener noreferrer';
        option.addEventListener('click', () => menu.close());
      } else {
        option.type = 'button';
        option.addEventListener('click', () => {
          menu.close();
          source.click();
          scrollToContent();
        });
      }
      destinations.append(option);
    }
    more.setAttribute('aria-expanded', 'true');
    menu.showModal();
  }
  more.addEventListener('click', openMenu);
  menu.addEventListener('close', () => more.setAttribute('aria-expanded', 'false'));
  document.getElementById('menuLogout').addEventListener('click', () => {
    menu.close();
    document.getElementById('logout').click();
  });
  side.addEventListener('click', event => {
    const target = event.target.closest('#nav > button');
    if (target && more.getClientRects().length && primaryDestination(target)) scrollToContent();
  });

  for (const sheet of [guide, menu]) {
    sheet.addEventListener('click', event => {
      if (event.target !== sheet) return;
      const box = sheet.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) sheet.close();
    });
  }

  const viewport = window.visualViewport;
  function fitKeyboard() {
    if (!viewport) return;
    document.documentElement.style.setProperty('--sf-visible-height', viewport.height + 'px');
    const editing = document.activeElement?.matches('input:not([type=checkbox]), textarea, select');
    document.documentElement.classList.toggle('sf-typing',
      Boolean(editing && viewport.height + 110 < window.innerHeight));
  }
  viewport?.addEventListener('resize', fitKeyboard);
  document.addEventListener('focusin', fitKeyboard);
  document.addEventListener('focusout', () => requestAnimationFrame(fitKeyboard));

  const connectionNotice = document.getElementById('networkNotice');
  function showConnection() { connectionNotice.hidden = navigator.onLine; }
  window.addEventListener('online', showConnection);
  window.addEventListener('offline', showConnection);
  showConnection();
  fitKeyboard();
  refreshInstallControls();
  more.hidden = false;
  document.documentElement.classList.add('sf-handset-controls');
  if (new URLSearchParams(location.search).get('instalar') === '1') showInstallGuide();
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js').catch(error =>
      console.warn('SF Community: registro de la vista sin conexión', error.name));
  }
})();
