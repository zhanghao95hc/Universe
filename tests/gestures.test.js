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
    [pose([1, 0, 0, 1]), 'zoom'],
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

test('only index and little finger extended can zoom, even when thumb and index touch', () => {
  for (const gap of [null, 0, 0.025, 0.1, 0.2]) {
    for (let mask = 0; mask < 16; mask++) {
      const h = pose(
        [1, 2, 4, 8].map((bit) => mask & bit),
        gap,
      );
      assert.equal(classifyHand(h) === 'zoom', mask === 9);
    }
  }
  assert.equal(classifyHand(pose([1, 0, 0, 0], 0.01)), 'point');
  assert.equal(classifyHand(pose([0, 1, 1, 1], 0.01)), 'unknown');
  const occluded = pose([1, 0, 0, 1]);
  occluded[20] = occluded[18];
  assert.equal(classifyHand(occluded), 'unknown');
});

test('zoom starts from a stable palm, ignores sideways motion and changes direction without overshoot', () => {
  const filter = createGestureFilter();
  const frame = (ms, x, y, mask = [1, 0, 0, 1]) => {
    const h = pose(mask);
    return filter.update(
      h.map((p) => ({ ...p, x: p.x + x, y: p.y + y })),
      h,
      ms,
    );
  };
  assert.equal(frame(0, 0, 0, [1, 0, 0, 0]).type, 'unknown');
  assert.equal(frame(120, 0, 0, [1, 0, 0, 0]).type, 'point');
  assert.equal(frame(160, 0, 0).type, 'unknown');
  assert.equal(frame(300, 0, -0.05).type, 'unknown');
  const ready = frame(330, 0, -0.08);
  assert.equal(ready.type, 'zoom');
  assert.equal(ready.dy, 0);
  for (const event of [
    frame(390, 0.11, -0.082),
    frame(460, 0.21, -0.071),
    frame(530, 0.26, -0.09),
  ]) {
    assert.equal(event.dy, 0);
    assert.equal(event.dx, 0);
  }
  assert.ok(frame(590, 0.26, -0.15).dy < 0);
  assert.ok(frame(690, 0.26, -0.04).dy > 0);
  const release = frame(740, 0.26, -0.01, [1, 0, 0, 0]);
  assert.equal(release.type, 'unknown');
  assert.equal(release.dy, 0);
  assert.equal(frame(850, 0.26, -0.01, [1, 0, 0, 0]).type, 'point');
});

test('rapid pose changes, lost frames and a returning hand cannot replay zoom movement', () => {
  const filter = createGestureFilter();
  const h = pose([1, 0, 0, 1]);
  const frame = (ms, y) =>
    filter.update(
      h.map((p) => ({ ...p, y: p.y + y })),
      null,
      ms,
      4 / 3,
    );
  frame(0, 0);
  assert.equal(frame(130, -0.08).dy, 0);
  assert.equal(filter.update(pose([1, 1, 0, 0]), null, 150).dy, 0);
  frame(200, 0);
  assert.equal(frame(365, 0.01).type, 'zoom');
  assert.ok(frame(430, -0.15).dy < 0);
  assert.equal(frame(780, 0.1).type, 'unknown');
  assert.equal(frame(945, 0.1).dy, 0);
  assert.equal(filter.update(h.slice(0, 12), null, 970), null);
  assert.equal(frame(1000, -0.1).type, 'unknown');
  assert.equal(frame(1170, 0).dy, 0);
  assert.equal(frame(1210, 0.3).type, 'unknown');
});

test('pointer follows a mirrored, cropped camera preview', () => {
  assert.deepEqual(previewPoint({ x: 0.25, y: 0.3 }, 2, 1), { x: 1, y: 0.3 });
  assert.deepEqual(previewPoint({ x: 0.25, y: 0.75 }, 1, 2), { x: 0.75, y: 1 });
});

test('停稳后恢复缩放启动距离，不因同向小幅漂移继续放大', () => {
  const filter = createGestureFilter();
  const h = pose([1, 0, 0, 1]);
  const move = (ms, y) =>
    filter.update(
      h.map((p) => ({ ...p, y: p.y - y })),
      h,
      ms,
      1,
      1,
      { zoomTravel: 5 },
    ).dy;
  for (let ms = 0; ms <= 200; ms += 50) move(ms, 0);
  assert.ok(move(250, 0.09) < 0);
  for (let ms = 300; ms <= 600; ms += 50) move(ms, 0.09);
  for (let ms = 650; ms <= 1200; ms += 50) assert.equal(move(ms, 0.105), 0);
  assert.ok(move(1250, 0.19) < 0);
});

test('持续缓慢缩放不被静止保护截断', () => {
  const filter = createGestureFilter();
  const h = pose([1, 0, 0, 1]);
  filter.update(h, h, 0);
  filter.update(h, h, 200);
  for (let ms = 250; ms <= 2400; ms += 50) {
    const { dy } = filter.update(
      h.map((p) => ({ ...p, y: p.y - 0.04 - ms / 25000 })),
      h,
      ms,
    );
    assert.ok(dy < 0);
  }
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
