import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createModel } from '../src/models.js';
import { describePart } from '../src/parts.js';
import { fitDistance } from '../src/navigation.js';

const models = [
  ['earth-core', 4, 1.95, 1.75, '内核'],
  ['sun-core', 4, 1.95, 1.75, '太阳核心'],
  ['telescope', 14, 2.62, 1.22, '主镜中段'],
  ['rover', 16, 2.30, 1.24, '仪器甲板'],
];

for (const [id, count, radius, travel, central] of models) {
  test(id + ' 部件可选、说明齐全、分解不越界且能完整复位', () => {
    const model = createModel(id);
    const names = new Set(model.parts.map(p => p.name));
    assert.equal(names.size, count);
    for (const name of names) assert.ok(describePart(name)?.length > 10, name);
    const camera = new T.PerspectiveCamera(38, 1, .003, 100);
    camera.position.set(4, 3, 9).setLength(fitDistance(radius, 1));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(), camera);
    const selected = ray.intersectObjects(model.parts, false)[0]?.object;
    assert.equal(selected?.name, central);
    const original = model.parts.map(p => p.material.emissive.getHex());
    model.select(selected);
    for (const [i, p] of model.parts.entries()) {
      assert.equal(p.material.emissive.getHex(), p.name === central ? 0xff730e : original[i]);
    }
    model.select(null);
    assert.deepEqual(model.parts.map(p => p.material.emissive.getHex()), original);
    const start = model.parts.map(p => p.matrixWorld.clone());
    const v = new T.Vector3();
    let previousExtent = 0;
    for (const fraction of [0, .5, 1]) {
      model.explode(fraction);
      const positions = new Map();
      let max = 0;
      for (const p of model.parts) {
        const pos = p.geometry.attributes.position;
        for (let i = 0; i < pos.count; ++i) {
          max = Math.max(max, v.fromBufferAttribute(pos, i).applyMatrix4(p.matrixWorld).length());
        }
        if (positions.has(p.name)) assert.ok(p.position.equals(positions.get(p.name)), p.name);
        positions.set(p.name, p.position);
      }
      assert.ok(max <= radius + fraction * travel, 'outside fit radius: ' + max);
      assert.ok(max > previousExtent, 'explosion should expand the model');
      previousExtent = max;
    }
    model.wireframe(true);
    assert.ok(model.parts.every(p => p.material.wireframe));
    model.explode(0);
    assert.ok(start.every((m, i) => m.equals(model.parts[i].matrixWorld)));
    const materials = new Set(model.parts.map(p => p.material));
    for (const m of materials) m.addEventListener('dispose', () => materials.delete(m));
    model.dispose();
    assert.equal(materials.size, 0);
    assert.equal(model.parts.length, 0);
  });
}

test('望远镜的 18 块主镜与 5 层遮阳膜分组，火星车的六个驱动轮成对向外展开', () => {
  const telescope = createModel('telescope');
  const segments = telescope.parts.filter(p => /主镜/.test(p.name) && p.material.roughness === .17);
  const hexagon = new T.CylinderGeometry(.265, .265, .043, 6);
  assert.equal(segments.reduce((sum, p) => sum + p.geometry.index.count, 0), 18 * hexagon.index.count);
  hexagon.dispose();
  telescope.explode(1);
  const shields = telescope.parts.filter(p => p.name.startsWith('遮阳膜层'));
  assert.equal(new Set(shields.map(p => p.position.y)).size, 5);
  telescope.dispose();
  const rover = createModel('rover');
  rover.explode(1);
  const wheels = rover.parts.filter(p => p.name.includes('驱动轮'));
  assert.equal(new Set(wheels.map(p => p.position.toArray().join())).size, 6);
  for (const p of wheels) assert.equal(p.position.z > 0, p.name.startsWith('右侧'));
  rover.dispose();
});
