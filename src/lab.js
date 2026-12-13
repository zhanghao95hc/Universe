import { createElement, ChartNoAxesColumn, X, Plus, Check, Orbit, ArrowUpRight } from 'lucide';
import {
  createLabCatalog,
  radiusRatios,
  number,
  measure,
  orbitShape,
  orbitPoint,
  systemScale,
} from './lab-data.js';
import './lab.css';
import {sizeStage} from './size-stage.js';

const icon = (shape) => createElement(shape, { 'aria-hidden': 'true', 'stroke-width': 1.7 });
const idOf = (p) => p.address.focus;
const hues = ['#66dbff', '#ffb975', '#bcadff', '#68f1bf', '#ff98b7'];
const solarMaps = {
  mercury: 'mercury',
  venus: 'venus_surface',
  earth: 'earth_daymap',
  mars: 'mars',
  jupiter: 'jupiter',
  saturn: 'saturn',
  uranus: 'uranus',
  neptune: 'neptune',
};
function node(tag, cls, value) {
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  if (value != null) element.textContent = value;
  return element;
}
function pill(cls, text, title, run) {
  const b = node('button', cls, text);
  b.title = title;
  b.setAttribute('aria-label', title);
  b.onclick = run;
  return b;
}
function compareChart(panel, planets, travel, orbit) {
  const table = node('table', 'lab-table');
  const header = node('tr');
  const columns = node('thead');
  const body = node('tbody');
  const ratios = radiusRatios(planets);
  const legend = node('th');
  legend.append(node('b', null, '等比直径'), node('small', null, '地球半径 = 1'));
  header.append(legend);
  planets.forEach((p, i) => {
    const th = node('th');
    th.scope = 'col';
    const stage = node('div', 'lab-disc');
    stage.style.setProperty('--tint', hues[i]);
    if (ratios[i]) {
      const disc = node('i');
      disc.style.width = ratios[i] * 100 + '%';
      const map = solarMaps[idOf(p)];
      if (map) disc.style.setProperty('--texture', 'url("/solar/2k_' + map + '.jpg")');
      stage.append(disc);
    } else stage.append(node('span', null, '无可用半径'));
    th.append(stage, node('b', null, p.name), node('small', null, p.host));
    header.append(th);
  });
  columns.append(header);
  for (const [key, label, unit] of [
    ['radius', '半径', '地球半径'],
    ['mass', '质量', '地球质量'],
    ['period', '公转周期', '天'],
    ['au', '轨道半长轴', 'AU'],
    ['e', '偏心率', ''],
  ]) {
    const row = node('tr');
    const title = node('th', null, label);
    title.scope = 'row';
    if (unit) title.append(node('small', null, unit));
    row.append(title);
    for (const planet of planets) {
      const value = measure(planet, key);
      const cell = node('td');
      const [data, tag] = value.split(' · ');
      cell.append(node('span', null, data));
      if (tag) cell.append(node('small', 'lab-flag', tag));
      if (planet.limits?.[key] || value === '未知') cell.className = 'lab-limit';
      row.append(cell);
    }
    body.append(row);
  }
  const links = node('tr');
  links.append(node('th', null, '前往'));
  for (const p of planets) {
    const pair = node('td');
    pair.append(
      pill('lab-detail', '轨道', '查看' + p.name + '轨道', () => orbit(p)),
      travel(p),
    );
    links.append(pair);
  }
  body.append(links);
  table.append(columns, body);
  panel.append(
    table,
    node(
      'p',
      'lab-help',
      '圆盘直径按半径线性缩放。纹理与配色为示意。未知和仅有上下限的半径不绘图。最小值指投影质量 M sin i。',
    ),
  );
}

