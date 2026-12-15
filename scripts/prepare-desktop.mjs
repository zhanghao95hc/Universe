import { mkdir, cp, copyFile, readFile, readdir, writeFile, rm, lstat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const staging = path.join(root, '.build', 'app');
const source = path.join(root, 'dist');
const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const files = [];
for (const entry of await readdir(source, { recursive: true, withFileTypes: true })) {
  if (entry.isSymbolicLink()) throw new Error('Unexpected symlink in dist');
  if (entry.isFile())
    files.push(path.relative(source, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
}
for (const needed of [
  'index.html',
  'palm.webp',
  'deep-sky.webp',
  'model-atlas.webp',
  'vision/hand_landmarker.task',
  'vision/detect.js',
  'vision/vision_wasm_internal.wasm',
  'vision/vision_wasm_nosimd_internal.wasm',
  'catalog/hyg-v41.bin',
  'catalog/constellations.json',
  'catalog/constellations.txt',
  'catalog/sky-boundaries.txt',
  'licenses/Astronomy-Engine.txt',
  'catalog/deep-space.txt',
  'catalog/science-models.txt',
  'solar/satellites.txt',
  'observations/M1.jpg',
  'observations/M42.jpg',
  'assets/earth-core.webp',
  'assets/sun-core.webp',
  'assets/rover.webp',
  'assets/telescope.webp',
  'catalog/errors.json.gz',
  'catalog/gaia/index.json',
  'catalog/gaia-sources.bin',
  'catalog/gaia-sources.json',
  'assets/earth-core.svg',
  'assets/sun-core.svg',
  'assets/rover.svg',
  'assets/telescope.svg',
  'catalog/exoplanets.json.gz',
  'solar/2k_earth_daymap.jpg',
]) {
  if (!files.includes(needed)) throw new Error('Missing offline resource: ' + needed);
}
await mkdir(path.dirname(staging), { recursive: true });
if ((await lstat(path.dirname(staging))).isSymbolicLink()) throw new Error('Unexpected .build symlink');
await rm(staging, { recursive: true, force: true });
await mkdir(staging);
await cp(source, path.join(staging, 'dist'), { recursive: true });
for (const name of ['main.cjs', 'policy.cjs', 'platform.cjs']) {
  await copyFile(path.join(root, 'desktop', name), path.join(staging, name));
}
const metadata = { name: 'universe', productName: 'Universe', version, main: 'main.cjs', private: true };
await writeFile(path.join(staging, 'package.json'), JSON.stringify(metadata, null, 2) + '\n');
await writeFile(path.join(staging, 'assets.json'), JSON.stringify(files.sort(), null, 2) + '\n');
console.log('Universe ' + version + ' · ' + files.length + ' offline assets staged in .build/app');
