import { MathUtils, Vector3 } from 'three';
import { parsecsToScene } from './exo-atlas.js';

export const GALAXY_RADIUS = 8.35;
export const FIELD_PC = GALAXY_RADIUS / parsecsToScene(1);
export const MAX_ZOOM = FIELD_PC / 5;
export const scaleStops = [Infinity, 1000, 100, 25, 5];
export const zoomAt = (pc) => (pc === Infinity ? 1 : MathUtils.clamp(FIELD_PC / pc, 1, MAX_ZOOM));
export const scaleFraction = (z) => Math.log(z) / Math.log(MAX_ZOOM);

// Distances are deliberately not a geometric sequence. Interpolate within
// each interval so that the knob, labels and continuous scrub agree exactly.
const stopFractions = scaleStops.map((pc) => scaleFraction(zoomAt(pc)));
export function railPosition(zoom) {
  const fraction = MathUtils.clamp(scaleFraction(zoom), 0, 1);
  let i = 0;
  while (i < stopFractions.length - 2 && fraction > stopFractions[i + 1]) i++;
  return i + MathUtils.inverseLerp(stopFractions[i], stopFractions[i + 1], fraction);
}
export function railZoom(position) {
  const at = MathUtils.clamp(position, 0, stopFractions.length - 1);
  const i = Math.min(Math.floor(at), stopFractions.length - 2);
  return MAX_ZOOM ** MathUtils.lerp(stopFractions[i], stopFractions[i + 1], at - i);
}

// The disk is XZ. At grazing angles blend into a screen-parallel slice
// through the current target, keeping the result on the fingertip ray.
export function mapPoint(camera, target, x, y) {
  const unit = Math.tan(MathUtils.degToRad(camera.fov * 0.5)) / camera.zoom;
  const ray = new Vector3((x * 2 - 1) * camera.aspect * unit, (1 - y * 2) * unit, -1).applyQuaternion(
    camera.quaternion,
  );
  const distance = camera.position.distanceTo(target);
  const height = target.y - camera.position.y;
  const weight =
    MathUtils.smoothstep(Math.abs(height) / distance, 0.08, 0.28) *
    MathUtils.smoothstep(Math.abs(ray.y), 0.08, 0.28);
  const depth = weight ? MathUtils.clamp(height / ray.y, distance * 0.55, distance * 1.65) : distance;
  return camera.position.clone().addScaledVector(ray, MathUtils.lerp(distance, depth, weight));
}

// Keep the last pointed region while the little finger extends.
// Once the zoom gesture is stable, lock the target in world space.
export function createRegionFocus() {
  let pending = null,
    anchor = null;
  function preview(now) {
    if (pending && now - pending.time > 2400) pending = null;
    return pending;
  }
  return {
    preview,
    aim(point, id, time, manual = false) {
      pending = { point: point.clone(), id, time, manual };
    },
    commit(zoom, now) {
      if (preview(now)) {
        anchor = { point: pending.point, id: pending.id, zoom, manual: pending.manual };
        pending = null;
      }
      return anchor;
    },
    get anchor() {
      return anchor;
    },
    cancelPreview() {
      pending = null;
    },
    clear() {
      pending = anchor = null;
    },
  };
}

// Ease the picked position toward the optical axis as magnification rises.
// Ratios telescope, so both a single preset and many small steps arrive
// at the same point. Only the last few levels of zoom-out return to home.
const travel = 1.65;
const remaining = (ratio, span) => (1 - MathUtils.smoothstep(Math.log2(ratio), 0, span)) / ratio;
const homeWeight = (zoom) => MathUtils.smoothstep(Math.log2(zoom), 0, travel);
export function rescaleMap(eye, target, from, to, anchor = null) {
  const ratio = from / to;
  eye.sub(target).multiplyScalar(ratio);
  if (to > from && anchor) {
    // Even a selection made close to the zoom limit can reach its centre.
    const span = Math.min(travel, Math.max(0, Math.log2(MAX_ZOOM / anchor.zoom)));
    const before = remaining(from / anchor.zoom, span);
    if (before > 0) target.lerp(anchor.point, 1 - remaining(to / anchor.zoom, span) / before);
  } else if (to < from && from > 1) {
    target.multiplyScalar(homeWeight(to) / homeWeight(from));
  }
  eye.add(target);
}

// Continuous first-order response in log distance. Input events can arrive
// at 15–30 Hz while the renderer runs at a different refresh rate.
export function createZoomMotion() {
  let goal = 0,
    value = 0,
    preset = null;
  function seek(magnification, recenter = false) {
    goal = Math.log(MathUtils.clamp(magnification, 1, MAX_ZOOM));
    preset = recenter
      ? { from: value, elapsed: 0, duration: 0.45 + Math.abs(goal - value) * 0.11, pan: 1 }
      : null;
  }
  return {
    seek,
    by(factor) {
      if (factor > 0 && Number.isFinite(factor)) {
        const reverse = Math.sign(goal - value) === Math.sign(Math.log(factor));
        seek(Math.exp(preset || reverse ? value : goal) / factor);
      }
    },
    stop(z) {
      seek(z);
      value = goal;
    },
    get active() {
      return goal !== value || !!preset;
    },
    get value() {
      return Math.exp(value);
    },
    step(seconds, instant = false) {
      if (preset) {
        preset.elapsed += seconds;
        const t = instant ? 1 : MathUtils.smoothstep(preset.elapsed, 0, preset.duration);
        const centerRatio = (1 - t) / preset.pan;
        preset.pan = 1 - t;
        value = t === 1 ? goal : MathUtils.lerp(preset.from, goal, t);
        if (t === 1) preset = null;
        return { zoom: Math.exp(value), centerRatio };
      }
      const gap = goal - value;
      const decay = instant ? 0 : Math.exp(-seconds / 0.086);
      // Limit travel per frame on slow GPUs, even for a long preset jump.
      const advance = instant ? gap : MathUtils.clamp(gap * (1 - decay), -seconds * 10, seconds * 10);
      const next = value + advance;
      value = Math.abs(goal - next) < 0.0009 ? goal : next;
      return { zoom: Math.exp(value), centerRatio: 1 };
    },
  };
}

// Project the host toward the center while moving forward exponentially.
// Linear interpolation in world space would fling an off-axis star out of
// view before it gets close. The same path is used in reverse on return.
export function approachPose(map, host, progress, target, eye) {
  const t = MathUtils.smoothstep(progress, 0, 1);
  const relative = new Vector3().subVectors(map.position, map.target);
  const shrink = Math.exp(-2.6 * t);
  const center = new Vector3().subVectors(map.target, host).multiplyScalar((1 - t) * shrink);
  const turn = MathUtils.smoothstep(progress, 0.42, 1);
  // Rotate only after the host is almost centered.
  const direction = relative.clone().normalize();
  const from = direction.clone();
  const to = new Vector3(0, 13, 17).normalize();
  const angle = from.angleTo(to);
  const axis = from.cross(to);
  if (axis.lengthSq() < 1e-10) axis.set(1, 0, 0);
  axis.normalize();
  direction.applyAxisAngle(axis, turn * angle);
  center.applyAxisAngle(axis, turn * angle);
  target.copy(host).add(center);
  eye.copy(target).addScaledVector(direction, relative.length() * shrink);
  return {
    opacity: 1 - MathUtils.smoothstep(progress, 0.22, 0.86),
    size: MathUtils.smootherstep(progress, 0.25, 1),
    distance: relative.length() * shrink,
  };
}
