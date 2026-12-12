import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { skyData, skyPose, placeSkyCamera, interpolateSky, linkSystems } from '../src/sky-data.js';
import { createSkyScene } from '../src/sky-scene.js';

const raw = JSON.parse(readFileSync(new URL('../public/catalog/constellations.json', import.meta.url)));
const { patterns, stars } = skyData(raw);
const camera = new PerspectiveCamera(38, 1, 0.001, 9000);
test('Orion faces the observer with north up and increasing right ascension left', () => {
  assert.equal(patterns[0].id, 'Ori');
  placeSkyCamera(camera, skyPose(patterns[0], false, 1));
  const xy = (id) => stars.get(id).position.clone().project(camera);
  assert.ok(xy(27989).x < xy(25336).x);
  assert.ok(xy(27989).y > xy(24436).y);
  assert.ok(xy(26727).x < xy(26311).x && xy(26311).x < xy(25930).x);
  assert.ok(xy(26727).y < xy(26311).y && xy(26311).y < xy(25930).y);
  assert.equal(stars.get(5165).dist, null);
  assert.ok(stars.get(27989).dist > 150 && stars.get(27989).dist < 155);
});

test('all 88 foregrounds stay in frame during the orbit into depth, including both poles and RA wraparound', () => {
  for (const aspect of [1, 1.5, 1.95]) {
    camera.aspect = aspect;
    for (const p of patterns) {
      const a = skyPose(p, false, aspect),
        b = skyPose(p, true, aspect);
      for (let t = 0; t <= 10; t++) {
        const pose = t === 0 ? a : t === 10 ? b : interpolateSky(a, b, t / 10, p, aspect);
        placeSkyCamera(camera, pose);
        for (const star of p.members) {
          if (t && !star.dist) continue;
          const v = star.position.clone().project(camera);
          assert.ok(
            Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) < 1,
            p.id + ' ' + t + ' ' + star.hip,
          );
        }
        if (t === 10) {
          const origin = new Vector3().project(camera);
          assert.ok(Math.max(...origin.toArray().map(Math.abs)) < 1);
        }
      }
    }
  }
});

test('only unambiguous complete HIP aliases produce planetary-system links', () => {
  const { stars } = skyData(raw);
  const host = { hip: 'HIP 21421' };
  linkSystems(stars, [host, { hip: 'HIP 50583 A' }, { hip: 'HIP 37826' }, { hip: 'HIP 37826' }]);
  assert.equal(stars.get(21421).host, host);
  assert.equal(stars.get(50583).host, null);
  assert.equal(stars.get(37826).host, null);
});

test('GPU layers omit unknown stars and their segments from three-dimensional space, then release them', () => {
  const sky = createSkyScene({ patterns, stars }, {});
  const p = patterns.find((p) => p.members.some((s) => s.dist == null));
  const all = sky.select(p, false);
  assert.equal(all.length, p.members.length);
  assert.ok(all.some((s) => s.dist == null));
  const depth = sky.select(p, true);
  assert.ok(depth.some((s) => s.hip === 0));
  assert.ok(depth.every((s) => s.dist != null));
  let disposed = 0,
    total = 0;
  sky.render(
    {
      getPixelRatio: () => 1,
      render(scene) {
        const active = scene.children.find((g) =>
          g.children.some((o) => o.isLineSegments && o.material.isLineDashedMaterial),
        );
        const edges = active.children.find((o) => o.isLineSegments && !o.material.isLineDashedMaterial);
        assert.equal(
          edges.geometry.attributes.position.count,
          2 * p.lines.filter((pair) => pair.every((id) => stars.get(id).dist != null)).length,
        );
        scene.traverse((o) => {
          if (o.geometry) {
            total++;
            o.geometry.addEventListener('dispose', () => disposed++);
          }
        });
      },
    },
    camera,
    true,
  );
  sky.dispose();
  assert.equal(disposed, total);
});
