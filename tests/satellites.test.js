import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSolarSystem, moonIndex, solarIndex } from '../src/solar.js';
import { createExoSystem } from '../src/exo-scene.js';
import { START_UTC, END_UTC, DAY_MS, J2000_UTC } from '../src/ephemeris.js';

test('21 颗主要卫星归入六颗行星，地月、火卫和冰巨星可独立选取', (t) => {
  const scene = createSolarSystem();
  t.after(() => scene.dispose());
  assert.equal(moonIndex.length, 21);
  assert.equal(new Set(scene.moons.map((m) => m.id)).size, 21);
  assert.equal(scene.bodies.length, 9);
  assert.deepEqual(
    solarIndex.map((p) => scene.satellites(p.id).length),
    [0, 0, 0, 1, 2, 4, 7, 5, 2],
  );
  const [moon] = scene.satellites('earth');
  assert.equal(moon.periodDays, 27.322);
  assert.equal(moon.radiusKm, 1737.4);
  assert.equal(moon.axisKm, 384400);
  assert.ok(scene.moons.every((m) => !m.mesh.visible && !m.path.line.visible));
  for (const parent of scene.bodies.slice(3)) {
    scene.focusMoons(parent);
    const local = scene.satellites(parent.id);
    assert.deepEqual(
      scene.moons.filter((m) => m.mesh.visible),
      local,
    );
    assert.ok(local.every((m) => m.path.line.visible && m.mesh.userData.bodyId === m.id));
    assert.ok(local.every((m, i) => !i || m.path.axis > local[i - 1].path.axis));
    for (const m of local) {
      const r = m.mesh.position.distanceTo(parent.mesh.position);
      assert.ok(r > parent.radius + m.radius && r + m.radius < parent.radius * 7.6);
      assert.ok(m.path.line.position.equals(parent.mesh.position));
    }
    scene.update({ orbitsVisible: false, wireframe: true });
    assert.ok(scene.moons.every((m) => !m.path.line.visible));
    scene.focusMoons(local[0]);
    assert.equal(scene.moons.filter((m) => m.mesh.visible).length, 1);
    assert.ok(scene.moons.every((m) => !m.path.line.visible));
  }
  scene.focusMoons(null);
  assert.ok(scene.moons.every((m) => !m.mesh.visible && !m.path.line.visible));
});

test('行星特写内相对轨道可逆，整周期复位，退出后母星回到该 UTC 的计算位置', (t) => {
  const scene = createSolarSystem();
  t.after(() => scene.dispose());
  scene.setDate(new Date(J2000_UTC));
  const earth = scene.bodies[3];
  const [moon] = scene.satellites('earth');
  const atStart = moon.mesh.position.clone();
  const center = earth.mesh.position.clone();
  scene.focusMoons(earth);
  scene.update({ playing: true, delta: moon.periodDays / 2, rate: 1 });
  assert.ok(atStart.distanceTo(moon.mesh.position) > 1);
  assert.ok(earth.mesh.position.equals(center));
  scene.update({ playing: true, delta: moon.periodDays / 2, rate: 1 });
  assert.ok(atStart.distanceTo(moon.mesh.position) < 1e-10);
  scene.update({ playing: true, delta: moon.periodDays, rate: -1 });
  assert.equal(scene.getDate().getTime(), J2000_UTC);
  scene.update({ playing: true, delta: 1, rate: 30 });
  scene.focusMoons(null);
  assert.ok(!earth.mesh.position.equals(center));
  const end = scene.bodies.map((b) => b.mesh.position.clone());
  scene.setDate(new Date(J2000_UTC + 30 * DAY_MS));
  assert.ok(scene.bodies.every((b, i) => b.mesh.position.equals(end[i])));
});

test('海卫一和海卫八绕行方向相反，所有轨道一周后回到起点', (t) => {
  const scene = createSolarSystem();
  t.after(() => scene.dispose());
  const normal = (m) => {
    const a = m.mesh.position.clone(),
      b = a.clone();
    m.path.place(0, a);
    m.path.place(m.periodDays, b);
    assert.ok(a.distanceTo(b) < 1e-10);
    m.path.place(m.periodDays / 4, b);
    return a.sub(m.path.line.position).cross(b.sub(m.path.line.position)).normalize();
  };
  for (const m of scene.moons) assert.ok(normal(m).length() > 0.99);
  const [proteus, triton] = scene.satellites('neptune');
  assert.ok(normal(proteus).dot(normal(triton)) < -0.9);
});

test('UTC 正反向播放兼容暂停、闰日、时标边界与原示意模式', (t) => {
  const scene = createSolarSystem();
  t.after(() => scene.dispose());
  assert.equal(scene.getDate(), null);
  const date = new Date('2024-02-28T12:00:00Z');
  scene.setDate(date);
  for (const rate of [1 / 24, 1, 30, 365.25]) {
    scene.update({ playing: true, delta: 1, rate });
    assert.equal(scene.getDate().getTime(), date.getTime() + DAY_MS * rate);
    scene.update({ playing: false, delta: 1, rate });
    assert.equal(scene.getDate().getTime(), date.getTime() + DAY_MS * rate);
    scene.update({ playing: true, delta: 1, rate: -rate });
    assert.equal(scene.getDate().getTime(), date.getTime());
  }
  for (const [epoch, direction] of [
    [START_UTC, -1],
    [END_UTC, 1],
  ]) {
    scene.setDate(new Date(epoch));
    scene.update({ playing: true, delta: 1, rate: direction });
    assert.equal(scene.getDate().getTime(), epoch);
    assert.ok(scene.atBoundary);
    scene.update({ playing: true, delta: 1, rate: -direction });
    assert.equal(scene.getDate().getTime(), epoch - direction * DAY_MS);
    assert.ok(!scene.atBoundary);
  }
  scene.setDate(null);
  assert.equal(scene.getDate(), null);
  assert.equal(scene.getDays(), 0);
});

test('系外系统使用相对天数，切换速率和反向不影响无确定周期的目标', (t) => {
  const scene = createExoSystem({
    name: 'test',
    planets: [
      { name: 'b', period: 4, au: 0.1 },
      { name: 'c', period: 2, limits: { period: 1 }, au: 0.2 },
    ],
  });
  t.after(() => scene.dispose());
  const [, b, c] = scene.bodies;
  const first = b.mesh.position.clone(),
    fixed = c.mesh.position.clone();
  scene.update({ playing: true, delta: 1, rate: 1 });
  scene.update({ playing: true, delta: 1 / 30, rate: 30 });
  assert.equal(scene.getDays(), 2);
  assert.ok(b.mesh.position.distanceTo(first) > 1);
  assert.ok(c.mesh.position.equals(fixed));
  scene.update({ playing: true, delta: 2, rate: -1 });
  assert.equal(scene.getDays(), 0);
  assert.ok(b.mesh.position.equals(first));
});
