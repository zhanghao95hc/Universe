import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { Vector3, PerspectiveCamera } from 'three';
import { SUN_X } from '../src/stellar-data.js';
import { fitDistance } from '../src/navigation.js';
import { buildAtlas, createHostLayer } from '../src/exo-atlas.js';
import { loadExoplanets } from '../src/exo-data.js';
import {
  createZoomMotion,
  createRegionFocus,
  mapPoint,
  railPosition,
  railZoom,
  MAX_ZOOM,
  scaleStops,
  zoomAt,
  rescaleMap,
  GALAXY_RADIUS,
  FIELD_PC,
  approachPose,
} from '../src/galactic-zoom.js';

const atlas = buildAtlas(await loadExoplanets());
const sun = new Vector3(SUN_X, 0, 0);
const standard = fitDistance(GALAXY_RADIUS, 1);
const initial = new Vector3(0, 16, 22).setLength(standard);
const close = (a, b, tolerance = 1e-7) => assert(Math.abs(a - b) < tolerance, a + ' ≠ ' + b);

test('连续拖动刻度的倍率和五个快捷位置双向一致，首尾不越界', () => {
  close(railZoom(-1), 1);
  close(railZoom(scaleStops.length), MAX_ZOOM);
  for (const [index, pc] of scaleStops.entries()) close(railZoom(index), zoomAt(pc));
  for (let i = 0; i <= 400; i++) close(railPosition(railZoom(i / 100)), i / 100);
});

test('倾斜视角下手指选区仍精确落在屏幕指向位置', () => {
  const camera = new PerspectiveCamera(38, 1.12, 0.000005, 150);
  const target = new Vector3();
  camera.position.set(6.5, 10.6, 22).setLength(standard * 0.76);
  camera.lookAt(target);
  camera.rotateZ(-0.37);
  camera.updateMatrixWorld();
  for (const [x, y] of [
    [0.1, 0.9],
    [0.91, 0.2],
    [0.48, 0.69],
    [0.1, 0.06],
  ]) {
    const p = mapPoint(camera, target, x, y).project(camera);
    close(p.x, x * 2 - 1);
    close(p.y, 1 - y * 2);
  }
});

