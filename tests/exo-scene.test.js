import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PerspectiveCamera } from 'three';
import { createExoSystem } from '../src/exo-scene.js';

const { systems } = JSON.parse(
  gunzipSync(readFileSync(new URL('../public/catalog/exoplanets.json.gz', import.meta.url))),
);
const trappist = systems.find((host) => host.name === 'TRAPPIST-1');

test('TRAPPIST-1 和目录中最拥挤的系统默认均可见且每个目标都有独立指向空间', () => {
  const camera = new PerspectiveCamera(38, 1, 0.01, 100);
  camera.position.set(0, 13, 17);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  assert.equal(trappist.planets.length, 7);
  for (const host of systems.filter((host) => host.planets.length >= 7)) {
    const scene = createExoSystem(host);
    const centers = [];
    for (const { name, planet, mesh } of scene.bodies) {
      if (planet) assert.ok(host.planets.includes(planet));
      const { x, y, z } = mesh.position.clone().project(camera);
      assert.ok(Math.max(Math.abs(x), Math.abs(y)) < 0.93 && Math.abs(z) < 1, name);
      for (const p of centers) assert.ok(Math.hypot(p.x - x, p.y - y) * 305 > 36, name);
      centers.push({ x, y });
    }
    scene.dispose();
  }
});

test('公转遵循目录周期比，暂停保持状态，未提供公转周期的行星静止', () => {
  const host = {
    name: 'unit',
    planets: [
      { name: 'b', period: 2, au: 0.1, e: 0.1 },
      { name: 'c', period: 4, au: 0.2, e: 0.4 },
      { name: 'd', period: null, au: 1, e: null },
    ],
  };
  const scene = createExoSystem(host);
  const [, b, c, d] = scene.bodies;
  const start = scene.bodies.map((item) => item.mesh.position.clone());
  scene.update({ delta: 38, playing: true });
  assert.ok(b.mesh.position.distanceTo(start[1]) < 1e-9);
  assert.ok(c.mesh.position.distanceTo(start[2]) > 3);
  assert.ok(d.mesh.position.equals(start[3]));
  assert.equal(b.orbit.eccentricity, 0.1);
  assert.ok(c.orbit.eccentricity < 0.4);
  assert.equal(c.planet.e, 0.4);
  const beforePause = c.mesh.position.clone();
  scene.update({ delta: 38, playing: false, orbitsVisible: false });
  assert.ok(beforePause.equals(c.mesh.position));
  assert.equal(c.orbit.line.visible, false);
  scene.dispose();
});

test('未知的轨道和恒星参数不会污染源数据或产生无效位置', () => {
  const host = {
    name: 'unknown',
    planets: [
      { name: 'b', period: null, au: null, e: null },
      { name: 'c', period: null, au: null, e: null },
    ],
  };
  const original = structuredClone(host);
  const scene = createExoSystem(host);
  scene.update({ delta: 1, playing: true });
  assert.ok(scene.bodies.every((body) => body.mesh.position.toArray().every(Number.isFinite)));
  assert.deepEqual(host, original);
  scene.dispose();
  assert.equal(scene.group.children.length, 0);
});
