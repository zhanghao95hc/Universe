import * as T from 'three';
import named from './named-stars.json' with { type: 'json' };
import { toGalaxyPosition } from './stellar-data.js';

const chineseNames = {
  'Proxima Centauri': '比邻星',
  "Barnard's Star": '巴纳德星',
  Sirius: '天狼星',
  Altair: '牛郎星',
  Vega: '织女星',
  Fomalhaut: '北落师门',
  Pollux: '北河三',
  Arcturus: '大角星',
  Capella: '五车二',
  Aldebaran: '毕宿五',
  Regulus: '轩辕十四',
  Dubhe: '天枢',
  Achernar: '水委一',
  Alphard: '星宿一',
  Spica: '角宿一',
  Bellatrix: '参宿五',
  Mimosa: '十字架三',
  Canopus: '老人星',
  Acrux: '十字架二',
  Hadar: '马腹一',
  Polaris: '北极星',
  Betelgeuse: '参宿四',
  Mirfak: '天船三',
  Antares: '心宿二',
  Saiph: '参宿六',
  Mintaka: '参宿三',
  Alnitak: '参宿一',
  Rigel: '参宿七',
  Deneb: '天津四',
  Alnilam: '参宿二',
};
export const stars = named.map((s) => ({
  ...s,
  id: s.name,
  name: chineseNames[s.name] || s.name,
  position: toGalaxyPosition(s.x, s.y, s.z),
  ly: (s.dist * 3.26156).toLocaleString('zh-CN', { maximumFractionDigits: 2 }),
}));

// Dense maps may have no empty gap between two consecutive targets. Require
// a deliberate movement to a different target, or a release over empty space.
export function releasedAim(last, key, x, y, width, height) {
  // A dismissed control leaves the map under a stationary fingertip. Wait
  // for deliberate motion before treating that position as a new region.
  if (!key && !last.control) return true;
  return key !== last.key && Math.hypot((x - last.x) * width, (y - last.y) * height) >= 32;
}

// A drop in tracking or a long pause must not complete a selection. After a
// successful lock, the user has to point away before a new object can fire.
export function createDwell(duration = 1500) {
  let key,
    start,
    previous,
    paused = false,
    latched = false;
  function clear() {
    key = null;
    start = previous = undefined;
    paused = latched = false;
  }
  // Only the pointing controller opts into a pause. A missing frame can
  // never advance the clock, even if the next sample hits the same target.
  function pause(now) {
    if (!key || latched || now - previous > 200 || now < previous) {
      clear();
      return false;
    }
    paused = true;
    return true;
  }
  function tick(id, now) {
    if (!id) {
      clear();
      return { progress: 0, fire: false };
    }
    if (latched) return { progress: 1, fire: false };
    if (key !== id || now - previous > (paused ? 200 : 250) || now < previous) {
      key = id;
      start = now;
    } else if (paused) start += now - previous;
    paused = false;
    previous = now;
    const progress = Math.min(1, (now - start) / duration);
    latched = progress === 1;
    return { progress, fire: latched };
  }
  return { tick, clear, pause };
}

// Keep a fired control locked across a transient loss or change of scene.
// A separate cancel clears only the pending countdown, e.g. during a flight.
export function createPointDwell(duration) {
  const hold = createDwell(duration);
  let last, activated;
  function cancel() {
    hold.clear();
    last = null;
  }
  function clear() {
    cancel();
    activated = null;
  }
  function pause(now, point) {
    if (!last) return false;
    const moved =
      point && Math.hypot((point.x - last.x) * point.width, (point.y - last.y) * point.height) > 24;
    if (moved || !hold.pause(now)) {
      cancel();
      return false;
    }
    last.paused = true;
    return true;
  }
  function tick(key, now, point) {
    const { x, y, width, height, control } = point;
    if (activated) {
      if (!releasedAim(activated, key, x, y, width, height)) {
        return { blocked: true, progress: 0, fire: false };
      }
      clear();
    }
    if (!key && pause(now, point)) return { paused: true, progress: last.progress, fire: false };
    // A returning finger on the far side of a large control starts over.
    if (last?.paused) pause(now, point);
    const result = hold.tick(key, now);
    last = key ? { x, y, progress: result.progress } : null;
    if (result.fire) {
      activated = { key, x, y, control: control || key === 'back' || key === 'separate' };
      cancel();
    }
    return result;
  }
  return { tick, pause, cancel, clear };
}
export function fitDistance(radius, aspect, fov = 38) {
  return radius / Math.sin(Math.atan(Math.tan((fov * Math.PI) / 360) * Math.min(1, aspect)));
}
export function backgroundStars() {
  const count = 8200;
  const positions = new Float32Array(3 * count);
  const colors = new Float32Array(3 * count);
  let seed = 32751;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) {
    const y = rand() * 2 - 1,
      a = rand() * Math.PI * 2,
      r = Math.sqrt(1 - y * y);
    positions[3 * i] = r * Math.cos(a) * 60;
    positions[3 * i + 1] = y * 60;
    positions[3 * i + 2] = r * Math.sin(a) * 60;
    const light = 0.027 + 0.55 * rand() ** 5;
    colors[3 * i] = light * 0.84;
    colors[3 * i + 1] = light;
    colors[3 * i + 2] = light * 1.42;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(positions, 3));
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  const p = new T.Points(
    g,
    new T.PointsMaterial({
      vertexColors: true,
      size: 1.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.57,
      depthWrite: false,
    }),
  );
  p.renderOrder = -10;
  return p;
}
