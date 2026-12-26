import assert from 'node:assert/strict';
import { join } from 'node:path';

// Exercise the production build in a fresh context with touch events. These
// checks cover viewport geometry and Chrome's input path, not device hardware.
export async function verifyViewports(browser, url, output) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('status of 503')) errors.push(message.text());
  });
  const el = selector => page.locator(selector);
  const tap = selector => el(selector).tap();
  const wait = selector => el(selector).waitFor({ state: 'visible' });
  const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const shot = async name => {
    if (output) await page.screenshot({ path: join(output, name + '.png') });
  };
  async function resize(width, height) {
    await page.setViewportSize({ width, height });
    await frame();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, 'page overflow at ' + width);
  }
  async function reachable(...selectors) {
    for (const selector of selectors) {
      const interactive = await el(selector).evaluate(button => {
        const rect = button.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.left >= -1 && rect.top >= -1 &&
          rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1 &&
          button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      });
      assert.ok(interactive, selector + ' is clipped or covered at ' + JSON.stringify(page.viewportSize()));
    }
  }
  try {
    let requests = 0;
    await page.route('**/catalog/hyg-v41.bin', route => ++requests === 1
      ? route.fulfill({ status: 503 }) : route.continue());
    await page.goto(url);
    await wait('#browseSystems:not([hidden])');
    await wait('#targets .beacon:not([hidden])');
    assert.equal(await el('vite-error-overlay').count(), 0);
    assert.match(await el('#gestureStatus').innerText(), /双指/);
    for (const [width, height] of [[1051,660], [800,900], [844,390], [568,320], [320,640], [390,844]]) {
      await resize(width, height);
      await reachable('#openLab', '#openTour', '#openLogbook', '#help', '#launchTheater',
        '#launchFlight', '#skyEntry', '#browseSystems', '#groupEntry', '#coverageToggle', '#zoomRail');
    }
    await shot('portrait');
    await tap('#workspaceModes [data-mode=research]');
    await wait('#catalog:enabled');
    assert.equal(await el('#catalog').innerText(), '重试星表');
    await tap('#catalog');
    await wait('#catalog:enabled');
    assert.equal(await el('#catalog').innerText(), '近邻星表');
    await tap('#catalog');
    await wait('#scene[data-view=catalog]');
    await tap('#overview');
    await page.evaluate(() => scrollTo(0, 0));
    await wait('#scene[data-view=overview]');
    await tap('#workspaceModes [data-mode=explore]');
    await reachable('#monitorToggle', '#browseSystems');
    await tap('#workspaceModes [data-mode=teaching]');
    await tap('#browseSystems');
    const input = el('#systemQuery');
    await input.fill('Kepler');
    const current = el('#systemResults [aria-selected=true]');
    const first = await current.getAttribute('data-system');
    await input.press('PageDown');
    assert.notEqual(await current.getAttribute('data-system'), first);
    await input.press('PageUp');
    assert.equal(await current.getAttribute('data-system'), first);
    await input.press('ArrowDown');
    const second = await current.getAttribute('data-system');
    assert.notEqual(first, second);
    assert.equal(await current.getAttribute('id'), await input.getAttribute('aria-activedescendant'));
    await input.press('Enter');
    await wait('#scene[data-view=solar]');
    assert.equal(await el('#sceneTitle').innerText(), second);
    await tap('#back');
    await wait('#systemQuery');
    assert.equal(await current.getAttribute('data-system'), second);
    await input.fill('no such system 000000000');
    assert.equal(await input.getAttribute('aria-activedescendant'), null);
    await input.press('Escape');
    await tap('#openLab');
    await tap('#labOrbit');
    const chart = await el('#lab .lab-plot').boundingBox();
    assert.ok(chart.width > 260);
    await tap('#labClose');

    const protocol = await page.context().newCDPSession(page);
    const pinch = (type, xs) => protocol.send('Input.dispatchTouchEvent', {
      type, touchPoints: xs.map((x, id) => ({ x, y: 321, id })),
    });
    async function spread() {
      await pinch('touchStart', [145, 245]);
      await pinch('touchMove', [112, 278]);
      await pinch('touchEnd', []);
    }
    await tap('#skyEntry');
    const alnilam = el('.sky-target[data-hip="26311"]');
    await alnilam.waitFor({ state: 'visible' });
    const star = await alnilam.boundingBox();
    // The neighbouring 22px overlay overlaps this point on a narrow screen.
    await page.touchscreen.tap(star.x + star.width / 2, star.y + star.height / 2);
    await wait('.sky-target.pinned[data-hip="26311"]');
    assert.match(await el('#skyStar').innerText(), /HIP 26311/);
    const info = await el('#skyStar').boundingBox();
    assert.ok(info.y + info.height < star.y);
    await shot('portrait-star');
    await spread();
    await page.waitForFunction(() => parseFloat(document.querySelector('#magnification').innerText) > 1);
    await tap('#skyList');
    const skyInput = el('#skyDirectory input');
    await skyInput.fill('座');
    await skyInput.press('ArrowDown');
    const nextSky = await el('#skyResults > button:nth-child(2) b').innerText();
    await skyInput.press('Enter');
    assert.equal(await el('#sceneTitle').innerText(), nextSky);
    await tap('#back');
    await wait('#scene[data-view=overview]');

    await tap('#groupEntry');
    await wait('#theater[data-drawn="3"]');
    assert.equal(await page.locator('#lgLabels i:not([hidden])').count(), 21);
    await reachable('#thExit', '#lgPanel [data-galaxy="M31"]', '#lgNext', '#thReset');
    await tap('#lgPanel [data-galaxy="M31"]');
    await wait('#lgPanel[data-target=M31]');
    for (const [width, height] of [[320,568], [568,320]]) {
      await resize(width, height);
      await reachable('#lgPanel [data-galaxy="M31"]', '#lgNext', '#thExit');
    }
    await tap('#theater [data-show="4"]');
    await wait('#theater[data-drawn="4"]');
    await resize(844, 390);
    await reachable('#thExit', '#benchStep', '#benchDouble', '#benchmass', '#thPlay');
    await tap('#benchDouble');
    for (const [width, height] of [[320,568], [375,667], [568,320]]) {
      await resize(width, height);
      await reachable('#benchStep', '#benchDouble', '#benchmass', '#thPlay');
      assert.ok(await el('#bench section').evaluate(panel => panel.scrollHeight <= panel.clientHeight + 1),
        'the comparison under the controls must fit at ' + width);
    }
    await resize(390, 844);
    await reachable('#thExit', '#benchStep', '#benchDouble', '#benchmass', '#thPlay');
    const clip = await el('#benchSky').boundingBox();
    const before = await page.screenshot({ clip });
    await tap('#benchStep');
    await page.waitForFunction(() => document.querySelector('#benchTime').textContent.includes('1.00 年'));
    const stepped = await page.screenshot({ clip });
    assert.ok(!stepped.equals(before), 'stepping changes the rendered orbit');
    await frame();
    assert.ok(stepped.equals(await page.screenshot({ clip })), 'the paused orbit stays still');
    await shot('portrait-orbit');
    await tap('#thExit');

    // A failed DR3 download must leave the separate system catalog usable.
    let sourceRequests = 0;
    await page.route('**/catalog/gaia-sources.bin', route => ++sourceRequests === 1
      ? route.fulfill({ status: 503 }) : route.continue());
    await tap('#launchFlight');
    await wait('#flRetry');
    await reachable('#flRetry', '#flightClose');
    await el('#flight input').fill('Kepler-16');
    await el('#flight input').press('Enter');
    assert.equal(await el('#flName').innerText(), 'Kepler-16');
    await tap('#flHome');
    await tap('#flRetry');
    await el('#flSample:enabled').waitFor({ timeout: 60000 });
    assert.equal(sourceRequests, 2);
    await reachable('#flightClose', '#flGo', '#flDetails', '#flSample', '#flStop');
    const start = await el('#flightReadout').innerText();
    await spread();
    await page.waitForFunction(previous => document.querySelector('#flightReadout').innerText !== previous, start);
    await tap('#flDetails');
    await wait('#flStats');
    assert.equal(await el('#flName').innerText(), '太阳系', 'pinch must not start a cruise');
    await tap('#flightClose');
    assert.equal(requests, 2, 'reuse the recovered HYG buffer');
    assert.deepEqual(errors, []);
    console.log('Viewport checks passed · 8 sizes, HYG and Gaia retry, selection, orbit frames and multitouch');
  } catch (error) {
    await shot('viewport-failure').catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}
