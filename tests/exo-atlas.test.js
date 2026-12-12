import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { loadExoplanets } from '../src/exo-data.js';
import {
  buildAtlas,
  createHostLayer,
  exactPlanet,
  exoId,
  parsecsToScene,
  positionFor,
  metric,
  shortName,
} from '../src/exo-atlas.js';
import { createExoSystem } from '../src/exo-scene.js';
import { SUN_X } from '../src/stellar-data.js';
import { FIELD_PC, GALAXY_RADIUS, MAX_ZOOM } from '../src/galactic-zoom.js';
import { fitDistance } from '../src/navigation.js';

const atlas = buildAtlas(await loadExoplanets());
test('所有系外系统可以按唯一标识进入，已知距离在原有银河坐标系中保持一致', () => {
  const sun = new Vector3(SUN_X, 0, 0);
  for (const host of atlas.all) {
    assert.equal(atlas.hosts.get(exoId(host.name)), host);
    if (host.dist === null) assert.equal(host.position, null);
    else assert.ok(Math.abs(host.position.distanceTo(sun) - parsecsToScene(host.dist)) < 1e-8);
  }
  assert.equal(positionFor({ ra: null, dec: 0, dist: 1 }), null);
  assert.equal(atlas.placed.length + atlas.search('', 'unknown').length, atlas.systems.length);
});
test('恒星中文名、HYG 名、行星全名和编号映射到同一档案，筛选不包含缺失的系统', () => {
  for (const name of ['比邻星', 'Proxima Centauri', 'HIP 70890', 'Proxima Cen b'])
    assert.equal(atlas.search(name)[0].name, 'Proxima Cen');
  assert.equal(atlas.search('TRAPPIST1 e')[0].name, 'TRAPPIST-1');
  assert.equal(atlas.search('开普勒90')[0].name, 'KOI-351');
  assert.equal(atlas.search('HD 62509')[0], atlas.aliasesByStar.get('Pollux'));
  assert.equal(atlas.search('HIP 70890', 'unknown').length, 0);
  assert.ok(atlas.search('', 'multi').every((h) => h.planets.length > 1));
  assert.ok(atlas.search('', 'imaged').every((h) => h.planets.some((p) => p.method === 'Imaging')));
  assert.equal(atlas.search('不存在的系统').length, 0);
  assert.equal(metric({ radius: null }, 'radius', 'R'), '');
  assert.equal(metric({ e: 0 }, 'e', '度'), '0 度');
  assert.equal(metric({ mass: 5, limits: { mass: 1 } }, 'mass', '地球'), '≤5 地球');
});
test('每颗归档行星都可以用全名直达，宿主本身不应自动聚焦第一颗行星', () => {
  let count = 0;
  for (const host of atlas.all) {
    assert.equal(exactPlanet(host, host.name), null);
    assert.equal(exactPlanet(host, shortName(host)), null);
    for (const planet of host.planets) {
      assert.equal(exactPlanet(host, planet.name), planet, planet.name);
      count++;
    }
  }
  assert.equal(count, atlas.count);
});
test('精确搜索兼容中文、HIP、HD、别名和宿主编号，保留三维模型引用的原始行星名', () => {
  for (const [query, name] of [
    [' TRAPPIST1 e ', 'TRAPPIST-1 e'],
    ['比邻星b', 'Proxima Cen b'],
    ['Proxima Centauri d', 'Proxima Cen d'],
    ['HIP 70890 b', 'Proxima Cen b'],
    ['HD 62509 b', 'HD 62509 b'],
    ['开普勒90 b', 'KOI-351 b'],
    ['KOI-351 i', 'Kepler-90 i'],
    ['天仓五 F', 'tau Cet f'],
  ]) {
    const [host] = atlas.search(query);
    const planet = exactPlanet(host, query);
    assert.equal(planet?.name, name, query);
    const system = createExoSystem(host);
    assert.equal(system.bodies.find((b) => b.planet === planet)?.id, name);
    system.dispose();
  }
  const trappist = atlas.search('TRAPPIST')[0];
  for (const query of ['', 'TRAPPIST', 'TRAPPIST-1', 'TRAPPIST-1 z']) {
    assert.equal(exactPlanet(trappist, query), null);
  }
  assert.equal(atlas.search('TRAPPIST-1 e', 'unknown').length, 0);
});
test('双星系统的宿主 B 与行星 b 大小写精确匹配时分别优先，同时保留另一候选', () => {
  for (const designation of ['55 Cnc', 'TOI-2267']) {
    const b = designation + ' b';
    const B = designation + ' B';
    const [planetHost, alternate] = atlas.search(b);
    assert.equal(exactPlanet(planetHost, b)?.name, b);
    assert.equal(alternate.name, B);
    assert.equal(atlas.search(B)[0], alternate);
    assert.equal(exactPlanet(alternate, B), null);
  }
});
test('中文星座名录只关联唯一的 HIP 宿主，重号不得猜测', () => {
  const [host] = atlas.search('天仓五');
  assert.equal(host.name, 'tau Cet');
  assert.equal(shortName(host), '天仓五');
  const shared = buildAtlas({
    systems: [
      { name: 'Star A', hip: 'HIP 8102', planets: [] },
      { name: 'Star B', hip: 'HIP 8102', planets: [] },
    ],
  });
  assert.equal(shared.search('天仓五').length, 0);
  assert.equal(shared.search('HIP 8102').length, 2);
});
test('距离筛选、星点绘制和无标签指尖选择使用同一份投影', () => {
  const layer = createHostLayer(atlas);
  for (const range of [10, 25, 100, 1000, Infinity]) {
    const n = layer.setRange(range, 1);
    assert.equal(n, atlas.placed.filter((s) => s.dist <= range).length);
    assert.equal(layer.points.geometry.drawRange.count, n);
  }
  layer.setRange(25, 1);
  const eye = new PerspectiveCamera(38, 1, 0.000005, 150);
  const sun = new Vector3(SUN_X, 0, 0);
  eye.position
    .set(0, 16, 22)
    .setLength(3.25 * layer.radius)
    .add(sun);
  eye.lookAt(sun);
  eye.updateMatrixWorld();
  layer.project(eye, 720, 720);
  const visible = new Set(layer.labels.map((s) => s.id));
  const unlabeled = atlas.placed.find((h) => h.dist <= 25 && !visible.has(h.id));
  const p = unlabeled.position.clone().project(eye);
  assert.equal(layer.closest(360 * (p.x + 1), 360 * (1 - p.y), true)?.id, unlabeled.id);
  assert.equal(layer.closest(-200, 0, true), null);
  layer.dispose();
});

