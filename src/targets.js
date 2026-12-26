import { MathUtils, Vector3 } from 'three';
import { $ } from './ui.js';

// Labels and hand hit-testing share one projection. Never move a target to
// the edge when its 3D position has actually left the viewport.
export function createTargets(onSelect) {
  const root = $('targets');
  let list = [],
    hover = null,
    mouseTarget = null;
  const temp = new Vector3();
  const dynamic = new Map();
  let overviewZoom = 1;
  // The marker stays on the projected point. Its leader ends at the near
  // end of the label's underline. The label itself is also a dwell target.
  function leader(el, dx, dy, width) {
    const lineX = dx - Math.sign(dx) * (width / 2 - 3);
    const lineY = dy + 13;
    el.style.setProperty('--leader', Math.hypot(lineX, lineY) + 'px');
    el.style.setProperty('--angle', Math.atan2(lineY, lineX) + 'rad');
    el.lastElementChild.style.width = width + 'px';
    el.classList.toggle('flip', dx < 0);
  }
  function button(item) {
    const el = document.createElement('button');
    el.className = 'target ' + item.kind;
    // The first projection may wait for shader compilation.
    el.hidden = true;
    el.setAttribute('aria-label', item.aria || '查看' + item.name);
    const caption = document.createElement('span');
    caption.textContent = item.label || item.name;
    el.append(document.createElement('i'), caption);
    if (item.host) el.dataset.system = item.host.name;
    el.onclick = () => onSelect(item.id);
    el.onpointerenter = (e) => {
      if (e.pointerType === 'mouse') mouseTarget = el;
    };
    el.onpointerleave = () => {
      if (mouseTarget === el) mouseTarget = null;
    };
    root.appendChild(el);
    return el;
  }
  function set(items) {
    hover = mouseTarget = null;
    root.replaceChildren();
    dynamic.clear();
    list = items.map((item) => ({ ...item, el: button(item), x: 0, y: 0, visible: false }));
  }
  function place(camera, w, h, show, field = null) {
    overviewZoom = field?.zoom ?? 1;
    const occupied = [];
    const planets = show && list[0]?.kind === 'planet';
    // Project every body before placing the first caption. Outer planets
    // can lie in front of the inner orbits at the current UTC date.
    const focal = h / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
    for (const item of list) {
      const v = temp.copy(item.position).project(camera);
      item.x = (v.x + 1) * w / 2;
      item.y = (1 - v.y) * h / 2;
      item.inFront = v.z > -1 && v.z < 1;
      if (planets) item.disc = focal * (item.radius || 0) / Math.max(camera.near, camera.position.distanceTo(item.position));
    }
    for (const item of list) {
      const { x, y } = item;
      const major = item.kind === 'beacon',
        isStar = item.kind.startsWith('catalog-star');
      if (item.host && occupied.length > Math.min(12, Math.floor((w * h) / 41000))) {
        item.visible = false;
        item.el.hidden = true;
        continue;
      }
      const pad = major ? 14 : 10;
      item.visible = item.inFront && x > pad && x < w - pad && y > pad && y < h - pad;
      const el = item.el;
      if (major) {
        const strength = field?.sunStrength ?? 1;
        el.style.opacity = strength;
        if (strength < 0.14) item.visible = false;
      }
      if (item.kind === 'deep-host') {
        el.style.opacity = 1 - MathUtils.smoothstep(overviewZoom, 1.5, 3.1);
        if (w < 355 || h < 368 || overviewZoom >= 3.1) item.visible = false;
      }
      if (!item.visible || !show) {
        el.hidden = true;
        continue;
      }
      const right = major ? x < w - 86 : x < w - 96;
      if (item.kind === 'deep-host') {
        const width = item.name.length * (w <= 565 ? 6.65 : 8.4) + 12;
        const reach = width / 2 + Math.min(74, w * 0.079);
        const cx = Math.max(width / 2 + 12, Math.min(w - width / 2 - 12, x + item.side * reach));
        const cy = y + item.side * Math.min(164, h * (w < 565 ? 0.185 : 0.209));
        const obstructed =
          cy < (cx - width / 2 < 220 ? 107 : 60) ||
          cy > h - (w < 565 ? 74 : 94) ||
          occupied.some(
            (b) =>
              (Math.abs(cx - b.x) < (b.width + width) / 2 + 8 && Math.abs(cy - b.y) < 30) ||
              Math.hypot(b.px - x, b.py - y) < 17,
          );
        if (obstructed) {
          el.hidden = true;
          item.visible = false;
          continue;
        }
        el.hidden = false;
        el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
        const span = el.lastElementChild;
        span.style.left = cx - x + 11 + 'px';
        span.style.top = cy - y + 11 + 'px';
        leader(el, cx - x, cy - y, width);
        item.box = { x: cx, y: cy, width, px: x, py: y };
        occupied.push(item.box);
        continue;
      }
      const angled = major && field && overviewZoom < 3.1;
      const gap = angled ? Math.min(w * 0.055, 56) : major ? 24 : 12;
      const labelWidth = major ? 73 : isStar ? Math.max(62, item.name.length * 8 + 18) : 45;
      const margin = Math.max(22, Math.round(item.disc || 0) + 15);
      const offsets = angled
        ? [-Math.min(h * 0.115, 85), 47, 0]
        : major || isStar
          ? [0, -26, 26]
          : [margin, -margin, margin + 14, -margin - 14, margin + 28, -margin - 28];
      let best;
      for (const dx of planets ? [0, 38, -38, 68, -68] : [0]) {
        for (const off of offsets) {
          let cx = major || isStar ? x + (right ? 1 : -1) * (gap + labelWidth / 2) : x;
          cx = Math.min(w - labelWidth / 2 - 4, Math.max(labelWidth / 2 + 4, cx + dx));
          const cy = y + off;
          if (cy < 12 || cy > h - 13 || (angled && (cy < 65 || cy > h - 72))) continue;
          if (
            planets &&
            list.some(
              (p) => p.inFront && p !== item &&
                Math.abs(cx - p.x) < labelWidth / 2 + Math.max(p.disc, 8) &&
                Math.abs(cy - p.y) < 12 + Math.max(p.disc, 8),
            )
          )
            continue;
          if (
            occupied.some(
              (b) => Math.abs(cx - b.x) < (labelWidth + b.width) / 2 + 3 && Math.abs(cy - b.y) < 23,
            )
          )
            continue;
          if (
            isStar &&
            occupied.some((b) => Math.abs(x - b.x) < b.width / 2 + 9 && Math.abs(y - b.y) < 21)
          )
            continue;
          if (
            isStar &&
            occupied.some((b) => Math.abs(cx - b.px) < labelWidth / 2 + 8 && Math.abs(cy - b.py) < 18)
          )
            continue;
          if (isStar && occupied.some((b) => Math.hypot(x - b.px, y - b.py) < 33)) continue;
          best = { x: cx, y: cy, width: labelWidth, px: x, py: y };
          break;
        }
        if (best) break;
      }
      if (isStar && !best) {
        el.hidden = true;
        item.visible = false;
        continue;
      }
      el.hidden = false;
      el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
      const span = el.lastElementChild;
      span.hidden = !best;
      if (planets) {
        const linked = best && (Math.abs(best.x - x) > 6 || Math.abs(best.y - y) > margin + 4);
        el.classList.toggle('offset', !!linked);
        if (linked) {
          el.style.setProperty('--angle', Math.atan2(best.y - y, best.x - x) + 'rad');
          el.style.setProperty('--leader', Math.hypot(best.x - x, best.y - y) - 12 + 'px');
          el.style.setProperty('--disc', item.disc + 2 + 'px');
        }
      }
      if (major) el.classList.toggle('linked', !!best && !!angled);
      if (best) {
        if (angled) leader(el, best.x - x, best.y - y, best.width);
        span.style.left = best.x - x + 11 + 'px';
        span.style.top = best.y - y + 11 + 'px';
        occupied.push(best);
      }
      item.box = best;
    }
    if (field) placeHosts(show ? field.ranked : [], occupied, w, h);
  }
  function placeHosts(ranked, occupied, w, h) {
    const compact = w <= 565;
    const budget = Math.min(
      Math.max(3, Math.floor((w * h) / 52000)),
      10,
      Math.ceil(1 + Math.log2(overviewZoom) * 1.15),
    );
    const taken = new Set();
    const level = MathUtils.smoothstep(overviewZoom, 1.6, 4.5);
    if (level > 0)
      for (const item of ranked) {
        if (taken.size >= budget) break;
        if (!item.visible || item.brightness < 0.16) continue;
        const { x, y, name } = item;
        if (y < 24 || x < 17 || x > w - 17 || y > h - (compact ? 76 : 86)) continue;
        if (overviewZoom < 3.1 && list.some((p) => p.id === item.id && p.visible)) continue;
        const width = Math.max(54, 14 + name.length * (compact ? 6.6 : 7.4));
        if (width > w * 0.52) continue;
        const existing = dynamic.get(item.id);
        const gap = existing ? 46 : 56;
        if (
          occupied.some(
            (b) =>
              Math.hypot(b.px - x, b.py - y) < gap ||
              (Math.abs(b.x - x) < b.width / 2 + 13 && Math.abs(b.y - y) < 24),
          )
        )
          continue;
        let box;
        const right = existing?.box?.right ?? x > w / 2;
        for (const side of [right, !right]) {
          const cx = x + (side ? 1 : -1) * (15 + width / 2);
          const lo = Math.min(x, cx - width / 2),
            hi = Math.max(x, cx + width / 2);
          if (
            lo < 8 ||
            hi > w - 8 ||
            (lo < (compact ? 198 : 245) && y < (compact ? 102 : 146)) ||
            (hi > w - 126 && y < (overviewZoom < 2.5 ? 72 : compact ? 128 : 176)) ||
            (hi > w - (compact ? 115 : 83) && y > h - 150)
          )
            continue;
          if (
            occupied.some(
              (b) =>
                (Math.abs(cx - b.x) < (width + b.width) / 2 + 10 && Math.abs(y - b.y) < 32) ||
                (Math.abs(cx - b.px) < width / 2 + 15 && Math.abs(y - b.py) < 23),
            )
          )
            continue;
          box = { x: cx, y, width, px: x, py: y, right: side };
          break;
        }
        if (!box) continue;
        const target = existing || { ...item, el: button(item) };
        if (!existing) target.el.hidden = false;
        target.x = x;
        target.y = y;
        target.box = box;
        target.el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
        target.el.style.opacity = level * MathUtils.smoothstep(item.brightness, 0.14, 0.29);
        target.el.lastElementChild.style.left = box.x - x + 11 + 'px';
        occupied.push(box);
        taken.add(item.id);
        if (!existing) dynamic.set(item.id, target);
      }
    for (const [id, target] of dynamic) {
      if (taken.has(id)) continue;
      if (mouseTarget === target.el) mouseTarget = null;
      target.el.remove();
      dynamic.delete(id);
    }
  }
  function closest(x, y, hand = false) {
    let result = null,
      score = Infinity;
    for (const i of [...list, ...dynamic.values()]) {
      if (!i.visible || (i.el.hidden && i.kind.startsWith('catalog-star'))) continue;
      const d = Math.hypot(x - i.x, y - i.y);
      const radius =
        (i.kind === 'beacon'
          ? 24 - 10 * MathUtils.smoothstep(overviewZoom, 3, 30)
          : i.kind === 'deep-host'
            ? hand
              ? 17
              : 11
            : hand
              ? 25
              : 15) + (hover === i ? 9 : 0);
      const box = i.el.hidden ? null : i.box;
      const label = box && Math.abs(x - box.x) < box.width / 2 && Math.abs(y - box.y) < 13;
      const weight = label ? Math.min(d, 9) : d;
      if (weight < radius && weight < score) {
        score = weight;
        result = i;
      }
    }
    return result;
  }
  function mark(item, progress = 0) {
    if (hover !== item) hover?.el.classList.remove('aimed');
    hover = item;
    if (item) {
      item.el.classList.add('aimed');
      item.el.style.setProperty('--progress', progress * 360 + 'deg');
    }
  }
  return { set, place, closest, mark, hovered: () => !!mouseTarget && !mouseTarget.hidden };
}
