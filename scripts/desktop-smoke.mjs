// Production assets, loopback only. Synthetic video never opens a physical camera.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type() === 'error' && !/INFO: Created TensorFlow Lite|status of 503/.test(msg.text())) errors.push(msg.text());
  });
  const el = s => page.locator(s);
  const click = s => el(s).click();
  const text = s => el(s).innerText();
  const wait = s => el(s).waitFor({ state: 'visible' });
  const search = async q => {
    if (!await el('#systemQuery').isVisible()) await click('#systemsLink');
    await el('#systemQuery').fill(q);
    await el('#systemQuery').press('Enter');
    await wait('#scene[data-view="solar"]');
  };
  await page.goto(server.resolvedUrls.local[0]);
  await wait('#systemsLink:enabled');
  assert.match(await page.title(), /NEXUS LAB/);
  assert.equal(await text('#sceneTitle'), '银河系');
  assert.equal(await el('vite-error-overlay').count(), 0);
  const normal = await el('#scene').boundingBox();
  await el('#renderQuality').selectOption('performance');
  await page.waitForFunction(() => document.querySelector('#renderQuality').title.includes('0.80'));
  await el('#renderQuality').selectOption('auto');
  await click('#immersive');
  assert((await el('#scene').boundingBox()).width > normal.width);
  await page.mouse.click(485, 360);
  await wait('#unlockRegion');
  await click('#unlockRegion');
  assert(!await el('#regionAim').isVisible());
  await page.keyboard.press('i');
  await wait('#cameraButton');
  await click('#cameraButton');
  await wait('#cameraButton[data-state=running]');
  await page.waitForFunction(() => document.getElementById('handCanvas').width >= 400);
  assert(page.workers().some(w => w.url().endsWith('/detect.js')));
  await click('#calibrate');
  await click('#hsCalibrate');
  assert.equal(await text('#hsCalibrate'), '取消校准');
  await click('#hsCancel');
  await click('#fullscreen');
  await wait('#skeleton');
  await click('#monitorToggle');
  await el('#cameraButton[data-state=idle]').waitFor({state:'attached'});
  assert.equal(await el('#cameraButton').getAttribute('data-state'), 'idle');
  await click('#fullscreen');
  await wait('#systemsLink');
  await search('Ross 458');
  assert(await el('#playing').isDisabled());
  assert.match(await text('#periodNote'), /周期/);
  await click('#back');
  await wait('#scene[data-view="overview"]');
  await search('TRAPPIST-1 e');
  await page.waitForFunction(() => document.querySelector('#sceneTitle').innerText.includes('TRAPPIST-1 e'));
  await click('#back');
  assert.equal(await text('#sceneTitle'), 'TRAPPIST-1');
  assert(await el('#playing').isEnabled());
  await click('#back');
  await wait('#systemQuery');
  await el('#systemQuery').fill('');
  await click('#navigator [data-aim=next]');
  const second = await text('#pageReadout');
  const firstName = await text('#systemResults button:first-child b');
  await click('#navigator [data-aim=dismiss]');
  await click('#systemsLink');
  assert.equal(await text('#pageReadout'), second);
  await el('#systemQuery').press('Enter');
  await wait('#scene[data-view="solar"]');
  assert(firstName.includes(await text('#sceneTitle')));
  await page.reload();
  await wait('#systemsLink:enabled');
  await click('#skyEntry');
  await click('#skyList');
  await el('#skyDirectory input').fill('HIP 21421');
  await el('#skyDirectory input').press('Enter');
  await click('.sky-target[data-hip="21421"].pinned');
  await wait('#scene[data-view="solar"]');
  assert.match(await text('#sceneTitle'), /毕宿五/);
  await click('#back');
  await wait('#scene[data-view="sky"]');
  assert.equal(await text('#sceneTitle'), '金牛座');
  await page.route('**/catalog/exoplanets.json.gz', r => r.fulfill({ status: 503 }));
  await page.reload();
  await wait('#systemsLink:enabled');
  assert(await el('#distances').isVisible());
  await page.unrouteAll();
  await click('#systemsLink');
  await page.waitForFunction(() => document.getElementById('systemsLink').textContent.includes('系统目录'));
  assert.deepEqual(errors, []);
  console.log('Desktop smoke passed · camera worker, navigation, star map, offline recovery');
} finally {
  await browser?.close();
  await server.close();
}