const sun = new Vector3(SUN_X, 0, 0);
function survey() {
  const layer = createHostLayer(atlas);
  const eye = new PerspectiveCamera(38, 1, 0.000005, 150);
  const distance = fitDistance(GALAXY_RADIUS, 1);
  function project(center, zoom, anchorId) {
    eye.position.set(0, 16, 22).setLength(distance / zoom).add(center);
    eye.lookAt(center);
    eye.updateMatrixWorld();
    layer.project(eye, 720, 720, { zoom, pc: FIELD_PC / zoom, center, sun, anchorId, pixelRatio: 1 });
  }
  return { layer, eye, project };
}

test('逐一对准整份星表的真实三维坐标，最大倍率下都能命中对应宿主', () => {
  const { layer, project } = survey();
  const geometry = layer.points.geometry;
  const strength = geometry.getAttribute('strength');
  for (const [i, host] of atlas.placed.entries()) {
    project(host.position, MAX_ZOOM);
    const { start, count } = geometry.drawRange;
    assert(start <= i && i < start + count, host.name);
    assert.equal(strength.getX(i), 1, host.name);
    assert.equal(layer.ranked[0].id, host.id, host.name);
    assert.equal(layer.closest(360, 360, true)?.id, host.id, host.name);
  }
  // Only a thin shell of the distance-sorted buffer is needed at the far end.
  assert(geometry.drawRange.start > atlas.placed.length * 0.9);
  layer.dispose();
});

