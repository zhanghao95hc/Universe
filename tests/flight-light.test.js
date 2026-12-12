import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createStreaks } from '../src/flight-light.js';

test('飞行粒子跟随选定目标，起止帧不遮挡星图，离场时可以释放', () => {
  const effect = createStreaks();
  const p = new Vector3(.22,-.31,.5);
  const { geometry, material } = effect.points;
  assert.equal(geometry.getAttribute('position').count,geometry.getAttribute('endPoint').count);
  for (const t of [0,.25,.5,.75,1]) {
    effect.update(t,p,1.4);
    assert.equal(effect.points.visible,t>0 && t<1);
    assert.equal(material.uniforms.origin.value.x,.22);
    assert.equal(material.uniforms.origin.value.y,-.31);
    if (t===.5) assert.equal(material.uniforms.intensity.value,1);
  }
  let released = 0;
  for (const resource of [material, geometry]) resource.addEventListener('dispose',()=>++released);
  effect.dispose();
  assert.equal(released,2);
});
