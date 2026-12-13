// Collect only a short, stationary fingertip sample in each direction.
// Points are measured in the mirrored camera preview before any gain.
export const calibrationTargets = [
  ['中心', 0, 0],
  ['左上', -1, -1],
  ['右上', 1, -1],
  ['右下', 1, 1],
  ['左下', -1, 1],
];

export function createCalibration() {
  const points = [], jitter = [];
  let samples = [];
  function tick(event) {
    const [name, sx, sy] = calibrationTargets[points.length];
    const { x, y, now } = event || {};
    const center = points[0];
    // Reach has a minimum of 45%. Do not infer a larger usable range
    // than the user demonstrated in either direction or on either axis.
    const inside =
      event?.type === 'point' &&
      (center
        ? (x - center.x) * sx >= 0.225 && (y - center.y) * sy >= 0.225
        : Math.abs(x - 0.5) <= 0.16 && Math.abs(y - 0.5) <= 0.16);
    const first = samples[0];
    if (
      !inside ||
      (first &&
        (now - samples.at(-1).now > 200 ||
          now <= samples.at(-1).now ||
          Math.hypot(first.x - x, first.y - y) > 0.035))
    )
      samples = [];
    if (!inside) return { progress: 0, name };
    samples.push({ x, y, now });
    const progress = (now - samples[0].now) / 500;
    if (progress < 1) return { progress, name };
    const mean = (axis) => samples.reduce((sum, p) => sum + p[axis], 0) / samples.length;
    points.push({ x: mean('x'), y: mean('y') });
    jitter.push(...samples.map(p=>Math.hypot(p.x-points.at(-1).x,p.y-points.at(-1).y)));
    samples = [];
    if (points.length < calibrationTargets.length) {
      return { progress: 0, name: calibrationTargets[points.length][0] };
    }
    const distance = Math.min(
      ...points.slice(1).flatMap((p) => [Math.abs(p.x - center.x), Math.abs(p.y - center.y)]),
    );
    const reach = Math.min(100, Math.max(45, 5 * Math.floor(distance * 40 + 1e-6)));
    const noise = jitter.sort((a,b)=>a-b)[Math.floor(.9*jitter.length)];
    const zoomTravel = Math.min(5,Math.max(1.5,Math.ceil(noise*400)/2));
    return { result: { reach, center, zoomTravel } };
  }
  return {
    tick,
    get step() {
      return points.length;
    },
    get center() {
      return points[0];
    },
  };
}
