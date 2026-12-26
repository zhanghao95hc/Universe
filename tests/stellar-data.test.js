import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Vector3 } from 'three';
import { readCatalog, SUN_X, toGalaxyPosition } from '../src/stellar-data.js';
import { createGalaxy } from '../src/galaxy.js';

const binary = readFileSync(new URL('../public/catalog/hyg-v41.bin', import.meta.url));
const buffer = binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength);

test('HYG binary retains the complete legacy selection at higher precision', () => {
  const legacy = JSON.parse(readFileSync(new URL('../src/hyg-stars.json', import.meta.url)));
  const data = new DataView(buffer);
  assert.equal(legacy.length, 109400);
  assert.equal(data.byteLength, 14 * legacy.length);
  assert.equal(
    createHash('sha256').update(binary).digest('hex'),
    'f06a57c64f2d444c2413a983887a254ec07563ebb0d0e4d603d2f991054acde5',
  );
  for (let i = 0; i < legacy.length; ++i) {
    for (let j = 0; j < 3; ++j) {
      const delta = data.getFloat32(i * 14 + j * 4, true) - legacy[i][j];
      assert.ok(Math.abs(delta) < 0.00054);
    }
  }
  assert.throws(() => readCatalog(buffer.slice(0, 200)));
});

test('Galactic axes keep the Sun fixed and place the Galactic centre at the origin', () => {
  assert.deepEqual(toGalaxyPosition(0, 0, 0).toArray(), [SUN_X, 0, 0]);
  const d = 26000 / 3.26156;
  const ra = (266.4051 * Math.PI) / 180,
    dec = (-28.936175 * Math.PI) / 180;
  const centre = toGalaxyPosition(
    d * Math.cos(ra) * Math.cos(dec),
    d * Math.sin(ra) * Math.cos(dec),
    d * Math.sin(dec),
  );
  assert.ok(centre.length() < 0.0001);
  const named = JSON.parse(readFileSync(new URL('../src/named-stars.json', import.meta.url)));
  const catalog = readCatalog(buffer);
  assert.equal(named.length, 30);
  const records = new Set();
  const view = new DataView(buffer);
  for (let offset = 0; offset < view.byteLength; offset += 14) {
    records.add([0, 4, 8].map((j) => view.getFloat32(offset + j, true)).join());
  }
  const sun = toGalaxyPosition(0, 0, 0);
  for (const { x, y, z, dist } of named) {
    assert.ok(records.has([x, y, z].map(Math.fround).join()));
    assert.ok(Math.abs((toGalaxyPosition(x, y, z).distanceTo(sun) * 6250) / 3.26156 - dist) < 0.01);
  }
  assert.equal(catalog.positions.length / 3, 109400);
});

test('catalogue view hides the synthetic Milky Way and releases GPU resources on exit', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(buffer));
  let resolve;
  const ready = new Promise((done) => {
    resolve = done;
  });
  const galaxy = createGalaxy({
    onCatalog: (result) => {
      if (result.state !== 'loading') resolve(result);
    },
  });
  assert.deepEqual(await ready, { state: 'ready', count: 109400 });
  const catalog = galaxy.group.getObjectByName('HYG 4.1');
  assert.ok(catalog.geometry.drawRange.count < 1000);
  galaxy.update({ time: 0, distance: 1.8, catalogOnly: true });
  assert.equal(catalog.geometry.drawRange.count, 109400);
  assert.equal(new Set(catalog.geometry.getIndex().array).size, 109400);
  const points = [];
  galaxy.group.traverseVisible((child) => {
    if (child.isPoints) points.push(child);
  });
  assert.deepEqual(
    points.map((p) => p.geometry.attributes.position.count).sort((a, b) => a - b),
    [1, 109400],
  );
  let released = 0;
  for (const p of points) p.geometry.addEventListener('dispose', () => ++released);
  galaxy.dispose();
  assert.equal(released, 2);
  assert.equal(galaxy.group.children.length, 0);
});

test('HYG retries a failed request once, coalesces clicks and reuses only validated data', async (t) => {
  const failed = Promise.withResolvers();
  const states = [];
  let calls = 0, cached;
  t.mock.method(globalThis, 'fetch', async () => ++calls === 1
    ? new Response(null, { status: 503 }) : new Response(buffer));
  const galaxy = createGalaxy({
    onCatalog: ({ state }) => {
      states.push(state);
      if (state === 'error') failed.resolve();
    },
    onStars: data => { cached = data; },
  });
  await failed.promise;
  assert.equal(cached, undefined);
  await Promise.all([galaxy.retryCatalog(), galaxy.retryCatalog()]);
  await galaxy.retryCatalog();
  assert.deepEqual(states, ['loading', 'error', 'loading', 'ready']);
  assert.equal(cached.byteLength, buffer.byteLength);
  assert.equal(galaxy.group.children.filter(obj => obj.name === 'HYG 4.1').length, 1);
  galaxy.dispose();
  const restored = createGalaxy({ starBuffer: cached });
  assert.ok(restored.group.getObjectByName('HYG 4.1'));
  assert.equal(calls, 2);
  restored.dispose();
});

