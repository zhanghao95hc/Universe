import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { classifyHand, createGestureFilter, previewPoint } from '../src/gestures.js';
import { createHandCamera } from '../src/camera.js';

// Unmirrored landmarks. Each articulated finger can fold toward the wrist.
function pose(mask, gap = null) {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.8, z: 0 }));
  for (let i = 0; i < 4; i++) {
    const start = 5 + i * 4,
      x = 0.43 + i * 0.07;
    const ys = mask[i] ? [0.57, 0.45, 0.35, 0.27] : [0.57, 0.48, 0.54, 0.62];
    ys.forEach((y, j) => {
      points[start + j] = { x, y, z: 0 };
    });
  }
  points[4] = gap === null ? { x: 0.28, y: 0.54, z: 0 } : { ...points[8], x: points[8].x - gap };
  return points;
}

test('recognizes five single-hand gestures after rotation, scaling and reflection', () => {
  const examples = [
    [pose([1, 1, 1, 1]), 'open'],
    [pose([1, 0, 0, 0]), 'point'],
    [pose([0, 1, 1, 1], 0.01), 'pinch'],
    [pose([0, 0, 0, 0], 0.01), 'fist'],
    [pose([1, 1, 0, 0]), 'reset'],
    [pose([0, 1, 0, 0]), 'unknown'],
  ];
  for (const [h, expected] of examples) {
    assert.equal(classifyHand(h), expected);
    assert.equal(classifyHand(h.map(({ x, y }) => ({ x: y * 0.16, y: x * 0.16 }))), expected);
  }
  assert.equal(classifyHand([]), 'unknown');
  assert.equal(classifyHand(Array(21).fill({ x: 0, y: 0 })), 'unknown');
});

test('a compact pinch wins over pointing, with distinct capture and release thresholds', () => {
  const h = pose([1, 0, 0, 0], 0.08);
  assert.equal(classifyHand(h), 'point');
  assert.equal(classifyHand(h, 'pinch'), 'pinch');
  assert.equal(classifyHand(pose([1, 0, 0, 0], 0.02)), 'pinch');
});

test('pointer follows a mirrored, cropped camera preview', () => {
  assert.deepEqual(previewPoint({ x: 0.25, y: 0.3 }, 2, 1), { x: 1, y: 0.3 });
  assert.deepEqual(previewPoint({ x: 0.25, y: 0.75 }, 1, 2), { x: 0.75, y: 1 });
});

test('debounces changes, ignores tremor and drops stale deltas after tracking loss', () => {
  const filter = createGestureFilter();
  const moved = (ms, distance) =>
    filter.update(
      pose([1, 1, 1, 1]).map((p) => ({ ...p, x: p.x + distance })),
      null,
      ms,
    );
  assert.equal(moved(0, 0).type, 'unknown');
  assert.equal(moved(105, 0).type, 'open');
  assert.equal(moved(145, 0.002).dx, 0);
  assert.ok(moved(185, 0.04).dx < 0);
  assert.equal(filter.update(pose([1, 0, 0, 0]), null, 226).type, 'unknown');
  assert.equal(filter.update(null, null, 257), null);
  assert.equal(moved(352, -0.25).dx, 0);
  assert.equal(moved(453, -0.25).type, 'open');
  assert.equal(moved(1000, 0.15).type, 'unknown');
  assert.equal(moved(1110, -0.16).dx, 0);
});

function setup(t, getUserMedia, createDetector) {
  const cleanups = [];
  const mock = (key, value) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    cleanups.push(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  };
  mock('window', new EventTarget());
  mock('navigator', { mediaDevices: { getUserMedia } });
  mock('requestAnimationFrame', () => 1);
  mock('cancelAnimationFrame', () => {});
  const video = { play: async () => {}, srcObject: null };
  const states = [];
  const camera = createHandCamera(
    {
      video,
      canvas: { getContext: () => ({ clearRect() {} }) },
      onState: (event) => states.push(event),
      onGesture() {},
    },
    createDetector,
  );
  t.after(() => {
    camera.dispose();
    cleanups.forEach((restore) => restore());
  });
  return { camera, states, video };
}

function fakeStream() {
  const track = new EventTarget();
  track.stop = () => {
    track.stopped = true;
  };
  return { track, getTracks: () => [track], getVideoTracks: () => [track] };
}

test('late camera grants are released and cannot replace a newer session', async (t) => {
  let grant;
  const delayed = new Promise((resolve) => {
    grant = resolve;
  });
  const first = fakeStream(),
    second = fakeStream();
  let attempts = 0;
  const { camera, video, states } = setup(
    t,
    () => (++attempts === 1 ? delayed : second),
    async () => ({ close() {} }),
  );
  const start = camera.start();
  camera.stop();
  await camera.start();
  grant(first);
  await start;
  assert.equal(first.track.stopped, true);
  assert.equal(video.srcObject, second);
  assert.equal(states.at(-1).state, 'running');
  second.track.dispatchEvent(new Event('ended'));
  assert.equal(video.srcObject, null);
  assert.equal(states.at(-1).state, 'error');
});

test('denied access, model loading failures and navigation each end cleanly', async (t) => {
  const stream = fakeStream(),
    retry = fakeStream();
  let grants = 0,
    closed = 0;
  const { camera, states, video } = setup(
    t,
    async () => {
      if (++grants === 1) throw new DOMException('', 'NotAllowedError');
      return grants === 2 ? stream : retry;
    },
    async () => {
      if (grants === 2) throw new Error('model error');
      return {
        close() {
          closed++;
        },
      };
    },
  );
  await camera.start();
  assert.match(states.at(-1).message, /权限/);
  await camera.start();
  assert.equal(stream.track.stopped, true);
  assert.match(states.at(-1).message, /模型/);
  await camera.start();
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(retry.track.stopped, true);
  assert.equal(video.srcObject, null);
  assert.equal(states.at(-1).state, 'idle');
  assert.equal(closed, 1);
});
