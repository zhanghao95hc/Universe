import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {Vector3} from 'three';
import {decodeTile,tileDistance} from '../src/gaia.js';
import {zone,zoneFraction,binaryAt,knownOrbit,solve,separation,extent,AU_KM} from '../src/science.js';
import {createExoSystem} from '../src/exo-scene.js';
const file=name=>readFileSync(new URL('../public/catalog/'+name,import.meta.url));
const data=JSON.parse(gunzipSync(file('exoplanets.json.gz')));
test('Kepler equation, missing or limited semimajor axes, time inside HZ',()=>{
  for(const e of [.93183,.999,0])for(const m of [-1,0,1,3,5]){
    const E=solve(m,e);
    assert.ok(Math.abs(E-e*Math.sin(E)-(m<0?m+2*Math.PI:m))<1e-9);
  }
  assert.equal(knownOrbit({au:1,e:0,limits:{au:1}}),false);
  assert.equal(extent([{au:2,e:.5},{au:99,e:null}]),3);
  assert.equal(zone({teff:5800,radius:1,snum:2}),null);
  assert.equal(zone({teff:2300,radius:1,snum:1}),null);
  assert.equal(zoneFraction({au:1,e:.0167},zone(null)),1);
  assert.equal(zoneFraction({au:1,e:null},zone(null)),null);
  assert.ok(Math.abs(zoneFraction({au:1,e:.5},[.5,1])-(.5-.5/Math.PI))<1e-9);
});
test('Kepler-16 physical scale, barycentre, companion and hidden orbits',()=>{
  const h=data.systems.find(h=>h.name==='Kepler-16');
  const [a,b]=binaryAt(3);
  assert.ok(a.multiplyScalar(.6897).addScaledVector(b,.20255).length()<1e-10);
  const scene=createExoSystem(h,{scale:'physical'});
  const [primary,planet]=scene.bodies;
  assert.equal(planet.radius,h.planets[0].radius*6371*scene.unit/AU_KM);
  scene.update({delta:3,rate:1,playing:true});
  const origin=primary.mesh.position.clone();
  scene.update({orbitsVisible:false});
  assert.ok(origin.length()>0 && origin.equals(primary.mesh.position));
  scene.dispose();
});
test('3D ruler and unsupported distances',()=>{
  const a={ra:0,dec:0,position:new Vector3()},b={ra:90,dec:0};
  assert.deepEqual(separation(a,b),{pc:null,angle:90});
  assert.ok(Math.abs(separation(a,{position:new Vector3(0,3.26156/6250,0)}).pc-1)<1e-10);
});
test('Gaia sector lengths and digests agree, nearest-sector distance and records',()=>{
  const {count,cells}=JSON.parse(file('gaia/index.json'));
  assert.ok(count>=1e6);
  assert.equal(count,cells.reduce((s,c)=>s+c.count,0));
  for(const c of cells){
    const buf=file('gaia/'+c.key.join('_')+'.bin');
    assert.equal(createHash('sha256').update(buf).digest('hex'),c.sha256);
    assert.equal(buf.length,c.count*8);
    const {metrics}=decodeTile(buf.buffer.slice(buf.byteOffset,buf.byteOffset+8),{...c,count:1});
    assert.ok(metrics[1]<=500.01);
  }
  assert.equal(tileDistance([1,0,0],new Vector3()),250);
});
test('error values match the named non-limit fields in the bundled NASA snapshot',()=>{
  const {date,values}=JSON.parse(gunzipSync(file('errors.json.gz')));
  assert.equal(date,data.date);
  assert.ok(Object.keys(values).length>6000);
  const planets=new Map(data.systems.flatMap(h=>h.planets.map(p=>[p.name,p])));
  for(const [name,row] of Object.entries(values))for(const [field,[value,hi,lo]] of Object.entries(row)){
    assert.equal(value,planets.get(name)[field]);
    assert.ok(!planets.get(name).limits?.[field] && hi>=0 && lo<=0);
  }
});