test('缩放手势锁定的偏轴宿主随放大逐渐点亮，离开选区或切回星表时释放优先级', () => {
  const { layer, project } = survey();
  const order = layer.ranked.map((m) => m.id);
  const direction = new Vector3(1, 0, 0);
  for (const name of ['MOA-2011-BLG-293L', 'Kepler-747', 'KOI-351', 'Proxima Cen']) {
    const host = atlas.hosts.get(exoId(name));
    const focus = layer.ranked.find((m) => m.host === host);
    let previous = 0;
    for (const zoom of [1, 1.5, 2, 3, 4, 8, 16, 64, 640, MAX_ZOOM]) {
      const center = host.position.clone().addScaledVector(direction, (GALAXY_RADIUS * 0.24) / zoom);
      project(center, zoom, host.id);
      assert(focus.brightness >= previous);
      previous = focus.brightness;
      if (zoom < 2) continue;
      assert.equal(layer.ranked[0], focus);
      assert.equal(layer.closest(focus.x, focus.y, true), focus);
    }
    project(new Vector3(-6, 0, 0), MAX_ZOOM);
    assert.equal(focus.brightness, 0);
    assert.equal(layer.visibleCount, 0);
    assert.equal(layer.closest(focus.x, focus.y, true, focus), null);
    assert.deepEqual(layer.ranked.map((m) => m.id), order);
  }
  const far = atlas.hosts.get(exoId('Kepler-747'));
  project(far.position, MAX_ZOOM, far.id);
  layer.setRange(25, 1, true);
  assert.equal(layer.points.geometry.drawRange.start, 0);
  assert.equal(layer.closest(360, 360, true), null);
  assert.deepEqual(layer.ranked.map((m) => m.id), order);
  layer.dispose();
});

test('双星投影相隔不足一像素时，新选中的宿主优先于上一次的指尖吸附', () => {
  const { layer, project } = survey();
  let prior = null;
  for (const name of ['TOI-2267 A', 'TOI-2267 B', 'TOI-2267 A']) {
    const host = atlas.hosts.get(exoId(name));
    project(host.position, MAX_ZOOM, host.id);
    prior = layer.closest(360, 360, true, prior);
    assert.equal(prior.id, host.id);
  }
  layer.dispose();
});

test('密集天区按实际亮度筛选，移出视锥、隐藏和渐隐时不保留命中', () => {
  const { layer, eye, project } = survey();
  const strengths = layer.points.geometry.getAttribute('strength');
  project(sun, 4);
  const byId = new Map(layer.ranked.map((m) => [m.id, m]));
  const dim = [];
  for (const [i, host] of atlas.placed.entries()) {
    const marker = byId.get(host.id);
    assert.equal(marker.brightness, strengths.getX(i));
    assert.equal(marker.visible, marker.brightness > 0.14);
    if (marker.brightness > 0 && !marker.visible) dim.push(marker);
  }
  assert(dim.length > layer.visibleCount);
  for (const item of dim.slice(0, 50))
    assert.notEqual(layer.closest(item.x, item.y, true, item), item);
  const star = atlas.hosts.get(exoId('Kepler-747'));
  project(star.position, MAX_ZOOM, star.id);
  const selected = layer.closest(360, 360, true);
  assert.equal(selected.host, star);
  for (const opacity of [0.1, 0]) {
    layer.setOpacity(opacity);
    assert.equal(layer.visibleCount, 0);
    assert.equal(layer.closest(360, 360, true, selected), null);
  }
  layer.setOpacity(1);
  assert.equal(layer.closest(360, 360, true), selected);
  layer.points.visible = false;
  assert.equal(layer.closest(360, 360, true), null);
  layer.points.visible = true;
  eye.rotateY(Math.PI);
  eye.updateMatrixWorld();
  layer.project(eye, 720, 720, {
    zoom: MAX_ZOOM,
    pc: FIELD_PC / MAX_ZOOM,
    pixelRatio: 1,
    center: star.position,
    sun,
    anchorId: star.id,
  });
  assert.equal(selected.brightness, 0);
  assert.equal(layer.closest(360, 360, true, selected), null);
  layer.dispose();
});
