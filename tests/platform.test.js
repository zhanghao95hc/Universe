import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readLimited, validateSnapshot } from '../src/catalog-store.js';
import { buildAtlas } from '../src/exo-atlas.js';
import { deepObjects } from '../src/deep-space.js';
import { skyNames } from '../src/constellation-names.js';
import { createIndex, createRecords, visitCounts } from '../src/logbook-data.js';
import { moonIndex, solarIndex } from '../src/solar.js';
import { routes } from '../src/tour-routes.js';

const data = JSON.parse(gunzipSync(readFileSync(new URL('../public/catalog/exoplanets.json.gz',import.meta.url))));
const atlas = buildAtlas(data);
const search = createIndex({atlas, deep:deepObjects});

test('每条导览的停靠点都能在本地星表或模型库中解析',()=>{
  const models = ['sun-core','telescope','rover'];
  assert.equal(routes.length,3);
  for (const route of routes) for (const [view, title, body] of route.stops) {
    assert(title && body);
    if (view.system) {
      const host = atlas.hosts.get(view.system);
      assert(host);
      if (view.focus) assert(host.planets.some(p=>p.name===view.focus));
    } else if (view.mode==='solar') {
      if (view.focus) assert([...solarIndex,...moonIndex].some(p=>p.id===view.focus));
      if (view.moons) assert(moonIndex.some(m=>m.parentId===view.focus));
    } else if (view.mode==='deep') assert(deepObjects.some(d=>d.id===view.id));
    else if (view.mode==='sky') assert(skyNames[view.id]);
    else assert(view.mode==='overview' || models.includes(view.mode));
  }
});
test('卫星、模型和行星历史记录分开计数，搜索直达单颗卫星',()=>{
  const records = createRecords();
  for (const m of moonIndex) {
    const row = search(m.name)[0];
    assert.equal(row.address.focus,m.id);
    assert(row.address.moons);
    records.visit({...row.address,name:m.name});
  }
  for(const n of ['地球内部','太阳内部','火星车','空间望远镜']) {
    const row = search(n)[0];
    assert.equal(row.category,'科教模型');
    assert(records.add(row));
  }
  assert.equal(records.records.history.length,21);
  assert.deepEqual(visitCounts(records.records.history),{systems:1,planets:0,constellations:0});
});
test('星表安装前校验日期、坐标、来源、重复记录和引用',()=>{
  validateSnapshot(data);
  const host = data.systems[0];
  const planet = host.planets[0];
  const valid = {date:data.date, references:data.references, count:1, systems:[{...host,planets:[planet]}]};
  validateSnapshot(valid);
  const reject = patch=>assert.throws(()=>validateSnapshot({...valid,...patch}));
  reject({date:'2026-02-30'});
  reject({count:2});
  reject({systems:[{...valid.systems[0],dec:100}]});
  reject({systems:[...valid.systems,...valid.systems],count:2});
  reject({systems:[{...host,planets:[{...planet,refs:{discovery:1e8}}]}]});
  reject({systems:[{...host,planets:[{...planet,e:1}]}]});
  reject({references:[{title:'link',url:'https://example.invalid/'},...valid.references.slice(1)]});
});
test('星表超出下载或解压容量时中断，精确上限可用',async()=>{
  const stream = () => new Blob([new Uint8Array(1024)]).stream();
  await assert.rejects(readLimited(stream(),1023),/过大/);
  assert.equal((await readLimited(stream(),1024)).byteLength,1024);
});
