import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import * as T from 'three';
import { createModel } from '../src/models.js';
import { describePart } from '../src/parts.js';

for (const id of ['reactor', 'satellite', 'atom']) {
  test(id + ' can be picked, highlighted, disassembled, restored and disposed', () => {
    const model = createModel(id);
    const { group, parts } = model;
    const camera = new T.PerspectiveCamera(38, 1, 0.1, 60);
    camera.position.set(4, 3, 9);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    group.updateMatrixWorld();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(0, 0), camera);
    const hit = ray.intersectObjects(parts, false)[0]?.object;
    assert.match(hit.name, /\p{Script=Han}/u);
    const baseColors = parts.map((part) => part.material.emissive.getHex());
    model.select(hit);
    assert.notEqual(hit.material.emissive.getHex(), baseColors[parts.indexOf(hit)]);
    model.wireframe(true);
    model.select(null);
    assert.ok(parts.every((part) => part.material.wireframe));
    assert.deepEqual(
      parts.map((part) => part.material.emissive.getHex()),
      baseColors,
    );
    const assembled = new T.Box3().setFromObject(group);
    model.explode(1);
    const separated = new T.Box3().setFromObject(group);
    assert.ok(separated.getSize(new T.Vector3()).length() > assembled.getSize(new T.Vector3()).length());
    model.explode(0.2);
    model.explode(0);
    assert.ok(assembled.equals(new T.Box3().setFromObject(group)));
    const scene = new T.Scene();
    scene.add(group);
    const materials = new Set(parts.map((p) => p.material));
    for (const m of materials) m.addEventListener('dispose', () => materials.delete(m));
    model.dispose();
    assert.equal(scene.children.length, 0);
    assert.equal(materials.size, 0);
    assert.equal(parts.length, 0);
  });
}

test('every electron stays on its own three-dimensional path at any disassembly level', () => {
  const model = createModel('atom');
  for (const level of [0, 0.25, 1]) {
    model.explode(level);
    for (let i = 1; i <= 3; i++) {
      const guide = model.group.getObjectByName('轨道示意 ' + i);
      const electron = model.group.getObjectByName('电子 ' + i);
      const center = new T.Box3().setFromObject(electron).getCenter(new T.Vector3());
      const vertices = guide.geometry.getAttribute('position');
      let gap = Infinity;
      for (let j = 0; j < vertices.count; j++) {
        const p = guide.localToWorld(new T.Vector3().fromBufferAttribute(vertices, j));
        gap = Math.min(gap, p.distanceTo(center));
      }
      assert.ok(gap < 0.1);
    }
  }
  model.dispose();
});

test('所有可选部件都有中文说明', () => {
  const labels = new Set();
  for (const id of ['reactor', 'satellite', 'atom']) {
    const model = createModel(id);
    for (const { name } of model.parts) {
      labels.add(name);
      assert.ok(describePart(name)?.length > 10, name);
    }
    model.dispose();
  }
  assert.equal(labels.size, 34);
});
