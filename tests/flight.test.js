import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Matrix4,Vector3} from 'three';
import {decodeSector,nearest,recordAt,galacticPc,equatorial} from '../src/flight-data.js';
import {toGalaxyPosition} from '../src/stellar-data.js';

const read=path=>readFileSync(new URL('../public/catalog/'+path,import.meta.url));
test('flight reconstructs exact DR3 identifiers and positions across 57 sectors',()=>{
  const raw=read('gaia-sources.bin');
  const ids=new BigUint64Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  const {links,sha256}=JSON.parse(read('gaia-sources.json'));
  const {cells,count}=JSON.parse(read('gaia/index.json'));
  assert.equal(ids.length,count);
  assert.equal(createHash('sha256').update(raw).digest('hex'),sha256);
  assert.equal(Object.keys(links).length,172);
  for(const id of Object.keys(links))assert.ok(ids.includes(BigInt(id)));
  const xyz=new Float32Array(3*count),mag=new Uint8Array(2*count),colors=new Uint8Array(3*count);
  let start=0;
  for(const c of cells){
    const data=read('gaia/'+c.key.join('_')+'.bin');
    decodeSector(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),c,start,xyz,mag,colors);
    start+=c.count;
  }
  const rec=recordAt({ids,xyz,mag,links},ids.indexOf(138891824945655808n));
  assert.equal(rec.id,'138891824945655808');
  assert.ok(Math.abs(rec.ra-45.48356)<.001&&Math.abs(rec.dec-35.96656)<.001);
  assert.equal(rec.g,15);
});
test('flight picking respects resolution, physical coordinates round-trip',()=>{
  const xyz=[0,0,0,.1,.1,0];
  assert.equal(nearest(xyz,new Matrix4().elements,1000,800,.55,.45,1,8),1);
  assert.equal(nearest(xyz,new Matrix4().elements,1000,800,.55,.45,4,8),-1);
  const p=galacticPc(toGalaxyPosition(0,1,0));
  assert.ok(Math.abs(equatorial(p).ra-90)<.001);
  assert.ok(Math.abs(p.distanceTo(new Vector3())-1)<.001);
});
