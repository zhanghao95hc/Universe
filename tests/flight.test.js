import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Matrix4,Vector3} from 'three';
import {decodeSector,flightOrder,nearest,recordAt,galacticPc,equatorial} from '../src/flight-data.js';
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
test('a single exact worker reply resolves the star without a duplicate ID catalogue', () => {
  const id = '138891824945655809';
  const data = { xyz: [4, 3, 2], mag: [131, 255], links: { [id]: 'Example' } };
  const star = recordAt(data, 0, id);
  assert.equal(star.id, id);
  assert.equal(star.host, 'Example');
  assert.equal(star.g, 13.1);
  assert.equal(star.bp, null);
  assert.equal(recordAt(data, 0), null);
  assert.equal(recordAt(data, -1, id), null);
  assert.equal(recordAt(data, 1, id), null);
});
test('the reduced moving draw range and worker hit test use the same samples', () => {
  for (const count of [0, 1, 3, 4, 5, 10, 19, 1022]) {
    const order = flightOrder(count);
    const all = Array.from({ length: count }, (_, i) => i);
    assert.deepEqual([...order.slice(0, Math.ceil(count / 4))], all.filter(i => i % 4 === 0));
    assert.deepEqual([...order.sort()], all);
  }
});
test('flight picking respects resolution, physical coordinates round-trip',()=>{
  const xyz=[0,0,0,.1,.1,0];
  assert.equal(nearest(xyz,new Matrix4().elements,1000,800,.55,.45,1,8),1);
  assert.equal(nearest(xyz,new Matrix4().elements,1000,800,.55,.45,4,8),-1);
  const p=galacticPc(toGalaxyPosition(0,1,0));
  assert.ok(Math.abs(equatorial(p).ra-90)<.001);
  assert.ok(Math.abs(p.distanceTo(new Vector3())-1)<.001);
});
test('a star outside the camera depth range cannot hide the nearest visible hit',()=>{
  const projection=new Matrix4().makePerspective(-1,1,1,-1,1,100).elements;
  const invisible=[0,0,-.25,0,0,-130,0,0,4];
  assert.equal(nearest(invisible,projection,1000,800,.5,.5,1,8),-1);
  assert.equal(nearest([...invisible,.02,0,-4],projection,1000,800,.5,.5,1,8),3);
});
