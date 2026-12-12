import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { illustrations } from '../src/sky-figures.js';
import { artFrame, createSkyArt } from '../src/sky-art.js';
import { skyData, skyPose, placeSkyCamera } from '../src/sky-data.js';

const raw = JSON.parse(
  readFileSync(new URL('../public/catalog/constellations.json', import.meta.url)),
);
const { patterns } = skyData(raw);
test('88 星座均有可编辑矢量图层，分层变换可逆且构图各异', () => {
  assert.deepEqual(Object.keys(illustrations).sort(), patterns.map((p) => p.id).sort());
  assert.equal(new Set(Object.values(illustrations).map((art) => JSON.stringify(art))).size, 88);
  for (const layers of Object.values(illustrations)) {
    for (const { body, transform } of layers) {
      assert.match(body, /^M[\d .A-Za-z,-]+$/);
      if (transform) {
        assert.ok(transform.every(Number.isFinite));
        assert.notEqual(transform[0] * transform[3] - transform[1] * transform[2], 0);
      }
    }
  }
});

test('所有真实成员星投至图稿参考范围，缩放旋转后仍对应同一条视线', () => {
  const camera = new PerspectiveCamera(42, 1.45, 0.001, 9000);
  for (const p of patterns) {
    const { offset, q, span } = artFrame(p);
    const inverse = q.clone().invert();
    assert.ok(span > 0 && Number.isFinite(span));
    for (const { direction } of p.members) {
      const local = direction.clone().applyQuaternion(inverse);
      const mark = local
        .divideScalar(-local.z)
        .applyQuaternion(q)
        .sub(offset)
        .applyQuaternion(inverse);
      assert.ok(Math.abs(mark.x) / span < 0.401 && Math.abs(mark.y) / span < 0.401, p.id);
      const point = new Vector3(mark.x, mark.y, 0).applyQuaternion(q).add(offset);
      assert.ok(point.normalize().distanceTo(direction) < 1e-10, p.id);
      const pose = skyPose(p, false, camera.aspect);
      pose.fov *= 0.8;
      placeSkyCamera(camera, pose);
      camera.rotateY(0.04);
      camera.updateMatrixWorld();
      assert.ok(direction.clone().project(camera).distanceTo(point.project(camera)) < 1e-8, p.id);
    }
  }
});

test('纵深或关闭星绘时不初始化画布，销毁时释放 WebGL 资源', () => {
  const art = createSkyArt();
  let count = 0;
  for (const obj of [art.mesh.material, art.mesh.geometry]) {
    obj.addEventListener('dispose', () => count++);
  }
  art.draw(patterns[0], new PerspectiveCamera(), 0);
  assert.equal(art.mesh.visible, false);
  assert.equal(art.mesh.material.uniforms.image.value, null);
  art.dispose();
  assert.equal(count, 2);
});
