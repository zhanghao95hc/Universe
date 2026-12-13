import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {readFileSync} from 'node:fs';
import {MAX_ZOOM} from '../src/galactic-zoom.js';
import {originPc,sightline,crossScale,newer} from '../src/expedition.js';
import {parseProfile,profileEntry} from '../src/profile.js';
import {dayAt} from '../src/time-scrub.js';
import {START_UTC,END_UTC} from '../src/ephemeris.js';
import policy from '../desktop/policy.cjs';
test('free zoom only crosses scales on explicit locked targets and inward movement',()=>{
  const base={mode:'overview',zoom:MAX_ZOOM,factor:.9};
  assert.equal(crossScale(base),null);
  assert.equal(crossScale({...base,anchor:'solar'}),'solar');
  assert.equal(crossScale({...base,anchor:'exo:Kepler-16',valid:true}),'exo:Kepler-16');
  assert.equal(crossScale({...base,anchor:'solar',factor:1.1}),null);
  assert.equal(crossScale({...base,anchor:'solar',zoom:1}),null);
  assert.equal(crossScale({...base,anchor:'absent'}),null);
  const near={mode:'solar',focus:'earth',distance:.1,minimum:.1,factor:.95};
  assert.equal(crossScale(near),'openCore');
  for(const prop of [{focus:'mars'},{system:{}},{group:true},{distance:.2}])assert.equal(crossScale({...near,...prop}),null);
});
test('stellar direction, distance modulus and zero range',()=>{
  const point=originPc({ra:0,dec:0,dist:9});
  const star={position:new Vector3(10,0,0),dist:10,mag:4};
  assert.equal(sightline(star,point).mag,-1);
  assert.equal(sightline(star,star.position),null);
  assert.equal(sightline({...star,dist:null},point),null);
  assert.ok(originPc({ra:90,dec:0,dist:10}).distanceTo(new Vector3(0,0,-10))<1e-8);
});
test('time rail does not escape JPL range',()=>{
  assert.equal(dayAt(-10),START_UTC);assert.equal(dayAt(1e9),END_UTC);
});
test('profile round trip filters extra fields and checks capacity and camera',()=>{
  const row={name:'M42',address:{mode:'deep',id:'deep:M42',other:'ignored'},note:'星云'};
  const data={format:'Universe-1',favorites:[row],route:[row]};
  assert.equal(parseProfile(data).route[0].address.other,undefined);
  assert.throws(()=>parseProfile({...data,route:Array(40).fill(row)}));
  assert.throws(()=>profileEntry({...row,address:{mode:'overview',camera:{eye:[0,0,0]}}}));
  assert.throws(()=>profileEntry({...row,address:{mode:'local'}}));
  assert.equal(profileEntry({...row,address:{mode:'solar',focus:'earth',scale:'physical'}}).address.scale,'physical');
});
test('only official latest release opens externally and versions compare numerically',()=>{
  const link='https://github.com/zhanghao95hc/Universe/releases/latest';
  assert.equal(policy.sourceLink(link),link);
  assert.equal(policy.sourceLink(link+'?next=foo'),null);
  assert.equal(newer('v3.10.1','3.9.9'),true);
  assert.equal(newer('v3.0.0','3.0.0'),false);
  assert.throws(()=>newer('dev','3.0.0'));
});
test('both offline observation photos are JPEG',()=>{
  for(const name of ['M1','M42']){
    const b=readFileSync(new URL('../public/observations/'+name+'.jpg',import.meta.url));
    assert.equal(b.toString('ascii',6,10),'JFIF');
    assert.ok(b.length>50000);
  }
});
