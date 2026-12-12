import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createIndex, createRecords, visitCounts } from '../src/logbook-data.js';
import { buildAtlas } from '../src/exo-atlas.js';
import { deepObjects as deep } from '../src/deep-space.js';

const catalog = (file) => readFileSync(new URL('../public/catalog/' + file, import.meta.url));
const atlas = buildAtlas(JSON.parse(gunzipSync(catalog('exoplanets.json.gz'))));
const sky = JSON.parse(catalog('constellations.json'));
const search = createIndex({ atlas, sky, deep });

test('全局搜索打开准确的行星，保留目录原名并区分大小写有意义的双星', () => {
  const target = (q) => search(q)[0].address;
  assert.deepEqual(target('地球'), { mode: 'solar', system: null, focus: 'earth' });
  assert.deepEqual(target('比邻星 b'), {
    mode: 'solar',
    system: 'exo:Proxima Cen',
    focus: 'Proxima Cen b',
  });
  assert.deepEqual(target('开普勒90b'), {
    mode: 'solar',
    system: 'exo:KOI-351',
    focus: 'KOI-351 b',
  });
  assert.equal(target('Kepler-90 i').focus, 'Kepler-90 i');
  assert.equal(target('TRAPPIST‑1 e').focus, 'TRAPPIST-1 e');
  assert.equal(target('55 Cnc b').focus, '55 Cnc b');
  assert.equal(target('55 Cnc B').system, 'exo:55 Cnc B');
  assert.equal(target('55 Cnc B').focus, null);
  assert.equal(target('HIP 70890').system, 'exo:Proxima Cen');
});

test('星座别名、HIP 号、深空中文名与 NGC 编号可独立检索', () => {
  for (const term of ['北极星', 'Polaris', 'HIP 11767', 'ＨＩＰ１１７６７']) {
    assert.deepEqual(search(term)[0].address, { mode: 'sky', id: 'UMi', hip: 11767, depth: false });
  }
  assert.equal(search('射手座')[0].address.id, 'Sgr');
  assert.equal(search('北斗七星')[0].address.id, 'UMa');
  assert.equal(
    search('天狼星').some((row) => row.address.mode === 'catalog'),
    true,
  );
  for (const q of ['M 42', '梅西耶42', 'NGC1976', 'Orion Nebula', '猎户座大星云']) {
    assert.deepEqual(search(q)[0].address, { mode: 'deep', id: 'deep:M42' });
  }
  assert.equal(search('猎户座')[0].address.id, 'Ori');
  assert.equal(search('Orion')[0].address.id, 'Ori');
  for (const d of deep) assert.equal(search(d.code)[0].address.id, d.id);
  assert.equal(search('不存在的天体').length, 0);
  assert.equal(createIndex()('太阳系')[0].address.mode, 'solar');
});

function mockStorage() {
  const store = new Map();
  return {
    setItem: (key, data) => store.set(key, data),
    getItem: (key) => store.get(key),
  };
}
test('收藏保留三维视角，区分同一地区不同视角，搜索结果与视图可以分别收藏', () => {
  const storage = mockStorage();
  const book = createRecords(storage);
  const address = {
    mode: 'overview',
    name: '银河',
    camera: { eye: [0, 1, 2], target: [0, 1, 0], zoom: 3 },
  };
  const row = { address, name: '银河', view: true };
  const favorite = book.add(row);
  assert.equal(book.add(row), favorite);
  book.rename(favorite, ' 第一站 ');
  address.camera.eye[0] = 2;
  assert.equal(favorite.address.camera.eye[0], 0);
  assert.notEqual(book.add(row), favorite);
  book.add(search('比邻星 b')[0]);
  const restored = createRecords(storage);
  assert.equal(restored.records.favorites.length, 3);
  assert.equal(restored.find(search('Proxima Cen b')[0]).name, 'Proxima Cen b');
  assert.equal(restored.records.favorites.at(-1).name, '第一站');
  restored.remove('favorites', restored.records.favorites[1]);
  assert.equal(createRecords(storage).records.favorites.length, 2);
});

test('探索记录保留最近 80 个目标，按最近访问排序，单独清除不影响收藏', () => {
  const storage = mockStorage();
  const book = createRecords(storage);
  book.add(search('土星')[0]);
  for (let i = 0; i <= 105; i++) book.visit({ mode: 'solar', name: '星' + i, system: 'exo:' + i });
  book.visit({ mode: 'solar', name: '星36', system: 'exo:36' });
  book.visit({ mode: 'local', name: '保密文件名' });
  assert.equal(book.records.history.length, 80);
  assert.equal(book.records.history[0].name, '星36');
  assert.equal(book.records.history[1].name, '星105');
  book.clearHistory();
  assert.equal(createRecords(storage).records.history.length, 0);
  assert.equal(createRecords(storage).records.favorites.length, 1);
});

test('本机存储不可访问或旧记录损坏时，可在当前会话继续使用', () => {
  const book = createRecords({
    getItem: () => '{broken',
    setItem() {
      throw new Error('quota');
    },
  });
  assert.equal(book.add(search('地球')[0]).name, '地球');
  assert.equal(book.persisted, false);
  assert.equal(createRecords(null).persisted, false);
  assert.equal(
    createRecords({ getItem: () => '{"favorites":[null,{}]}' }).records.favorites.length,
    0,
  );
});

test('探索记录按系统和星座去重，恒星、深空与相同视角不会增计行星', () => {
  const targets = [
    '太阳系',
    '太阳',
    '地球',
    '火星',
    '比邻星',
    '比邻星 b',
    '比邻星 b',
    'M42',
    '北极星',
    '小熊座',
  ];
  const rows = targets.map((q) => search(q)[0]);
  rows.push({ address: { mode: 'solar', system: 'exo:Proxima Cen', focus: 'host' } });
  assert.deepEqual(visitCounts(rows), { systems: 2, planets: 3, constellations: 1 });
});
