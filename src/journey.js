// Keep serializable positions, never meshes or references to a disposed scene.
export function makeJourney(limit = 60) {
  const past = [], future = [];
  function push(list, state) {
    if (!state) return;
    if (JSON.stringify(list.at(-1)) !== JSON.stringify(state)) list.push(structuredClone(state));
    if (list.length > limit) list.shift();
  }
  return {
    record(state) { if (state) { push(past, state); future.length = 0; } },
    move(forward, current) {
      const source = forward ? future : past;
      if (!source.length || !current) return;
      push(forward ? past : future, current);
      return source.pop();
    },
    get previous() { return past.at(-1); },
    get next() { return future.at(-1); },
  };
}

export const switches = ['autoRotate','labels','orbits','wireframe','skyLines','playing'];
export function readDisplay(get) {
  return {
    ...Object.fromEntries(switches.map(k => [k, get(k).checked])),
    rate:get('timeRate').value, reverse:get('timeReverse').getAttribute('aria-pressed')==='true',
    deep:get('deepToggle').getAttribute('aria-pressed')==='true',
    coverage:get('coverageToggle').getAttribute('aria-pressed')==='true',
  };
}
export function restoreDisplay(get, display) {
  if (!display) return;
  for (const k of switches) {
    const box = get(k);
    if (typeof display[k]==='boolean' && !box.disabled) box.checked = display[k];
  }
  const rate = get('timeRate');
  if ([...rate.options].some(o=>o.value===display.rate)) rate.value = display.rate;
  for (const [key,id] of [['reverse','timeReverse'],['deep','deepToggle'],['coverage','coverageToggle']]) {
    const button = get(id);
    if (typeof display[key]==='boolean' && String(display[key]) !== button.getAttribute('aria-pressed')) button.click();
  }
}

export function cluster(items, dot, radius = 13) {
  if (!dot) return [];
  return items.filter(i=>i.visible && Math.hypot(i.x-dot.x,i.y-dot.y)<radius)
    .sort((a,b)=>Math.hypot(a.x-dot.x,a.y-dot.y)-Math.hypot(b.x-dot.x,b.y-dot.y));
}
