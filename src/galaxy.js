import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  MathUtils,
  NormalBlending,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { gaiaLayer } from './gaia.js';
import { readCatalog, STAR_COUNT, SUN_X } from './stellar-data.js';
import { createDetails } from './galaxy-detail.js';
import { armAngle, barAngle, createMist } from './galaxy-mist.js';
import { GALAXY_RADIUS } from './galactic-zoom.js';
import { parsecsToScene } from './exo-atlas.js';

// The binary uses 1/8 magnitude steps. Its clamped eleven-magnitude
// display range therefore has just 89 distinct luminosity values.
const LEVELS = 88;
const OVERVIEW_CUTOFF = 0.79;
const REVEAL_WIDTH = 0.13;
const DISC_END = Math.log2(12);

// Counting sort once, faintest first. Draw a suffix of this index as the
// field narrows, without moving a single position, tint or metric on zoom.
function indexByLuminosity(geometry, metrics) {
  const ends = new Uint32Array(LEVELS + 1);
  const indices = new Uint32Array(STAR_COUNT);
  const bucket = (i) => Math.round(metrics[i * 2] * LEVELS);
  for (let i = 0; i < STAR_COUNT; ++i) ++ends[bucket(i)];
  let start = 0;
  for (let i = 0; i < ends.length; ++i) {
    const count = ends[i];
    ends[i] = start;
    start += count;
  }
  for (let i = 0; i < STAR_COUNT; ++i) indices[ends[bucket(i)]++] = i;
  geometry.setIndex(new BufferAttribute(indices, 1));
  return (cutoff) => {
    const first = cutoff < 0 ? 0 : ends[Math.floor(cutoff * LEVELS)];
    geometry.setDrawRange(first, STAR_COUNT - first);
  };
}

// All layers use real XYZ positions. Haze and dust use wide Gaussian splats.
// Resolved stars have a tight luminous core, with faint diffraction spikes
// only on the brightest points. No full-screen bloom pass or texture atlas.
const vertexShader = `
  attribute vec3 tint;
  attribute vec2 metric;
  varying vec4 radiance;
  varying float sparkle;
  uniform float pixels;
  uniform float pixelRatio;
  uniform float time;
  uniform float exposure;
  uniform float localView;
  uniform float focusDistance;
  uniform float discOpacity;
  uniform float cutoff;
  uniform float closeUp;
  uniform float sunStrength;
  uniform float catalogStrength;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float scale = pixels * 0.5 * projectionMatrix[1][1] / max(0.01, -mv.z);
    float projected = scale / (37.0 * pixelRatio);
    // Relative to the orbit target, so the depth fade follows panning too.
    float depth = -mv.z / focusDistance;
    sparkle = 0.0;
    #ifdef CATALOG
      float luminosity = metric.x;
      float density = smoothstep(0.0, 330.0, metric.y);
      float bright = smoothstep(0.32, 0.96, luminosity);
      float detail = mix(0.16, 1.0, density) + 0.35 * bright;
      float apparent = clamp(0.35 + projected / 14.0, 0.6, 2.0);
      float visibility = 1.0;
      if (localView < 0.5) {
        // Every extra bin starts fully transparent at the draw-range edge.
        float reveal = luminosity >= ${OVERVIEW_CUTOFF}
          ? 1.0 : smoothstep(cutoff, cutoff + ${REVEAL_WIDTH}, luminosity);
        float depthFade = smoothstep(0.12, 0.52, depth) * (1.0 - smoothstep(1.36, 2.45, depth));
        if (depthFade == 0.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 1.0;
          radiance = vec4(0.0);
          return;
        }
        apparent = min(apparent, 0.8);
        // Resolve the intrinsically faint nearby stars without enlarging
        // background points enough to compete with selectable host stars.
        detail = mix(detail, 0.62 + 0.38 * bright, closeUp);
        visibility = reveal * depthFade * mix(0.27, 0.42, discOpacity);
      }
      gl_PointSize = pixelRatio * (1.6 + closeUp + 3.5 * bright * bright) * apparent;
      float alpha = min(1.0, detail * (0.52 + bright) * apparent);
      radiance = vec4(tint * (0.52 + 0.48 * bright), alpha * visibility * catalogStrength);
    #elif defined(CLOUD)
      float cap = mix(85.0, 175.0, discOpacity);
      gl_PointSize = clamp(metric.x * scale, 1.0, cap * pixelRatio);
      radiance = vec4(tint, metric.y * exposure * discOpacity * smoothstep(0.1, 0.5, depth));
    #else
      float diameter = clamp(projected, 0.44, 3.6);
      gl_PointSize = max(1.0, metric.x * pixelRatio * pow(diameter, 0.65));
      sparkle = smoothstep(5.0, 10.0, metric.x);
      float twinkle = 1.0 + sparkle * 0.13 * sin(time * 1.35 + position.x * 19.0);
      radiance = vec4(tint, metric.y * exposure * twinkle * min(1.45, pow(diameter, 0.64)));
      #ifdef STAR
        radiance.a *= discOpacity * smoothstep(0.1, 0.5, depth);
      #elif defined(SUN)
        radiance.a *= sunStrength;
      #endif
    #endif
  }`;

