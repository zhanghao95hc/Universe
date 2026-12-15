import test from 'node:test';
import assert from 'node:assert/strict';
import {dipole, makeOptics} from '../src/theater-optics.js';
import {photosphere} from '../src/photosphere.js';

test('dipole crosses the equator at L and both footpoints meet the surface',()=>{
  for(const L of [.38,.61,.87,1.16]){
    const a=Math.asin(Math.sqrt(.136/L));
    for(const theta of [a,Math.PI-a])
      assert.ok(Math.abs(Math.hypot(...dipole(L,theta,1))-.136)<1e-9);
    assert.equal(dipole(L,Math.PI/2,0)[0],L);
  }
});
test('only the pulsar draws field lines and orbit camera keeps its aspect',()=>{
  const model=makeOptics();
  for(const mode of [0,1,2]){
    model.render({render(scene,camera){
      assert.equal(scene.children[1].visible,mode===1);
      assert.equal(camera.right,1.125);
    }},{mode,time:1,yaw:.4,tilt:.1,zoom:2,aspect:2.25});
  }
  model.dispose();
});
test('stellar surface releases its 3D texture',()=>{
  const material=photosphere();
  let count=0;
  material.uniforms.granules.value.addEventListener('dispose',()=>count++);
  material.dispose();
  assert.equal(count,1);
});
