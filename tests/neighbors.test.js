import test from 'node:test';
import assert from 'node:assert/strict';
import {groupMembers,toGroup,experiment} from '../src/neighbors.js';
import {SUN_X,WORLD_PER_PC} from '../src/stellar-data.js';
import {makeCloud} from '../src/group-cloud.js';

test('local group centers retain published distances in kpc and point to the Galactic center',()=>{
  assert.equal(new Set(groupMembers.map(g=>g.id)).size,21);
  for(const g of groupMembers){
    const xyz=toGroup(g);
    assert.ok(Math.abs(Math.hypot(...xyz)-g.d)<1e-9);
    if(g.id==='MW'){
      assert.ok(Math.abs(xyz[0]*1000*WORLD_PER_PC+SUN_X)<1e-10);
    }else assert.ok(g.error>0);
  }
  const m31=toGroup(groupMembers[1]),m33=toGroup(groupMembers[2]);
  assert.ok(m31[0]>0&&m31[1]<0&&m31[2]>0);
  // Separation from Table 2 within coordinate rounding.
  assert.ok(Math.abs(Math.hypot(...m31.map((x,i)=>x-m33[i]))-206)<2);
});
test('Kepler and inverse square experiments vary independently',()=>{
  assert.deepEqual(experiment(1,1,1),{period:1,flux:1});
  assert.deepEqual(experiment(4,4,8),{period:4,flux:.5});
  for(const bad of [0,-1,NaN,Infinity])assert.throws(()=>experiment(1,bad,1));
});

test('schematic galaxy shapes keep all 21 catalog centers and stay stable when revisited',()=>{
  for(const [i,member] of groupMembers.entries()){
    const mesh=makeCloud(member,i);
    const {position,light}=mesh.geometry.attributes;
    assert.deepEqual(mesh.position.toArray(),toGroup(member));
    assert.equal(mesh.scale.x,member.radius);
    assert.ok(position.array.every(Number.isFinite));
    assert.equal(position.count,light.count);
    assert.equal(light.normalized,true);
    if(member.id==='M31'){
      const copy=makeCloud(member,i);
      assert.deepEqual(copy.geometry.attributes.position.array,position.array);
      assert.deepEqual(copy.geometry.attributes.light.array,light.array);
      copy.geometry.dispose();copy.material.dispose();
    }
    mesh.geometry.dispose();mesh.material.dispose();
  }
});
