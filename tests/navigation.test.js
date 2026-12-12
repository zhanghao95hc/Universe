import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createDwell,
  createPointDwell,
  fitDistance,
  releasedAim,
  stars,
} from '../src/navigation.js';

const finger = { x: 0.5, y: 0.5, width: 1000, height: 600 };

test('掉帧和短暂脱靶只暂停食指进度，恢复时不计缺帧时间', () => {
  const aim = createPointDwell(1500);
  for (let t = 0; t <= 1450; t += 50) aim.tick('sun', t, finger);
  assert.equal(aim.pause(1483), true);
  assert.equal(aim.pause(1520), true);
  assert.equal(aim.tick('sun', 1640, finger).progress, 1450 / 1500);
  const pause = aim.tick(null, 1680, { ...finger, x: 0.51 });
  assert.equal(pause.paused, true);
  assert.equal(pause.fire, false);
  assert.equal(aim.tick('sun', 1750, finger).fire, false);
  assert.equal(aim.tick('sun', 1800, finger).fire, true);
});

test('长时间掉帧、移开、切换目标或手势都必须重新计时', () => {
  for (const change of ['timeout', 'move', 'new', 'pose', 'leave']) {
    const aim = createPointDwell(800);
    for (let t = 0; t <= 700; t += 100) aim.tick('sun', t, finger);
    aim.pause(740);
    if (change === 'pose') aim.clear();
    if (change === 'leave') aim.tick(null, 760, { ...finger, y: 0.7 });
    const result = aim.tick(
      change === 'new' ? 'moon' : 'sun',
      change === 'timeout' ? 901 : 860,
      change === 'move' ? { ...finger, x: 0.55 } : finger,
    );
    assert.equal(result.progress, 0, change);
  }
});

test('拆解后单帧丢手、换景或原地短暂脱靶不会重新触发组装', () => {
  const aim = createPointDwell(800);
  for (let t = 0; t < 800; t += 100) aim.tick('separate', t, finger);
  assert.equal(aim.tick('separate', 800, finger).fire, true);
  aim.cancel();
  aim.pause(850);
  assert.equal(aim.tick(null, 950, finger).blocked, true);
  for (let t = 1000; t <= 2000; t += 100) {
    assert.equal(aim.tick('separate', t, finger).blocked, true);
  }
  aim.tick(null, 2100, { ...finger, x: 0.62 });
  for (let t = 2200; t < 3000; t += 100) aim.tick('separate', t, finger);
  assert.equal(aim.tick('separate', 3000, finger).fire, true);
});

test('星点密集时移动食指可重新计时，原地换景和抖动不会连选', () => {
  const last = { key: 'exo:a', x: 0.5, y: 0.5 };
  assert.equal(releasedAim(last, 'exo:b', 0.5, 0.5, 800, 600), false);
  assert.equal(releasedAim(last, 'exo:b', 0.51, 0.51, 800, 600), false);
  assert.equal(releasedAim(last, 'exo:b', 0.56, 0.5, 800, 600), true);
  assert.equal(releasedAim(last, 'exo:a', 0.56, 0.5, 800, 600), false);
  assert.equal(releasedAim(last, null, 0.5, 0.5, 800, 600), true);
  const back = { key: 'back', x: 0.1, y: 0.07, control: true };
  assert.equal(releasedAim(back, null, 0.11, 0.08, 800, 600), false);
  assert.equal(releasedAim(back, null, 0.2, 0.07, 800, 600), true);
});

test('选择需要连续停留，切换对象、跟踪中断和帧间超时均须重新计时', () => {
  const lock = createDwell();
  for (let t = 0; t < 1400; t += 100) assert.equal(lock.tick('sun', t).fire, false);
  assert.equal(lock.tick('mars', 1400).progress, 0);
  assert.equal(lock.tick('mars', 1800).progress, 0);
  assert.equal(lock.tick('mars', 1900).progress > 0, true);
  lock.tick(null, 1950);
  assert.equal(lock.tick('mars', 2000).progress, 0);
  for (let t = 2100; t < 3500; t += 100) assert.equal(lock.tick('mars', t).fire, false);
  assert.equal(lock.tick('mars', 3500).fire, true);
  assert.equal(lock.tick('mars', 3600).fire, false);
  assert.equal(lock.tick('venus', 3700).fire, false);
  lock.tick(null, 3800);
  assert.equal(lock.tick('venus', 3900).progress, 0);
});
test('竖屏取景覆盖太阳系最外围，横屏不放大裁掉上下边缘', () => {
  for (const ratio of [0.51, 0.82, 1, 1.5, 2.7]) {
    const d = fitDistance(6.95, ratio);
    const span = Math.tan((19 * Math.PI) / 180) * d;
    assert.ok(Math.min(span * ratio, span) > 6.95);
  }
});
test('恒星列表与标记一一对应，光年按秒差距换算', () => {
  assert.equal(new Set(stars.map((s) => s.name)).size, 30);
  assert.equal(stars.find((s) => s.id === 'Sirius').ly, '8.6');
  assert.equal(stars.find((s) => s.id === 'Proxima Centauri').name, '比邻星');
});
