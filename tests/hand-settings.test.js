import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHandSettings, dwellMs, previewGesture } from '../src/hand-settings.js';
import { classifyHand, createGestureFilter, previewPoint } from '../src/gestures.js';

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
    pinch: 30,
    sensitivity: 140,
    seconds: 3,
  });
  assert.deepEqual(normalizeHandSettings(null), {
    reach: 100,
    pinch: 30,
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

test('pinch threshold controls both capture and release while preserving hysteresis', () => {
  const h = landmarks([true, false, false, false], 0.08, 0);
  assert.equal(classifyHand(h, undefined, 0.25), 'point');
  assert.equal(classifyHand(h, 'pinch', 0.25), 'pinch');
  assert.equal(classifyHand(h, undefined, 0.4), 'pinch');
});

test('an OK pose with unreliable depth uses projected gap, not a fist or a palm', () => {
  function track(mask, pinch = 30) {
    const h = landmarks(mask, 0.045, 0.18);
    const filter = createGestureFilter();
    filter.update(h, h, 0, 1, 1, { pinch });
    return filter.update(h, h, 130, 1, 1, { pinch }).type;
  }
  assert.equal(track([false, true, true, true]), 'pinch');
  assert.equal(track([false, true, true, true], 15), 'unknown');
  assert.equal(track([false, false, false, false]), 'fist');
  assert.equal(track([true, true, true, true]), 'open');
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
