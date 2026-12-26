import { $ } from './ui.js';
import { exactPlanet, fmt, lightYears, shortName, metric, parsecsToScene } from './exo-atlas.js';
import { SUN_X } from './stellar-data.js';
import { scaleStops, zoomAt, railPosition, railZoom, FIELD_PC, GALAXY_RADIUS } from './galactic-zoom.js';
import { armAngle } from './galaxy.js';
import { showFacts } from './exo-facts.js';
import { directoryMove, showOptions } from './directory-navigation.js';
import './explorer.css';

function createLocator() {
  const locator = $('diskLocator'),
    pin = $('locatorTarget'),
    field = $('locatorField');
  const unit = 41 / GALAXY_RADIUS;
  let path = '';
  for (let arm = 0; arm < 4; arm++) {
    const start = arm % 2 ? 2.32 : 1.51;
    const end = arm % 2 ? 7.5 : 7.96;
    for (let r = start; r < end; r += 0.09) {
      const a = armAngle(arm, r);
      path +=
        (r === start ? 'M' : 'L') +
        (unit * r * Math.cos(a)).toFixed(2) +
        ' ' +
        (unit * r * Math.sin(a)).toFixed(2);
    }
  }
  $('diskArms').setAttribute('d', path);
  $('locatorSun').setAttribute('cx', SUN_X * unit);
  return (center, zoom) => {
    locator.classList.toggle('shown', zoom >= 2.5);
    if (zoom < 2.5) return;
    // The pin stays legible even when the whole field is smaller than a pixel.
    const scale = Math.min(unit, 42 / Math.hypot(center.x, center.z));
    pin.setAttribute(
      'transform',
      'translate(' + (center.x * scale).toFixed(2) + ' ' + (center.z * scale).toFixed(2) + ')',
    );
    field.setAttribute('r', Math.max(5.4, 41 / zoom).toFixed(2));
  };
}

function textNode(tag, value) {
  const e = document.createElement(tag);
  e.textContent = value;
  return e;
}
function starButton(h, compact, planet = null) {
  const button = document.createElement('button');
  button.dataset.system = h.name;
  button.dataset.aim = planet ? 'planet:' + planet.name : h.id;
  const name = planet?.name || shortName(h);
  const count = h.planets.length + ' 颗行星';
  button.setAttribute(
    'aria-label',
    planet
      ? '直达行星 ' + name + '，宿主 ' + shortName(h)
      : '进入' + name + (name === h.name ? '' : ' ' + h.name) + '，' + count,
  );
  const main = textNode('b', name);
  if (!planet && name !== h.name && !compact) main.append(textNode('small', h.name));
  const icon = document.createElement('i');
  icon.style.setProperty(
    '--sun',
    !h.teff
      ? '#b9dfff'
      : h.teff < 3800
        ? '#ff7849'
        : h.teff < 5300
          ? '#ffa647'
          : h.teff < 6300
            ? '#ffe4a3'
            : '#91c6ff',
  );
  const label = document.createElement('span');
  const detail = planet ? shortName(h) + ' · ' + lightYears(h) : lightYears(h);
  label.append(main, textNode('small', compact ? count : detail));
  button.append(icon, label);
  if (!compact) button.append(textNode('em', planet ? '直达行星' : count));
  return button;
}

export function describeWorld(host, focus) {
  const record = focus?.planet;
  const summary = record
    ? [
        record.period != null ? '公转 ' + metric(record, 'period', '天') : '周期未知',
        record.radius != null ? '半径 ' + metric(record, 'radius', '倍地球') : '半径未知',
      ]
    : [lightYears(host), host.spect || metric(host, 'teff', 'K'), host.planets.length + ' 颗已确认行星'];
  const notes = record
    ? [
        record.year && record.year + ' 年发现',
        record.au != null ? '轨道半长轴 ' + metric(record, 'au', 'AU') : null,
        record.temp != null ? '平衡温度 ' + metric(record, 'temp', 'K') : null,
      ]
    : [
        host.name === 'Kepler-16'
          ? (focus ? '双星系统 · 主星 A' : '双星绕质心 · 橙色为伴星 B')
          : host.snum > 1 ? '多星系统仅展示目标宿主' : 'NASA 系外行星档案',
        '轨道与外观为示意',
      ];
  $('infoCard').replaceChildren(
    textNode('b', summary.filter(Boolean).join(' · ')),
    textNode('p', notes.filter(Boolean).join(' · ')),
  );
}

