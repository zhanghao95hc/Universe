import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { skyNames, starNames } from '../src/constellation-names.js';
import { loadExoplanets } from '../src/exo-data.js';

const catalog = (name) => readFileSync(new URL('../public/catalog/' + name, import.meta.url));
const { stars, constellations } = JSON.parse(catalog('constellations.json'));
const edge = (a, b) => [Math.min(a, b), Math.max(a, b)].join();

test('88 named figures use all 710 HIP stars in 695 distinct segments', () => {
  assert.equal(constellations.length, 88);
  assert.deepEqual(constellations.map((c) => c.id).sort(), Object.keys(skyNames).sort());
  const used = new Set(),
    segments = new Set();
  for (const { id, lines } of constellations) {
    const [zh, latin] = skyNames[id];
    assert.match(zh, /座$/);
    assert.ok(latin.trim());
    assert.ok(lines.length > 0);
    for (const pair of lines) {
      assert.equal(pair.length, 2);
      const [a, b] = pair;
      assert.notEqual(a, b);
      for (const hip of pair) {
        assert.ok(Number.isInteger(hip) && stars[hip], id + ' HIP ' + hip);
        used.add(hip);
      }
      assert.ok(!segments.has(edge(a, b)));
      segments.add(edge(a, b));
    }
  }
  assert.equal(segments.size, 695);
  assert.equal(used.size, 710);
  assert.equal(Object.keys(stars).length, used.size);
  assert.equal(Object.keys(starNames).length, 661);
  for (const [hip, name] of Object.entries(starNames)) assert.ok(stars[hip] && name.trim());
});

test('Orion’s Belt, the Big Dipper and Cassiopeia’s W retain their line chains', () => {
  for (const [id, chain] of [
    ['Ori', [26727, 26311, 25930]],
    ['UMa', [67301, 65378, 62956, 59774, 54061, 53910, 58001, 59774]],
    ['Cas', [8886, 6686, 4427, 3179, 746]],
  ]) {
    const { lines } = constellations.find((figure) => figure.id === id);
    const edges = new Set(lines.map(([a, b]) => edge(a, b)));
    for (let i = 1; i < chain.length; i++) assert.ok(edges.has(edge(chain[i - 1], chain[i])), id);
  }
  assert.deepEqual(skyNames.Ori, ['猎户座', 'Orion']);
  assert.equal(starNames[26311], '参宿二');
  assert.equal(starNames[11767], '北极星');
});

test('703 positions match HYG float32 triplets and seven are direction-only unit vectors', () => {
  const hyg = catalog('hyg-v41.bin');
  const pending = new Set(),
    unknown = [];
  for (const [hip, row] of Object.entries(stars)) {
    assert.ok(row.slice(0, 5).every(Number.isFinite));
    assert.equal(typeof row[5], 'string');
    if (row[6] === null) {
      assert.equal(row.length, 7);
      assert.ok(Math.abs(Math.hypot(...row.slice(0, 3)) - 1) < 1e-9);
      unknown.push(Number(hip));
    } else {
      assert.equal(row.length, 6);
      const xyz = Buffer.alloc(12);
      for (let i = 0; i < 3; i++) xyz.writeFloatLE(row[i], i * 4);
      pending.add(xyz.toString('hex'));
    }
  }
  assert.deepEqual(unknown, [5165, 22783, 31216, 33165, 54463, 89341, 92202]);
  assert.equal(pending.size, 703);
  for (let i = 0; i < hyg.length; i += 14) pending.delete(hyg.toString('hex', i, i + 12));
  assert.equal(pending.size, 0);
});

test('the local NASA snapshot links Aldebaran by exact HIP without component suffixes', async () => {
  const { systems, date } = await loadExoplanets();
  const hosts = new Map();
  for (const system of systems) {
    const hip = /^HIP (\d+)$/.exec(system.hip)?.[1];
    if (!stars[hip]) continue;
    assert.ok(!hosts.has(hip), 'Ambiguous HIP ' + hip);
    // Even high proper-motion matches agree to within an arcminute in this snapshot.
    const [x, y, z] = stars[hip];
    const ra = (system.ra * Math.PI) / 180,
      dec = (system.dec * Math.PI) / 180;
    const dot = (x * Math.cos(ra) + y * Math.sin(ra)) * Math.cos(dec) + z * Math.sin(dec);
    assert.ok(dot / Math.hypot(x, y, z) > Math.cos(Math.PI / 10800), system.name);
    hosts.set(hip, system);
  }
  assert.equal(stars[21421][5], 'Aldebaran');
  assert.equal(starNames[21421], '毕宿五');
  assert.equal(hosts.get('21421').name, 'alf Tau');
  assert.ok(hosts.get('21421').planets.some((planet) => planet.name === 'alf Tau b'));
  if (date === '2026-12-12') {
    assert.equal(hosts.size, 25);
    assert.equal([...hosts.values()].flatMap((s) => s.planets).length, 36);
    assert.ok(systems.some((s) => s.hip === 'HIP 50583 A'));
    assert.ok(!hosts.has('50583'));
  }
});