test('a truncated HYG cache is discarded before a fresh download', async (t) => {
  const states = [];
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(buffer));
  const galaxy = createGalaxy({
    starBuffer: buffer.slice(0, 30),
    onCatalog: ({ state }) => states.push(state),
  });
  assert.deepEqual(states, ['loading', 'error']);
  await galaxy.retryCatalog();
  assert.deepEqual(states, ['loading', 'error', 'loading', 'ready']);
  assert.equal(fetch.mock.callCount(), 1);
  galaxy.dispose();
});

test('continuous zoom reveals fainter HYG bins and fades the disc without rebuilding buffers', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(buffer));
  const ready = Promise.withResolvers();
  const galaxy = createGalaxy({
    onCatalog: ({ state }) => {
      if (state !== 'loading') ready.resolve(state);
    },
  });
  t.after(() => galaxy.dispose());
  // The user may start zooming while the binary is still loading.
  galaxy.update({ time: 0, zoom: 3.5, distance: 8 });
  assert.equal(await ready.promise, 'ready');
  const catalog = galaxy.group.getObjectByName('HYG 4.1');
  const disc = galaxy.group.getObjectByName('银河系结构示意');
  const { geometry, material } = catalog;
  const { discOpacity, focusDistance, cutoff, closeUp } = material.uniforms;
  const index = geometry.getIndex();
  const positions = geometry.getAttribute('position');
  const metrics = geometry.getAttribute('metric');
  const loadCount = geometry.drawRange.count;
  assert.equal(focusDistance.value, 8);
  assert.ok(loadCount > 553 && loadCount < 109400);
  for (let i = 1; i < index.count; ++i) {
    assert.ok(metrics.getX(index.getX(i - 1)) <= metrics.getX(index.getX(i)));
  }
  let count = 0;
  let opacity = 1;
  let previousCutoff = 1;
  for (const zoom of [1, 2, 3.5, 4, 8, 11.9, 12, 16, 25, 80, 160, 640]) {
    galaxy.update({ time: 1, zoom, distance: 27 / zoom });
    assert.equal(geometry.getIndex(), index);
    assert.equal(geometry.getAttribute('position'), positions);
    const { start, count: drawn } = geometry.drawRange;
    assert.equal(start + drawn, index.count);
    assert.ok(drawn >= count);
    assert.ok(metrics.getX(index.getX(start)) >= cutoff.value - 1e-6);
    if (start > 0) assert.ok(metrics.getX(index.getX(start - 1)) <= cutoff.value + 1e-6);
    if (zoom === 1) assert.equal(drawn, 553);
    if (zoom === 3.5) assert.equal(drawn, loadCount);
    if (zoom >= 25) assert.equal(drawn, 109400);
    if (zoom <= 16) assert.ok(cutoff.value < previousCutoff);
    assert.ok(discOpacity.value <= opacity);
    assert.equal(disc.visible, discOpacity.value > 0);
    assert.equal(disc.visible, zoom < 12);
    count = drawn;
    opacity = discOpacity.value;
    previousCutoff = cutoff.value;
  }
  assert.equal(closeUp.value, 1);
  galaxy.update({ time: 2, zoom: 1, catalogOnly: true });
  assert.equal(geometry.drawRange.count, 109400);
  assert.equal(closeUp.value, 0);
  assert.equal(disc.visible, false);
  galaxy.update({ time: 3 });
  assert.equal(geometry.drawRange.count, 553);
  assert.equal(discOpacity.value, 1);
  assert.equal(disc.visible, true);
  assert.equal(index.version, 0);
  assert.equal(positions.version, 0);
});

test('galaxy fade covers the Sun, disc and late-loading stars and resets on the return flight', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(buffer));
  const ready = Promise.withResolvers();
  const galaxy = createGalaxy({
    onCatalog: ({ state }) => {
      if (state !== 'loading') ready.resolve(state);
    },
  });
  t.after(() => galaxy.dispose());
  const visible = () => {
    const opacities = [];
    galaxy.group.traverseVisible((o) => {
      if (o.isPoints) opacities.push(o.material.uniforms.galaxyOpacity.value);
    });
    return opacities;
  };
  galaxy.update({ time: 0, opacity: 0 });
  assert.equal(await ready.promise, 'ready');
  assert.deepEqual(visible(), []);
  assert.equal(galaxy.group.visible, true);
  galaxy.update({ time: 1, opacity: 0.35, zoom: 160, center: galaxy.sunPosition });
  assert.deepEqual(visible(), [0.35, 0.35, 0.35, 0.35]);
  galaxy.update({ time: 2, opacity: 0.8 });
  assert.deepEqual(visible(), Array(6).fill(0.8));
  galaxy.update({ time: 3 });
  assert.deepEqual(visible(), Array(6).fill(1));
});

