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
  args: [...(appPath?[path.resolve(appPath)]:[]), '--user-data-dir=' + profile, '--no-first-run', '--enable-unsafe-swiftshader',...(process.env.CI?['--use-angle=swiftshader']:[])],
  timeout: 90000,
});
try {
  const page = await app.firstWindow({ timeout: 60000 });
  await app.evaluate(({BrowserWindow})=>{
    const w=BrowserWindow.getAllWindows()[0];
    if(w.isMaximized())w.unmaximize();
    w.setContentSize(1440,900);
  });
  page.setDefaultTimeout(60000);
  console.log('Native viewport',await page.evaluate(()=>[innerWidth,innerHeight]));
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text());});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForSelector('#systemsLink:enabled',{state:'attached'});
  if(await page.locator('#catalog').isHidden()){
    await page.locator('main .mobile-tabs button[data-pane=display]').click();
  }
  await page.locator('#catalog').click();
  await page.locator('#gaiaToggle').click();
  await page.waitForFunction(()=>/已加载 [1-9]/.test(document.getElementById('gaiaCount').textContent));
  await page.locator('#gaiaToggle').click();
  if(await page.locator('#scienceModels').isHidden()){
    await page.locator('main .mobile-tabs button[data-pane=models]').click();
  }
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
    const original=new Image();
    original.src='/assets/'+id+'.svg';
    await original.decode();
    if(!original.naturalWidth)throw Error(id+' SVG');
    return { id, url, type: response.headers.get('content-type'), width: image.naturalWidth };
  })));
  assert.deepEqual(covers.map(c => c.id).sort(), ['earth-core', 'rover', 'sun-core', 'telescope']);
  for (const cover of covers) {
    assert.equal(cover.url, 'universe://app/assets/' + cover.id + '.webp');
    assert.equal(cover.type?.split(';')[0], 'image/webp');
    assert(cover.width > 0, cover.id);
  }
  if (screenshot) await page.locator('.library').screenshot({ path: screenshot });
  for (const { id } of covers) {
    await page.locator('[data-model="' + id + '"]').click();
    await page.waitForSelector('#scene[data-view="' + id + '"]');
  }
  assert.deepEqual(errors, []);
  console.log('Universe', version, 'packaged covers decoded and models opened', covers);
} catch(error){
  const page=app.windows()[0];
  if(page) {
    console.error(await page.evaluate(()=>[innerWidth,innerHeight,document.body.innerText.slice(0,640)]).catch(()=>[]));
    if(screenshot)await page.screenshot({path:screenshot,timeout:8000}).catch(()=>{});
  }
  throw error;
} finally {
  await app.close();
}
