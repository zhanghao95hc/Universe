const STORAGE_KEY = 'nexus.render.quality.v1';
const labels = { auto: '自动', performance: '性能', balanced: '均衡', ultra: '极致' };

// Orbit time is accumulated on every callback and consumed only on drawn frames.
// Reset the time origin on visibility changes, including browsers that stop RAF.
export function createPlaybackClock() {
  let last = null;
  let pending = 0;
  return {
    tick(now, playing) {
      const delta = last === null ? 0 : Math.max(0, Math.min(0.08, (now - last) / 1000));
      last = now;
      pending = playing ? pending + delta : 0;
      return delta;
    },
    consume() {
      const step = pending;
      pending = 0;
      return step;
    },
    reset() {
      last = null;
      pending = 0;
    },
  };
}

export function frameKind(interval, changed, twinkle, immediate) {
  if (!changed) return twinkle && interval >= 100 ? 'twinkle' : 'skip';
  return interval < 15 && !immediate ? 'skip' : 'scene';
}

// Sample active animation callbacks, never the intentionally sparse idle redraws.
// A sustained slowdown triggers a quick step down. Recovery takes three good
// windows to avoid repeated drawing-buffer reallocations around the threshold.
export function createResolutionPolicy() {
  let mode, screenRatio, steps, level, start, frames, goodWindows, lastActive;
  function reset() {
    start = lastActive = null;
    frames = goodWindows = 0;
  }
  function sample(now, active, dpr, selected = 'auto') {
    if (mode !== selected || screenRatio !== dpr) {
      mode = selected;
      screenRatio = dpr;
      const low = Math.min(1, dpr * 0.8);
      const medium = Math.min(1.25, dpr);
      const high = Math.min(1.75, dpr);
      const ultra = Math.min(2, Math.max(1.25, dpr));
      if (mode === 'auto') steps = [...new Set([low, medium, high])];
      else steps = [mode === 'performance' ? low : mode === 'balanced' ? medium : ultra];
      level = steps.length - 1;
      reset();
    }
    if (steps.length === 1) return steps[0];
    if (!active) {
      if (lastActive !== null && now - lastActive > 1500) level = steps.length - 1;
      start = null;
      frames = goodWindows = 0;
      return steps[level];
    }
    lastActive = now;
    if (start === null) start = now;
    else {
      frames++;
      if (now - start >= 1000) {
        const average = (now - start) / frames;
        goodWindows = average < 19 ? goodWindows + 1 : 0;
        if (average > 25 && level > 0) level--;
        else if (goodWindows >= 3 && level < steps.length - 1) {
          level++;
          goodWindows = 0;
        }
        start = now;
        frames = 0;
      }
    }
    return steps[level];
  }
  return { sample, reset };
}

export function mountQualityControl(container, notify) {
  const policy = createResolutionPolicy();
  const label = document.createElement('label');
  const select = document.createElement('select');
  label.className = 'render-quality';
  label.textContent = '画质';
  select.id = 'renderQuality';
  for (const [id, name] of Object.entries(labels)) select.add(new Option(name, id));
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (Object.hasOwn(labels, saved)) select.value = saved;
  } catch {
    // Local storage may be unavailable in a private window.
  }
  select.onchange = () => {
    try {
      localStorage.setItem(STORAGE_KEY, select.value);
    } catch {
      notify('本机存储受限，画质设置仅在本次生效');
    }
  };
  label.append(select);
  container.append(label);
  let previous;
  return {
    reset: policy.reset,
    sample(now, active) {
      const ratio = policy.sample(now, active, window.devicePixelRatio, select.value);
      if (previous !== ratio) {
        previous = ratio;
        select.title = '自动模式随流畅度调节画质 · 当前渲染像素比 ' + ratio.toFixed(2);
      }
      return ratio;
    },
    dispose: () => label.remove(),
  };
}