const fragmentShader = `
  varying vec4 radiance;
  varying float sparkle;
  uniform float tileOpacity;
  uniform float galaxyOpacity;
  void main() {
    vec2 p = abs(gl_PointCoord * 2.0 - 1.0);
    float q = dot(p, p);
    if (q > 1.0) discard;
    #ifdef CLOUD
      float falloff = exp(-4.8 * q) * (1.0 - q);
    #else
      float falloff = exp(-5.9 * q) + 0.09 * exp(-1.7 * q);
      if (sparkle > 0.0) {
        falloff = mix(falloff, 1.15 * exp(-41.0*q) + 0.12 * exp(-3.0*q)
          + 0.36 * exp(-46.0 * min(p.x, p.y)) * (1.0 - sqrt(q)), sparkle);
      }
    #endif
    // Fade after clamping so the bright solar core dims with the other layers.
    gl_FragColor = vec4(radiance.rgb, tileOpacity * galaxyOpacity * min(1.0, radiance.a * falloff));
  }`;

function layer(name, data, uniforms, order, mode, blend = AdditiveBlending) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('tint', new BufferAttribute(data.colors, 3, true));
  geometry.setAttribute('metric', new BufferAttribute(data.metrics, 2));
  const material = new ShaderMaterial({
    uniforms,
    defines: { [mode]: 1 },
    vertexShader,
    fragmentShader,
    depthWrite: false,
    transparent: true,
    blending: blend,
    toneMapped: false,
  });
  const points = new Points(geometry, material);
  points.name = name;
  points.raycast = () => {};
  points.renderOrder = order;
  return points;
}

function points(count) {
  const positions = new Float32Array(count * 3);
  const colors = new Uint8Array(count * 3);
  const metrics = new Float32Array(count * 2);
  let i = 0;
  return {
    positions,
    colors,
    metrics,
    add(x, y, z, color, diameter, opacity) {
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      colors[i * 3] = color >> 16;
      colors[i * 3 + 1] = color >> 8;
      colors[i * 3 + 2] = color;
      metrics[i * 2] = diameter;
      metrics[i * 2 + 1] = opacity;
      ++i;
    },
  };
}

// Share the arm spines with the small top-down locator.
export { armAngle };

