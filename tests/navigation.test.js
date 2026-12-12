import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createDwell, fitDistance, releasedAim, stars } from '../src/navigation.js';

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