function orbitChart(panel, p, siblings, choose, travel) {
  const chart = node('section', 'lab-orbit');
  const shape = orbitShape(p);
  const title = node('div', 'lab-subhead');
  title.append(node('strong', null, p.name), travel(p));
  chart.append(title);
  const near = p.address.system ? '近星点' : '近日点';
  const far = p.address.system ? '远星点' : '远日点';
  const label = node('div', 'lab-orbit-label');
  label.append(
    node('span', null, '半长轴 ' + measure(p, 'au') + (p.au == null ? '' : ' AU')),
    node('span', null, '偏心率 ' + measure(p, 'e')),
  );
  chart.append(label);
  if (shape) {
    const plot = node('div', 'lab-plot');
    const radius = 120,
      cx = 207,
      cy = 134;
    const origin = cx + radius * shape.e;
    const unit = radius / shape.a;
    plot.innerHTML = `<svg viewBox="0 0 414 268" role="img" aria-label="以恒星为焦点的轨道平面示意">
      <path d="M 87 134 H 327" stroke="#59859b" stroke-dasharray="4 4"/>
      <ellipse cx="207" cy="134" rx="120" ry="${unit * shape.b}" fill="#32aece0c" stroke="#5bd8ff" stroke-width="1.5"/>
      <g font-size="13" fill="#bedce7" text-anchor="middle">
        <text x="42" y="127">${far}</text><text x="372" y="127">${near}</text>
        <text x="42" y="148">${number(shape.far)}</text><text x="372" y="148">${number(shape.near)}</text>
      </g>
      <circle cx="327" cy="134" r="3" fill="#ffc073"/>
      <circle cx="87" cy="134" r="3" fill="#7ce6ff"/>
      <line x1="${origin}" y1="134" stroke="#ffcb8c" stroke-dasharray="4 3"/>
      <circle cx="${origin}" cy="134" r="13" fill="#ffbe5529"/>
      <circle cx="${origin}" cy="134" r="6" fill="#ffcb77"/>
      <circle class="lab-tracer" r="5" stroke="#0a2134" fill="#b7fbff"/>
    </svg>`;
    const phase = node('input');
    phase.type = 'range';
    phase.id = 'labPhase';
    phase.min = '0';
    phase.max = '1000';
    phase.value = '200';
    phase.setAttribute('aria-label', '从' + near + '起的公转进度');
    const result = node('output');
    result.setAttribute('for', 'labPhase');
    phase.oninput = () => {
      const f = phase.valueAsNumber / 1000;
      const point = orbitPoint(shape, f);
      const x = origin + unit * point.x,
        y = cy - unit * point.y;
      const planet = plot.querySelector('.lab-tracer');
      planet.setAttribute('cx', x);
      planet.setAttribute('cy', y);
      plot.querySelector('line').setAttribute('x2', x);
      plot.querySelector('line').setAttribute('y2', y);
      const readout = '周期进度 ' + number(f * 100) + '%　距恒星 ' + number(point.distance) + ' AU';
      result.value = readout;
      phase.setAttribute('aria-valuetext', readout);
    };
    phase.oninput();
    chart.append(
      plot,
      result,
      phase,
      node(
        'p',
        'lab-help',
        (shape.estimated ? '轨道含估算值。' : '') +
          '黄点代表恒星。距离以 AU 表示，从' +
          near +
          '起按开普勒方程演示。点径与相位为示意。',
      ),
    );
  } else
    chart.append(
      node('p', 'lab-absent', '半长轴或偏心率缺失、仅有限值或不适用，无法确定椭圆轨道。'),
    );
  const list = node('section', 'lab-system');
  const { rows, max } = systemScale(siblings);
  list.append(node('strong', null, p.host + ' · 全系半长轴'));
  const scale = node('div', 'lab-ticks');
  if (max)
    scale.append(
      node('span', null, '0'),
      node('span', null, number(max / 2)),
      node('span', null, number(max) + ' AU'),
    );
  list.append(scale);
  for (const { body, fraction } of rows) {
    const button = pill('lab-axis', '', body.name + ' · 查看轨道', () => choose(body));
    button.setAttribute('aria-pressed', String(idOf(body) === idOf(p)));
    const bar = node('i');
    if (fraction != null) {
      const dot = node('i');
      dot.style.width = fraction * 100 + '%';
      bar.append(dot);
    }
    const axis = node('span', null, body.name);
    axis.title = body.name;
    button.append(axis, bar, node('small', null, measure(body, 'au')));
    list.append(button);
  }
  list.append(
    node(
      'p',
      'lab-help',
      '从恒星中心起使用统一线性刻度。点击一行查看轨道。未知或只给出限值的半长轴不绘图。',
    ),
  );
  panel.append(chart, list);
}