test('a remote sector fades the Sun and culls the HYG sphere, including a late load', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(buffer));
  const ready = Promise.withResolvers();
  const galaxy = createGalaxy({
    onCatalog: ({ state }) => {
      if (state !== 'loading') ready.resolve(state);
    },
  });
  t.after(() => galaxy.dispose());
  const center = new Vector3(-4, 0, 1.5);
  galaxy.update({ time: 0, zoom: 640, center });
  assert.equal(await ready.promise, 'ready');
  const catalog = galaxy.group.getObjectByName('HYG 4.1');
  const sun = galaxy.group.getObjectByName('太阳');
  assert.equal(sun.visible, false);
  assert.equal(galaxy.sunStrength, 0);
  assert.equal(catalog.visible, false);
  galaxy.update({ time: 1, zoom: 1.2, center });
  assert(galaxy.sunStrength > 0 && galaxy.sunStrength < 1);
  galaxy.update({ time: 2, zoom: 640, center: galaxy.sunPosition });
  assert.equal(galaxy.sunStrength, 1);
  assert(sun.visible && catalog.visible);
});

test('local galaxy detail follows arbitrary targets through 3200× and leaves catalogue mode clean', (t) => {
  t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const galaxy = createGalaxy();
  const local = galaxy.group.getObjectByName('银盘局部结构示意');
  const large = galaxy.group.getObjectByName('银河系结构示意');
  const seeds = local.children.map((layer) => layer.geometry.getAttribute('position'));
  const texture = local.children[0].material.uniforms.turbulence.value;
  let disposed = 0;
  texture.addEventListener('dispose', () => disposed++);
  const center = new Vector3(-4.15, 0.05, 2.5);
  function details(zoom, target = center, catalogOnly = false) {
    galaxy.update({ time: 0, zoom, center: target, distance: 25.65 / zoom, catalogOnly });
    const active = [];
    local.traverseVisible((item) => {
      if (!item.isPoints) return;
      const u = item.material.uniforms;
      assert.deepEqual(u.focus.value, target);
      assert.equal(u.turbulence.value, texture);
      assert.equal(item.geometry.instanceCount, 125);
      assert.ok(item.geometry.getAttribute('position').count * item.geometry.instanceCount < 90000);
      const hits = [];
      item.raycast(null, hits);
      assert.deepEqual(hits, []);
      active.push([u.octave.value, u.cellSize.value, u.strength.value]);
    });
    return active;
  }
  assert.deepEqual(details(1), []);
  for (const z of [2, 4, 8, 11.9, 12, 12.1, 25, 160, 640, 3200]) {
    const layers = details(z);
    assert.ok(layers.length === 1 || layers.length === 2);
    assert.ok(layers.every(([level, width, strength]) => width === 2 ** -level && strength > 0));
    assert.ok(large.visible || layers.some(([, , strength]) => strength >= 0.3));
  }
  const edge = details(3200);
  const solar = details(3200, galaxy.sunPosition);
  assert.ok(solar.every(([, , strength], i) => strength < edge[i][2] * 0.25));
  assert.deepEqual(details(3200, galaxy.sunPosition, true), []);
  assert.equal(large.visible, false);
  assert.deepEqual(details(3200), edge);
  for (const [i, layer] of local.children.entries()) {
    assert.equal(layer.geometry.getAttribute('position'), seeds[i]);
    assert.equal(seeds[i].version, 0);
    layer.geometry.addEventListener('dispose', () => disposed++);
    layer.material.addEventListener('dispose', () => disposed++);
  }
  galaxy.dispose();
  assert.equal(disposed, 5);
});

test('crossing a detail scale preserves the same dominant world grid and luminance', (t) => {
  t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const galaxy = createGalaxy();
  t.after(() => galaxy.dispose());
  const local = galaxy.group.getObjectByName('银盘局部结构示意');
  for (const level of [0, 3, 7]) {
    for (const factor of [1.00001, 1, 0.99999]) {
      const distance = factor * 2 ** (1 - level);
      galaxy.update({ distance, time: 0, zoom: 25.65 / distance });
      const dominant = local.children.find((layer) => layer.material.uniforms.octave.value === level);
      assert.ok(dominant.visible);
      assert.equal(dominant.material.uniforms.cellSize.value, 2 ** -level);
      assert.ok(
        local.children.find((layer) => layer !== dominant).material.uniforms.strength.value < 1e-6,
      );
      if (level > 0) assert.ok(Math.abs(dominant.material.uniforms.strength.value - 1) < 0.0001);
    }
  }
});

test('switching away during a fetch suppresses late data and stale status changes', async (t) => {
  let resolve;
  const pending = new Promise((done) => {
    resolve = done;
  });
  t.mock.method(globalThis, 'fetch', () => pending);
  const history = [];
  const galaxy = createGalaxy({ onCatalog: (r) => history.push(r.state) });
  galaxy.dispose();
  resolve(new Response(buffer));
  await new Promise((resolve) => setImmediate(resolve));
  await galaxy.retryCatalog();
  assert.deepEqual(history, ['loading']);
  assert.equal(galaxy.group.children.length, 0);
});