function milkyWay(uniforms) {
  const disc = new Group();
  disc.name = '银河系结构示意';
  let seed = 15937;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  const normal = () => (random() + random() + random() + random() - 2) * 1.73;
  const pick = (colors) => colors[Math.floor(random() * colors.length)];
  const cold = [0x92baff, 0x6091ff, 0x6cb7ff, 0xc2cbff, 0xd6ddff, 0xae9dff];
  const warm = [0xffbd85, 0xffd8ac, 0xffede4, 0xffbe94, 0xffe9cd];
  const haze = [0x375abf, 0x3a84e5, 0x6d52cd, 0x4265d2, 0x98beff];
  const diskCount = 34000,
    barCount = 14500,
    armCount = 65000;
  const stars = points(diskCount + barCount + armCount);
  const clouds = points(2250 + 750 + 4800 + 480);
  const dust = points(3500);
  const knots = points(480 * 28);

  function star(x, y, z, tint, energy) {
    const square = random() ** 2;
    const fourth = square * square;
    const intensity = fourth * fourth;
    const bright = random() < 0.0013;
    const size = 1.1 + 1.48 * intensity + (bright ? 14.5 : 0);
    stars.add(x, y, z, tint, size, (bright ? 2.48 : 0.12 + 0.35 * intensity) * energy);
  }

  // A thick, faint stellar disc supports the younger, thinner spiral arms.
  for (let i = 0; i < diskCount + 2250; ++i) {
    const r = 8.3 * Math.sqrt(random()) * (0.55 + 0.5 * random());
    const a = random() * 2 * Math.PI;
    const x = r * Math.cos(a),
      z = r * Math.sin(a);
    const y = normal() * (0.17 + 0.23 * random());
    if (i < diskCount) star(x, y, z, pick(random() < 0.3 ? warm : cold), 0.46);
    else clouds.add(x, y, z, r < 2.4 ? 0xfcb283 : 0x6a79ba, 0.65 + random() * 1.6, 0.023);
  }

  // A tilted bar with a rounder spheroid inside it. Tapering the resolved
  // stars near the centre leaves colour in the core when viewed edge-on.
  const ca = Math.cos(barAngle),
    sa = Math.sin(barAngle);
  for (let i = 0; i < barCount + 750; ++i) {
    const along = normal() * 0.97,
      across = normal() * 0.43;
    const x = along * ca - across * sa,
      z = along * sa + across * ca;
    const y = normal() * (0.12 + 0.2 * Math.exp(-along * along));
    const r2 = along * along + across * across;
    if (i < barCount) star(x, y, z, pick(warm), 0.19 + 0.26 * Math.min(1, r2));
    else clouds.add(x, y, z, r2 < 0.72 ? 0xffbe92 : 0xe88165, 0.48 + 0.95 * random(), 0.015);
  }

  // Two main logarithmic arms, two shorter branches and the local spur.
  // Low-frequency waves bend the spine. Clustering follows the same spine
  // across the blue emission, dark dust lanes and pink star-forming knots.
  const total = armCount + 4800 + 3500 + 480;
  for (let i = 0; i < total; ++i) {
    const arm = random() < 0.046 ? 4 : (random() < 0.64 ? 0 : 1) + (random() < 0.5 ? 2 : 0);
    const branch = arm % 2;
    const r =
      arm === 4
        ? SUN_X + normal() * 0.54
        : 1.51 + branch * 0.81 + random() * (6.45 - branch * 1.27) + 0.16 * normal();
    const isDust = i >= armCount + 4800 && i < total - 480;
    const jitter = (isDust ? 0.11 : 0.24) + random() ** 2 * (isDust ? 0.11 : 0.63);
    const a = armAngle(arm, r) + ((normal() * jitter + (isDust ? 0.61 : 0)) * 1.5) / r;
    const x = r * Math.cos(a),
      z = r * Math.sin(a),
      y = normal() * (isDust ? 0.068 : 0.12);
    const taper = Math.min(1, Math.max(0.05, (8 - r) / 1.45), Math.max(0.08, (r - 1.28) / 0.95));
    const armStrength = MathUtils.smoothstep(r, 1.88, 5.48);
    const energy = taper * (0.66 + 0.32 * Math.sin(r * 7.5 - arm * 5)) * (branch ? 0.88 : 0.94);
    if (i < armCount) {
      star(x, y, z, pick(random() < 0.07 + 0.21 * (1 - armStrength) ? warm : cold), energy);
    } else if (i < armCount + 4800) {
      clouds.add(x, y, z, pick(r < 3 ? warm : haze), 0.41 + random() * 0.89, 0.028 * energy);
    } else if (isDust) {
      dust.add(x, y, z, 0x241530, 0.12 + 0.46 * random(), 0.32 * energy);
    } else {
      const pink = random() < 0.26;
      const color = pink ? 0xff2599 : pick(r < 2.6 ? warm : cold);
      const strength = (0.21 + 1.07 * armStrength) * energy;
      clouds.add(x, y, z, pink ? 0xe700aa : 0x4d93ff, 0.71, (pink ? 0.38 : 0.22) * strength);
      for (let k = 0; k < 28; ++k) {
        const spread = 0.034 + random() * 0.097;
        knots.add(
          x + spread * normal(),
          y + spread * normal(),
          z + spread * normal(),
          color,
          1.32 + random() ** 6 * 6.4,
          (0.09 + 0.58 * random()) * strength,
        );
      }
    }
  }

  disc.add(createMist(uniforms));
  disc.add(layer('银盘与棒核', clouds, uniforms, 1, 'CLOUD'));
  disc.add(layer('旋臂与恒星', stars, uniforms, 2, 'STAR'));
  disc.add(layer('尘埃带', dust, uniforms, 3, 'CLOUD', NormalBlending));
  disc.add(layer('星团', knots, uniforms, 4, 'STAR'));
  return disc;
}

