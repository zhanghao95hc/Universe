import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeJourney, cluster } from '../src/journey.js';
import { checkUpdate } from '../src/catalog-store.js';

test('前进后退保留独立快照，跳转新目标会丢弃旧的前进路径',()=>{
  const h=makeJourney(2);
  const sky={name:'Aqr',camera:[1,2,3]};
  h.record({name:'银河系'}); h.record(sky); h.record({name:'TRAPPIST-1 e'});
  sky.camera[1]=0;
  const planet={name:'HD 80606 b'};
  const old=h.move(false,planet);
  assert.equal(old.name,'TRAPPIST-1 e');
  assert.equal(h.move(false,old).camera[1],2);
  assert.equal(h.previous,undefined);
  assert.equal(h.move(true,sky).name,old.name);
  h.record(planet);
  assert.equal(h.next,undefined);
});
test('局部放大仅包含可见近邻，不改变主星标记的排序',()=>{
  const dot={x:15,y:12,visible:true};
  const items=[{...dot,x:10},{...dot,visible:false},{...dot,x:54},dot];
  assert.deepEqual(cluster(items,dot),[dot,items[0]]);
  assert.equal(items[0].x,10);
});
test('拒绝超前日期和异常缩小的星表，离线时钟比内置星表早也能使用',()=>{
  const a={date:'2026-12-12',count:10,all:Array(10)};
  const check=(date,n)=>checkUpdate({date,systems:Array(n),count:10},a,Date.parse('2026-01-01'));
  assert.throws(()=>check('2099-01-01',10),/future/);
  assert.throws(()=>check('2026-12-13',7),/incomplete/);
  check('2026-12-13',10);
});
