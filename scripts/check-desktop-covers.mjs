// Exercise Electron's universe:// handler. Vite serves its own MIME types and
// cannot detect an image missing from the desktop protocol's type table.
import { _electron as electron } from 'playwright-core';
import { mkdtemp, readFile, rm, realpath, mkdir } from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';

const [exe, screenshot, appPath] = process.argv.slice(2);
if (!exe) throw Error('Usage: node scripts/check-desktop-covers.mjs <Universe.exe> [screenshot.png]');
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
const base=path.resolve('.build');
await mkdir(base,{recursive:true});
if(await realpath(base)!==base) throw Error('Unexpected build directory link');
const profile = await mkdtemp(path.join(base,'cover-test-'));
let app;
try {
  app = await electron.launch({
  executablePath: exe==='--runtime' ? createRequire(import.meta.url)('../.build/runtime/node_modules/electron') : path.resolve(exe),
  args: [...(appPath?[path.resolve(appPath)]:[]), '--user-data-dir=' + profile, '--no-first-run', '--enable-unsafe-swiftshader',...(process.env.CI?['--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist']:[])],
  timeout: 90000,
});
  const page = await app.firstWindow({ timeout: 60000 });
  await app.evaluate(({BrowserWindow})=>{
    const w=BrowserWindow.getAllWindows()[0];
    if(w.isMaximized())w.unmaximize();
    w.setContentSize(1440,900);
    const width=w.getContentSize()[0];
    if(width<1300)w.webContents.setZoomFactor(width/1440);
  });
  page.setDefaultTimeout(60000);
  console.log('Native viewport',await page.evaluate(()=>[innerWidth,innerHeight]));
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text());});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForSelector('#systemsLink:enabled,#renderError:not([hidden])',{state:'attached'});
  assert.deepEqual(await app.evaluate(({ app }) => [app.getVersion(), app.isPackaged]), [version, !appPath]);
  assert.equal(await page.evaluate(()=>window.universeTarget),
    await app.evaluate(()=>process.platform+'-'+process.arch));
  const unavailable=await page.locator('#renderError').isVisible();
  console.log('WebGL ready',!unavailable,'reason',await page.locator('#renderError').getAttribute('data-reason'));
  if(unavailable){
    const hasContext=await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'));
    if(hasContext || process.platform!=='darwin' || !process.env.CI)throw Error('3D initialization failed');
    console.warn('::warning::No WebGL2 in macOS VM. Checking native offline resources. Chrome covers model interaction separately.');
    const assets=await page.evaluate(async()=>{
      const catalog=await (await fetch('/catalog/gaia/index.json')).json();
      const cells=catalog.cells;
      const tile=await fetch('/catalog/gaia/'+cells[0].key.join('_')+'.bin');
      if((await tile.arrayBuffer()).byteLength!==cells[0].count*8)throw Error('Gaia');
      return Promise.all([...document.querySelectorAll('.library .model:nth-child(n+5) .model-art')].map(async element=>{
        const url=getComputedStyle(element).backgroundImage.split('"')[1];
        const image=new Image();image.src=url;await image.decode();
        return [image.naturalWidth,(await fetch(url)).headers.get('content-type')];
      }));
    });
    assert.equal(assets.length,4);
    for(const [width,type] of assets){assert.equal(width,640);assert.equal(type,'image/webp');}
    console.log('Native packaged covers and Gaia decoded');
  }else{
  if(await page.locator('#catalog').isHidden()){
    await page.locator('main .mobile-tabs button[data-pane=display]').click();
  }
  await page.locator('#catalog').click();
  await page.locator('#gaiaToggle').click();
  await page.waitForFunction(()=>/已加载 [1-9]/.test(document.getElementById('gaiaCount').textContent));
  await page.locator('#gaiaToggle').click();
  await page.locator('#launchTheater').click();
  await page.locator('#theater[data-drawn="0"]').waitFor();
  await page.locator('#theater [data-show="3"]').click();
  await page.locator('[data-galaxy=M31]').click();
  await page.locator('#lgPanel[data-target=M31]').waitFor();
  await page.locator('#thExit').click();
  await page.locator('#launchFlight').click();
  await page.locator('#flSample:enabled').waitFor();
  await page.locator('#flightClose').click();
  if(await page.locator('#scienceModels').isHidden()){
    await page.locator('main .mobile-tabs button[data-pane=models]').click();
  }
  await page.locator('#scienceModels').click();
  const images=await page.evaluate(async()=>Promise.all(['M1','M42'].map(async name=>{
    const img=new Image();img.src='/observations/'+name+'.jpg';await img.decode();return img.naturalWidth;
  })));
  assert(images.every(w=>w>500));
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
  // Use a private test location without a platform save dialog. The app's
  // existing download policy still handles the event first.
  await app.evaluate(({session},directory)=>{
    globalThis.testExports=[];
    session.defaultSession.on('will-download',(event,item)=>{
      const name=item.getFilename();
      if(event.defaultPrevented || !/^Universe-[0-9]+\.webm$/.test(name))return;
      item.setSavePath(directory+(process.platform==='win32'?'\\':'/')+name);
      item.once('done',(_,state)=>globalThis.testExports.push([state,name,item.getReceivedBytes()]));
    });
  },profile);
  await page.locator('#screenshot').click();
  await page.locator('#videoStart').click();
  await page.locator('#stopCapture').waitFor();
  await page.waitForFunction(()=>Number(document.getElementById('stopCapture').textContent.match(/(\d+) \/ /)?.[1])>=2);
  await page.locator('#stopCapture').click();
  let clip;
  for(let tries=0;tries<100 && !clip;tries++){
    await page.waitForTimeout(200);
    clip=await app.evaluate(()=>globalThis.testExports[0]);
  }
  assert.equal(clip?.[0],'completed','native recording');
  const bytes=await readFile(path.join(profile,clip[1]));
  assert.equal(bytes.toString('hex',0,4),'1a45dfa3');
  assert(bytes.length>1024);
  console.log('Native WebM saved',bytes.length);
  assert.deepEqual(errors, []);
  console.log('Universe', version, 'packaged covers decoded and models opened', covers);
  }
} catch(error){
  const page=app?.windows()[0];
  if(page) {
    console.error(await page.evaluate(()=>[innerWidth,innerHeight,document.body.innerText.slice(0,640)]).catch(()=>[]));
    if(screenshot)await page.screenshot({path:screenshot,timeout:8000}).catch(()=>{});
  }
  throw error;
} finally {
  try { await app?.close(); } finally {
    if(path.dirname(profile)!==base || await realpath(profile)!==profile ||
      !/^cover-test-[a-zA-Z0-9]{6}$/.test(path.basename(profile))) throw Error('Unexpected profile path');
    await rm(profile,{recursive:true,maxRetries:6,retryDelay:250});
  }
}
