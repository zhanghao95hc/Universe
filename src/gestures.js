// Use the four fingers' joint angles. Thumb placement is intentionally free.
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
const clamp = (x) => Math.max(0, Math.min(1, x));
const valid = (h) =>
  h?.length === 21 &&
  h.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z ?? 0));

function fingerState(h, base) {
  const mcp = h[base],
    pip = h[base + 1],
    tip = h[base + 3];
  const upper = distance(mcp, pip);
  const distal = distance(pip, tip);
  if (upper * distal < 1e-10) return 'uncertain';
  // Cosine of the angle at the PIP joint. Radial distance alone often
  // identifies the curled fingers of a sideways fist as extended.
  const bend = (upper ** 2 + distal ** 2 - distance(mcp, tip) ** 2) / (2 * upper * distal);
  const reach = distance(tip, h[0]) / distance(pip, h[0]);
  if (bend < -0.52 && reach > 1.08) return 'straight';
  if (bend > -0.2 || reach < 1) return 'curled';
  return 'uncertain';
}

export function classifyHand(h) {
  if (!valid(h)) return 'unknown';
  const palm = distance(h[0], h[9]);
  if (palm < 1e-5) return 'unknown';
  const states = [5, 9, 13, 17].map((base) => fingerState(h, base));
  const [index, middle, ring, pinky] = states;
  if (states.every((state) => state === 'curled')) return 'fist';
  if (index === 'straight' && middle === 'curled' && ring === 'curled' && pinky === 'straight') {
    return 'zoom';
  }
  if (index === 'straight' && ring === 'curled' && pinky === 'curled') {
    if (middle === 'curled') return 'point';
    if (middle === 'straight') return 'reset';
  }
  if (states.every((state) => state === 'straight')) return 'open';
  return 'unknown';
}

// Video and the landmark canvas have the same mirrored object-fit: cover.
export function inputCenter(reach = 100, center) {
  const margin = reach / 200;
  const bound = (value) =>
    Number.isFinite(value) ? Math.max(margin, Math.min(1 - margin, value)) : 0.5;
  return { x: bound(center?.x), y: bound(center?.y) };
}

export function previewPoint(p, sourceAspect, previewAspect, reach = 100, center) {
  const ratio = sourceAspect / previewAspect;
  const gain = 100 / reach;
  const origin = inputCenter(reach, center);
  return {
    x: clamp(0.5 + (0.5 - origin.x + (0.5 - p.x) * Math.max(1, ratio)) * gain),
    y: clamp(0.5 + (0.5 - origin.y + (p.y - 0.5) * Math.max(1, 1 / ratio)) * gain),
  };
}

export function createGestureFilter() {
  let candidate, since, lastTime, pointer, palm, anchor, zoomReady, zoomMoving;
  let movingY, movingAt;
  const reset = () => {
    candidate = pointer = palm = anchor = undefined;
    zoomReady = zoomMoving = false;
    lastTime = -Infinity;
  };
  reset();
  function update(hand, world, now, sourceAspect = 1, previewAspect = sourceAspect, settings = {}) {
    if (!valid(hand)) {
      reset();
      return null;
    }
    const dt = now - lastTime;
    if (dt > 240 || dt <= 0) reset();
    const metric = valid(world) ? world : hand.map((p) => ({ ...p, y: p.y / sourceAspect }));
    const type = classifyHand(metric);
    const center = { x: 0, y: 0 };
    for (const i of [0, 5, 9, 13, 17]) {
      center.x += (1 - hand[i].x) / 5;
      center.y += hand[i].y / 5;
    }
    const tip = previewPoint(hand[8], sourceAspect, previewAspect, settings.reach, settings.center);
    if (candidate !== type || distance(center, palm) > 0.24) {
      candidate = type;
      zoomReady = zoomMoving = false;
      since = now;
      pointer = tip;
      palm = center;
      anchor = { ...palm };
    }
    lastTime = now;
    const smooth = 1 - Math.exp(-dt / 56);
    for (const axis of ['x', 'y']) {
      pointer[axis] += smooth * (tip[axis] - pointer[axis]);
      palm[axis] += smooth * (center[axis] - palm[axis]);
    }
    const stable = type !== 'unknown' && now - since >= (type === 'zoom' ? 160 : 100);
    const event = { type: stable ? type : 'unknown', ...pointer, dx: 0, dy: 0, now };
    const sensitivity = (settings.sensitivity ?? 100) / 100;
    if (type === 'zoom') {
      // Start at the current palm rather than replaying motion made while
      // extending the little finger. Only vertical travel arms the zoom.
      if (!zoomReady) {
        zoomReady = stable;
        anchor = { ...center };
        palm = { ...center };
        return event;
      }
      // Measure stillness independently of the output deadband. The filter
      // continues to emit tiny deltas as it converges on a stationary palm.
      if (zoomMoving) {
        if (Math.abs(center.y - movingY) > 0.005) {
          movingY = center.y;
          movingAt = now;
        } else if (now - movingAt >= 350) {
          anchor.y = palm.y;
          zoomMoving = false;
        }
      }
      const dy = palm.y - anchor.y;
      const deadband = zoomMoving ? 0.005 : (settings.zoomTravel ?? 2) / 100;
      if (Math.abs(dy) > deadband) {
        // Consume just the excess so the first accepted movement never jumps.
        const step = dy - Math.sign(dy) * deadband;
        event.dy = step * sensitivity;
        if (!zoomMoving) {
          anchor.y = palm.y - Math.sign(dy) * 0.005;
          movingY = center.y;
          movingAt = now;
        } else anchor.y += step;
        zoomMoving = true;
      }
      return event;
    }
    // Accumulate slow intentional movement across several subthreshold
    // frames, without letting a small tremor slowly rotate the scene.
    if (!stable) anchor = { ...palm };
    else if (distance(anchor, palm) >= 0.0035) {
      event.dx = (palm.x - anchor.x) * sensitivity;
      event.dy = (palm.y - anchor.y) * sensitivity;
      anchor = { ...palm };
    }
    return event;
  }
  return { update, reset };
}
