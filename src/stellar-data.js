import { Vector3 } from 'three';

export const STAR_COUNT = 109400;
export const SUN_X = 4.16;
export const WORLD_PER_PC = 3.26156 / 6250;
const STRIDE = 14;

// J2000 equatorial to Galactic rotation. The scene's +X points away from
// the Galactic centre, +Y points to Galactic north and +Z follows longitude 90°.
export function toGalaxyPosition(x, y, z, out = new Vector3()) {
  const gx = -0.0548755604 * x - 0.8734370902 * y - 0.4838350155 * z;
  const gy = 0.4941094279 * x - 0.44482963 * y + 0.7469822445 * z;
  const gz = -0.867666149 * x - 0.1980763734 * y + 0.4559837762 * z;
  return out.set(SUN_X - gx * WORLD_PER_PC, gz * WORLD_PER_PC, gy * WORLD_PER_PC);
}

// B−V colour is a display approximation, not a spectrophotometric conversion.
function starColor(ci, out, index) {
  if (ci === 255) {
    out.set([205, 215, 237], index);
    return;
  }
  const bv = (ci - 40) / 100;
  const cool = Math.min(1, Math.max(0, (0.55 - bv) / 0.85));
  const warm = Math.min(1, Math.max(0, (bv - 0.55) / 1.25));
  out[index] = 255 - 114 * cool;
  out[index + 1] = 250 - 61 * cool - 98 * warm;
  out[index + 2] = 255 - 163 * warm;
}

export function readCatalog(buffer) {
  if (buffer.byteLength !== STAR_COUNT * STRIDE) throw new Error('HYG 星表长度异常');
  const data = new DataView(buffer);
  const positions = new Float32Array(3 * STAR_COUNT);
  const colors = new Uint8Array(3 * STAR_COUNT);
  const metrics = new Float32Array(2 * STAR_COUNT);
  const v = new Vector3();
  for (let i = 0; i < STAR_COUNT; ++i) {
    const offset = i * STRIDE;
    const x = data.getFloat32(offset, true);
    const y = data.getFloat32(offset + 4, true);
    const z = data.getFloat32(offset + 8, true);
    const radius = Math.sqrt(x * x + y * y + z * z);
    if (!(radius > 0 && radius <= 1001)) throw new Error('HYG 星表坐标异常');
    toGalaxyPosition(x, y, z, v).toArray(positions, i * 3);
    starColor(data.getUint8(offset + 12), colors, i * 3);
    const absMag = data.getUint8(offset + 13) / 8 - 10;
    metrics[i * 2] = Math.min(1, Math.max(0, (6 - absMag) / 11));
    metrics[i * 2 + 1] = radius;
  }
  return { positions, colors, metrics };
}
