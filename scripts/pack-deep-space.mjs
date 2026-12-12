// Run with Node 22+. Only the pinned OpenNGC rows and factual NASA fields enter
// the build. The application never contacts either service at runtime.
import { writeFile } from 'node:fs/promises';

const revision = 'be3cd6c5498806a2fbb2f7e0452ef802dbb02be0';
const openNGC = 'https://raw.githubusercontent.com/mattiaverga/OpenNGC/' + revision + '/database_files/';
const hubble = 'https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/';
const guide = 'https://science.nasa.gov/wp-content/uploads/2023/09/Astrophotography_Guide.pdf#page=179';
// NASA, A Guide to Smartphone Astrophotography, table 4, pp. 179–181.
// [approximate distance in ly, apparent magnitude] for targets without a
// dedicated Hubble entry. Do not infer distances from the angular sizes.
const supplement = {
  6: [1600, 4.2], 18: [4900, 7.5], 21: [4250, 6.5], 23: [2150, 6.9], 25: [2000, 6.5],
  26: [5000, 8], 29: [4000, 7.1], 34: [1400, 5.5], 36: [4100, 6.3], 37: [4400, 6.2],
  38: [4200, 7.4], 39: [825, 4.6], 41: [2300, 4.6], 47: [1600, 5.2], 50: [3000, 6.3],
  52: [5000, 7.3], 93: [3600, 6], 97: [2600, 9.9], 103: [8500, 7.4],
};
const types = new Set(['GCl', 'OCl', 'SNR', 'Cl+N', 'HII', 'PN', 'Neb', 'RfN', '*Ass']);
const output = new URL('../src/deep-catalog.js', import.meta.url);
async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!result.ok) throw new Error(url + ' HTTP ' + result.status);
      return await result.text();
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 750 * attempt));
    }
  }
}
function degrees(value, factor) {
  const [d, m, s] = value.split(':').map(Number);
  if (!(m >= 0 && m < 60 && s >= 0 && s < 60)) throw new Error(value);
  const sign = value.startsWith('-') ? -1 : 1;
  return +(sign * (Math.abs(d) + m / 60 + s / 3600) * factor).toFixed(7);
}
const objects = [];
for (const file of ['NGC.csv', 'addendum.csv']) {
  const [header, ...lines] = (await download(openNGC + file)).trim().split(/\r?\n/);
  const keys = header.split(';');
  for (const line of lines) {
    const fields = line.split(';');
    const r = Object.fromEntries(keys.map((key, index) => [key, fields[index]]));
    if (!r.M || !types.has(r.Type)) continue;
    const n = Number(r.M);
    const ra = degrees(r.RA, 15), dec = degrees(r.Dec, 1);
    if (!(ra >= 0 && ra < 360 && Math.abs(dec) <= 90)) throw new Error(r.Name);
    const ngc = r.Name.replace(/^([a-z]+)0*(\d+)$/i, '$1 $2');
    objects.push({ n, ngc, kind: r.Type, ra, dec, con: r.Const, english: r['Common names'] });
  }
}
objects.sort((a, b) => a.n - b.n);
if (objects.length !== 68 || new Set(objects.map(row => row.n)).size !== 68)
  throw new Error('Unexpected OpenNGC sample');
const queue = objects.slice();
async function joinDistances() {
  while (queue.length) {
    const row = queue.shift();
    if (supplement[row.n]) {
      [row.ly, row.magnitude] = supplement[row.n];
      row.guide = true;
      continue;
    }
    const page = await download(hubble + 'messier-' + row.n + '/');
    const values = [...page.matchAll(/<p class="p-lg font-weight-bold margin-0 padding-0">([^<]+)<\/p>/g)];
    const distance = values[0]?.[1].trim().match(/^~?([\d,]+) light-years$/);
    row.ly = Number(distance?.[1].replaceAll(',', ''));
    row.magnitude = Number(values[1]?.[1]);
    if (!(row.ly > 0 && row.ly < 100000 && row.magnitude > 0 && row.magnitude < 20))
      throw new Error('Review the Hubble fields for M' + row.n);
  }
}
await Promise.all(Array.from({ length: 4 }, joinDistances));
const js = [
  '// Generated with scripts/pack-deep-space.mjs. Adapted from OpenNGC © 2023 Mattia Verga.',
  '// CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/ • See public/catalog/deep-space.txt.',
  'export const hubble = ' + JSON.stringify(hubble) + ';',
  'export const guide = ' + JSON.stringify(guide) + ';',
  'export const deepCatalog = [',
  ...objects.map(r => '  ' + JSON.stringify(r) + ','),
  '];', '',
].join('\n');
await writeFile(output, js);
console.log('Wrote ' + objects.length + ' Messier targets');
