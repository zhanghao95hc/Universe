import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { createDeepModel, deepObjects, projectDeepObjects } from '../src/deep-space.js';
import { SUN_X } from '../src/stellar-data.js';
import { FIELD_PC, GALAXY_RADIUS } from '../src/galactic-zoom.js';
import { fitDistance } from '../src/navigation.js';

const sun = new Vector3(SUN_X, 0, 0);
const find = n => deepObjects.find(item => item.n === n);

test('梅西耶目录只保留有估计距离的 68 个星团、星云、超新星遗迹与恒星云目标', () => {
  assert.equal(deepObjects.length, 68);
  assert.equal(new Set(deepObjects.map(o => o.id)).size, 68);
  assert.equal(deepObjects.filter(o => o.guide).length, 19);
  assert.equal(deepObjects.filter(o => o.kind === 'GCl').length, 29);
  assert.equal(deepObjects.filter(o => o.kind === 'OCl').length, 26);
  for (const excluded of [31, 40, 73, 102]) assert.equal(find(excluded), undefined);
  for (const row of deepObjects) {
    assert.equal(row.id, 'deep:M' + row.n);
    assert.ok(row.name && row.type && row.constellationCN && row.ngc && row.constellation);
    assert.ok(row.ra >= 0 && row.ra < 360 && Math.abs(row.dec) <= 90);
    assert.ok(row.ly > 0 && Number.isFinite(row.magnitude));
    assert.ok(Math.abs(row.position.distanceTo(sun) * 6250 - row.ly) < 0.001);
    assert.equal(new URL(row.source).hostname, 'science.nasa.gov');
    assert.ok(row.source.endsWith(row.guide ? '.pdf#page=179' : '/messier-' + row.n + '/'));
  }
});

test('赤纬保留零度以南的负号，两段巨蛇座合并，星云、近邻星团和指南补充值正确', () => {
  assert.ok(Math.abs(find(2).dec + 0.8233056) < 1e-7);
  assert.equal(find(5).constellationCN, '巨蛇座');
  assert.equal(find(16).constellationCN, '巨蛇座');
  assert.equal(find(1).ly, 6500);
  assert.equal(find(1).type, '超新星遗迹');
  assert.equal(find(45).ly, 445);
  assert.equal(find(45).ngc, 'Mel 22');
  assert.equal(find(97).ly, 2600);
  assert.equal(find(97).magnitude, 9.9);
  assert.equal(find(42).ngc, 'NGC 1976');
  assert.ok(Math.abs(find(42).ra - 83.81867) < 0.0001);
  assert.ok(Math.abs(find(42).dec + 5.38967) < 0.0001);
});

test('银盘总览的深空标记与三维坐标投影一致，密集处避让，背后目标不参与选择', () => {
  const w = 960, h = 860;
  const eye = new PerspectiveCamera(38, w / h, 0.000005, 150);
  const field = { sun, center: new Vector3(), pc: FIELD_PC };
  eye.position.set(6.5, 10.6, 22).setLength(fitDistance(GALAXY_RADIUS, w / h) * 0.87 * h / w);
  eye.lookAt(field.center);
  eye.rotateZ(-0.37);
  eye.updateMatrixWorld();
  const projected = projectDeepObjects(eye, w, h, field);
  assert.ok(projected.some(p => p.item.n === 1));
  assert.ok(projected.some(p => p.item.n === 13));
  for (const { x, y, item } of projected) {
    const p = item.position.clone().project(eye);
    assert.ok(Math.abs(x - (1 + p.x) * w / 2) < 1e-6);
    assert.ok(Math.abs(y - (1 - p.y) * h / 2) < 1e-6);
    for (const other of projected) if (other.item !== item)
      assert.ok(Math.abs(other.x - x) >= 80 || Math.abs(other.y - y) >= 38);
  }
  eye.lookAt(eye.position.clone().multiplyScalar(2));
  eye.updateMatrixWorld();
  assert.equal(projectDeepObjects(eye, w, h, field).length, 0);
  const target = find(42);
  field.pc = 5;
  field.center.copy(target.position);
  eye.position.copy(field.center).add(new Vector3(0, 0, .007));
  eye.lookAt(field.center);
  eye.updateMatrixWorld();
  const near = projectDeepObjects(eye, w, h, field);
  assert.deepEqual(near.map(p => p.item.n), [42]);
});

test('三维近景按编号稳定生成，星团有真实纵深，气体纹理和粒子资源正确释放', () => {
  for (const n of [1, 6, 13, 24, 27, 42, 45, 57, 78, 97]) {
    const data = find(n);
    const scene = createDeepModel(data);
    const layer = scene.group.children.find(c => c.isPoints);
    const vertices = layer.geometry.getAttribute('position');
    const gas = scene.group.children.find(c => c.isMesh);
    assert.equal(!!gas, ![6, 13, 24].includes(n));
    assert.ok(vertices.count > 500);
    assert.ok(vertices.array.every(Number.isFinite));
    layer.geometry.computeBoundingBox();
    const box = layer.geometry.boundingBox;
    assert.ok(box.min.z < -0.9 && box.max.z > 0.9);
    const again = createDeepModel(data);
    const other = again.group.children.find(c => c.isPoints);
    assert.deepEqual(vertices.array, other.geometry.getAttribute('position').array);
    again.dispose();
    let disposed = 0;
    const resources = scene.group.children.flatMap(c => [c.geometry, c.material]);
    if (gas) {
      const noise = gas.material.uniforms.noise3.value;
      assert.ok(noise.isData3DTexture);
      resources.push(noise);
    }
    for (const resource of resources) resource.addEventListener('dispose', () => ++disposed);
    scene.dispose();
    scene.dispose();
    assert.equal(disposed, resources.length);
    assert.equal(scene.group.children.length, 0);
  }
});
