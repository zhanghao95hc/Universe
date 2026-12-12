import {
  AdditiveBlending,
  BufferAttribute,
  Data3DTexture,
  Group,
  InstancedBufferGeometry,
  LinearFilter,
  MathUtils,
  Points,
  RedFormat,
  RepeatWrapping,
  ShaderMaterial,
  Sphere,
  Vector3,
} from 'three';
import { SUN_X } from './stellar-data.js';
import { barAngle, spiralPhase } from './galaxy-mist.js';

// Illustrative structure only. Each power of two uses an immutable 3D grid.
// Two neighbouring grids overlap, so zooming never replaces a visible cell.
// The 5³ instances slide by whole cells only after their border has faded.
const CELLS = 5 ** 3;
const FIELD = 384;
const CLUSTERS = 4;
const MEMBERS = 56;
const WISPS = 12;
const PARTICLES = FIELD + CLUSTERS * (MEMBERS + WISPS);

export function turbulence() {
  const side = 32;
  const bytes = new Uint8Array(side ** 3);
  let state = 11087;
  for (let i = 0; i < bytes.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    bytes[i] = state >>> 24;
  }
  const texture = new Data3DTexture(bytes, side, side, side);
  texture.format = RedFormat;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

const vertexShader = `
  uniform float pixels;
  uniform float pixelRatio;
  uniform float cellSize;
  uniform float focusDistance;
  uniform float strength;
  uniform vec3 focus;
  uniform int octave;
  varying vec4 light;
  varying vec4 cloud;
  varying float spike;
  ${spiralPhase}

  // Unsigned mixing is stable at negative coordinates and across zoom levels.
  vec3 random3(uvec3 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return vec3(v >> 8u) / 16777216.0;
  }

  void main() {
    gl_Position = vec4(2., 2., 2., 1.);
    gl_PointSize = 1.;
    int i = gl_InstanceID;
    vec3 grid = floor(focus / cellSize + 0.5) + vec3(i % 5, (i / 5) % 5, i / 25) - 2.;
    vec3 relative = grid - focus / cellSize;
    float cellFade = 1. - smoothstep(2.04, 2.49, length(relative));
    if (cellFade <= 0.) return;
    int id = int(position.x);
    int n = id - ${FIELD};
    bool gas = n >= ${CLUSTERS * MEMBERS};
    int cluster = gas ? (n - ${CLUSTERS * MEMBERS}) / ${WISPS} : n / ${MEMBERS};
    // Give adjacent cells disjoint per-particle keys, including along Z
    // where cluster IDs are added. This avoids repeating clusters in rows.
    uvec3 seed = uvec3(ivec3(grid)) * uvec3(73471u, 19391u, 83477u)
      + uvec3(uint(octave) * 747796405u);
    vec3 p = random3(seed + uvec3(uint(id + 1), 0u, 0u));
    vec3 m = random3(seed + uvec3(0u, uint(id + 1), 12451u));
    vec3 local = p - .5;
    float nebula = m.z;
    if (n >= 0) {
      uvec3 key = seed + uvec3(3613u, 103u, uint(cluster));
      vec3 knot = random3(key);
      vec3 traits = random3(key + 19u);
      vec3 axis = normalize(random3(key + 5u) - .5);
      vec3 bend = normalize(random3(key + 7u) - .5);
      float t = (gas ? float(n % ${WISPS}) / ${WISPS - 1}.0 : m.z) - .5;
      float spread = .35 + .64 * traits.y;
      vec3 strand = t * axis * .85 + bend * sin(t * 7. + traits.z * 5.) * .094;
      local = (knot - .5) * .96 + spread * (strand + local * (gas ? .11 : .23));
      nebula = traits.x;
    }
    float border = 1. - smoothstep(1.23, 1.91, length(relative + local));
    if (border <= 0.) return;
    vec3 world = (grid + local) * cellSize;
    vec4 mv = modelViewMatrix * vec4(world, 1.);
    float depth = -mv.z / focusDistance;
    if (depth <= .13 || depth > 2.4) return;
    vec4 clip = projectionMatrix * mv;
    float edgeDistance = max(abs(clip.x), abs(clip.y)) / clip.w;
    if (edgeDistance >= 1.) return;

    float radius = length(world.xz);
    float azimuth = atan(world.z, world.x);
    float phase = spiralPhase(radius, azimuth);
    float arm = exp(-3.7 * abs(sin(phase * 2.)));
    float core = 1. - smoothstep(.4, 2.45, radius * (1. + .6 * abs(sin(azimuth - (${barAngle})))));
    float plane = exp(-abs(world.y) / (.22 + .23 * core));
    float edge = 1. - smoothstep(7.35, 9.25, radius);
    float density = .18 + edge * (.49 + .29 * arm + .28 * core) * (.32 + .68 * plane);
    float shade = smoothstep(.13, .67, depth) * (1. - smoothstep(1.42, 2.4, depth));
    float intensity = cellFade * border * strength * shade * density;
    vec3 tint;
    cloud = vec4(0.);
    spike = 0.;
    if (gas) {
      float diameter = cellSize * (.19 + .34 * m.x);
      float projected = pixels * .5 * projectionMatrix[1][1] / -mv.z;
      gl_PointSize = min(255. * pixelRatio, diameter * projected);
      cloud.xyz = (local + mod(grid, 7.)) * .35;
      cloud.w = gl_PointSize / (projected * cellSize) * .35;
      vec3 cold = mix(vec3(.12, .37, 1.), vec3(.49, .27, .91), nebula);
      cold = mix(cold, vec3(.97, .24, .54), smoothstep(.76, 1., nebula));
      tint = mix(cold, vec3(1., .52 + .26 * nebula, .28), core * .9);
      // A WebGL point is clipped when its centre leaves the viewport.
      intensity *= 1. - smoothstep(.79, 1., edgeDistance);
      intensity *= (.074 + .14 * m.y) * (.59 + .41 * plane);
    } else {
      float energy = pow(m.x, 7.);
      spike = smoothstep(.992, .9998, m.x);
      float resolution = clamp(sqrt(pixels / (pixelRatio * 650.)), 1., 1.42);
      gl_PointSize = pixelRatio * resolution * (1.8 + 3.25 * energy + 10. * spike)
        * clamp(1. / sqrt(depth), .8, 1.35);
      vec3 blue = mix(vec3(.39, .63, 1.), vec3(.91, .89, 1.), m.y);
      vec3 warm = mix(vec3(1., .57, .32), vec3(1., .95, .76), m.y);
      tint = mix(blue, warm, step(nebula, .18 + .62 * core));
      intensity *= .36 + .68 * energy + .52 * spike;
    }
    light = vec4(tint, intensity);
    gl_Position = clip;
  }`;

const fragmentShader = `
  uniform highp sampler3D turbulence;
  uniform float galaxyOpacity;
  varying vec4 light;
  varying vec4 cloud;
  varying float spike;
  void main() {
    vec2 p = gl_PointCoord * 2. - 1.;
    float r2 = dot(p,p);
    if (r2 > 1.) discard;
    float energy;
    vec3 tint = light.rgb;
    if (cloud.w > 0.) {
      // Sample in the galaxy's basis, so filaments turn with the cloud.
      vec3 uv = cloud.xyz + vec3(p.x, -p.y, 0.) * mat3(viewMatrix) * cloud.w * .5;
      float low = texture(turbulence, uv).r;
      float mid = texture(turbulence, uv * 2.37 + low * .08).r;
      float high = texture(turbulence, uv * 6.5 + mid * .067).r;
      float gas = low * .5 + mid * .33 + high * .17;
      float dust = 1. - smoothstep(.0, .14, abs(gas - .46));
      energy = exp(-4.5 * r2) * (1. - r2) * (.18 + gas * 1.9) * (1. - .76 * dust);
      tint = mix(tint, vec3(.74, .89, 1.), smoothstep(.59, .84, gas) * .38);
    } else {
      energy = exp(-5.8 * r2) + .09 * exp(-1.8 * r2);
      if (spike > 0.) {
        float beams = exp(-52. * min(abs(p.x), abs(p.y))) * (1. - sqrt(r2));
        energy = mix(energy, 1.18 * exp(-31. * r2) + .15 * exp(-3. * r2) + .46 * beams, spike);
      }
    }
    gl_FragColor = vec4(tint, galaxyOpacity * min(1., light.a * energy));
  }`;

export function createDetails(shared, beforeDraw) {
  const group = new Group();
  group.name = '银盘局部结构示意';
  group.visible = false;
  const texture = turbulence();
  const focus = new Vector3();
  const sun = new Vector3(SUN_X, 0, 0);
  for (let i = 0; i < 2; i++) {
    const geometry = new InstancedBufferGeometry();
    // Keep an active divisor-zero attribute for WebGL instanced drawing.
    // The vertex seed never changes while flying.
    const seeds = new Uint16Array(PARTICLES * 3);
    for (let j = 0; j < PARTICLES; j++) seeds[j * 3] = j;
    geometry.setAttribute('position', new BufferAttribute(seeds, 3));
    geometry.instanceCount = CELLS;
    geometry.boundingSphere = new Sphere(new Vector3(), 1);
    const material = new ShaderMaterial({
      uniforms: {
        ...shared,
        focus: { value: focus },
        cellSize: { value: 1 },
        strength: { value: 0 },
        octave: { value: 0 },
        turbulence: { value: texture },
      },
      vertexShader,
      fragmentShader,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const layer = new Points(geometry, material);
    layer.name = '局部星云与星团 ' + i;
    layer.renderOrder = 4;
    layer.frustumCulled = false;
    layer.raycast = () => {};
    layer.onBeforeRender = beforeDraw;
    group.add(layer);
  }
  function update(center, stops, enabled) {
    const fade = MathUtils.smoothstep(stops, 0.75, 2.9);
    group.visible = enabled && fade > 0;
    if (!group.visible) return;
    focus.copy(center);
    const distance = shared.focusDistance.value;
    const level = Math.log2(2 / distance);
    const base = Math.floor(level);
    const mix = MathUtils.smoothstep(level - base, 0, 1);
    const solar = 1 - MathUtils.smoothstep(focus.distanceTo(sun), 0.12, 0.82);
    const compensation = 1 + 0.68 * (1 - MathUtils.smoothstep(stops, 2.5, 5.5));
    const brightness = fade * compensation * (1 - solar * 0.79);
    for (let i = 0; i < 2; i++) {
      const layer = group.children[i];
      const uniforms = layer.material.uniforms;
      const size = 2 ** -(base + i);
      const weight = i ? mix : 1 - mix;
      layer.visible = weight > 0;
      uniforms.octave.value = base + i;
      uniforms.cellSize.value = size;
      uniforms.strength.value = brightness * weight * ((size * 2) / distance) ** 1.14;
    }
  }
  return { group, update, turbulence: texture, dispose: () => texture.dispose() };
}
