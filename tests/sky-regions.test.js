import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { buildAtlas } from '../src/exo-atlas.js';
import { loadExoplanets } from '../src/exo-data.js';
import { skyData, skyPose, readSkyPose, serializeSkyPose } from '../src/sky-data.js';
import {
  assignRegions,
  fitSkyEdges,
  skyDirection,
  skyEdges,
  skyRegion,
} from '../src/sky-regions.js';
import { createSkyScene } from '../src/sky-scene.js';
import bounds from '../src/sky-bounds.json' with { type: 'json' };

const raw = JSON.parse(
  readFileSync(new URL('../public/catalog/constellations.json', import.meta.url)),
);
const data = skyData(raw);
const atlas = buildAtlas(await loadExoplanets());
const items = assignRegions(data.patterns, atlas.all);

test('B1875 南界判定覆盖赤经接缝、两极和典型宿主，拒绝无效坐标', () => {
  assert.equal(bounds.rows.length, 357);
  assert.equal(bounds.edges.length, 778);
  for (const ra of [0, 180, 360, -360]) {
    assert.equal(skyRegion(ra, 90), 'UMi');
    assert.equal(skyRegion(ra, -90), 'Oct');
  }
  assert.equal(skyRegion(0, 0), 'Psc');
  assert.equal(skyRegion(0, 0), skyRegion(360, 0));
  assert.equal(skyRegion(90, 0), 'Ori');
  assert.equal(skyRegion(NaN, 0), null);
  assert.equal(skyRegion(60, 91), null);
  assert.equal(skyRegion(null, 0), null);
  for (const [name, id] of [
    ['TRAPPIST-1', 'Aqr'],
    ['Proxima Cen', 'Cen'],
    ['KOI-351', 'Dra'],
    ['HD 62509', 'Gem'],
  ]) {
    assert.equal(items.find((i) => i.system.name === name).region, id);
  }
  assert.ok(skyDirection(90, 0).distanceTo(new Vector3(0, 0, -1)) < 1e-12);
});

test('每个天球方向恰好分配一个天区，28 个方向缺距离且没有银河位置', () => {
  const all = data.patterns.flatMap((p) => p.systems);
  assert.equal(all.length, 4868);
  assert.equal(new Set(all).size, atlas.all.length);
  assert.equal(items.length, all.length);
  assert.equal(data.patterns.filter((p) => p.systems.length).length, 88);
  assert.equal(data.patterns.find((p) => p.id === 'Cyg').systems.length, 1222);
  assert.equal(data.patterns.find((p) => p.id === 'Ori').systems.length, 27);
  assert.equal(items.filter((i) => i.system.dist == null && i.system.position === null).length, 28);
  assert.ok(items.every(({ direction }) => Math.abs(direction.length() - 1) < 1e-12));
});

test('天区边界按球面采样，包括跨越零时圈和不相连的巨蛇座', () => {
  const segments = skyEdges();
  assert.equal(segments.size, 88);
  for (const p of data.patterns) {
    const values = segments.get(p.id);
    assert.ok(values.length >= 6 && values.length % 6 === 0, p.id);
    const pose = fitSkyEdges(skyPose(p, false, 1.4), values, 1.4);
    const inv = pose.q.clone().invert();
    const half = Math.tan((pose.fov * Math.PI) / 360);
    for (let i = 0; i < values.length; i += 6) {
      const a = new Vector3().fromArray(values, i);
      const b = new Vector3().fromArray(values, i + 3);
      assert.ok(Math.abs(a.length() - 1) < 1e-10 && Math.abs(b.length() - 1) < 1e-10);
      assert.ok(a.angleTo(b) < (0.501 * Math.PI) / 180);
      a.applyQuaternion(inv);
      assert.ok(Math.max(Math.abs(a.x) / 1.4, Math.abs(a.y)) < -a.z * half, p.id);
    }
  }
});

test('地球视角和纵深相机可序列化恢复，拒绝损坏的姿态', () => {
  for (const p of data.patterns) {
    for (const depth of [false, true]) {
      const original = skyPose(p, depth, 1.65);
      const saved = JSON.parse(JSON.stringify({ ...serializeSkyPose(original), depth }));
      const restored = readSkyPose(saved);
      assert.ok(restored, p.id);
      assert.ok(original.q.angleTo(restored.q) < 1e-6);
      assert.equal(original.target.distanceTo(restored.target), 0);
      assert.equal(original.distance, restored.distance);
      assert.equal(original.fov, restored.fov);
      assert.equal(readSkyPose({ ...saved, q: [0, 0, 0, 0] }), null);
      assert.equal(readSkyPose({ ...saved, fov: -1 }), null);
      assert.equal(readSkyPose({ ...saved, depth: !depth }), null);
    }
  }
});

test('天球方向点共用单个缓冲区，纵深视图关闭角度标记', () => {
  const model = createSkyScene(data, {});
  const camera = new PerspectiveCamera();
  model.setDirections(items);
  for (const depth of [false, true]) {
    model.select(data.patterns[0], depth);
    model.render(
      {
        getPixelRatio: () => 1,
        render(scene) {
          const points = scene.children.find((m) => m.isPoints);
          const outline = scene.children.find((m) => m.isLineSegments);
          assert.equal(points.visible, !depth);
          assert.equal(outline.visible, !depth);
          const flags = points.geometry.getAttribute('flags');
          assert.equal(flags.count, 4868);
          assert.equal(flags.array.filter((v) => v >= 2).length, 27);
          assert.equal(flags.array.filter((v) => v % 2).length, 28);
        },
      },
      camera,
      true,
      { systems: true, bounds: true, opacity: depth ? 0 : 1 },
    );
  }
  model.dispose();
});
