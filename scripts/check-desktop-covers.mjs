// Exercise Electron's universe:// handler. Vite serves its own MIME types and
// cannot detect an image missing from the desktop protocol's type table.
import { _electron as electron } from 'playwright-core';
import { mkdtemp, readFile } from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';

const [exe, screenshot, appPath] = process.argv.slice(2);
if (!exe) throw Error('Usage: node scripts/check-desktop-covers.mjs <Universe.exe> [screenshot.png]');
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
const profile = await mkdtemp(path.resolve('.build/cover-test-'));
const app = await electron.launch({
  executablePath: exe==='--runtime' ? createRequire(import.meta.url)('../.build/runtime/node_modules/electron') : path.resolve(exe),
  args: [...(appPath?[path.resolve(appPath)]:[]), '--user-data-dir=' + profile, '--no-first-run', '--enable-unsafe-swiftshader'],
  timeout: 90000,
});
try {
  const page = await app.firstWindow({ timeout: 60000 });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#catalog').click();
  await page.locator('#gaiaToggle').click();
  await page.waitForFunction(()=>/已加载 [1-9]/.test(document.getElementById('gaiaCount').textContent));
  await page.locator('#gaiaToggle').click();
  await page.locator('#scienceModels').click();
  assert.deepEqual(await app.evaluate(({ app }) => [app.getVersion(), app.isPackaged]), [version, !appPath]);
  const cards = page.locator('.library .model:visible .model-art');
  await cards.first().waitFor();
  const covers = await cards.evaluateAll(elements => Promise.all(elements.map(async el => {
    const id = el.closest('button').dataset.model;
    const url = getComputedStyle(el).backgroundImage.match(/^url\("(.+)"\)$/)?.[1];
    if (!url) throw Error('No cover URL for ' + id);
    const response = await fetch(url);
    const image = new Image();
    image.src = url;
    await image.decode();
    return { id, url, type: response.headers.get('content-type'), width: image.naturalWidth };
  })));
  assert.deepEqual(covers.map(c => c.id).sort(), ['earth-core', 'rover', 'sun-core', 'telescope']);
  for (const cover of covers) {
    assert.equal(cover.url, 'universe://app/assets/' + cover.id + '.svg');
    assert.equal(cover.type?.split(';')[0], 'image/svg+xml');
    assert(cover.width > 0, cover.id);
  }
  if (screenshot) await page.locator('.library').screenshot({ path: screenshot });
  for (const { id } of covers) {
    await page.locator('[data-model="' + id + '"]').click();
    await page.waitForSelector('#scene[data-view="' + id + '"]');
  }
  assert.deepEqual(errors, []);
  console.log('Universe', version, 'packaged covers decoded and models opened', covers);
} finally {
  await app.close();
}
