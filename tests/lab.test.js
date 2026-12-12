import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createLabCatalog,
  measure,
  orbitShape,
  orbitPoint,
  radiusRatios,
  systemScale,
} from '../src/lab-data.js';
import { loadExoplanets } from '../src/exo-data.js';
import { buildAtlas } from '../src/exo-atlas.js';

const data = await loadExoplanets();
const catalog = createLabCatalog(buildAtlas(data));
const close = (a, b, epsilon = 1e-8) => assert.ok(Math.abs(a - b) < epsilon, a + ' vs ' + b);

test('对比数据使用物理量，太阳系八颗行星和全部系外行星各保留一条', () => {
  const { all } = catalog;
  assert.equal(all.size, data.count + 8);
  assert.equal(all.has('sun'), false);
  assert.equal(all.get('earth').radius, 1);
  assert.equal(all.get('earth').mass, 1);
  close(all.get('jupiter').radius, 69911 / 6371);
  close(all.get('earth').period, 1.0000174 * 365.25);
  close(all.get('mercury').e, 0.20563593);
  assert.deepEqual(createLabCatalog().search('火星')[0].address, {
    mode: 'solar',
    system: null,
    focus: 'mars',
  });
});

test('精确搜索中文、HIP 和档案别名可直接定位正确的行星特写', () => {
  const { search } = catalog;
  const proxima = { mode: 'solar', system: 'exo:Proxima Cen', focus: 'Proxima Cen b' };
  assert.deepEqual(search('比邻星 b')[0].address, proxima);
  assert.deepEqual(search('HIP 70890 b')[0].address, proxima);
  assert.equal(search('开普勒90 b')[0].address.focus, 'KOI-351 b');
  assert.equal(search('55 Cnc B b')[0].address.system, 'exo:55 Cnc B');
  assert.equal(search('TRAPPIST-1').length, 7);
  assert.equal(search('不存在的星星').length, 0);
});

test('不同尺度均保持线性比例，缺值、限值与零值不会被绘制成有大小的行星', () => {
  assert.deepEqual(
    radiusRatios([
      { radius: 55 },
      { radius: 0.55 },
      { radius: 0 },
      {},
      { radius: 21, limits: { radius: 1 } },
    ]),
    [1, 0.01, null, null, null],
  );
  assert.deepEqual(radiusRatios([{}, {}]), [null, null]);
  const map = systemScale(catalog.systems.get(null));
  assert.equal(map.rows.length, 8);
  assert.equal(map.rows.at(-1).body.name, '海王星');
  close(map.rows[0].fraction, 0.38709927 / 30.06992276);
  const narrow = systemScale([
    { au: null },
    { au: 8, limits: { au: -1 } },
    { au: 0.2 },
    { au: 0.002 },
  ]);
  assert.deepEqual(
    narrow.rows.map((row) => row.fraction),
    [0.01, 1, null, null],
  );
});

test('偏心率为零的轨道可绘制，缺值和限值均不补成圆轨道，保留来源说明', () => {
  assert.equal(orbitShape({ au: 1, e: 0 }).b, 1);
  assert.equal(orbitShape({ au: 1, e: null }), null);
  assert.equal(orbitShape({ au: 1, e: 0.2, limits: { e: 1 } }), null);
  assert.equal(orbitShape({ au: 1, e: 1 }), null);
  assert.equal(orbitShape({ au: 1, e: 0.2, calculated: ['au'] }).estimated, true);
  assert.equal(measure({ au: null }, 'au'), '未知');
  assert.equal(measure({ e: 0 }, 'e'), '0');
  assert.equal(measure({ mass: 2, limits: { mass: 1 } }, 'mass'), '< 2');
  assert.match(measure(catalog.all.get('Kepler-452 b'), 'mass'), /估算/);
  assert.match(measure(catalog.all.get('Proxima Cen b'), 'mass'), /最小值/);
});

test('高偏心率轨道不裁切，近星点与远星点达到解析距离，公转时间在轨道上非均匀分布', () => {
  const orbit = orbitShape(catalog.all.get('HD 80606 b'));
  assert.ok(orbit.e > 0.9);
  close(orbit.near, 0.4603 * (1 - 0.93183));
  close(orbitPoint(orbit, 0).distance, orbit.near);
  close(orbitPoint(orbit, 0.5).distance, orbit.far);
  close(orbitPoint(orbit, 1).distance, orbit.near);
  assert.ok(orbitPoint(orbit, 0.25).distance > orbit.a);
  for (const fraction of [0.1, 0.3, 0.7, 0.9]) {
    const { x, y } = orbitPoint(orbit, fraction);
    close((x / orbit.a + orbit.e) ** 2 + (y / orbit.b) ** 2, 1);
  }
});
