import * as T from 'three';
import { toGalaxyPosition } from './stellar-data.js';
import { starNames } from './constellation-names.js';

// HYG proper names and their archive host identifiers. Do not guess by proximity.
const pairs = [
  ['Proxima Cen', 'Proxima Centauri', '比邻星'],
  ["Barnard's star", "Barnard's Star", '巴纳德星'],
  ['alf Tau', 'Aldebaran', '毕宿五'],
  ['HD 62509', 'Pollux', '北河三'],
  ['KOI-351', 'Kepler-90', '开普勒90'],
];
const aliases = new Map(pairs.map(([name, en, cn]) => [name, { en, cn }]));
export const exoId = (name) => 'exo:' + name;
export const preferred = ['Proxima Cen', 'TRAPPIST-1', 'KOI-351'];
export const shortName = (h) =>
  h.name === 'KOI-351' ? 'Kepler-90' : h.starName || aliases.get(h.name)?.cn || h.name;
export const lightYears = (h) =>
  h.dist == null
    ? '距离未知'
    : prefix(h, 'dist') +
      (h.dist * 3.26156).toLocaleString('zh-CN', { maximumFractionDigits: h.dist < 50 ? 2 : 0 }) +
      ' 光年';
export const fmt = (n) => n.toLocaleString('zh-CN');
export const parsecsToScene = (pc) => (pc * 3.26156) / 6250;
const prefix = (r, k) =>
  r.limits?.[k] === 1 ? '≤' : r.limits?.[k] === -1 ? '≥' : r.calculated?.includes(k) ? '约 ' : '';
export function metric(r, k, unit) {
  return r[k] == null
    ? ''
    : prefix(r, k) + r[k].toLocaleString('zh-CN', { maximumSignificantDigits: 5 }) + ' ' + unit;
}
export function positionFor(h) {
  if (!(h.dist > 0) || !Number.isFinite(h.ra) || !Number.isFinite(h.dec)) return null;
  const ra = (h.ra * Math.PI) / 180,
    dec = (h.dec * Math.PI) / 180,
    r = h.dist * Math.cos(dec);
  return toGalaxyPosition(r * Math.cos(ra), r * Math.sin(ra), h.dist * Math.sin(dec));
}
const clean = (s) =>
  s
    .toLowerCase()
    .replace(/开普勒/g, 'kepler')
    .replace(/[-\s'’_.]/g, '');
export function buildAtlas(data) {
  const aliasesByStar = new Map();
  const hosts = new Map();
  // Match the sky's exact HIP rule. A shared identifier cannot disambiguate
  // multiple hosts in a binary system.
  const hipCounts = new Map();
  for (const { hip } of data.systems)
    if (hip) hipCounts.set(hip, (hipCounts.get(hip) || 0) + 1);
  const all = data.systems
    .map((h) => {
      const alias = aliases.get(h.name);
      const hip = /^HIP (\d+)$/.exec(h.hip)?.[1];
      const starName = hip && hipCounts.get(h.hip) === 1 ? starNames[hip] : undefined;
      const hostKeys = new Set(
        [h.name, starName, alias?.cn, alias?.en, h.hip, h.hd].filter(Boolean).map(clean),
      );
      // Some planets have an archive name unrelated to the host's designation.
      // Keep the original name as the scene id while indexing common aliases.
      const names = new Map();
      for (const planet of h.planets) {
        if (!planet.letter) continue;
        const letter = clean(planet.letter);
        for (const prefix of hostKeys) names.set(prefix + letter, planet);
      }
      for (const planet of h.planets) names.set(clean(planet.name), planet);
      for (const name of hostKeys) names.delete(name);
      const item = {
        ...h,
        id: exoId(h.name),
        position: positionFor(h),
        key: [...hostKeys, ...names.keys()],
        planetNames: names,
        starName,
        alias,
      };
      hosts.set(item.id, item);
      if (alias) aliasesByStar.set(alias.en, item);
      return item;
    })
    .sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity) || a.name.localeCompare(b.name));
  const placed = all.filter((h) => h.position);
  const featured = preferred.map((n) => hosts.get(exoId(n))).filter(Boolean);
  const byCount = [...all].sort((a, b) => b.planets.length - a.planets.length);
  function search(query = '', filter = 'near') {
    const typed = query.trim();
    const q = clean(typed);
    const pool = filter === 'multi' ? byCount : all;
    const result = [],
      starts = [],
      exact = [],
      literal = [];
    for (const h of pool) {
      if (
        (filter === 'multi' && h.planets.length < 2) ||
        (filter === 'unknown' && h.position) ||
        (filter === 'imaged' && !h.planets.some((p) => p.method === 'Imaging'))
      )
        continue;
      if (!q) result.push(h);
      // Case distinguishes the planet 55 Cnc b from the host 55 Cnc B.
      else if (h.key.includes(q)) {
        if (h.name === typed || h.planets.some((p) => p.name === typed)) literal.push(h);
        else exact.push(h);
      } else if (h.key.some((k) => k.startsWith(q))) starts.push(h);
      else if (h.key.some((k) => k.includes(q))) result.push(h);
    }
    return literal.concat(exact, starts, result);
  }
  return { ...data, all, placed, featured, hosts, aliasesByStar, search };
}

