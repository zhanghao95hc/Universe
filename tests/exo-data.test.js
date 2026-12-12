import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { loadExoplanets, decodeExoplanets } from '../src/exo-data.js';

const { date, count, systems } = await loadExoplanets();
const planets = systems.flatMap((host) => host.planets);
const byName = new Map(planets.map((p) => [p.name, p]));

test('PSCompPars snapshot has unique confirmed planets, all hosts and all distance ranges', () => {
  assert.equal(planets.length, count);
  assert.equal(byName.size, count);
  assert.equal(new Set(systems.map((s) => s.name)).size, systems.length);
  assert.ok(systems.some((s) => s.dist == null && s.planets.length > 0));
  assert.ok(systems.some((s) => s.dist > 1000));
  assert.ok(systems.some((s) => s.dist > 0 && s.dist < 2));
  assert.equal(systems.find((s) => s.name === 'TRAPPIST-1').planets.length, 7);
  if (date === '2026-12-12') {
    assert.equal(count, 6477);
    assert.equal(systems.length, 4868);
    assert.equal(systems.filter((s) => s.dist === null).length, 28);
    assert.equal(systems.filter((s) => s.dist > 1000).length, 927);
  }
});

test('archive references, bounds and measured or estimated quantities stay distinct', () => {
  for (const s of systems) {
    assert.ok(s.ra === null || (s.ra >= 0 && s.ra < 360));
    assert.ok(s.dec === null || Math.abs(s.dec) <= 90);
    assert.ok(s.dist === null || s.dist > 0);
  }
  for (const p of planets) {
    assert.ok(p.refs.discovery.title);
    assert.ok(Object.values(p.refs).every((ref) => /^https?:\/\//.test(ref.url)));
    assert.ok(Object.values(p.limits).every((v) => v === 1 || v === -1));
    assert.ok(p.e === null || (p.e >= 0 && p.e < 1));
    assert.ok(p.period === null || p.period > 0);
    if (p.massType === 'M-R relationship' && p.mass !== null) assert.ok(p.calculated.includes('mass'));
  }
  if (date === '2026-12-12') {
    assert.equal(planets.filter((p) => p.calculated.includes('mass')).length, 3035);
    assert.equal(planets.filter((p) => p.calculated.includes('radius')).length, 1549);
    assert.equal(byName.get('GJ 508.2 b').limits.mass, -1);
    assert.equal(byName.get('GJ 341 b').limits.mass, 1);
    assert.equal(byName.get('K2-253 b').mass, null);
    assert.equal(byName.get('Proxima Cen b').massType, 'Msini');
    assert.equal(byName.get('Proxima Cen b').e, 0);
    assert.equal(byName.get('Proxima Cen b').inc, null);
  }
});

test('transparent server decompression is accepted and invalid snapshots are rejected', async () => {
  const bytes = readFileSync(new URL('../public/catalog/exoplanets.json.gz', import.meta.url));
  assert.equal((await decodeExoplanets(gunzipSync(bytes))).count, count);
  await assert.rejects(decodeExoplanets(bytes.subarray(0, 500)));
  await assert.rejects(decodeExoplanets(Buffer.from('{}')));
});
