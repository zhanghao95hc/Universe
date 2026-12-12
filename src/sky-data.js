import { Box3, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { skyNames, starNames } from './constellation-names.js';

const up = new Vector3(0, 1, 0);
const first = ['Ori', 'UMa', 'Cas', 'UMi', 'Lyr', 'Cyg', 'Aql', 'Sco', 'Leo', 'CMa', 'Tau', 'Gem'];
export const lightDistance = (pc) =>
  pc == null
    ? '距离未知'
    : (pc * 3.26156).toLocaleString('zh-CN', { maximumFractionDigits: pc < 30 ? 1 : 0 }) + ' 光年';

// Use the equatorial frame with the celestial pole along +Y. Looking out from
// the origin, east (increasing right ascension) is on the left, north is up.
export function skyData(data) {
  const stars = new Map();
  for (const [key, row] of Object.entries(data.stars)) {
    const [x, y, z, mag, bv, proper] = row;
    const hip = Number(key);
    const position = new Vector3(x, z, -y);
    const dist = row[6] === null ? null : position.length();
    const direction = position.clone().normalize();
    stars.set(hip, {
      hip,
      mag,
      bv,
      proper,
      position,
      dist,
      direction,
      name: starNames[hip] || proper || 'HIP ' + hip,
      host: null,
    });
  }
  const patterns = data.constellations.map(({ id, lines }) => {
    const [name, latin] = skyNames[id];
    const members = [...new Set(lines.flat())].map((hip) => stars.get(hip));
    if (!members.length || members.some((s) => !s)) throw new Error('星座数据不完整');
    members.sort((a, b) => a.mag - b.mag);
    return { id, name, latin, lines, members };
  });
  if (patterns.length !== 88 || stars.size !== 710) throw new Error('星座目录不完整');
  const priority = (id) => (first.includes(id) ? first.indexOf(id) : first.length);
  patterns.sort((a, b) => priority(a.id) - priority(b.id) || a.latin.localeCompare(b.latin, 'en'));
  return { patterns, stars };
}

export function linkSystems(stars, hosts) {
  const exact = new Map();
  for (const host of hosts) {
    const match = /^HIP (\d+)$/.exec(host.hip);
    if (!match) continue;
    const hip = Number(match[1]);
    exact.set(hip, exact.has(hip) ? null : host);
  }
  for (const star of stars.values()) star.host = exact.get(star.hip) || null;
}

const facing = (direction) =>
  new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(new Vector3(), direction, up));
export function skyPose(pattern, depth, aspect) {
  const members = pattern.members;
  // Find the centre of the *projected* outline. The mean direction alone
  // favours tightly packed groups and clips the ends of long figures.
  const center = members.reduce((v, s) => v.add(s.direction), new Vector3()).normalize();
  const v = new Vector3();
  let q, field;
  for (let i = 0; i < 6; i++) {
    q = facing(center);
    const inv = q.clone().invert();
    const box = new Box3();
    for (const star of members) {
      v.copy(star.direction).applyQuaternion(inv);
      box.expandByPoint(v.divideScalar(Math.max(0.01, -v.z)));
    }
    const { min, max } = box;
    field = Math.max(
      Math.abs(min.x) / aspect,
      Math.abs(max.x) / aspect,
      Math.abs(min.y),
      Math.abs(max.y),
    );
    if (i === 5) break;
    box.getCenter(v);
    // Iterate in small angles rather than oscillating across the poles.
    v.z = -Math.max(1, 1 + field * field);
    center.copy(v.normalize().applyQuaternion(q));
  }
  if (!depth) {
    return {
      q,
      target: new Vector3(),
      distance: 0,
      fov: MathUtils.radToDeg(2 * Math.atan(field / 0.702)),
    };
  }
  // Rotate the observation axis to reveal radial distances. A bounding box
  // including the Sun sets a uniform scale for all three axes.
  const points = [new Vector3(), ...members.filter((s) => s.dist != null).map((s) => s.position)];
  q.multiply(new Quaternion().setFromAxisAngle(up, -1.14));
  q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.48));
  const inv = q.clone().invert();
  const local = points.map((p) => p.clone().applyQuaternion(inv));
  const target = new Box3().setFromPoints(local).getCenter(new Vector3());
  const distance = Math.max(
    ...local.map((p) => {
      const v = p.clone().sub(target);
      return v.z + Math.max(Math.abs(v.x) / aspect, Math.abs(v.y)) / (0.69 * Math.tan(Math.PI / 8));
    }),
  );
  return { q, target: target.applyQuaternion(q), distance, fov: 45 };
}

export function placeSkyCamera(camera, pose) {
  camera.quaternion.copy(pose.q);
  camera.position.set(0, 0, pose.distance).applyQuaternion(pose.q).add(pose.target);
  camera.fov = pose.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function serializeSkyPose(pose) {
  return {
    q: pose.q.toArray(),
    target: pose.target.toArray(),
    distance: pose.distance,
    fov: pose.fov,
  };
}

export function readSkyPose(state) {
  const vector = (array, n) =>
    Array.isArray(array) && array.length === n && array.every(Number.isFinite);
  if (!state || !vector(state.q, 4) || !vector(state.target, 3)) return null;
  const { fov, distance, depth } = state;
  if (!Number.isFinite(fov) || fov < 0.25 || fov >= 180 || !Number.isFinite(distance)) return null;
  const q = new Quaternion().fromArray(state.q);
  const target = new Vector3().fromArray(state.target);
  if (Math.abs(q.lengthSq() - 1) > 1e-5 || target.length() > 9000) return null;
  if (depth ? distance <= 0 || distance > 9000 : distance !== 0 || target.lengthSq() > 0)
    return null;
  return { q: q.normalize(), target, distance, fov };
}

export function interpolateSky(from, to, t, fit = null, aspect = 1) {
  const q = from.q.clone().slerp(to.q, t);
  // During an orbit through the Solar neighbourhood turn around the stars,
  // rather than passing through them along a straight chord.
  const earth = from.distance === 0 ? from : to.distance === 0 ? to : null;
  const outer = earth === from ? to : from;
  function pivot(pose) {
    if (pose !== earth || !outer.distance) return pose;
    const distance = outer.target.length();
    const target = new Vector3(0, 0, -distance).applyQuaternion(pose.q);
    return { distance, target };
  }
  const a = pivot(from),
    b = pivot(to);
  const target = a.target.clone().lerp(b.target, t);
  const fov = MathUtils.lerp(from.fov, to.fov, t);
  let distance = MathUtils.lerp(a.distance, b.distance, t);
  // In a side view, short sight lines fan out first. Pull back just enough
  // to keep the nearer stars on screen throughout the change of viewpoint.
  if (fit) {
    const v = new Vector3(),
      inv = q.clone().invert(),
      half = 0.83 * Math.tan(MathUtils.degToRad(fov / 2));
    for (const star of fit.members) {
      if (star.dist == null) continue;
      v.copy(star.position).sub(target).applyQuaternion(inv);
      distance = Math.max(distance, v.z + Math.max(Math.abs(v.x) / aspect, Math.abs(v.y)) / half);
    }
  }
  return { q, target, distance, fov };
}