export function createLab({ notify, navigate }) {
  let atlas,
    catalog,
    current,
    query,
    page = 'compare',
    changed = false;
  let ids = ['earth', 'jupiter'],
    subject = 'earth';
  const open = pill('', '行星对比', '行星对比与轨道分析', show);
  open.prepend(icon(ChartNoAxesColumn));
  open.id = 'openLab';
  open.setAttribute('aria-haspopup', 'dialog');
  (document.getElementById('openLogbook') || document.querySelector('header .product')).after(open);
  const dialog = node('dialog');
  dialog.id = 'lab';
  dialog.setAttribute('aria-label', '行星对比与轨道分析');
  dialog.innerHTML = `<div class="lab-head">
    <button id="labCompare">行星对比</button>
    <button id="labSpaceTab">三维等比</button><button id="labOrbit">轨道分析</button>
    <button id="labClose" aria-label="关闭行星对比"></button>
    </div>
    <div class="lab-searchbar">
      <div>
        <input type="search" id="labSearch" aria-label="搜索行星" autocomplete="off" maxlength="100"
          placeholder="查找行星或宿主恒星，如 HD 80606 b">
        <div id="labResults" hidden></div>
      </div>
      <span id="labCount" role="status"></span>
      <button id="labReset">恢复默认</button>
    </div>
    <div id="labChosen"></div>
    <div id="labContent"></div>
    <div class="lab-credits">
      <div>太阳系采用 <a href="/solar/credits.txt" target="_blank" rel="noopener">NASA/JPL</a> J2000 轨道参数，地球采用地月质心。周期按每年 365.25 天换算。</div>
      <div>系外行星采用 <a href="/catalog/exoplanets.txt" target="_blank" rel="noopener">NASA Exoplanet Archive</a> <span id="labDate"></span>。复合参数可来自不同研究，估算和限值单独标明。</div>
    </div>`;
  const $ = (id) => dialog.querySelector('#' + id);
  const search = $('labSearch');
  const results = $('labResults');
  const panel = $('labContent');
  $('labCompare').prepend(icon(ChartNoAxesColumn));
  $('labOrbit').prepend(icon(Orbit));
  $('labClose').append(icon(X));
  $('labClose').onclick = () => dialog.close();
  $('labCompare').onclick = () => {
    page = 'compare';
    render();
  };
  let stage;
  dialog.addEventListener('close',()=>{stage?.();stage=null;});
  $('labSpaceTab').onclick=()=>{page='space';render();};
  $('labOrbit').onclick = () => {
    page = 'orbit';
    render();
  };
  function travel(planet) {
    const link = pill('lab-visit', '3D', '进入' + planet.name + '三维视图', () => {
      dialog.close();
      navigate({ ...planet.address });
    });
    link.append(icon(ArrowUpRight));
    return link;
  }
  function choose(planet) {
    subject = idOf(planet);
    page = 'orbit';
    render();
  }
  function render() {
    results.hidden = true;
    const comparing = page === 'compare';
    const planets = ids.map((id) => catalog.all.get(id));
    $('labCompare').setAttribute('aria-pressed', String(comparing));
    $('labOrbit').setAttribute('aria-pressed', String(page==='orbit'));
    $('labCount').textContent = '已选 ' + ids.length + ' / 5 颗';
    $('labDate').textContent = atlas?.date ? '· ' + atlas.date : '· 星表尚未载入';
    const chips = $('labChosen');
    chips.replaceChildren();
    planets.forEach((p, i) => {
      const chip = node('div', 'lab-chip');
      chip.style.setProperty('--tint', hues[i]);
      const pick = pill('', p.name, '查看' + p.name + '轨道', () => choose(p));
      pick.setAttribute('aria-pressed', String(!comparing && subject === idOf(p)));
      const remove = pill('lab-remove', '', '移除' + p.name, () => {
        ids = ids.filter((id) => id !== idOf(p));
        changed = true;
        if (subject === idOf(p)) subject = ids[0];
        render();
      });
      remove.append(icon(X));
      remove.disabled = ids.length <= 2;
      if (remove.disabled) remove.title = '至少保留两颗行星';
      chip.append(pick, remove);
      chips.append(chip);
    });
    $('labSpaceTab').setAttribute('aria-pressed',String(page==='space'));
    stage?.();stage=null;
    panel.replaceChildren();
    panel.dataset.page = page;
    if(page==='space') stage=sizeStage(dialog,panel,planets,radiusRatios(planets),solarMaps);
    else if (comparing) compareChart(panel, planets, travel, choose);
    else {
      const planet = catalog.all.get(subject);
      orbitChart(panel, planet, catalog.systems.get(planet.address.system), choose, travel);
    }
  }
  function add(planet) {
    const id = idOf(planet);
    if (ids.includes(id)) {
      search.value = '';
      choose(planet);
      return;
    }
    if (ids.length >= 5) {
      $('labCount').textContent = '最多 5 颗，请先移除一颗';
      return;
    }
    changed = true;
    ids.push(id);
    subject = id;
    search.value = '';
    render();
  }
  function find() {
    query = catalog.search(search.value);
    results.replaceChildren();
    results.hidden = false;
    if (!query.length) results.append(node('p', null, '没有找到匹配行星'));
    for (const planet of query.slice(0, 40)) {
      const included = ids.includes(idOf(planet));
      const action = included ? '查看轨道' : '加入对比';
      const button = pill('lab-add', '', planet.name + ' · ' + action, () => add(planet));
      button.append(
        icon(included ? Check : Plus),
        node('b', null, planet.name),
        node('span', null, planet.host),
        node('small', null, action),
      );
      results.append(button);
    }
    if (query.length > 40) results.append(node('p', null, '仅显示前 40 项，继续输入可缩小范围。'));
    results.scrollTop = 0;
  }
  search.oninput = search.onfocus = search.onclick = find;
  results.onkeydown = (event) => {
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const button = event.target.closest('.lab-add');
    if (!button) return;
    const next =
      event.key === 'ArrowUp' ? button.previousElementSibling : button.nextElementSibling;
    if (next?.matches('button')) next.focus();
    else if (event.key === 'ArrowUp') search.focus();
  };
  dialog.onfocusin = (event) => {
    if (event.target !== search && !results.contains(event.target)) results.hidden = true;
  };
  search.onkeydown = (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && !results.hidden && query?.length) {
      event.preventDefault();
      add(query[0]);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (results.hidden) find();
      results.querySelector('button')?.focus();
    }
  };
  dialog.onkeydown = (event) => {
    if (event.key === 'Escape' && !results.hidden && !event.isComposing) {
      event.preventDefault();
      search.focus();
      results.hidden = true;
    }
  };
  dialog.onpointerdown = (event) => {
    if (event.target !== search && !results.contains(event.target)) results.hidden = true;
  };
  function defaults() {
    ids = ['earth', 'jupiter', 'TRAPPIST-1 e'].filter((id) => catalog.all.has(id));
    subject = 'earth';
    changed = false;
    page = 'compare';
    search.value = '';
  }
  $('labReset').onclick = () => {
    defaults();
    render();
  };
  function show() {
    if (document.querySelector('dialog[open]')) return;
    try {
      catalog ??= createLabCatalog(atlas);
      if (!changed) defaults();
      if (current?.mode === 'solar') {
        const p =
          catalog.all.get(current.focus) ||
          (current.system && catalog.systems.get(current.system)?.[0]);
        if (p) {
          subject = idOf(p);
          if (!ids.includes(subject) && ids.length < 5) ids.push(subject);
        }
      }
      search.value = '';
      render();
      (document.fullscreenElement || document.body).append(dialog);
      dialog.showModal();
    } catch {
      notify('行星资料暂不可用，请稍后重试');
    }
  }
  return {
    setAtlas(data) {
      atlas = data;
      catalog = null;
      if (dialog.open) {
        catalog = createLabCatalog(atlas);
        if (!changed && !ids.includes('TRAPPIST-1 e') && catalog.all.has('TRAPPIST-1 e'))
          ids.push('TRAPPIST-1 e');
        const searching = !results.hidden;
        render();
        if (searching) find();
      }
    },
    update(snapshot) {
      current = snapshot;
    },
    dispose() {
      stage?.();
      dialog.remove();
      open.remove();
    },
  };
}