export function createExplorer({ activate, seekZoom, cancelAim }) {
  const locate = createLocator();
  const panel = $('navigator'),
    results = $('systemResults'),
    empty = $('systemEmpty'),
    input = $('systemQuery');
  const browse = $('browseSystems'),
    dock = $('destinations'),
    distances = $('distances');
  let data,
    view,
    filter = 'near',
    cursor = 0,
    matched = [],
    aimed;
  const choices = new Map();
  const size = () => Math.max(2, Math.min(6, Math.floor((panel.clientHeight - 180) / 48)));
  const isOpen = () => !panel.hidden;
  function close() {
    if (!isOpen()) return;
    panel.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    cancelAim();
    browse.focus({ preventScroll: true });
  }
  const resize = new ResizeObserver(() => {
    if (isOpen()) drawPage();
  });
  resize.observe(panel);
  function drawPage() {
    const n = size();
    const pages = Math.max(1, Math.ceil(matched.length / n));
    const pageIndex = Math.min(pages - 1, Math.floor(cursor / n));
    const start = pageIndex * n;
    const page = matched.slice(start, start + n);
    choices.clear();
    results.hidden = !page.length;
    empty.hidden = !!page.length;
    empty.replaceChildren();
    results.replaceChildren(
      ...page.map((host, i) => {
        const planet = exactPlanet(host, input.value);
        const button = starButton(host, false, planet);
        choices.set(button.dataset.aim, { host, planet, index: start + i });
        return button;
      }),
    );
    showOptions(input, results, start, cursor, matched.length);
    if (!page.length) {
      const other = filter === 'near' ? 0 : data.search(input.value).length;
      if (other) {
        const expand = textNode('button', '在全部系统中查看 ' + fmt(other) + ' 个匹配项');
        expand.dataset.aim = 'filter:near';
        empty.append(textNode('p', '当前筛选条件下没有匹配项'), expand);
      } else empty.append(textNode('p', '没有匹配的系统，请检查名称或编号'));
    }
    panel.querySelector('[data-aim=prev]').disabled = !pageIndex;
    panel.querySelector('[data-aim=next]').disabled = pageIndex === pages - 1;
    $('pageReadout').textContent = fmt(matched.length) + ' 个 · ' + (pageIndex + 1) + ' / ' + pages;
  }
  function search(reset = true) {
    matched = data.search(input.value, filter);
    if (reset) cursor = 0;
    for (const b of panel.querySelectorAll('.filter-bar button'))
      b.setAttribute('aria-pressed', String(b.dataset.aim === 'filter:' + filter));
    drawPage();
  }
  input.oninput = () => search();
  panel.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    if (e.target !== input || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      const selected = results.querySelector('[aria-selected="true"]') || empty.querySelector('button');
      if (selected) activate(selected.dataset.aim);
      return;
    }
    const next = directoryMove(e, cursor, size(), matched.length);
    if (next === null) return;
    cursor = next;
    drawPage();
  };
  function open(hand = false) {
    if (!data) return;
    if (isOpen()) return close();
    cancelAim();
    panel.hidden = false;
    search(false);
    if (!hand && matchMedia('(pointer:fine)').matches) input.focus({ preventScroll: true });
  }
  function selection(id) {
    if (!isOpen()) return null;
    const choice = choices.get(id);
    // Keep the selected row visible even if the window changed size in detail view.
    if (choice) cursor = choice.index;
    return choice;
  }
  function action(id, hand = false) {
    if (id === 'dismiss') close();
    else if (id === 'browse') open(hand);
    else if (id === 'prev' || id === 'next') {
      const n = size();
      const page = Math.floor(cursor / n) + (id === 'prev' ? -1 : 1);
      cursor = Math.max(0, Math.min(matched.length - 1, page * n));
      drawPage();
    } else if (id.startsWith('filter:')) {
      filter = id.slice(7);
      search();
    } else if (id.startsWith('range:')) {
      seekZoom(zoomAt(Number(id.slice(6))));
    } else return false;
    return true;
  }
  function click(e) {
    const button = e.target.closest('[data-aim]');
    if (button && !button.disabled) activate(button.dataset.aim);
  }
  for (const el of [panel, dock, browse, distances]) el.onclick = click;
  $('systemsLink').onclick = () => open();
  $('facts').onclick = () => {
    cancelAim();
    showFacts(view.system, view.focus?.planet, data.date);
  };
  function load(atlas) {
    data = atlas;
    $('systemsLink').disabled = false;
    $('systemsLink').querySelector('span').textContent = '系统目录 · ' + fmt(data.systems.length);
    $('systemsLink').onclick = () => open();
    $('systemCount').textContent = fmt(data.count) + ' 颗行星';
    dock.replaceChildren(...data.featured.map((h) => starButton(h, true)));
    update(view);
  }
  // The scale is a control for the Galactic disk, independent of the archive.
  const scaleButtons = scaleStops.map((r) => {
    const button = textNode('button', Number.isFinite(r) ? fmt(r) + ' pc' : '银河全景');
    button.dataset.aim = 'range:' + r;
    button.title = Number.isFinite(r)
      ? '以选区或当前视角为中心，取景半径约 ' + fmt(r) + ' 秒差距'
      : '拉远至银河全景';
    return button;
  });
  $('scaleStops').replaceChildren(...scaleButtons);
  let previousStop = -1;
  const rail = $('zoomRail');
  rail.max = scaleStops.length - 1;
  rail.oninput = () => seekZoom(railZoom(rail.valueAsNumber), false);
  function scale(zoom, center, visibleCount) {
    locate(center, zoom);
    const at = railPosition(zoom);
    if (!rail.matches(':active') && Math.abs(rail.valueAsNumber - at) > 0.005) rail.value = at;
    const radius = zoom < 1.001 ? '银河全景' : '半径约 ' + fmt(Math.round(FIELD_PC / zoom)) + ' pc';
    if (rail.ariaValueText !== radius) rail.ariaValueText = radius;
    distances.style.setProperty('--at', ((at * 100) / (scaleStops.length - 1)).toFixed(3) + '%');
    const step = Math.round(at);
    if (step !== previousStop) {
      previousStop = step;
      scaleButtons.forEach((b, index) => b.setAttribute('aria-pressed', String(step === index)));
    }
    const local = zoom >= 3.5;
    const nearSun = Math.hypot(center.x - SUN_X, center.y, center.z) < parsecsToScene(1000);
    const label = !local
      ? '银河系'
      : nearSun
        ? '太阳邻域'
        : center.length() < parsecsToScene(1500)
          ? '银心区域'
          : '银河星区';
    const code = local ? 'GALACTIC SECTOR' : 'MILKY WAY';
    const sub = local
      ? '半径约 ' +
        fmt(Math.round(FIELD_PC / zoom)) +
        ' pc' +
        (visibleCount ? ' · 青色星点可进入' : ' · 背景星点为示意')
      : '银盘与旋臂为结构示意';
    const coordinates =
      ['X', 'Y', 'Z']
        .map((axis, i) => axis + ' ' + Math.round(center.getComponent(i) / parsecsToScene(1)))
        .join('  ') + ' pc';
    for (const [id, value] of [
      ['eyebrow', code],
      ['sceneTitle', label],
      ['subtitle', sub],
      ['regionCoords', coordinates],
    ]) {
      const el = $(id);
      if (el.textContent !== value) el.textContent = value;
    }
  }
  function update(next) {
    if (!next) return;
    // Retain the search when returning to the same map. Starting from a
    // different layer must not hide systems behind a previous filter.
    if (
      view &&
      next.mode !== 'solar' &&
      next.mode !== (view.mode === 'solar' ? view.returnTo : view.mode)
    ) {
      filter = 'near';
      input.value = '';
      cursor = 0;
    }
    view = next;
    close();
    const map = ['overview', 'catalog'].includes(next.mode);
    $('facts').hidden = !next.system;
    browse.hidden = !map || !data;
    dock.hidden = !data || !!next.focus || next.mode !== 'catalog';
    distances.hidden = next.mode !== 'overview';
    $('systemsLink').hidden = !map;
    $('skyEntry').hidden = next.mode !== 'overview';
    previousStop = -1;
    $('systemHover').hidden = true;
    mark(null);
  }
  function pick(x, y) {
    const scene = $('scene').getBoundingClientRect();
    const elements = isOpen() ? [panel] : [dock, browse, distances, $('skyEntry')];
    for (const el of elements) {
      if (el.hidden) continue;
      for (const b of el.matches('button') ? [el] : el.querySelectorAll('button:not(:disabled)')) {
        if (!b.offsetWidth) continue;
        const r = b.getBoundingClientRect();
        if (
          x + scene.left >= r.left - 2 &&
          x + scene.left <= r.right + 2 &&
          y + scene.top >= r.top - 3 &&
          y + scene.top <= r.bottom + 3
        ) {
          return {
            id: b.dataset.aim,
            name: b.getAttribute('aria-label') || b.dataset.system || b.textContent,
            button: b,
          };
        }
      }
    }
    return null;
  }
  function mark(hit, progress = 0) {
    if (aimed !== hit?.button) aimed?.classList.remove('aimed');
    aimed = hit?.button;
    if (aimed) {
      aimed.classList.add('aimed');
      aimed.style.setProperty('--dwell', progress * 100 + '%');
    }
  }
  return {
    load,
    update,
    action,
    selection,
    open,
    pick,
    mark,
    close,
    isOpen,
    scale,
    dispose() {
      resize.disconnect();
    },
  };
}