export function exactPlanet(host, query) {
  return host.planetNames.get(clean(query)) || null;
}

// One point buffer per atlas, ordered by distance. All positions use the same
// Galactic frame as HYG. Only the few readable labels are mounted in the DOM.
export function createHostLayer(atlas) {
  const count = atlas.placed.length;
  const xyz = new Float32Array(count * 3),
    rgb = new Float32Array(count * 3),
    sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const h = atlas.placed[i];
    h.position.toArray(xyz, 3 * i);
    const c = !h.teff
      ? 0x7bdbff
      : h.teff < 3700
        ? 0xff9862
        : h.teff < 5100
          ? 0xffcd91
          : h.teff < 6250
            ? 0xfff1d6
            : 0x9fceff;
    rgb[3 * i] = (c >> 16) / 255;
    rgb[3 * i + 1] = ((c >> 8) & 255) / 255;
    rgb[3 * i + 2] = (c & 255) / 255;
    sizes[i] = 1 + Math.min(4, h.planets.length) * 0.1;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(xyz, 3));
  geometry.setAttribute('tint', new T.BufferAttribute(rgb, 3));
  geometry.setAttribute('diameter', new T.BufferAttribute(sizes, 1));
  const intensity = new T.BufferAttribute(new Float32Array(sizes.length), 1);
  intensity.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('strength', intensity);
  const uniforms = { scale: { value: 20 }, overlay: { value: false }, opacity: { value: 1 } };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec3 tint; attribute float diameter; uniform float scale; uniform bool overlay;
      attribute float strength; uniform float opacity;
      varying vec3 color;
      void main(){
        color=(overlay?vec3(.11,.96,.87):tint)*strength*opacity;
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=scale*diameter*(.47+.53*min(strength,1.));
      }`,
    fragmentShader: `
      varying vec3 color;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float d=dot(q,q);
        float intensity=exp(-26.*d)*.36+exp(-140.*d)*.8+exp(-550.*d);
        gl_FragColor=vec4(color*intensity,1.);
      }`,
  });
  const points = new T.Points(geometry, material);
  points.renderOrder = 7;
  points.frustumCulled = false;
  const smooth = T.MathUtils.smoothstep;
  const featured = new Set([
    ...preferred,
    "Barnard's star",
    'Kepler-62',
    'Kepler-186',
    'TOI-178',
    'PSR B1257+12',
    '55 Cnc',
    'GJ 667 C',
    'HD 110067',
    'Kepler-238',
    'HIP 41378',
  ]);
  const markerList = atlas.placed.map((host, index) => ({
    id: host.id,
    name: shortName(host),
    position: host.position,
    host,
    inView: false,
    visible: false,
    x: 0,
    y: 0,
    priority: (featured.has(host.name) ? 20 : 0) + host.planets.length + ((index * 0.618034) % 1),
    brightness: 0,
    kind: 'catalog-star system-star',
    aria: '进入' + shortName(host),
  }));
  // Keep a stable priority so a tiny camera movement won't reshuffle names.
  const ranked = [...markerList].sort((a, b) => b.priority - a.priority);
  const indices = new Map(markerList.map((item, i) => [item.id, i]));
  let first = 0,
    end = 0,
    visibleCount = 0,
    promoted = null,
    originalRank = -1;
  // The label layout holds this array by reference. Give the zoom target
  // first choice of a label, restoring the previous order on release.
  function promote(item) {
    if (promoted === item) return;
    if (promoted) {
      ranked.shift();
      ranked.splice(originalRank, 0, promoted);
    }
    promoted = item;
    if (item) {
      originalRank = ranked.indexOf(item);
      ranked.splice(originalRank, 1);
      ranked.unshift(item);
    }
  }
  let density = new Float32Array(0);
  const v = new T.Vector3();
  function upTo(pc) {
    let lo = 0,
      hi = markerList.length;
    while (lo < hi) {
      const mid = (hi + lo) >> 1;
      if (markerList[mid].host.dist <= pc) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function draw(from, to) {
    for (let i = first; i < end; i++) {
      markerList[i].inView = false;
      markerList[i].visible = false;
      markerList[i].brightness = 0;
    }
    intensity.array.fill(0, first, end);
    first = from;
    end = to;
    visibleCount = 0;
    geometry.setDrawRange(first, end - first);
  }
  function setRange(pc, pixelRatio, overlay = false) {
    uniforms.overlay.value = overlay;
    uniforms.opacity.value = 1;
    promote(null);
    draw(0, upTo(pc));
    uniforms.scale.value = (pc <= 25 ? 19 : pc <= 100 ? 14 : 9) * pixelRatio;
    intensity.array.fill(1, first, end);
    intensity.needsUpdate = true;
    return end;
  }
  // Commit only the final, density-corrected brightness to the picking
  // and label state. A faint unresolved cloud is not a set of hot spots.
  function visibility(i) {
    const item = markerList[i];
    item.brightness = item.inView ? intensity.array[i] * uniforms.opacity.value : 0;
    item.visible = item.brightness > 0.14;
    if (item.visible) ++visibleCount;
  }
  // Project once per camera change. The point shader, the hand cursor and
  // the label layout all use this same visibility calculation.
  function project(eye, w, h, field) {
    let reveal = 1,
      radius = 0,
      weight = 1,
      anchor = -1,
      focus = -1,
      focusRange = 0,
      focusDistance = Infinity;
    const cell = 12,
      stride = Math.ceil(w / cell) + 1,
      cells = stride * (Math.ceil(h / cell) + 1);
    if (field) {
      const { zoom, pixelRatio, pc, center, sun } = field;
      radius = parsecsToScene(pc);
      const offset = center.distanceTo(sun);
      anchor = indices.get(field.anchorId) ?? -1;
      // Without an explicit lock, promote only a star at the actual 3D
      // centre. Keep this tolerance around a pixel to avoid jumps on pans.
      focusRange = Math.min(radius * 0.004, offset * 0.4);
      const level = Math.log2(zoom);
      reveal = smooth(level, 0.32, 2.5);
      weight = 0.35 + 0.65 * smooth(level, 2, 9);
      if (density.length < cells) density = new Float32Array(cells);
      else density.fill(0, 0, cells);
      uniforms.scale.value = pixelRatio * (9 + 6 * smooth(level, 2, 7) + 8 * smooth(level, 7, 11));
      uniforms.overlay.value = false;
      // The atlas is sorted by solar distance. A sphere about an arbitrary
      // target only intersects this interval, even on the far side of the disk.
      const inner = (offset - radius * 1.4) / parsecsToScene(1);
      const outer = (offset + radius * 1.4) / parsecsToScene(1);
      draw(reveal ? upTo(inner) : 0, reveal ? upTo(outer) : 0);
    }
    visibleCount = 0;
    for (let i = first; i < end; ++i) {
      const item = markerList[i];
      const radial = field ? item.position.distanceTo(field.center) / radius : 0;
      if (radial >= 1.39) continue;
      v.copy(item.position).project(eye);
      item.x = ((v.x + 1) * w) / 2;
      item.y = ((1 - v.y) * h) / 2;
      item.inView =
        v.z > -1 &&
        v.z < 1 &&
        item.x > 6 &&
        item.x < w - 6 &&
        item.y > 6 &&
        item.y < h - 6;
      if (!field) {
        visibility(i);
        continue;
      }
      if (!item.inView) continue;
      const distance = radial * radius;
      if (i === anchor || (anchor < 0 && distance < focusRange && distance < focusDistance)) {
        focus = i;
        focusDistance = distance;
      }
      // Suppress unresolved foreground stars when the solar neighbourhood
      // occupies only a few pixels. A deliberate focus is restored below.
      const spread = smooth(item.host.dist / field.pc, 0.012, 0.19);
      const fade = 1 - smooth(radial, 1, 1.39);
      const alpha = reveal * fade * spread * weight;
      intensity.array[i] = item.priority > 4 ? Math.min(1, alpha * 1.55) : alpha;
      if (!alpha) continue;
      // Bilinear splatting avoids a brightness step as a cluster crosses a
      // grid boundary. Include faint points gradually as they emerge.
      const mass = smooth(intensity.array[i], 0, 0.14);
      const gx = item.x / cell,
        gy = item.y / cell;
      const base = Math.floor(gx) + stride * Math.floor(gy);
      const ax = gx % 1,
        ay = gy % 1;
      density[base] += mass * (1 - ax) * (1 - ay);
      density[base + 1] += mass * ax * (1 - ay);
      density[base + stride] += mass * (1 - ax) * ay;
      density[base + stride + 1] += mass * ax * ay;
    }
    if (field) {
      for (let i = first; i < end; ++i) {
        const item = markerList[i];
        if (!intensity.array[i] && i !== focus) continue;
        const gx = item.x / cell,
          gy = item.y / cell;
        const base = Math.floor(gx) + stride * Math.floor(gy);
        const ax = gx % 1,
          ay = gy % 1;
        const top = density[base] * (1 - ax) + density[base + 1] * ax;
        const bottom = density[base + stride] * (1 - ax) + density[base + stride + 1] * ax;
        const neighbors = top * (1 - ay) + bottom * ay;
        // A handful of named waypoints (notably Kepler-90 in the Kepler
        // field) should remain legible within very dense survey footprints.
        const dim = 1 / Math.pow(1 + Math.max(0, neighbors - 1) * 0.45, 0.82);
        intensity.array[i] *= featured.has(item.host.name) ? Math.max(dim, 0.6) : dim;
        if (i === focus) {
          const strength = anchor === i ? 1 : 1 - smooth(focusDistance, 0, focusRange);
          const fade = 1 - smooth(focusDistance / radius, 1, 1.39);
          intensity.array[i] = Math.max(intensity.array[i], reveal * fade * strength);
        }
        visibility(i);
      }
      intensity.needsUpdate = true;
    }
    promote(markerList[focus]?.visible ? markerList[focus] : null);
  }
  function closest(x, y, hand, prior) {
    if (!points.visible || !visibleCount) return null;
    // Binary hosts can project less than a pixel apart even at maximum
    // zoom. Do not let hysteresis override an intentional new focus.
    if (hand && prior && promoted?.visible && Math.hypot(promoted.x - x, promoted.y - y) < 1)
      return promoted;
    let best = null,
      dist = hand ? 19 : 10;
    for (let i = first; i < end; i++) {
      const item = markerList[i];
      if (!item.visible) continue;
      const d = Math.hypot(item.x - x, item.y - y);
      const score = d - (item.id === prior?.id && hand ? 7 : 0);
      if (score < dist || (best && item === promoted && score === dist)) {
        best = item;
        dist = score;
      }
    }
    return best;
  }
  return {
    points,
    setRange,
    project,
    closest,
    ranked,
    setOpacity(value) {
      uniforms.opacity.value = value;
      visibleCount = 0;
      for (let i = first; i < end; i++) visibility(i);
    },
    get visibleCount() {
      return visibleCount;
    },
    get radius() {
      return parsecsToScene(markerList[end - 1]?.host.dist ?? 25);
    },
    get count() {
      return end - first;
    },
    get labels() {
      return ranked
        .filter((item) => indices.get(item.id) >= first && indices.get(item.id) < end)
        .slice(0, 32);
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
