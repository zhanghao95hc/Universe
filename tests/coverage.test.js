import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { densityBins, sampleRegion } from '../src/coverage.js';
import { parsecsToScene } from '../src/exo-atlas.js';

test('disk density projects positions, local searches retain depth and exclude unknowns', () => {
  const center = new Vector3();
  const hosts = [null, new Vector3(0,parsecsToScene(200),0),new Vector3(0,parsecsToScene(12),0)]
    .map(position=>({position}));
  assert.deepEqual(densityBins(hosts), [{x:0,y:0,count:2}]);
  const empty = sampleRegion(hosts,center,5);
  assert.equal(empty.count,0);
  assert.equal(empty.nearest,hosts[2]);
  assert.ok(Math.abs(empty.pc-12)<1e-8);
  assert.equal(sampleRegion(hosts,center,25).count,1);
  assert.equal(center.length(),0);
});