export function createGalaxy({ onCatalog = () => {}, onStars, invalidate=()=>{}, starBuffer } = {}) {
  const group = new Group();
  const sunPosition = new Vector3(SUN_X, 0, 0);
  const uniforms = {
    time: { value: 0 },
    pixels: { value: 720 },
    exposure: { value: 1 },
    pixelRatio: { value: 1 },
    localView: { value: 0 },
    focusDistance: { value: 27 },
    tileOpacity: { value: 1 },
    galaxyOpacity: { value: 1 },
    discOpacity: { value: 1 },
    cutoff: { value: OVERVIEW_CUTOFF },
    closeUp: { value: 0 },
    sunStrength: { value: 1 },
    catalogStrength: { value: 1 },
  };
  const details = createDetails(uniforms, beforeDraw);
  uniforms.turbulence = { value: details.turbulence };
  const disc = milkyWay(uniforms);
  const origin = new Vector3();
  const size = new Vector2();
  function beforeDraw(renderer, scene, camera) {
    uniforms.pixels.value = renderer.getDrawingBufferSize(size).y;
    uniforms.pixelRatio.value = renderer.getPixelRatio();
    const inclination = Math.abs(camera.matrixWorld.elements[9]);
    uniforms.exposure.value = Math.min(1.16, 0.24 + 1.16 * inclination);
  }
  for (const child of disc.children) child.onBeforeRender = beforeDraw;
  const sun = points(1);
  sun.add(SUN_X, 0, 0, 0xffca71, 15, 1.35);
  const beacon = layer('太阳', sun, uniforms, 6, 'SUN');
  beacon.onBeforeRender = beforeDraw;
  group.add(disc, details.group, beacon);
  const gaia=gaiaLayer(data=>{
    const mesh=layer('Gaia DR3',data,{...uniforms,tileOpacity:{value:0}},4,'CATALOG',NormalBlending);
    mesh.onBeforeRender=beforeDraw;
    return mesh;
  },invalidate);
  group.add(gaia.group);

  let catalog, setCatalogRange;
  const request = new AbortController();
  const url = (import.meta.env?.BASE_URL ?? '/') + 'catalog/hyg-v41.bin';
  let loading = false;
  async function loadCatalog() {
    if (loading || catalog || request.signal.aborted) return;
    loading = true;
    onCatalog({ state: 'loading', count: 0 });
    try {
      let buffer = starBuffer;
      if (!buffer) {
        const response = await fetch(url, { signal: request.signal });
        if (!response.ok) throw new Error(`HYG ${response.status}`);
        buffer = await response.arrayBuffer();
      }
      if (request.signal.aborted) return;
      const data = readCatalog(buffer);
      onStars?.(buffer);
      catalog = layer('HYG 4.1', data, uniforms, 5, 'CATALOG', NormalBlending);
      catalog.visible = uniforms.galaxyOpacity.value > 0 && uniforms.catalogStrength.value > 0;
      setCatalogRange = indexByLuminosity(catalog.geometry, data.metrics);
      setCatalogRange(uniforms.cutoff.value);
      catalog.onBeforeRender = beforeDraw;
      group.add(catalog);
      onCatalog({ state: 'ready', count: STAR_COUNT });
    } catch {
      starBuffer = null;
      if (!request.signal.aborted) onCatalog({ state: 'error', count: 0 });
    } finally {
      loading = false;
    }
  }
  loadCatalog();

  function update({ time, distance, catalogOnly, zoom = 1, opacity = 1, center = origin }) {
    const magnification = Number.isFinite(zoom) ? Math.max(1, zoom) : 1;
    const stops = Math.log2(magnification);
    uniforms.time.value = time;
    uniforms.galaxyOpacity.value = Number.isFinite(opacity) ? MathUtils.clamp(opacity, 0, 1) : 1;
    uniforms.localView.value = catalogOnly ? 1 : 0;
    uniforms.focusDistance.value =
      Number.isFinite(distance) && distance > 0 ? distance : 27 / magnification;
    uniforms.discOpacity.value = (1 - MathUtils.smoothstep(stops, 0, DISC_END)) / magnification ** 0.42;
    // Leave group.visible to the scene controller, even when fully faded.
    const visible = uniforms.galaxyOpacity.value > 0;
    // An edge-on camera can line up with the Sun even when exploring a
    // completely different region. Cull the HYG sphere there as well.
    const offset = center.distanceTo(sunPosition);
    const radius = GALAXY_RADIUS / magnification;
    gaia.update(center,catalogOnly?1000:radius/parsecsToScene(1));
    uniforms.sunStrength.value = catalogOnly ? 1 : 1 - MathUtils.smoothstep(offset / radius, 1, 1.39);
    uniforms.catalogStrength.value = catalogOnly
      ? 1
      : 1 - MathUtils.smoothstep((offset - parsecsToScene(1000)) / radius, 1.4, 2);
    beacon.visible = visible && uniforms.sunStrength.value > 0;
    if (catalog) catalog.visible = visible && uniforms.catalogStrength.value > 0;
    disc.visible = visible && !catalogOnly && uniforms.discOpacity.value > 0;
    details.update(center, stops, visible && !catalogOnly);
    uniforms.closeUp.value = catalogOnly ? 0 : MathUtils.smoothstep(stops, 4, 8);
    uniforms.cutoff.value = catalogOnly
      ? -REVEAL_WIDTH
      : Math.max(-REVEAL_WIDTH, OVERVIEW_CUTOFF - 0.04 * stops ** 2);
    setCatalogRange?.(uniforms.cutoff.value);
  }

  function dispose() {
    gaia.dispose();
    request.abort();
    details.dispose();
    catalog = null;
    setCatalogRange = null;
    group.traverse((child) => {
      child.geometry?.dispose();
      child.material?.dispose();
    });
    group.clear();
  }
  return {
    group,
    retryCatalog: loadCatalog,
    sunPosition,gaia,
    get sunStrength() {
      return uniforms.sunStrength.value;
    },
    animate(time) {
      uniforms.time.value = time;
    },
    update,
    dispose,
  };
}
