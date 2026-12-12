import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlaybackClock, createResolutionPolicy, frameKind } from '../src/render-settings.js';
import { createSolarSystem } from '../src/solar.js';
import { createExoSystem } from '../src/exo-scene.js';
import { createGalaxy } from '../src/galaxy.js';

test('60、120、144 Hz 播放一分钟后太阳系和系外行星的轨道相位一致', () => {
  const solar = createSolarSystem();
  const exo = createExoSystem({
    name: 'test',
    planets: [{ name: 'b', period: 2, au: 0.1, e: 0.1 }],
  });
  const systems = [solar, exo];
  const start = systems.map((scene) => scene.bodies[1].mesh.position.clone());
  for (const scene of systems) scene.update({ playing: true, delta: 60 });
  const end = systems.map((scene) => scene.bodies[1].mesh.position.clone());
  for (const [i, scene] of systems.entries()) {
    assert.ok(start[i].distanceTo(end[i]) > 0.01);
    scene.dispose();
  }
  for (const hz of [60, 120, 144]) {
    const clock = createPlaybackClock();
    const scenes = [
      createSolarSystem(),
      createExoSystem({ name: 'test', planets: [{ name: 'b', period: 2, au: 0.1, e: 0.1 }] }),
    ];
    let lastDraw = 0;
    clock.tick(0, true);
    for (let frame = 1; frame <= 60 * hz; frame++) {
      const now = (1000 * frame) / hz;
      clock.tick(now, true);
      if (frameKind(now - lastDraw, true, false, false) === 'skip') continue;
      const delta = clock.consume();
      lastDraw = now;
      for (const scene of scenes) scene.update({ delta, playing: true });
    }
    for (const [i, scene] of scenes.entries()) {
      assert.ok(scene.bodies[1].mesh.position.distanceTo(end[i]) < 1e-8, hz + ' Hz');
      scene.dispose();
    }
  }
});

test('暂停、瞄准及后台重置后不会补算停留时间', () => {
  const clock = createPlaybackClock();
  clock.tick(0, true);
  clock.tick(8, true);
  clock.tick(16, false);
  clock.tick(40, false);
  assert.equal(clock.consume(), 0);
  clock.tick(48, true);
  assert.equal(clock.consume(), 0.008);
  clock.tick(56, true);
  clock.reset();
  clock.tick(123456, true);
  assert.equal(clock.consume(), 0);
  clock.tick(123476, true);
  assert.equal(clock.consume(), 0.02);
});

test('静止时仅更新闪烁时间，视角、选区和分辨率变化时恢复投影', (t) => {
  assert.equal(frameKind(90, false, true, false), 'skip');
  assert.equal(frameKind(101, false, true, false), 'twinkle');
  assert.equal(frameKind(101, false, false, false), 'skip');
  assert.equal(frameKind(101, true, true, false), 'scene');
  assert.equal(frameKind(5, true, true, true), 'scene');
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  const galaxy = createGalaxy();
  t.after(() => galaxy.dispose());
  galaxy.update({ time: 0, distance: 4, zoom: 6 });
  const { time, cutoff, focusDistance } = galaxy.group.getObjectByName('太阳').material.uniforms;
  const threshold = cutoff.value;
  galaxy.animate(1.25);
  assert.equal(time.value, 1.25);
  assert.equal(cutoff.value, threshold);
  assert.equal(focusDistance.value, 4);
});

test('自动画质持续低帧时分档降级，短暂抖动不调档，稳定或静止后恢复', () => {
  const { sample } = createResolutionPolicy();
  const tick = (now) => sample(now, true, 2);
  assert.equal(tick(0), 1.75);
  for (let now = 40; now < 1000; now += 40) assert.equal(tick(now), 1.75);
  assert.equal(tick(1000), 1.25);
  for (let now = 1040; now <= 2000; now += 40) tick(now);
  assert.equal(tick(2016), 1);
  for (let now = 2032; now <= 5008; now += 16) assert.equal(tick(now), 1);
  assert.equal(tick(5024), 1.25);
  assert.equal(sample(6400, false, 2), 1.25);
  assert.equal(sample(6600, false, 2), 1.75);
  for (let now = 6700; now <= 9700; now += 100) assert.equal(sample(now, false, 2), 1.75);
});

test('固定画质不受帧率影响，切换显示器按新像素比更新', () => {
  const { sample } = createResolutionPolicy();
  for (const [mode, dpr] of [['performance', 1], ['balanced', 1.25], ['ultra', 2]]) {
    for (let t = 0; t < 4000; t += 50) assert.equal(sample(t, true, 2, mode), dpr);
  }
  assert.equal(sample(4010, false, 1, 'ultra'), 1.25);
  assert.equal(sample(4020, false, 1, 'balanced'), 1);
  assert.equal(sample(4030, false, 1, 'performance'), 0.8);
  assert.equal(sample(4040, false, 1, 'auto'), 1);
  assert.equal(sample(4050, false, 2, 'auto'), 1.75);
});
