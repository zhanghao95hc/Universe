import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSolarSystem } from '../src/solar.js';
import { createExoSystem, planetAppearance } from '../src/exo-scene.js';

test('光球、日珥、独立云层和大气动画不会推进轨道、自转或改变指定日期', t => {
  const system = createSolarSystem();
  t.after(() => system.dispose());
  const [sun, , , earth, , , saturn] = system.bodies.map(b => b.mesh);
  const arches = sun.getObjectByName('solar-prominences');
  const clouds = earth.getObjectByName('earth-clouds');
  const atmosphere = earth.getObjectByName('earth-atmosphere');
  assert.ok(arches.isPoints);
  assert.equal(arches.material.uniforms.phase, sun.material.uniforms.phase);
  assert.equal(clouds.geometry, earth.geometry);
  assert.equal(clouds.material.uniforms.cloudDrift, earth.material.uniforms.cloudDrift);
  assert.ok(atmosphere.scale.x > clouds.scale.x && clouds.scale.x > 1);
  const rings = saturn.getObjectByName('saturn-rings');
  assert.equal(rings.material.uniforms.bands, saturn.material.uniforms.bands);
  assert.equal(rings.material.uniforms.sunCenter, saturn.material.uniforms.sunCenter);
  const currentPose = () => system.bodies.map(({ mesh }) => [
    mesh.position.toArray(), mesh.quaternion.toArray(),
  ]);
  system.setDate(new Date('2026-05-01T00:00:00Z'));
  const poses = currentPose();
  system.animate(42);
  system.update({ delta: 1, playing: false });
  assert.deepEqual(currentPose(), poses);
  assert.equal(sun.material.uniforms.phase.value, 42);
  assert.ok(clouds.material.uniforms.cloudDrift.value > 0);
  system.animate(NaN);
  assert.equal(sun.material.uniforms.phase.value, 42);
  system.update({ wireframe: true });
  assert.ok([arches, clouds, atmosphere].every(o => !o.visible));
  assert.ok(rings.material.wireframe);
  system.update({ wireframe: false });
  assert.ok([arches, clouds, atmosphere].every(o => o.visible));
  assert.ok(!rings.material.wireframe);
});

test('日珥具有三维弧线，太阳系共享的噪声纹理仅释放一次', () => {
  const system = createSolarSystem();
  const sun = system.bodies[0].mesh;
  const positions = sun.getObjectByName('solar-prominences').geometry.attributes.position;
  let inside = 0, above = 0;
  for (let i = 0; i < positions.count; i++) {
    const radius = Math.hypot(positions.getX(i), positions.getY(i), positions.getZ(i));
    assert.ok(Number.isFinite(radius));
    if (radius < 1) ++inside;
    if (radius > 1.1) ++above;
  }
  assert.ok(inside > 0 && above > 0);
  const noise = sun.material.uniforms.structure.value;
  assert.ok(system.bodies.every(b => b.mesh.material.uniforms.structure.value === noise));
  let releases = 0;
  noise.addEventListener('dispose', () => ++releases);
  system.dispose();
  system.dispose();
  system.animate(900);
  assert.equal(sun.material.uniforms.phase.value, 0);
  assert.equal(releases, 1);
});

test('系外材质按可用半径、质量和平衡温度选取，保留估算说明并忽略上下限与投影质量', () => {
  const test = data => planetAppearance({ name: 'test b', ...data });
  assert.equal(test({ radius: 1.3, mass: 80 }).scale, 'small');
  assert.equal(test({ radius: 1.8 }).scale, 'medium');
  assert.equal(test({ radius: 5 }).scale, 'large');
  assert.deepEqual(test({ radius: 7, mass: 10, limits: { radius: 1 } }).basis, ['mass']);
  assert.equal(test({ mass: 55 }).scale, 'large');
  assert.ok(test({ calculated: ['radius'], radius: 2.1 }).inferred);
  assert.ok(test({ mass: 4, massType: 'M-R relationship' }).inferred);
  assert.equal(test({ temp: 1550 }).palette, 'ember');
  assert.equal(test({ temp: 1550, limits: { temp: -1 } }).palette, 'slate');
  for (const data of [
    {}, { radius: -1, temp: NaN }, { mass: 89, massType: 'Msini' },
    { radius: 8, temp: 1750, mass: 500, limits: { radius: 1, temp: 1, mass: -1 } },
  ]) {
    const result = test(data);
    assert.equal(result.scale, 'unknown');
    assert.match(result.label, /参数不足.*示意/);
    assert.deepEqual(result.basis, []);
  }
});

test('系外大气和恒星动态色彩不更改目录原始数据，未知行星使用通用材质', t => {
  const data = {
    name: 'unit', planets: [
      { name: 'b', radius: .9, temp: 1800 },
      { name: 'c', radius: 3, temp: 900 },
      { name: 'd', radius: 10, temp: 1500 },
      { name: 'e' },
    ],
  };
  const original = structuredClone(data);
  const system = createExoSystem(data);
  t.after(() => system.dispose());
  const [host, b, c, d, e] = system.bodies.map(i => i.mesh.material);
  assert.ok(host.defines.HOST_STAR && b.defines.HOT);
  assert.ok(c.defines.MIDSIZE && d.defines.GIANT && !d.defines.HOT);
  assert.ok(e.defines.GENERIC);
  const before = system.bodies.map(body => body.mesh.position.clone());
  system.animate(12);
  system.update({ delta: 1, playing: false });
  assert.ok(system.bodies.every(b => b.mesh.material.uniforms.clockPhase.value === 12));
  assert.ok(system.bodies.every((b, i) => b.mesh.position.equals(before[i])));
  assert.deepEqual(data, original);
});
