const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const {chromium} = require('playwright-core');

const contentTypes = {
  webmanifest:'application/manifest+json', html:'text/html', js:'text/javascript',
  css:'text/css', png:'image/png', webp:'image/webp'
};

async function main() {
  const server = http.createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (!/^(assets\/)?[a-z0-9.-]+$/.test(file) || !fs.existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Content-Type', contentTypes[file.split('.').pop()]);
    // This suite exercises installation and connectivity before sign-in.
    response.end(file === 'access.js' ? '' : fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    const url = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({channel:'chrome'});
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(url + '/?instalar=1');
    await page.locator('#installGuide[open]').waitFor();
    assert.ok(await page.locator('#installFromPhone img').isVisible());
    assert.ok(await page.locator('#installFromPhone img').evaluate(img => img.complete && img.naturalWidth > 0));
    await page.locator('#installGuide [data-close-sheet]').click();
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);

    const devTools = await context.newCDPSession(page);
    const report = await devTools.send('Page.getAppManifest');
    assert.deepEqual(report.errors, []);
    const manifest = JSON.parse(report.data);
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.name, 'SF Community');
    for (const icon of manifest.icons) {
      const size = await page.evaluate(async src => {
        const img = new Image();
        img.src = src;
        await img.decode();
        return img.naturalWidth+'x'+img.naturalHeight;
      }, icon.src);
      assert.equal(size, icon.sizes);
    }
    const eligibility = await devTools.send('Page.getInstallabilityErrors');
    assert.deepEqual(eligibility.installabilityErrors, []);

    // Browsers require a user gesture for the installation prompt.
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt', {cancelable:true});
      event.prompt = async () => { document.body.dataset.testPrompt = 'opened'; };
      event.userChoice = Promise.resolve({outcome:'accepted'});
      window.dispatchEvent(event);
    });
    await page.locator('#gate [data-sf-install]').click();
    assert.equal(await page.locator('body').getAttribute('data-test-prompt'), 'opened');
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    assert.ok(await page.locator('#gate [data-sf-install]').isHidden());

    const cached = await page.evaluate(async () => {
      const names = await caches.keys();
      const cache = await caches.open(names.find(n => n.startsWith('sf-community-offline-')));
      return (await cache.keys()).map(key => new URL(key.url).pathname).sort();
    });
    assert.deepEqual(cached, ['/assets/apple-touch-icon.png','/offline.html']);
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('heading',{name:'Sin conexión'}).waitFor();
    assert.equal(await page.locator('#accessForm, .shell').count(), 0);
    await context.setOffline(false);
    await page.getByRole('link',{name:'Volver a intentar'}).click();
    await page.getByRole('heading',{name:'Iniciar sesión'}).waitFor();
    console.log('Chrome validates installation eligibility, icons, desktop QR, install action and offline recovery.');
  } finally {
    try { if (browser) await browser.close(); } finally { server.close(); }
  }
}

main().catch(error => { console.error(error); process.exitCode=1; });