test('未选区的缩放保持当前中心，缩回银河全景回到银心并保留方向', () => {
  for (const pan of [new Vector3(), new Vector3(-1, 1.6, 0.08)]) {
    const target = pan.clone(),
      eye = initial.clone().add(target);
    const path = [1, 1.1, 1.3, 1.8, 2, 3, 4, 10, 160, 640, MAX_ZOOM, 250, 75, 7, 2.5, 1.01, 1];
    for (let i = 1; i < path.length; i++) {
      rescaleMap(eye, target, path[i - 1], path[i]);
      close(eye.distanceTo(target) * path[i], standard);
      if (path[i] >= 4 || path[i] > path[i - 1]) close(target.distanceTo(pan), 0);
    }
    close(eye.distanceTo(initial), 0);
    close(target.length(), 0);
  }
});
test('从任意方向指向银盘，得到的三维点回投到指尖，侧视和极近时保持有限深度', () => {
  const center = new Vector3(-3.27, 0.08, 1.2);
  for (const aspect of [0.56, 1, 1.82]) {
    const camera = new PerspectiveCamera(38, aspect, 0.000005, 150);
    for (const dir of [initial, new Vector3(1, -2, 0.5), new Vector3(-1, 0, 0), new Vector3(0, 1, 0)]) {
      for (const zoom of [1, 25, MAX_ZOOM]) {
        const d = standard / zoom;
        if (dir.y === 1 && dir.x === 0 && dir.z === 0) camera.up.set(0, 0, -1);
        else camera.up.set(0, 1, 0);
        camera.position.copy(dir).setLength(d).add(center);
        camera.lookAt(center);
        camera.updateMatrixWorld();
        for (const [x, y] of [
          [0.3, 0.52],
          [1, 0],
          [0, 1],
          [0.5, 0.5],
          [0.73, 0.36],
        ]) {
          const p = mapPoint(camera, center, x, y);
          assert(p.distanceTo(camera.position) < d * 2.3);
          if (dir === initial && Math.abs(y - 0.5) < 0.2) close(p.y, center.y);
          if (x === 0.5 && y === 0.5) close(p.distanceTo(center), 0);
          p.project(camera);
          close(p.x, 2 * x - 1);
          close(p.y, 1 - 2 * y);
        }
      }
    }
  }
});
test('指向切到缩放手势时容忍短暂丢手，锁定后保持三维选区，旧指向可过期和取消', () => {
  const selection = createRegionFocus();
  const a = new Vector3(-3, 0, 2);
  selection.aim(a, null, 100);
  a.set(10, 20, 30);
  const first = selection.commit(1, 440);
  assert.equal(first.point.x, -3);
  assert.equal(selection.preview(450), null);
  assert.equal(selection.commit(10, 7800), first);
  const star = atlas.hosts.get('exo:Kepler-747');
  selection.aim(star.position, star.id, 8100);
  const second = selection.commit(10, 8350);
  assert.equal(second.id, star.id);
  assert.equal(second.zoom, 10);
  assert(second.point.equals(star.position));
  selection.aim(sun, 'solar', 8400);
  selection.cancelPreview();
  assert.equal(selection.commit(15, 8500), second);
  selection.clear();
  selection.aim(sun, 'solar', 8600);
  assert.equal(selection.commit(12, 12500), null);
  assert.equal(selection.anchor, null);
});
test('任意星区和指定真实宿主均可持续放大，单步与分段路径一致，可中途重新指向', () => {
  for (const point of [
    new Vector3(-4.7, 0, 1.1),
    sun,
    atlas.hosts.get('exo:MOA-2011-BLG-293L').position,
  ]) {
    const anchor = { point, zoom: 1 };
    const target = new Vector3(),
      eye = initial.clone();
    let from = 1,
      previous = point.length();
    for (const to of [1.1, 1.4, 2.7, 3.8, 10, 160, 640]) {
      rescaleMap(eye, target, from, to, anchor);
      const direct = new Vector3();
      rescaleMap(initial.clone(), direct, 1, to, anchor);
      close(target.distanceTo(direct), 0);
      close(eye.distanceTo(target) * to, standard);
      const projected = point.distanceTo(target) * to;
      assert(projected <= previous + 1e-8);
      previous = projected;
      if (to >= 3.8) close(target.distanceTo(point), 0);
      from = to;
    }
    const next = point.clone().add(new Vector3(0.002, 0.001, -0.006));
    rescaleMap(eye, target, from, MAX_ZOOM, { point: next, zoom: from });
    close(target.distanceTo(next), 0);
    rescaleMap(eye, target, MAX_ZOOM, 1, anchor);
    close(target.length(), 0);
  }
});
test('临近最大倍率时更换目标，仍可在上限居中', () => {
  const from = MAX_ZOOM * 0.85;
  const eye = initial.clone().divideScalar(from);
  const target = new Vector3(),
    point = new Vector3(-0.001, 0.0002, 0.0005);
  const lock = { point, zoom: from };
  rescaleMap(eye, target, from, MAX_ZOOM * 0.94, lock);
  assert(target.length() > 0 && target.length() < point.length());
  rescaleMap(eye, target, MAX_ZOOM * 0.94, MAX_ZOOM, lock);
  close(target.distanceTo(point), 0);
  close(eye.distanceTo(target) * MAX_ZOOM, standard);
});
test('低帧率下输入连续缩放手势、快速反向和缩放边界都可平滑收敛', () => {
  for (const hz of [15, 30, 60, 144]) {
    const motion = createZoomMotion();
    motion.by(Math.exp(-0.35 * 7.5));
    let last = 1;
    for (let i = 0; i < hz * 2; i++) {
      const z = motion.step(1 / hz).zoom;
      assert(z >= last && Math.log(z / last) <= 10 / hz + 1e-3);
      last = z;
    }
    close(last, Math.exp(0.35 * 7.5));
    motion.by(0.000001);
    motion.step(0.05);
    motion.by(1e6);
    assert(motion.step(0.1).zoom < last);
    for (let i = 0; i < hz * 2; i++) motion.step(1 / hz);
    assert.equal(motion.active, false);
    close(motion.value, 1);
    for (const pc of scaleStops) {
      motion.seek(zoomAt(pc), true);
      const { zoom } = motion.step(1 / hz, true);
      close(zoom, zoomAt(pc));
      if (isFinite(pc)) close(FIELD_PC / zoom, pc);
    }
  }
});
test('刻度飞行有缓入缓出，选区逐步居中，手动反向可立即打断', () => {
  const motion = createZoomMotion();
  const target = new Vector3(),
    eye = initial.clone(),
    point = new Vector3(-4, 0, 2);
  motion.seek(MAX_ZOOM, true);
  let before = 1,
    regionOffset = point.length();
  for (let i = 0; i < 25; i++) {
    const { zoom } = motion.step(1 / 60);
    assert(zoom > before);
    rescaleMap(eye, target, before, zoom, { point, zoom: 1 });
    const x = point.distanceTo(target) * zoom;
    assert(x <= regionOffset + 1e-8);
    regionOffset = x;
    before = zoom;
  }
  motion.by(1.5);
  assert(motion.step(1 / 60).zoom < before);
});
test('宿主星点随倍率显现，命中范围与画面对应，不重建顶点或强度缓冲区', () => {
  const layer = createHostLayer(atlas);
  const geom = layer.points.geometry;
  const strength = geom.getAttribute('strength');
  const xyz = geom.getAttribute('position');
  const eye = new PerspectiveCamera(38, 1, 0.000005, 150);
  const project = (z) => {
    const center = z === 1 ? new Vector3() : sun.clone();
    eye.position.copy(initial).divideScalar(z).add(center);
    eye.lookAt(center);
    eye.updateMatrixWorld();
    layer.project(eye, 720, 720, { zoom: z, pc: FIELD_PC / z, center, sun, pixelRatio: 1 });
    assert.equal(strength, geom.getAttribute('strength'));
    assert.equal(xyz, geom.getAttribute('position'));
    return layer.ranked.filter((e) => e.visible);
  };
  assert.equal(project(1).length, 0);
  const names = new Set();
  for (const zoom of [4, 8, 16, 32, 100, 160, 320, 640, 1600, MAX_ZOOM]) {
    const shown = project(zoom);
    assert.ok(shown.length > 10);
    for (const item of shown) {
      names.add(item.name);
      const hit = layer.closest(item.x, item.y, true);
      assert(hit && Math.hypot(hit.x - item.x, hit.y - item.y) < 1e-6);
    }
    assert.equal(layer.visibleCount, shown.length);
  }
  assert(names.has('比邻星') && names.has('TRAPPIST-1') && names.has('Kepler-90'));
  assert.equal(project(1).length, 0);
  assert.equal(layer.closest(360, 360, true), null);
  layer.dispose();
});
test('飞入系统时选中的恒星逐渐居中，退回时重现起始视角', () => {
  const camera = new PerspectiveCamera(38, 1, 0.000001, 150);
  const map = { position: initial.clone().divideScalar(640).add(sun), target: sun };
  const host = atlas.hosts.get('exo:TRAPPIST-1').position;
  const target = new Vector3();
  let previous = 1;
  for (let i = 0; i <= 60; i++) {
    const pose = approachPose(map, host, i / 60, target, camera.position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const p = host.clone().project(camera);
    const offset = Math.hypot(p.x, p.y);
    assert(offset <= previous + 1e-7 && p.z < 1 && p.z > -1);
    previous = offset;
    assert(pose.size >= 0 && pose.size <= 1 && pose.opacity >= 0 && pose.opacity <= 1);
  }
  close(previous, 0);
  approachPose(map, host, 0, target, camera.position);
  close(camera.position.distanceTo(map.position), 0);
  close(target.distanceTo(map.target), 0);
});
