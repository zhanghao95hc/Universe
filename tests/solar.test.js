import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { createSolarSystem } from '../src/solar.js';

test('默认视角下九个天体均在画面内，且可各自指向', (t) => {
  const system = createSolarSystem();
  t.after(() => system.dispose());
  const camera = new PerspectiveCamera(38, 1, 0.01, 100);
  camera.position.set(0, 13, 17);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  assert.equal(new Set(system.bodies.map((body) => body.id)).size, 9);
  const rendered = [];
  for (const { id, mesh, radius } of system.bodies) {
    const { x, y, z } = mesh.position.clone().project(camera);
    const r = radius / (camera.position.distanceTo(mesh.position) * Math.tan((19 * Math.PI) / 180));
    assert.ok(z > -1 && z < 1 && Math.max(Math.abs(x), Math.abs(y)) + r < 1, id);
    for (const other of rendered) {
      const gap = Math.hypot(x - other.x, y - other.y) - r - other.r;
      assert.ok(gap * 305 > 9, id + ' 与 ' + other.id + ' 太近');
    }
    rendered.push({ id, x, y, r });
  }
});

test('公转遵循相对周期，停转、隐藏轨道和恢复都不会重置位置', (t) => {
  const system = createSolarSystem();
  t.after(() => system.dispose());
  const earth = system.bodies.find((body) => body.id === 'earth');
  const neptune = system.bodies.find((body) => body.id === 'neptune');
  const earthStart = earth.mesh.position.clone();
  const neptuneStart = neptune.mesh.position.clone();
  const halfYear = 42 * earth.periodYears;
  system.update({ delta: halfYear, playing: true });
  const middle = earth.mesh.position.clone();
  assert.ok(middle.distanceTo(earthStart) > 4);
  system.update({ delta: 100, playing: false, orbitsVisible: false });
  assert.ok(middle.equals(earth.mesh.position));
  assert.ok(system.bodies.slice(1).every((body) => !body.path.line.visible));
  system.update({ delta: halfYear, playing: true });
  assert.ok(earth.mesh.position.distanceTo(earthStart) < 1e-9);
  assert.ok(neptune.mesh.position.distanceTo(neptuneStart) < 0.3);
  assert.ok(neptune.mesh.position.distanceTo(neptuneStart) > 0.2);
  assert.ok(system.bodies.slice(1).every((body) => body.path.line.visible));
});

test('切换场景后释放独立轨道及共享球体几何，每份资源只释放一次', () => {
  const system = createSolarSystem();
  const disposed = new Map();
  const geometry = new Set();
  system.group.traverse((node) => node.geometry && geometry.add(node.geometry));
  for (const g of geometry)
    g.addEventListener('dispose', () => disposed.set(g, 1 + (disposed.get(g) || 0)));
  system.dispose();
  system.dispose();
  assert.equal(disposed.size, geometry.size);
  assert.ok([...disposed.values()].every((count) => count === 1));
  assert.equal(system.group.children.length, 0);
});
