import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { advanceOrbit } from '../src/orbit-bench.js';
import { createOrbitScene, orbitRadius } from '../src/orbit-scene.js';
import { experiment } from '../src/neighbors.js';

test('elapsed years follow the physical period, independently of the compressed drawing radius', () => {
  const baseline = experiment(1, 1, 1);
  const { period, flux } = experiment(1, 2, 1);
  assert.equal(advanceOrbit(0, 1, baseline.period), 0);
  const phase = advanceOrbit(0, 1, period);
  assert.equal(phase, 1 / Math.sqrt(8));
  assert.equal(flux, .25);
  assert.ok(Math.abs(advanceOrbit(phase, .5, baseline.period) - phase - .5) < 1e-12);
  assert.equal(advanceOrbit(.25, 3, 1), .25);
  assert.ok(orbitRadius(2) > orbitRadius(1) && orbitRadius(2) < 2 * orbitRadius(1));
});

test('orbit projection follows the visible area, light faces the star, resources are released once', () => {
  const orbit = createOrbitScene();
  const args = { years: 2, lum: 1, flux: 1, tilt: -.65, yaw: .15, zoom: 1 };
  const resources = new Map();
  for (const [width, height, left, top, w, h] of [
    [1440, 900, 40, 216, 930, 495],
    [390, 844, 12, 184, 366, 240],
    [568, 320, 12, 117, 294, 123],
  ]) {
    const check = {
      render(scene, camera) {
        scene.updateMatrixWorld();
        camera.updateMatrixWorld();
        const center = new Vector3().project(camera);
        assert.ok(Math.abs((center.x + 1) * width / 2 - left - w / 2) < 1e-6);
        assert.ok(Math.abs((1 - center.y) * height / 2 - top - h / 2) < 1e-6);
        let lit = false;
        scene.traverse(item => {
          const uniforms = item.material?.uniforms;
          for (const target of [item.geometry, item.material, uniforms?.field?.value]) {
            if (!target || resources.has(target)) continue;
            resources.set(target, 0);
            target.addEventListener('dispose', () => resources.set(target, resources.get(target) + 1));
          }
          if (!uniforms?.lightDir) return;
          lit = true;
          const position = item.getWorldPosition(new Vector3());
          assert.ok(Math.abs(position.clone().normalize().dot(uniforms.lightDir.value) + 1) < 1e-9);
          const p = position.project(camera);
          assert.ok(Math.abs(p.x - center.x) * width < w);
          assert.ok(Math.abs(p.y - center.y) * height < h);
        });
        assert.ok(lit);
      },
    };
    orbit.resize(width, height, { left, top, width: w, height: h });
    for (const au of [.25, 1, 8]) {
      for (const phase of [0, .25, .5, .75]) orbit.draw(check, { ...args, phase, au });
    }
  }
  assert.ok([...resources.keys()].some(resource => resource.isTexture));
  orbit.dispose();
  for (const count of resources.values()) assert.equal(count, 1);
});
