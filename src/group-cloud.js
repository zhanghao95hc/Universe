import * as T from 'three';
import { toGroup } from './neighbors.js';

// Schematic morphology in galaxy-local space. Only the center is measured.
// Give each disc a different viewing angle, bar, bulge and spiral structure.
const discs = {
  MW:  { normal: [-.23, .92, .31], arms: 4, twist: 4.45, scatter: .31, bulge: .15, light: 1 },
  M31: { normal: [-.11, .92,-.37], arms: 2, twist: 7.20, scatter: .48, bulge: .24, light: .72 },
  M33: { normal: [-.51, .49, .71], arms: 3, twist: 3.85, scatter: .61, bulge: .08, light: 1.2 },
};

const vertexShader = `
  attribute vec4 light;
  uniform float span;
  uniform float strength;
  varying vec3 tint;
  varying float mist;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    float f = fract(light.w * 2.);
    mist = step(.5, light.w);
    float size = mix(.009 + .036 * pow(f, 10.), .065 + .104 * f, mist);
    gl_PointSize = clamp(span * size, 1.25, 94.);
    float energy = mix(.09 + .76 * f, .028, mist);
    float fade = smoothstep(1., 14., span) * mix(.3, 1., smoothstep(5., 95., span));
    tint = light.rgb * (strength * energy * fade);
  }`;
const fragmentShader = `
  varying vec3 tint;
  varying float mist;
  void main() {
    vec2 p = gl_PointCoord * 2. - 1.;
    float r = dot(p, p);
    if (r > 1.) discard;
    float glow = exp(-5.5 * r);
    float star = .32 * glow + .95 * exp(-33. * r);
    gl_FragColor = vec4(tint, mix(star, glow, mist));
  }`;

export function makeCloud(item, index) {
  const disc = discs[item.id], cloud = item.kind === 'cloud';
  const n = disc ? 45000 : cloud ? 8500 : 4700;
  const vertices = new Float32Array(n * 3);
  const light = new Uint8Array(n * 4);
  let seed = 75 + index * 187;
  const rnd = () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296;
  const spread = () => rnd() + rnd() + rnd() - 1.5;
  const color = new T.Color();
  const milky = item.id === 'MW';
  const andromeda = item.id === 'M31';
  for (let i = 0; i < n; i++) {
    let x, y, z, tint, energy = 1;
    if (disc && rnd() >= disc.bulge) {
      // Mix a diffuse old population with younger knots along the arms.
      const r = Math.sqrt(rnd()) * (.42 + .78 * rnd());
      const branch = Math.floor(rnd() * disc.arms);
      const theta = branch * Math.PI * 2 / disc.arms;
      const ripple = .17 * Math.sin(r * 16 + theta) + .064 * Math.sin(r * 43 - theta);
      const arm = theta + Math.log(.22 + r) * disc.twist + ripple;
      const lane = rnd() < (andromeda ? .44 : .56);
      const split = .49 * Math.sin(12 * r + theta) * T.MathUtils.smoothstep(r, .25, .65);
      const angle = arm + (lane ? spread() * disc.scatter + (rnd() < .32 ? split : 0) : rnd() * 2 * Math.PI);
      x = r * Math.cos(angle) + spread() * .034;
      z = r * Math.sin(angle) + spread() * .034;
      y = spread() * (lane ? .034 : .085) + .021 * Math.sin(angle) * r * r;
      const hot = rnd();
      const knot = Math.sin(42 * r + theta) + .7 * Math.sin(94 * r - theta) + .55 * Math.cos(angle * 13);
      tint = r < .22 + hot * .12 ? 0xffe1bf : !lane ? (hot < .55 ? 0xc5c5ef : 0xffe3d5) :
        hot < .28 && knot > .53 ? 0xfe75aa : hot < .35 ? 0xeadbff : 0x8ab1ff;
      const inner = T.MathUtils.smoothstep(r, .14, .54);
      const outer = 1 - T.MathUtils.smoothstep(r, .76, 1.16);
      energy = lane ? (.19 + inner * .69) * (.87 + .34 * knot) : .53 + .15 * knot;
      energy *= outer;
    } else if (cloud) {
      const bar = item.id === 'LMC' && rnd() < .28;
      const a = rnd() * 2 * Math.PI;
      const r = Math.sqrt(rnd()) * (.32 + .59 * rnd());
      x = bar ? spread() * .73 : Math.cos(a) * r + .16 * Math.sin(3 * a + index);
      z = bar ? spread() * .12 : Math.sin(a) * r * .76 + .14 * Math.cos(9 * x + index);
      y = spread() * .23 + .09 * x;
      tint = bar ? 0xffdfbe : rnd() < .08 ? 0xff8fad : rnd() < .4 ? 0xeeeaff : 0x9fbfff;
      energy = bar ? .72 : .64 + .36 * Math.cos(20 * z + index) ** 2;
    } else {
      const radius = disc ? .067 + rnd() * (andromeda ? .36 : .235) : .12 + rnd() * .97;
      x = radius * spread() * (milky ? 1.97 : 1);
      y = radius * spread() * (milky ? .49 : .68);
      z = radius * spread() * (milky ? .55 : .88);
      tint = rnd() < .24 ? 0xfff4e2 : 0xffce94;
      energy = disc ? .51 : 1;
    }
    vertices[3 * i] = x;
    vertices[3 * i + 1] = y;
    vertices[3 * i + 2] = z;
    color.setHex(tint).multiplyScalar(Math.min(1, energy) * 255);
    light[4 * i] = color.r;
    light[4 * i + 1] = color.g;
    light[4 * i + 2] = color.b;
    // The high bit selects a soft, extended halo. The rest control its size.
    light[4 * i + 3] = (rnd() < (disc ? .37 : .22) ? 128 : 0) + rnd() * 127;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(vertices, 3));
  geometry.setAttribute('light', new T.BufferAttribute(light, 4, true));
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { span: { value: 1 }, strength: { value: disc?.light ?? (cloud ? 2 : 3.4) } },
    vertexShader, fragmentShader,
  });
  const mesh = new T.Points(geometry, material);
  mesh.scale.setScalar(item.radius);
  if (disc) {
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...disc.normal).normalize());
  } else {
    mesh.rotation.set(.21 + index * .17, index * .37, -.23);
  }
  mesh.position.fromArray(toGroup(item));
  return mesh;
}
