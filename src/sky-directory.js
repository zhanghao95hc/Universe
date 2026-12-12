import './sky-directory.css';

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
    .replace(/[\p{M}\s._-]/gu, '');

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

export function createSkyDirectory({ patterns, choose, close }) {
  const panel = document.getElementById('skyDirectory');
  panel.innerHTML = `
    <div class="navigator-head">
      <h2>星座目录</h2><small>全天 ${patterns.length} 星座</small>
      <button data-aim="sky:close" aria-label="关闭星座目录">${icon('M6 6l12 12M6 18L18 6')}</button>
    </div>
    <label class="system-input">${icon('M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5')}
      <input type="search" autocomplete="off" placeholder="搜索星座、恒星或 HIP 编号" aria-label="搜索星座、恒星或 HIP 编号">
    </label>
    <div class="filter-bar">
      <button data-aim="sky:filter:all" aria-label="全部星座">全部</button>
      <button data-aim="sky:filter:zodiac" aria-label="传统黄道十二星座">传统黄道十二星座</button>
      <button data-aim="sky:filter:planets" aria-label="连线恒星中含行星系统" title="至少一颗连线恒星匹配行星系统"><i></i>含行星系统</button>
    </div>
    <div class="sky-results"></div>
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

  let current, filter, matches, index, pageSize;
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
    button.setAttribute('aria-current', String(p.id === current));
    button.querySelector('i').hidden = !hosts(p);
    button.setAttribute('aria-label', p.name + ' ' + p.latin + (hosts(p) ? '，含行星系统' : ''));
    return button;
  }
  function draw() {
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    index = Math.max(0, Math.min(pages - 1, index));
    const start = index * pageSize;
    grid.replaceChildren(...matches.slice(start, start + pageSize).map(card));
    if (!matches.length) {
      grid.innerHTML =
        '<div>没有匹配的星座<button data-aim="sky:reset" aria-label="清除搜索与筛选">查看全部星座</button></div>';
    }
    prev.disabled = index === 0;
    next.disabled = index === pages - 1;
    panel.querySelector('output').textContent = matches.length + ' 个 · ' + (index + 1) + ' / ' + pages;
  }
  function layout() {
    const cols = grid.clientWidth >= 645 ? 3 : 2;
    const rows = Math.max(1, Math.floor((grid.clientHeight + 8) / 80));
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
    return cols * rows;
  }
  function search(reset = true) {
    const query = normalize(input.value);
    const candidates =
      filter === 'zodiac'
        ? zodiac.map((id) => patterns.find((p) => p.id === id)).filter(Boolean)
        : filter === 'planets'
          ? ordered.filter(hosts)
          : ordered;
    matches = candidates.filter((p) => keywords.get(p).some((key) => key.includes(query)));
    if (query) {
      const score = (p) => (keywords.get(p).includes(query) ? 0 : 1);
      matches.sort((a, b) => score(a) - score(b));
    }
    if (reset) index = 0;
    for (const b of filters)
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
    if (action === 'close') close();
    if (action === 'reset') reset();
    if (action === 'filter') {
      filter = value;
      search();
    }
    if (action === 'prev' || action === 'next') {
      index += action === 'prev' ? -1 : 1;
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
    } else if (event.key === 'Enter' && event.target === input && matches.length) {
      event.preventDefault();
      select(matches[index * pageSize].id);
    }
  };
  const resize = new ResizeObserver(() => {
    if (panel.hidden) return;
    const size = layout();
    if (size === pageSize) return;
    index = Math.floor((index * pageSize) / size);
    pageSize = size;
    draw();
  });
  resize.observe(grid);
  return {
    open(hand, currentId) {
      current = currentId;
      panel.hidden = false;
      pageSize = layout();
      reset();
      if (!hand && matchMedia('(pointer:fine)').matches) input.focus({ preventScroll: true });
      else panel.querySelector('[data-aim="sky:close"]').focus({ preventScroll: true });
    },
    refresh() {
      if (!panel.hidden) search(false);
    },
    hide() {
      panel.hidden = true;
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
