// Optional smoke test of the compiled site using a locally available Playwright and Chrome.
// Every request is intercepted. Never contact a public host or use a real transfer.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const origin = 'https://mizani-six.vercel.app';
const directory = path.resolve(__dirname, '../dist/mizani-website/browser');

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(8000);
    let session;
    let created = 0;
    const cleared = [];
    await page.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) {
        errors.push('Unexpected external request');
        return route.abort();
      }
      if (url.pathname !== '/api/transfers') {
        const file = path.join(directory, url.pathname, path.extname(url.pathname) ? '' : 'index.html');
        return route.fulfill({ path: file });
      }
      if (request.method() === 'GET') {
        return created > 1 ? route.fulfill({ status: 404, json: {} }) : route.fulfill({ json: session });
      }
      const body = request.postDataJSON();
      if (body.action === 'consume') {
        cleared.push(body.id);
        return route.fulfill({ json: { ok: true } });
      }
      assert.equal(body.action, 'create');
      created++;
      const createdAt = Date.now();
      const expiresAt = createdAt + 600_000;
      session = {
        version: 1, webPublicKey: body.webPublicKey, createdAt, expiresAt,
        phonePublicKey: null, totalBytes: null, chunkCount: null, receivedChunks: [],
      };
      const id = (created === 1 ? 'A' : 'B').repeat(42) + 'A';
      return route.fulfill({ json: { id, expiresAt } });
    });

    await page.goto(origin + '/');
    await page.locator('.hero-text-link').click();
    await page.waitForURL('**/#availability');
    await page.waitForFunction(() => {
      const rect = document.getElementById('availability')?.getBoundingClientRect();
      // Fragment scrolling rounds to whole pixels, while text boxes use fractional positions.
      return rect && rect.top > -1 && rect.bottom <= innerHeight && document.activeElement.id === 'availability';
    });
    assert.equal(await page.locator('.faq-intro a.text-link').getAttribute('href'),
      'https://play.google.com/store/apps/details?id=com.mizani.money');
    await page.locator('.faq-intro a[href="/analysis"]').click();
    await page.waitForURL('**/analysis');
    await page.locator('.skip-link').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'main-content');
    assert.equal(new URL(page.url()).pathname, '/analysis');
    const motion = page.locator('.footer-note select');
    await motion.selectOption('off');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), 'off');
    await page.locator('footer a[href="/terms"]').click();
    await page.waitForURL('**/terms');
    assert.equal(await motion.inputValue(), 'off');
    await page.goBack();
    await page.waitForURL('**/analysis');
    await motion.selectOption('full');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('button.button').first().evaluate((e) => getComputedStyle(e).transitionDuration), '0s');

    for (const flag of ['terms', 'privacy', 'transfer']) {
      await page.locator('#' + flag + '-acknowledged').check();
    }
    const start = page.getByRole('button', { name: 'Create one-time QR code' });
    await start.click();
    await page.waitForFunction(() => document.querySelector('.transfer-qr img')?.naturalWidth === 320);
    await page.locator('#privacy-acknowledged').uncheck();
    await page.locator('.transfer-qr').waitFor({ state: 'hidden' });
    await page.locator('#privacy-acknowledged').check();
    await page.locator('#transfer-acknowledged').check();
    await start.click();
    await page.getByText('This transfer session expired or was cleared.', { exact: false }).waitFor();
    assert.equal(await page.locator('.transfer-qr img').count(), 0);
    assert.equal(await page.getByText('Waiting for the Mizani app to scan', { exact: false }).count(), 0);
    assert.equal(created, 2);
    assert.ok(cleared.includes('A'.repeat(43)));
    assert.deepEqual(errors, []);
    console.log('Keyboard, motion, QR rendering, consent withdrawal, restart and expiry passed.');
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
