// Usage: node scripts/pack-sky-bounds.mjs /path/to/astronomy-engine-2.1.19/package/astronomy.js
// Source, checksum and attribution: public/catalog/sky-boundaries.txt
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { skyNames } from '../src/constellation-names.js';

const file = resolve(process.argv[2]);
const source = readFileSync(file, 'utf8');
assert.equal(
  createHash('sha256').update(source).digest('hex'),
  '729c0ce37cc1a8096034a689039a5f04585ee8184177c638e8c74dec4fa3185a',
  'Expected unmodified astronomy-engine 2.1.19',
);
const engine = createRequire(import.meta.url)(file);
const rotation = engine.Rotation_EQJ_EQD(new engine.AstroTime(-45655.74141261017)).rot;
const rows = Array.from(
  source.matchAll(/\[\d+, ([\d.]+), ([\d.]+), (-?[\d.]+)\] \/\/ (\w+)/g),
  ([, left, right, bottom, id]) => [+left, +right, +bottom, id],
);
assert.equal(rows.length, 357);
assert.deepEqual(new Set(rows.map((r) => r[3])), new Set(Object.keys(skyNames)));

// A row specifies a lower limit, not a polygon. Resolve the assignment of
// each cell between limit coordinates, then merge contiguous shared edges.
// The first and last meridian are adjacent. Both poles are single points.
const sorted = (values) => [...new Set(values)].sort((a, b) => a - b);
const x = sorted(rows.flatMap(([l, r]) => [l, r]));
const y = sorted([2160, ...rows.map((r) => r[2])]);
const grid = y
  .slice(0, -1)
  .map((dec) =>
    x.slice(0, -1).map((ra) => rows.find(([l, r, b]) => ra >= l && ra < r && dec >= b)[3]),
  );
const edges = [];
function scan(coords, regions, point) {
  let previous;
  for (let i = 0; i < coords.length - 1; i++) {
    const [a, b] = regions(i).sort();
    if (a === b) {
      previous = null;
      continue;
    }
    if (previous?.[0] === a && previous[1] === b) {
      previous.splice(4, 2, ...point(coords[i + 1]));
    } else {
      previous = [a, b, ...point(coords[i]), ...point(coords[i + 1])];
      edges.push(previous);
    }
  }
}
for (let i = 0; i < x.length - 1; i++)
  scan(
    y,
    (j) => [grid[j].at(i - 1), grid[j][i]],
    (v) => [x[i], v],
  );
for (let j = 1; j < y.length - 1; j++)
  scan(
    x,
    (i) => [grid[j - 1][i], grid[j][i]],
    (v) => [v, y[j]],
  );
const output = { rotation, rows, edges };
writeFileSync(new URL('../src/sky-bounds.json', import.meta.url), JSON.stringify(output) + '\n');
console.log(rows.length, 'B1875 limits,', edges.length, 'shared segments');
