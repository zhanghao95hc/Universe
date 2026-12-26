import * as T from 'three';
import { $ } from './ui.js';
import {
  skyData,
  linkSystems,
  lightDistance,
  skyPose,
  placeSkyCamera,
  interpolateSky,
  serializeSkyPose,
  readSkyPose,
} from './sky-data.js';
import { createSkyScene } from './sky-scene.js';
import { createSkyDirectory } from './sky-directory.js';
import { assignRegions } from './sky-regions.js';
import { skyNames } from './constellation-names.js';
import { shortName } from './exo-atlas.js';
import { createViewGestures } from './view-gestures.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const v = new T.Vector3();
const clamp = T.MathUtils.clamp;
const angle = T.MathUtils.degToRad;
const isOpen = () => !$('skyDirectory').hidden;
const labelOf = (s) => (solar(s) ? '进入太阳系' : s.host ? s.name + ' · 进入行星系统' : s.name);
const solar = (s) => s.hip === 0;
const distance = (s) => (solar(s) ? '日心原点' : lightDistance(s.dist));

export async function loadSky(options) {
  const response = await fetch('/catalog/constellations.json');
  if (!response.ok) throw new Error('星座目录加载失败');
  return createSky(skyData(await response.json()), options);
}

function createSky(
  data,
  { canvas, renderer, texture, cancelAim, invalidate, activate, report, onSkyChange, remember },
) {
  const { stars, patterns } = data;
  const camera = new T.PerspectiveCamera(42, 1, 0.001, 9000);
  const model = createSkyScene(data, texture);
  const panel = $('skyDirectory'),
    dock = $('skyDock'),
    labels = $('skyLabels'),
    card = $('skyStar');
  const controls = document.createElement('div');
  controls.className = 'sky-overlay-controls';
  controls.innerHTML = `
    <button id="skyArt" data-aim="sky:art" title="原创星座意象图，仅供辨认图案">星绘</button>
    <button id="skyBounds" data-aim="sky:bounds" title="显示当前星座的天球边界">天区边界</button>
    <button id="skySystems" data-aim="sky:systems" title="金点表示已知距离，粉环仅有方向">系统方向</button>
    <button id="skyRegionList" data-aim="sky:region" title="仅浏览当前星座天区内的行星系统"></button>`;
  dock.append(controls);
  const locator = document.createElement('span');
  locator.className = 'sky-system-marker';
  locator.hidden = true;
  $('skyUI').append(locator);
  let current = patterns[0],
    depth = false,
    showArt = true,
    showBounds = true,
    showSystems = true,
    directions = [],
    projected = [],
    depthAmount = 0,
    rememberedEarth,
    pose,
    resetPose,
    flight,
    active = false,
    pinned = null,
    hover = null;
  let width = 1,
    height = 1,
    items = [];
  const nearby = patterns.map((pattern) => {
    const el = document.createElement('button');
    el.className = 'sky-neighbour';
    el.dataset.aim = 'sky:near:' + pattern.id;
    el.textContent = pattern.name;
    el.hidden = true;
    el.onclick = (e) => {
      if (!moved(e)) { remember(); show(pattern); }
    };
    return { pattern, el };
  });
  const directory = createSkyDirectory({
    patterns,
    choose(id, match) {
      remember();
      const p = patterns.find((p) => p.id === id);
      show(p, match && match.dist == null ? false : depth, true, match);
    },
    openSystem(host) {
      close();
      activate(host.id);
    },
    close,
  });
  function close() {
    if (!isOpen()) return;
    directory.hide();
    cancelAim();
    $('skyList').focus({ preventScroll: true });
    report();
    invalidate();
  }
  function open(hand = false, region = null) {
    if (isOpen()) return close();
    cancelAim();
    gestures.reset();
    directory.open(hand, current.id, region);
  }
  function setTitle() {
    $('sceneTitle').textContent = current.name;
    $('eyebrow').textContent = current.latin.toUpperCase();
    const unknown = current.members.filter((s) => s.dist == null).length;
    const extras = depth ? (unknown ? ' · ' + unknown + ' 颗距离未知，已隐藏' : '') : '';
    const host =
      !depth && showSystems && directions.length
        ? ' · 金点可进入，粉环仅有方向'
        : current.members.some((s) => s.host)
          ? ' · 金环可进入行星系统'
          : '';
    $('subtitle').textContent =
      (depth ? '三维纵深 · 虚线指向太阳' : '地球视角 · J2000') + extras + host;
    $('skyDepth').setAttribute('aria-pressed', String(depth));
    $('skyEarth').setAttribute('aria-pressed', String(!depth));
    $('skyArt').setAttribute('aria-pressed', String(showArt));
    $('skyArt').disabled = depth;
    $('skyBounds').setAttribute('aria-pressed', String(showBounds));
    $('skyBounds').disabled = depth;
    $('skySystems').setAttribute('aria-pressed', String(showSystems));
    $('skySystems').disabled = depth || !directions.length;
    $('skyRegionList').disabled = !current.systems?.length;
    $('skyRegionList').textContent =
      '本天区 · ' + (current.systems?.length.toLocaleString('zh-CN') || '—');
  }
  // On a dense chart the 22px buttons can overlap. Use the same nearest
  // projection as the canvas, but keep explicit label and keyboard actions.
  function pointedStar(e, item) {
    if (e.target !== item.el) return item;
    const box = canvas.getBoundingClientRect();
    const hit = pick(e.clientX - box.left, e.clientY - box.top, false);
    return hit?.star ? hit : item;
  }
  function select() {
    labels.replaceChildren();
    if (!depth) labels.append(...nearby.map((n) => n.el));
    const members = model.select(current, depth);
    items = members.map((s) => {
      const el = document.createElement('button');
      el.className = 'sky-target';
      el.hidden = true;
      el.dataset.hip = s.hip;
      el.setAttribute('aria-label', labelOf(s));
      const span = document.createElement('span');
      span.textContent = s.name;
      const secondary = document.createElement('small');
      secondary.textContent = depth && !solar(s) ? distance(s) : '';
      span.append(secondary);
      el.append(span);
      const item = { id: 'hip:' + s.hip, name: labelOf(s), star: s, el, span, visible: false };
      el.onclick = (e) => {
        if (moved(e)) return;
        const chosen = e.detail ? pointedStar(e, item) : item;
        if (chosen !== item) chosen.el.focus({ preventScroll: true });
        activate(chosen.id);
      };
      el.onpointerenter = el.onpointermove = (e) => {
        if (!e.buttons) mark(pointedStar(e, item));
      };
      el.onpointerleave = () => mark(null);
      el.onfocus = () => mark(item);
      el.onblur = () => mark(null);
      labels.append(el);
      return item;
    });
  }
  function homePose() {
    const base = skyPose(current, depth, camera.aspect);
    const frame = !depth && showBounds ? model.fitBounds(base, current.id, camera.aspect) : base;
    // The dock wraps to two rows on small canvases. Keep the reset view
    // outside its hit area without changing saved views or manual zooms.
    const inset = width <= 735 ? 112 : 82;
    const usable = Math.max(.34, 1 - 2 * inset / height);
    if (usable >= .702) return frame;
    return { ...frame, fov: T.MathUtils.radToDeg(2 * Math.atan(Math.tan(angle(frame.fov)/2)*.702/usable)) };
  }
  function show(pattern, mode = depth, smooth = true, star = null, restored = null) {
    if (!pattern) return false;
    const fit = pattern === current && mode !== depth && pose === resetPose ? current : null;
    if (pattern !== current || !smooth) rememberedEarth = null;
    else if (!depth && mode && !flight) rememberedEarth = pose === resetPose ? null : pose;
    const resume = depth && !mode && pattern === current && smooth && rememberedEarth;
    close();
    cancelAim();
    hover = null;
    gestures.reset();
    pinned = star;
    current = pattern;
    depth = mode;
    setTitle();
    resetPose = homePose();
    const to = restored || resume || resetPose;
    flight =
      pose && smooth && !reduced.matches
        ? { from: pose, to, elapsed: 0, fit: resume ? null : fit, startDepth: depthAmount }
        : null;
    // Keep direction-only members out of a 3D approach. Their sky positions
    // only become meaningful once the observer has returned to the origin.
    if (flight && !depth && depthAmount > 0) {
      model.select(pattern, true);
      flight.selectAtEnd = true;
    } else select();
    if (!flight) {
      pose = to;
      depthAmount = Number(depth);
    } else labels.hidden = true;
    onSkyChange?.({ id: current.id, name: current.name, depth, hip: pinned?.hip ?? null });
    report();
    invalidate();
    return true;
  }
  function goTo(id, mode = false, hip = null) {
    const pattern = patterns.find((p) => p.id === id);
    if (!pattern) return false;
    const star = pattern.members.find((s) => s.hip === Number(hip));
    return show(pattern, !!mode && (!star || star.dist != null), false, star);
  }
  function snapshot() {
    return {
      id: current.id,
      depth,
      hip: pinned?.hip ?? null,
      bounds: showBounds,
      art: showArt,
      systems: showSystems,
      ...serializeSkyPose(flight?.to || pose || skyPose(current, depth, width / height)),
    };
  }
  function restore(state) {
    const pattern = patterns.find((p) => p.id === state?.id);
    if (!pattern) return false;
    const saved = readSkyPose(state);
    if (!saved) return goTo(state.id, state.depth, state.hip);
    const star = pattern.members.find((s) => s.hip === Number(state.hip));
    showSystems = state.systems !== false;
    showArt = state.art !== false;
    showBounds = state.bounds !== false;
    return show(pattern, !!state.depth, false, state.depth && !star?.dist ? null : star, saved);
  }
  function resize(w, h) {
    if (w === width && h === height) return;
    width = w;
    height = h;
    camera.aspect = w / h;
    if (!pose) return;
    const frameBeforeResize = pose === resetPose || !!flight;
    resetPose = homePose();
    if (frameBeforeResize) pose = resetPose;
    if (flight?.selectAtEnd) select();
    flight = null;
    depthAmount = Number(depth);
    invalidate();
  }
  function enter(w, h, fromStar) {
    active = true;
    resize(w, h);
    const p = fromStar && patterns.find((p) => p.members.some((s) => s.proper === fromStar.id));
    if (p) {
      show(
        p,
        false,
        false,
        p.members.find((s) => s.proper === fromStar.id),
      );
    } else if (!pose) show(current, depth, false);
    else setTitle();
    $('skyUI').hidden = false;
    invalidate();
  }
  function leave() {
    if (flight) {
      pose = flight.to;
      if (flight.selectAtEnd) select();
      flight = null;
      depthAmount = Number(depth);
    }
    directory.hide();
    $('skyUI').hidden = true;
    mark(null);
    gestures.reset();
    active = false;
    canvas.style.cursor = 'grab';
  }
  function updateCard() {
    const system = hover?.system;
    locator.hidden = !system || !!flight || isOpen();
    if (system && !locator.hidden) {
      locator.style.transform = 'translate3d(' + hover.x + 'px,' + hover.y + 'px,0)';
      card.hidden = false;
      card.querySelector('b').textContent = shortName(system);
      card.querySelector('span').textContent = [
        skyNames[hover.region][0],
        system.dist == null ? '距离未知，只有方向' : lightDistance(system.dist),
        system.planets.length + ' 颗行星',
        hover.count > 1 ? '放大 ' + hover.count + ' 个相邻系统' : '进入系统',
      ].join(' · ');
      card.querySelector('button').hidden = true;
      return;
    }
    const s = hover?.star || pinned;
    card.hidden = !s || !!flight;
    if (!s) return;
    card.querySelector('b').textContent =
      s.name + (s.proper && s.proper !== s.name ? ' · ' + s.proper : '');
    card.querySelector('span').textContent = solar(s)
      ? '太阳系的中心 · 三维坐标原点'
      : 'HIP ' +
        s.hip +
        '　' +
        distance(s) +
        '　视星等 ' +
        s.mag.toFixed(2) +
        (s.host ? '　' + s.host.planets.length + ' 颗行星' : '');
    card.querySelector('button').hidden = !pinned;
  }
  function mark(hit) {
    const next = hit?.star || hit?.system ? hit : null;
    if (next === hover || (next?.system && next.id === hover?.id && hover.count === next.count))
      return;
    hover?.el?.classList.remove('aimed');
    hover = next;
    hover?.el?.classList.add('aimed');
    updateCard();
    invalidate();
  }
  function action(id, hand) {
    if (id.startsWith('hip:')) {
      const s = items.find((i) => i.id === id)?.star;
      if (s && solar(s)) activate('solar', hand);
      else if (s?.host) activate(s.host.id, hand);
      else if (s) {
        pinned = pinned === s ? null : s;
        updateCard();
        invalidate();
      }
    } else if (id.startsWith('sky:near:')) show(patterns.find((p) => p.id === id.slice(9)));
    else if (id.startsWith('sky:group:')) {
      const dot = projected.find((p) => p.id === id.slice(10));
      if (!dot || depth || flight) return;
      cancelAim();
      const forward = new T.Vector3(0, 0, -1).applyQuaternion(pose.q);
      const q = new T.Quaternion().setFromUnitVectors(forward, dot.direction).multiply(pose.q);
      const to = { ...pose, q, fov: Math.max(0.25, pose.fov / 3.4) };
      if (reduced.matches) pose = to;
      else flight = { from: pose, to, elapsed: 0, startDepth: 0 };
      invalidate();
    } else if (id === 'sky:region') open(hand, current);
    else if (id === 'sky:art') {
      if (depth) return;
      showArt = !showArt;
      setTitle();
      invalidate();
    } else if (id === 'sky:bounds' || id === 'sky:systems') {
      if (depth) return;
      if (id === 'sky:bounds') {
        showBounds = !showBounds;
        const original = resetPose;
        resetPose = homePose();
        if (!flight && pose === original) {
          if (reduced.matches) pose = resetPose;
          else flight = { from: pose, to: resetPose, elapsed: 0, startDepth: 0 };
        }
      } else showSystems = !showSystems;
      mark(null);
      setTitle();
      invalidate();
    } else if (id === 'sky:list') open(hand);
    else if (id === 'sky:unpin') {
      pinned = null;
      updateCard();
      invalidate();
    } else if (id === 'sky:left' || id === 'sky:right') {
      const i = patterns.indexOf(current) + (id === 'sky:right' ? 1 : -1);
      show(patterns[(i + patterns.length) % patterns.length]);
    } else if (id === 'sky:depth' || id === 'sky:earth') {
      const nextDepth = id === 'sky:depth';
      const star = pinned?.hip && (!nextDepth || pinned.dist != null) ? pinned : null;
      show(current, nextDepth, true, star);
    } else if (id.startsWith('sky:') && isOpen())
      panel.querySelector('[data-aim="' + id + '"]')?.click();
  }
  dock.onclick = card.onclick = (e) => {
    const button = e.target.closest('[data-aim]');
    if (button && !button.disabled) activate(button.dataset.aim);
  };
  $('skyLink').onclick = () => open();
  function pick(x, y, hand) {
    if (hand) {
      const rect = canvas.getBoundingClientRect();
      for (const root of isOpen() ? [panel] : [dock, card, labels]) {
        if (root.hidden) continue;
        for (const button of root.querySelectorAll('button[data-aim]:enabled:not([hidden])')) {
          const box = button.getBoundingClientRect();
          if (
            box.width &&
            x + rect.left >= box.left - 1 &&
            x + rect.left <= box.right + 1 &&
            y + rect.top >= box.top - 3 &&
            y + rect.top <= box.bottom + 3
          )
            return {
              id: button.dataset.aim,
              button,
              name: button.getAttribute('aria-label') || button.innerText,
            };
        }
      }
    }
    if (flight || isOpen()) return null;
    let best = null,
      min = hand ? 30 : 13;
    for (const item of items) {
      if (!item.visible) continue;
      const d = Math.hypot(x - item.x, y - item.y);
      if (d < min) {
        best = item;
        min = d;
      }
      if (
        item.box &&
        Math.abs(x - item.box.cx) < item.box.width / 2 &&
        Math.abs(y - item.box.cy) < item.box.height / 2
      )
        return item;
    }
    if (depth || !showSystems || min < (hand ? 13 : 8)) return best;
    let dot = null;
    min = Math.min(min, hand ? 18 : 10);
    for (const item of projected) {
      const d = Math.hypot(x - item.x, y - item.y);
      const score = d - (hand && hover?.system === item.system ? 4 : 0);
      if (score < min) {
        dot = item;
        min = score;
      }
    }
    if (!dot) return best;
    let count = 1;
    if (pose.fov > 0.251)
      for (const other of projected)
        if (dot !== other && Math.hypot(dot.x - other.x, dot.y - other.y) < (hand ? 13 : 7))
          count++;
    const name = shortName(dot.system);
    return {
      ...dot,
      count,
      name: count > 1 ? '放大 ' + count + ' 个相邻系统' : name + ' · 进入行星系统',
      id: count > 1 ? 'sky:group:' + dot.id : dot.id,
    };
  }
  function projectSystems() {
    projected.length = 0;
    if (!showSystems || depth || flight) return;
    for (const item of directions) {
      v.copy(item.direction).project(camera);
      if (v.z < -1 || v.z > 1 || Math.abs(v.x) >= 1 || Math.abs(v.y) >= 1) continue;
      item.x = ((1 + v.x) * width) / 2;
      item.y = ((1 - v.y) * height) / 2;
      projected.push(item);
    }
  }
  function place() {
    labels.hidden = !!flight;
    if (flight) return;
    const names = $('labels').checked;
    const shownNearby = new Set();
    function hideUnused() {
      for (const { el } of nearby) if (!el.hidden && !shownNearby.has(el)) el.hidden = true;
    }
    const placed = [];
    const blocked = (x, y, w, h) =>
      placed.some(
        (r) =>
          Math.abs(r.cx - x) < (r.width + w) / 2 + 5 && Math.abs(r.cy - y) < (r.height + h) / 2 + 4,
      );
    for (const i of items) {
      v.copy(i.star.position).project(camera);
      const x = (i.x = (v.x + 1) * width * 0.5),
        y = (i.y = (1 - v.y) * height * 0.5);
      i.visible = v.z > -1 && v.z < 1 && x > 8 && y > 8 && x < width - 8 && y < height - 8;
      i.el.hidden = !i.visible;
      i.box = null;
      if (!i.visible) continue;
      i.el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      i.el.classList.toggle('system', !!i.star.host);
      i.el.classList.toggle('pinned', pinned === i.star);
      if (!names) i.span.hidden = true;
      placed.push({ cx: x, cy: y, width: 14, height: 14 });
    }
    if (!names) return hideUnused();
    placed.push(
      { cx: 160, cy: 46, width: 320, height: 92 },
      { cx: width - 79, cy: 50, width: 158, height: 100 },
      { cx: width / 2, cy: height - 50, width: 764, height: 100 },
    );
    const priority = (i) =>
      i.star === pinned ? -4 : solar(i.star) ? -3 : i.star.host ? -2 : i.star.mag;
    let count = 0;
    for (const i of items.filter((i) => i.visible).sort((a, b) => priority(a) - priority(b))) {
      const { star: s, x, y } = i;
      const important = solar(s) || s.host || s === pinned;
      if (!important && count >= (depth ? 6 : 3)) {
        i.span.hidden = true;
        continue;
      }
      const w = Math.max(
          depth ? 78 : 45,
          s.name.length * (s.name.charCodeAt(0) > 127 ? 14 : 8) + 6,
        ),
        h = depth ? 36 : 20;
      const side = x < width / 2 ? -1 : 1;
      for (const [dx, dy] of [
        [side, -1],
        [side, 1],
        [-side, -1],
        [-side, 1],
      ]) {
        const cx = x + dx * (w / 2 + 25),
          cy = y + dy * (h / 2 + 12);
        if (
          cx < w / 2 + 8 ||
          cx > width - w / 2 - 8 ||
          cy < h / 2 + 5 ||
          cy > height - h / 2 - 8 ||
          blocked(cx, cy, w, h)
        )
          continue;
        i.span.hidden = false;
        i.span.style.width = w + 'px';
        i.span.className = (dx < 0 ? 'left ' : 'right ') + (dy < 0 ? 'above' : 'below');
        i.box = { cx, cy, width: w, height: h };
        placed.push(i.box);
        count++;
        break;
      }
      if (!i.box) i.span.hidden = true;
    }
    if (depth || !$('skyLines').checked) return hideUnused();
    // Use the visible portion of a neighbouring figure. This keeps labels
    // alongside their stars, including for constellations crossing RA zero.
    for (const { pattern, el } of nearby) {
      if (pattern === current || shownNearby.size >= 5) continue;
      let x = 0,
        y = 0,
        n = 0;
      for (const s of pattern.members) {
        v.copy(s.direction).project(camera);
        if (v.z >= 1 || Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.98) continue;
        x += ((1 + v.x) * width) / 2;
        y += ((1 - v.y) * height) / 2;
        n++;
      }
      if (n < Math.min(3, pattern.members.length)) continue;
      x /= n;
      y /= n;
      if (Math.hypot(x / width - 0.5, y / height - 0.5) < 0.26) continue;
      for (const [dx, dy] of [
        [0, 0],
        [0, 40],
        [0, -40],
        [-52, 0],
        [52, 0],
      ]) {
        const cx = x + dx,
          cy = y + dy;
        if (cx < 57 || cx > width - 57 || cy < 36 || cy > height - 46 || blocked(cx, cy, 96, 36))
          continue;
        el.hidden = false;
        el.style.transform = 'translate3d(' + cx + 'px,' + cy + 'px,0)';
        placed.push({ cx, cy, width: 130, height: 66 });
        shownNearby.add(el);
        break;
      }
    }
    hideUnused();
  }
  function zoom(factor) {
    if (isOpen() || !pose || flight) return;
    mark(null);
    pose = { ...pose, fov: clamp(pose.fov * factor, depth ? 2 : 0.25, 139) };
    invalidate();
  }
  function transform(type, dx, dy) {
    if (isOpen() || !pose || flight || (!dx && !dy)) return;
    if (type === 'zoom') return zoom(Math.exp(dy * 3.2));
    const size = 2 * Math.tan(angle(pose.fov) / 2);
    if (type === 'fist' && depth) {
      const pan = new T.Vector3(-dx * camera.aspect, dy, 0)
        .multiplyScalar(pose.distance * size)
        .applyQuaternion(pose.q);
      pose = { ...pose, target: pose.target.clone().add(pan) };
    } else {
      const speed = depth ? -3.4 : angle(pose.fov);
      const q = pose.q
        .clone()
        .multiply(
          new T.Quaternion().setFromEuler(
            new T.Euler(dy * speed, dx * speed * camera.aspect, 0, 'YXZ'),
          ),
        );
      pose = { ...pose, q };
    }
    invalidate();
  }
  const gestures = createViewGestures({
    rotate: (dx, dy) => transform('open', dx / width, dy / height),
    pan: (dx, dy) => transform('fist', dx / width, dy / height),
    zoom: delta => zoom(Math.exp(delta)),
  });
  function moved(e) {
    return e.detail && gestures.consumed;
  }
  function down(e) {
    if (!active || isOpen() || flight) return;
    const surface = e.target.closest('button,canvas');
    if (surface) gestures.down(e, surface);
  }
  function suppressDragClick(e) {
    if (active && moved(e)) e.stopImmediatePropagation();
  }
  const context = (e) => {
    if (active) e.preventDefault();
  };
  const events = {
    pointerdown: down,
    pointermove: gestures.move,
    pointerup: gestures.up,
    pointercancel: gestures.cancel,
    lostpointercapture: gestures.cancel,
    contextmenu: context,
  };
  canvas.addEventListener('click', suppressDragClick, true);
  for (const surface of [canvas, labels])
    for (const [type, handler] of Object.entries(events)) surface.addEventListener(type, handler);
  function drawView() {
    placeSkyCamera(camera, pose);
    model.render(renderer, camera, $('skyLines').checked, {
      bounds: showBounds,
      art: showArt,
      systems: showSystems,
      opacity: 1 - T.MathUtils.smoothstep(depthAmount, 0, 0.22),
      depth: depthAmount,
    });
  }
  function capture(aspect) {
    if (!pose || !Number.isFinite(aspect) || aspect <= 0) return;
    const original = camera.aspect;
    try {
      camera.aspect = aspect;
      drawView();
    } finally {
      camera.aspect = original;
      placeSkyCamera(camera, pose);
    }
  }
  function render(delta, dirty, auto) {
    if (flight) {
      flight.elapsed += delta;
      const t = T.MathUtils.smoothstep(flight.elapsed, 0, 0.78);
      pose =
        t === 1 ? flight.to : interpolateSky(flight.from, flight.to, t, flight.fit, camera.aspect);
      depthAmount = T.MathUtils.lerp(flight.startDepth, Number(depth), t);
      if (t === 1) {
        if (flight.selectAtEnd) select();
        flight = null;
      }
      dirty = true;
    } else if (auto && !gestures.active && !isOpen() && !hover) {
      transform('open', delta * 0.021, 0);
      dirty = true;
    }
    if (!dirty) return false;
    drawView();
    if (delta !== 0) {
      projectSystems();
      place();
      updateCard();
      const value =
        (Math.tan(angle(resetPose.fov) / 2) / Math.tan(angle(pose.fov) / 2)).toFixed(1) + '×';
      if ($('magnification').textContent !== value) $('magnification').textContent = value;
    }
    return true;
  }
  return {
    enter,
    goTo,
    snapshot,
    restore,
    leave,
    resize,
    action,
    pick,
    mark,
    transform,
    zoom,
    capture,
    render,
    isOpen,
    close,
    get name() {
      return current.name;
    },
    get flying() {
      return !!flight;
    },
    reset() {
      show(current, depth);
    },
    link(hosts) {
      linkSystems(stars, hosts);
      directions = assignRegions(patterns, hosts);
      model.setDirections(directions);
      directory.refresh();
      if (active) {
        setTitle();
        if (!flight?.selectAtEnd) select();
        invalidate();
      }
    },
    load(buffer) {
      model.load(buffer);
      invalidate();
    },
    dispose() {
      controls.remove();
      locator.remove();
      canvas.removeEventListener('click', suppressDragClick, true);
      for (const surface of [canvas, labels])
        for (const [type, handler] of Object.entries(events))
          surface.removeEventListener(type, handler);
      directory.dispose();
      model.dispose();
    },
  };
}
