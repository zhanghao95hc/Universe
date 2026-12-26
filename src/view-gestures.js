// Pointer capture keeps a drag alive outside the canvas. A pinch consumes
// the entire gesture, including the last finger's release.
export function createViewGestures({ rotate, pan, zoom, tap }) {
  const pointers = new Map();
  let start, dragging = false, consumed = false;
  function distance() {
    const [a, b] = pointers.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }
  function reset() {
    pointers.clear();
    dragging = consumed = false;
    start = null;
  }
  function down(e, surface) {
    if ((e.button !== 0 && !(pan && e.button === 2)) || pointers.size === 2) return;
    surface.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    if (pointers.size === 1) {
      start = e;
      consumed = false;
    } else dragging = consumed = true;
  }
  function move(e) {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    if (pointers.size === 2) {
      const before = distance();
      pointers.set(e.pointerId, e);
      const after = distance();
      if (before > 5 && after > 5) zoom(Math.log(before / after));
      return;
    }
    if (!dragging && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) <= 3) return;
    dragging = consumed = true;
    pointers.set(e.pointerId, e);
    const transform = start.button === 2 ? pan : rotate;
    transform(e.clientX - last.clientX, e.clientY - last.clientY);
  }
  function up(e) {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    const clicked = !dragging && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) <= 3;
    reset();
    consumed = !clicked;
    if (clicked && e.button === 0) tap?.(e);
  }
  function cancel(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (!pointers.size) reset();
    consumed = true;
  }
  return {
    down, move, up, cancel, reset,
    get active() { return pointers.size > 0; },
    get dragging() { return dragging; },
    get consumed() { return consumed; },
  };
}

export function bindViewGestures(canvas, options) {
  const input = createViewGestures(options);
  canvas.onpointerdown = e => input.down(e, canvas);
  canvas.onpointermove = input.move;
  canvas.onpointerup = input.up;
  canvas.onpointercancel = canvas.onlostpointercapture = input.cancel;
  return input;
}
