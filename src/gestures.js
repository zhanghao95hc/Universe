// Prefer 3-D landmarks in metres. Depth can be unreliable when one finger
// occludes another, so the OK gesture has an additional image-space check.
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
const clamp = (x) => Math.max(0, Math.min(1, x));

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

export function classifyHand(h, previous, threshold = 0.3, projectedGap = Infinity) {
  if (
    h?.length !== 21 ||
    !h.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z ?? 0))
  )
    return 'unknown';
  const palm = distance(h[0], h[9]);
  if (palm < 1e-5) return 'unknown';
  const states = [5, 9, 13, 17].map((base) => fingerState(h, base));
  const [index, middle, ring, pinky] = states;
  const closed = states.every((state) => state === 'curled');
  const limit = threshold + (previous === 'pinch' ? 0.11 : 0);
  const okPose = index !== 'straight' && [middle, ring, pinky].every((s) => s === 'straight');
  const touching = distance(h[4], h[8]) < palm * limit || (okPose && projectedGap < limit);
  // A fist can put the thumb against the folded index finger. A compact
  // pinch is meaningful only if the tips are held out beyond the palm.
  if (touching && (!closed || distance(h[8], h[0]) > 1.18 * palm)) return 'pinch';
  if (closed) return 'fist';
  if (index === 'straight' && ring === 'curled' && pinky === 'curled') {
    if (middle === 'curled') return 'point';
    if (middle === 'straight') return 'reset';
  }
  if (states.every((state) => state === 'straight')) return 'open';
  return 'unknown';
}

// Video and the landmark canvas have the same mirrored object-fit: cover.
export function previewPoint(p, sourceAspect, previewAspect, reach = 100) {
  const ratio = sourceAspect / previewAspect;
  const gain = 100 / reach;
  return {
    x: clamp(0.5 + (0.5 - p.x) * Math.max(1, ratio) * gain),
    y: clamp(0.5 + (p.y - 0.5) * Math.max(1, 1 / ratio) * gain),
  };
}

export function createGestureFilter() {
  let candidate, since, lastTime, pointer, palm, anchor;
  const reset = () => {
    candidate = pointer = palm = anchor = undefined;
    lastTime = -Infinity;
  };
  reset();
  function update(hand, world, now, sourceAspect = 1, previewAspect = sourceAspect, settings = {}) {
    if (!hand?.length) {
      reset();
      return null;
    }
    const dt = now - lastTime;
    if (dt > 240 || dt <= 0) reset();
    const metric = world?.length ? world : hand.map((p) => ({ ...p, y: p.y / sourceAspect }));
    const projected = (a, b) =>
      Math.hypot((hand[a].x - hand[b].x) * sourceAspect, hand[a].y - hand[b].y);
    const gap = projected(4, 8) / projected(0, 9);
    const type = classifyHand(metric, candidate, (settings.pinch ?? 30) / 100, gap);
    const center = { x: 0, y: 0 };
    for (const i of [0, 5, 9, 13, 17]) {
      center.x += (1 - hand[i].x) / 5;
      center.y += hand[i].y / 5;
    }
    const tip = previewPoint(hand[8], sourceAspect, previewAspect, settings.reach);
    if (candidate !== type || distance(center, palm) > 0.24) {
      candidate = type;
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
    const stable = type !== 'unknown' && now - since >= 100;
    const event = { type: stable ? type : 'unknown', ...pointer, dx: 0, dy: 0, now, gap };
    // Accumulate slow intentional movement across several subthreshold
    // frames, without letting a small tremor slowly rotate the scene.
    if (!stable) anchor = { ...palm };
    else if (distance(anchor, palm) >= 0.0035) {
      const sensitivity = (settings.sensitivity ?? 100) / 100;
      event.dx = (palm.x - anchor.x) * sensitivity;
      event.dy = (palm.y - anchor.y) * sensitivity;
      anchor = { ...palm };
    }
    return event;
  }
  return { update, reset };
}
