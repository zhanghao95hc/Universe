import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHandSettings, dwellMs, previewGesture } from '../src/hand-settings.js';
import { createGestureFilter, previewPoint } from '../src/gestures.js';

function landmarks(extended, gap, depth) {
  const h = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.8, z: 0 }));
  extended.forEach((straight, i) => {
    const xs = 0.43 + 0.07 * i;
    const ys = straight ? [0.57, 0.45, 0.35, 0.27] : [0.57, 0.48, 0.54, 0.62];
    ys.forEach((y, j) => {
      h[5 + i * 4 + j] = { x: xs, y, z: 0 };
    });
  });
  h[4] = { x: h[8].x - gap, y: h[8].y, z: depth };
  return h;
}

test('invalid storage fields fall back independently, values stay on the slider scale', () => {
  assert.deepEqual(normalizeHandSettings({ reach: 41, pinch: NaN, sensitivity: 138.6, seconds: 99 }), {
    reach: 45,
    zoomTravel: 2,
    sensitivity: 140,
    seconds: 3,
  });
  assert.deepEqual(normalizeHandSettings(null), {
    reach: 100,
    zoomTravel: 2,
    sensitivity: 100,
    seconds: 1.5,
  });
  assert.equal(dwellMs(), 1500);
  assert.equal(previewGesture(null), false);
});

test('pointer uses a smaller centered input area without moving its neutral point', () => {
  assert.deepEqual(previewPoint({ x: 0.5, y: 0.5 }, 1, 2, 50), { x: 0.5, y: 0.5 });
  assert.deepEqual(previewPoint({ x: 0.25, y: 0.625 }, 1, 2, 50), { x: 1, y: 1 });
  assert.deepEqual(previewPoint({ x: 0.45, y: 0.95 }, 1, 1, 50), { x: 0.6, y: 1 });
});

test('legacy settings keep the pointer, sensitivity and dwell, ignoring the old pinch threshold', () => {
  assert.deepEqual(normalizeHandSettings({ reach: 85, seconds: 2.3, sensitivity: 125, pinch: 50 }), {
    reach: 85,
    seconds: 2.3,
    sensitivity: 125,
    zoomTravel: 2,
  });
  assert.equal(normalizeHandSettings({ zoomTravel: 3.4 }).zoomTravel, 3.5);
  assert.equal(normalizeHandSettings({ zoomTravel: 15 }).zoomTravel, 5);
});

test('zoom travel sets the initial deadband independently of motion sensitivity', () => {
  function track(zoomTravel, sensitivity = 100) {
    const h = landmarks([true, false, false, true], 0.045, 0.18);
    const filter = createGestureFilter();
    filter.update(h, h, 0);
    filter.update(h, h, 170);
    const dy = (ms) =>
      filter.update(
        h.map((p) => ({ ...p, y: p.y - 0.035 })),
        h,
        ms,
        1,
        1,
        { zoomTravel, sensitivity },
      ).dy;
    return dy(220) + dy(290) + dy(370) + dy(500);
  }
  assert.equal(track(4, 200), 0);
  assert.ok(track(2) < -0.014 && track(2) > -0.016);
  assert.equal(track(2, 200), 2 * track(2));
});

test('sensitivity changes camera movement without shifting the pointer or gesture', () => {
  function move(sensitivity) {
    const h = landmarks([true, true, true, true], 0.22, 0);
    const filter = createGestureFilter();
    filter.update(h, h, 0);
    filter.update(h, h, 110);
    const shifted = h.map((p) => ({ ...p, x: p.x + 0.045, y: p.y - 0.08 }));
    return filter.update(shifted, h, 203, 1, 1, { sensitivity });
  }
  const a = move(100),
    b = move(200);
  assert.ok(a.dx < 0 && a.dy < 0);
  assert.equal(b.dx, a.dx * 2);
  assert.equal(b.dy, a.dy * 2);
  assert.equal(b.x, a.x);
  assert.equal(b.y, a.y);
  assert.equal(b.type, 'open');
});
