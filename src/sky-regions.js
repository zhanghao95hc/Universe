import { MathUtils, Matrix3, Vector3 } from 'three';
import boundaries from './sky-bounds.json' with { type: 'json' };

// B1875 angular units are 1/24 degree for both axes. Astronomy Engine's
// rotation arrays are column-major. See public/catalog/sky-boundaries.txt.
const step = Math.PI / 4320;
const to1875 = new Matrix3().fromArray(boundaries.rotation.flat());
const to2000 = to1875.clone().transpose();
const equatorial = (r, d) =>
  new Vector3(Math.cos(d) * Math.cos(r), Math.cos(d) * Math.sin(r), Math.sin(d));
const skyAxes = ({ x, y, z }) => new Vector3(x, z, -y);
export function skyDirection(ra, dec) {
  return skyAxes(equatorial(MathUtils.degToRad(ra), MathUtils.degToRad(dec)));
}
export function skyRegion(ra, dec) {
  if (!Number.isFinite(ra) || !Number.isFinite(dec) || Math.abs(dec) > 90) return null;
  const v = equatorial(MathUtils.degToRad(ra), MathUtils.degToRad(dec)).applyMatrix3(to1875);
  const x = (Math.atan2(v.y, v.x) / step + 8640) % 8640;
  const y = Math.atan2(v.z, Math.hypot(v.x, v.y)) / step;
  for (const [left, right, bottom, id] of boundaries.rows)
    if (x >= left && x < right && y >= bottom) return id;
  return null;
}
export function skyEdges() {
  const edges = new Map();
  for (const [a, b, x, y, u, v] of boundaries.edges) {
    // Constant declination is generally a small circle. Subdivide before
    // converting back to J2000 so that it stays curved at high zoom.
    const n = Math.ceil(Math.max(Math.abs(x - u), Math.abs(y - v)) / 12);
    let previous;
    for (let i = 0; i <= n; i++) {
      const p = equatorial((x + ((u - x) * i) / n) * step, (y + ((v - y) * i) / n) * step);
      const direction = skyAxes(p.applyMatrix3(to2000));
      if (previous) {
        for (const id of [a, b]) {
          if (!edges.has(id)) edges.set(id, []);
          edges.get(id).push(...previous.toArray(), ...direction.toArray());
        }
      }
      previous = direction;
    }
  }
  return edges;
}

// A tiny figure (e.g. Lyra) can sit wholly inside a much wider sky region.
// Keep its familiar centre and north-up orientation while revealing the edge.
export function fitSkyEdges(pose, edges, aspect) {
  const inv = pose.q.clone().invert();
  const point = new Vector3();
  let half = 0;
  for (let i = 0; i < edges.length; i += 3) {
    point.fromArray(edges, i).applyQuaternion(inv);
    const radius = Math.max(Math.abs(point.x) / aspect, Math.abs(point.y));
    half = Math.max(half, radius / Math.max(0.01, -point.z));
  }
  const fov = Math.max(pose.fov, MathUtils.radToDeg(2 * Math.atan(half / 0.88)));
  return { ...pose, fov };
}

export function assignRegions(patterns, hosts) {
  const byId = new Map(patterns.map((p) => [p.id, p]));
  for (const p of patterns) p.systems = [];
  const items = [];
  for (const host of hosts) {
    const id = skyRegion(host.ra, host.dec);
    const pattern = byId.get(id);
    if (!pattern) continue;
    pattern.systems.push(host);
    items.push({
      id: host.id,
      region: id,
      system: host,
      direction: skyDirection(host.ra, host.dec),
    });
  }
  return items;
}
