import './sky-directory.css';
import { shortName, lightYears } from './exo-atlas.js';
import { directoryMove, showOptions } from './directory-navigation.js';

const zodiac = 'Ari Tau Gem Cnc Leo Vir Lib Sco Sgr Cap Aqr Psc'.split(' ');
const aliases = {
  Aqr: '水瓶座',
  Sgr: '射手座',
  Vir: '处女座',
  Cap: '魔羯座',
  Lib: '天平座',
  UMa: '北斗 北斗七星 瑶光',
  UMi: '勾陈一',
  Ori: '猎户腰带 猎户座腰带 参宿三星',
  Lyr: '织女星 夏季大三角',
  Cyg: '夏季大三角 北十字',
  Aql: '牛郎星 夏季大三角',
  Sco: '大火',
  Tau: '昴星团 七姐妹',
  Dor: '箭鱼座',
  Ind: '印地安座',
};
const normalize = (s) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replaceAll('开普勒', 'kepler')
    .replace(/[\p{M}\s'’._-]/gu, '');

// Stereographic projection about the mean line-star direction, with north up
// and increasing right ascension to the left, including across the RA seam.
function thumbnail({ members, lines }) {
  const forward = members[0].direction.clone().set(0, 0, 0);
  for (const star of members) forward.add(star.direction);
  forward.normalize();
  const right = forward.clone().set(-forward.z, 0, forward.x);
  if (right.lengthSq() < 1e-12) right.set(1, 0, 0);
  right.normalize();
  const up = right.clone().cross(forward);
  const points = members.map(({ direction: d }) => {
    const scale = 1 / (1 + d.dot(forward));
    return [d.dot(right) * scale, -d.dot(up) * scale];
  });
  const xs = points.map(([x]) => x),
    ys = points.map(([, y]) => y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const k = Math.min(66 / width, 44 / height);
  const positions = new Map();
  let dots = '';
  for (const [i, [x, y]] of points.entries()) {
    const u = (39 + k * (x - Math.min(...xs) - width / 2)).toFixed(2);
    const v = (28 + k * (y - Math.min(...ys) - height / 2)).toFixed(2);
    positions.set(members[i].hip, u + ' ' + v);
    dots += `<circle cx="${u}" cy="${v}" r="1.65"/>`;
  }
  const segments = lines.map(([a, b]) => 'M' + positions.get(a) + 'L' + positions.get(b)).join('');
  return `<svg aria-hidden="true" viewBox="0 0 78 56"><path d="${segments}" stroke="currentColor" fill="none"/>${dots}</svg>`;
}

const icon = (path) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;

export function createSkyDirectory({ patterns, choose, openSystem, close }) {
  const panel = document.getElementById('skyDirectory');
  panel.innerHTML = `
    <div class="navigator-head">
      <h2>星座目录</h2><small>全天 ${patterns.length} 星座</small>
      <button data-aim="sky:close" aria-label="关闭星座目录">${icon('M6 6l12 12M6 18L18 6')}</button>
    </div>
    <label class="system-input">${icon('M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5')}
      <input type="search" autocomplete="off" placeholder="搜索星座、恒星或 HIP 编号" aria-label="搜索星座、恒星或 HIP 编号" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="skyResults">
    </label>
    <div class="filter-bar">
      <button data-aim="sky:filter:all" aria-label="全部星座">全部</button>
      <button data-aim="sky:filter:zodiac" aria-label="传统黄道十二星座">传统黄道十二星座</button>
      <button data-aim="sky:filter:planets" aria-label="连线恒星中含行星系统" title="至少一颗连线恒星匹配行星系统"><i></i>连线星有行星</button>
      <button data-aim="sky:filter:regions" title="按天区内已归档宿主数量排序">天区系统数</button>
    </div>
    <div class="sky-results" id="skyResults" aria-label="匹配的星座或天区系统"></div>
    <div class="navigator-foot">
      <button data-aim="sky:prev" aria-label="上一页">${icon('M15 6l-6 6 6 6')}上一页</button>
      <output aria-live="polite"></output>
      <button data-aim="sky:next" aria-label="下一页">下一页${icon('M9 6l6 6-6 6')}</button>
    </div>`;
  const input = panel.querySelector('input');
  const grid = panel.querySelector('.sky-results');
  const prev = panel.querySelector('[data-aim="sky:prev"]');
  const next = panel.querySelector('[data-aim="sky:next"]');
  const filters = panel.querySelectorAll('.filter-bar button');
  const regionFilters = document.createElement('div');
  regionFilters.className = 'filter-bar';
  regionFilters.innerHTML = `
    <button data-aim="sky:filter:all">全部系统</button>
    <button data-aim="sky:filter:multi">多行星</button>
    <button data-aim="sky:filter:direction">仅有方向</button>
    <button data-aim="sky:regions">切换星座</button>`;
  regionFilters.hidden = true;
  panel.querySelector('.filter-bar').after(regionFilters);
  const regionButtons = regionFilters.querySelectorAll('[data-aim^="sky:filter"]');
  const placeholder = input.placeholder;
  const cards = new Map();
  const ordered = patterns;
  const hosts = (p) => p.members.some((star) => star.host);
  const keywords = new Map(
    patterns.map((p) => [
      p,
      [
        p.id,
        p.name,
        p.latin,
        ...(aliases[p.id] || '').split(' '),
        ...p.members.flatMap((s) => [s.name, s.proper, 'HIP' + s.hip, String(s.hip)]),
      ]
        .filter(Boolean)
        .map(normalize),
    ]),
  );

  let current, filter, matches, cursor, pageSize, region;
  function card(p) {
    if (!cards.has(p)) {
      const button = document.createElement('button');
      button.dataset.aim = 'sky:open:' + p.id;
      button.innerHTML = thumbnail(p) + '<span><b></b><small></small></span><i></i>';
      button.querySelector('b').textContent = p.name;
      button.querySelector('small').textContent = p.latin;
      cards.set(p, button);
    }
    const button = cards.get(p);
    const total = p.systems?.length;
    const count = total ? total.toLocaleString('zh-CN') + ' 个系统' : '';
    button.querySelector('small').textContent = filter === 'regions' ? count || p.latin : p.latin;
    button.title = count ? p.name + '天区 · ' + count : p.name;
    button.setAttribute('aria-current', String(p.id === current));
    button.querySelector('i').hidden = !hosts(p);
    button.setAttribute('aria-label', p.name + ' ' + p.latin + (hosts(p) ? '，含行星系统' : ''));
    return button;
  }
  function systemCard(host, i) {
    const b = document.createElement('button');
    b.dataset.aim = 'sky:system:' + i;
    b.dataset.system = host.name;
    b.className = 'sky-system-card';
    b.innerHTML = '<span><b></b><small></small></span>';
    const name = shortName(host);
    b.querySelector('b').textContent = name;
    const dist = host.dist == null ? '仅有方向' : lightYears(host);
    b.querySelector('small').textContent = dist + ' · ' + host.planets.length + ' 颗行星';
    b.title = '进入 ' + name + (name === host.name ? '' : ' · ' + host.name);
    b.classList.toggle('direction-only', host.dist == null);
    return b;
  }
  function draw() {
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    cursor = Math.max(0, Math.min(matches.length - 1, cursor));
    const index = Math.floor(cursor / pageSize);
    const start = index * pageSize;
    const page = matches.slice(start, start + pageSize);
    grid.replaceChildren(...page.map((entry, i) => region ? systemCard(entry, start + i) : card(entry)));
    showOptions(input, grid, start, cursor, matches.length);
    if (!matches.length) {
      grid.innerHTML =
        '<div>没有匹配的' +
        (region ? '系统' : '星座') +
        '<button data-aim="sky:reset">清除搜索与筛选</button></div>';
    }
    prev.disabled = index === 0;
    next.disabled = index === pages - 1;
    panel.querySelector('output').textContent =
      matches.length + ' 个 · ' + (index + 1) + ' / ' + pages;
  }
  function layout() {
    const cols = grid.clientWidth >= 645 ? 3 : 2;
    const rows = Math.max(1, Math.floor((grid.clientHeight + 8) / 80));
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
    return cols * rows;
  }
  function searchPatterns(query) {
    let candidates = ordered;
    if (filter === 'zodiac')
      candidates = zodiac.map((id) => patterns.find((p) => p.id === id)).filter(Boolean);
    else if (filter === 'planets') candidates = ordered.filter(hosts);
    else if (filter === 'regions')
      candidates = [...ordered].sort((a, b) => (b.systems?.length || 0) - (a.systems?.length || 0));
    matches = candidates.filter((p) => keywords.get(p).some((key) => key.includes(query)));
    if (query) {
      const score = (p) => (keywords.get(p).includes(query) ? 0 : 1);
      matches.sort((a, b) => score(a) - score(b));
    }
  }
  function search(reset = true) {
    const query = normalize(input.value);
    if (region) {
      matches = region.systems.filter((host) => {
        if (filter === 'multi' && host.planets.length < 2) return false;
        if (filter === 'direction' && host.dist != null) return false;
        return !query || host.key.some((key) => key.includes(query));
      });
      if (query) {
        const rank = (h) => (h.name === input.value.trim() ? 0 : h.key.includes(query) ? 1 : 2);
        matches.sort((a, b) => rank(a) - rank(b));
      }
    } else searchPatterns(query);
    if (reset) cursor = 0;
    for (const b of region ? regionButtons : filters)
      b.setAttribute('aria-pressed', String(b.dataset.aim === 'sky:filter:' + filter));
    draw();
  }
  function reset() {
    filter = 'all';
    input.value = '';
    search();
  }
  function select(id) {
    const query = normalize(input.value);
    const star =
      query &&
      patterns
        .find((p) => p.id === id)
        ?.members.find((s) =>
          [s.name, s.proper, 'HIP' + s.hip, String(s.hip)].some((k) => normalize(k) === query),
        );
    choose(id, star || null);
  }
  panel.onclick = (event) => {
    const button = event.target.closest('button[data-aim]');
    if (!button || button.disabled) return;
    const [, action, value] = button.dataset.aim.split(':');
    if (action === 'open') select(value);
    if (action === 'system') openSystem(matches[Number(value)]);
    if (action === 'regions') open(false, current);
    if (action === 'close') close();
    if (action === 'reset') reset();
    if (action === 'filter') {
      filter = value;
      search();
    }
    if (action === 'prev' || action === 'next') {
      cursor = (Math.floor(cursor / pageSize) + (action === 'prev' ? -1 : 1)) * pageSize;
      draw();
    }
  };
  input.oninput = () => search();
  panel.onkeydown = (event) => {
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.target === input) {
      if (event.key === 'Enter' && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
        event.preventDefault();
        if (!matches.length) return;
        if (region) openSystem(matches[cursor]);
        else select(matches[cursor].id);
        return;
      }
      const nextCursor = directoryMove(event, cursor, pageSize, matches.length);
      if (nextCursor === null) return;
      cursor = nextCursor;
      draw();
    }
  };
  const resize = new ResizeObserver(() => {
    if (panel.hidden) return;
    const size = layout();
    if (size === pageSize) return;
    pageSize = size;
    draw();
  });
  resize.observe(grid);
  function open(hand, currentId, scope = null) {
    current = currentId;
    region = scope;
    panel.hidden = false;
    panel.querySelector('.filter-bar').hidden = !!region;
    regionFilters.hidden = !region;
    const title = region ? region.name + '天区' : '星座目录';
    panel.querySelector('h2').textContent = title;
    panel.setAttribute('aria-label', title);
    panel.querySelector('.navigator-head small').textContent = region
      ? region.systems.length.toLocaleString('zh-CN') + ' 个系统 · 天球方向'
      : '全天 ' + patterns.length + ' 星座';
    input.placeholder = region ? '在本天区搜索宿主或编号' : placeholder;
    input.setAttribute('aria-label', input.placeholder);
    pageSize = layout();
    reset();
    if (!hand && matchMedia('(pointer:fine)').matches) input.focus({ preventScroll: true });
    else panel.querySelector('[data-aim="sky:close"]').focus({ preventScroll: true });
  }
  return {
    open,
    refresh() {
      if (!panel.hidden) search(false);
    },
    hide() {
      panel.hidden = true;
      input.removeAttribute('aria-activedescendant');
      input.setAttribute('aria-expanded', 'false');
    },
    dispose() {
      resize.disconnect();
      panel.onclick = panel.onkeydown = input.oninput = null;
      panel.hidden = true;
      panel.replaceChildren();
      cards.clear();
    },
  };
}
