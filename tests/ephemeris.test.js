import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createSolarSystem } from '../src/solar.js';
import { julianCenturies } from '../src/ephemeris.js';

// NASA/JPL Horizons API, DE441, retrieved 2026-12-12. Sun-centred geometric
// vectors for system barycentres 1–8 in J2000 ecliptic coordinates, in AU.
// https://ssd.jpl.nasa.gov/api/horizons.api
// COMMAND=1..8, EPHEM_TYPE=VECTORS, CENTER=500@10, REF_PLANE=ECLIPTIC,
// REF_SYSTEM=ICRF, VEC_CORR=NONE, VEC_TABLE=1, OUT_UNITS=AU-D,
// TLIST='2451545.0' '2461041.500800741'. No live requests during testing.
const references = {
  '2000-01-01T11:58:55.816Z': [
    [-0.130093605375, -0.447287618135, -0.024598306958],
    [-0.718302296345, -0.0326543082, 0.041014182027],
    [-0.177158784184, 0.967219352461, -0.000001139276],
    [1.390715921746, -0.013416318152, -0.034467662776],
    [4.001177161126, 2.938576106966, -0.101785276634],
    [6.406408859533, 6.569989616913, -0.369076426245],
    [14.431856614382, -13.734321468771, -0.238141687799],
    [16.812046968053, -24.991762889285, 0.12722287992],
  ],
  '2026-01-01T00:00:00.000Z': [
    [-0.215185904441, -0.409217014105, -0.013705450121],
    [0.088893215215, -0.721760460068, -0.015044951377],
    [-0.174283540559, 0.967783180998, -0.00005686586],
    [0.340590982842, -1.386998380374, -0.037417427841],
    [-1.694008820035, 4.928881031844, 0.01742637643],
    [9.50734299441, 0.257742913663, -0.382935591357],
    [9.880315231535, 16.800016859461, -0.065719758176],
    [29.87211997539, 0.518941991266, -0.699067225781],
  ],
};

for (const [utc, positions] of Object.entries(references)) {
  test(utc + ' 八颗行星的渲染方向与还原距离符合 Horizons 参考向量', (t) => {
    const solar = createSolarSystem();
    t.after(() => solar.dispose());
    solar.setDate(new Date(utc));
    // Conservative test thresholds for these two dates only, not precision guarantees.
    // Neptune differs by 45 and 35 arcsec from DE441 here. The nominal errors
    // on JPL's low-accuracy approximation page are not worst-case bounds.
    const angleLimits = [20, 25, 15, 40, 450, 700, 100, 60];
    const distanceLimits = [4e-5, 6e-5, 9e-5, 0.0004, 0.01, 0.022, 0.015, 0.004];
    for (const [i, xyz] of positions.entries()) {
      const body = solar.bodies[i + 1];
      const { x, y, z } = body.mesh.position;
      const actual = new Vector3(x, -z, y).multiplyScalar(body.au / body.orbit);
      const expected = new Vector3(...xyz);
      const angle = ((actual.angleTo(expected) * 180) / Math.PI) * 3600;
      const diff = Math.abs(actual.length() - expected.length());
      t.diagnostic(body.id + ' ' + angle.toFixed(2) + ' arcsec / ' + diff.toPrecision(3) + ' AU');
      assert.ok(angle < angleLimits[i], body.id + ' angle');
      assert.ok(diff < distanceLimits[i], body.id + ' distance');
    }
  });
}

test('时间使用 UTC，闰秒后的时标偏移改变，超出有效年份会拒绝定位', () => {
  const at = (iso) => julianCenturies(new Date(iso));
  assert.equal(at('2026-01-01T00:00:00Z'), at('2026-01-01T08:00:00+08:00'));
  const leap = at('2017-01-01T00:00:00Z') - at('2016-12-31T23:59:59Z');
  assert.ok(Math.abs(leap * 36525 * 86400 - 2) < 0.001);
  assert.ok(Number.isFinite(at('1800-01-01T00:00:00Z')));
  assert.ok(Number.isFinite(at('2050-12-31T23:59:59Z')));
  for (const invalid of ['1799-12-31T23:59:59Z', '2051-01-01T00:00:00Z', 'invalid']) {
    assert.throws(() => at(invalid), RangeError);
  }
});

test('重新定位清除模拟偏移并保留轨道显示设置，传入 null 恢复开场', (t) => {
  const solar = createSolarSystem();
  t.after(() => solar.dispose());
  const positions = () => solar.bodies.map((body) => body.mesh.position.toArray());
  const original = positions();
  const date = new Date('2026-08-09T10:11:12Z');
  solar.update({ orbitsVisible: false });
  solar.setDate(date);
  const fixed = positions();
  assert.notDeepEqual(original, fixed);
  assert.ok(solar.bodies.slice(1).every((body) => !body.path.line.visible));
  assert.throws(() => solar.setDate(new Date(NaN)), RangeError);
  assert.deepEqual(positions(), fixed);
  solar.update({ delta: 1, playing: true });
  assert.notDeepEqual(positions(), fixed);
  solar.setDate(date);
  assert.deepEqual(positions(), fixed);
  solar.setDate(null);
  assert.deepEqual(positions(), original);
});
