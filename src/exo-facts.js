import { lookupErrors } from './errors.js';
import './exo-facts.css';

const methods = {
  Transit: '凌星法',
  'Radial Velocity': '径向速度法',
  Microlensing: '引力微透镜法',
  Imaging: '直接成像',
  'Transit Timing Variations': '凌星时间变化法',
  'Eclipse Timing Variations': '食时变化法',
  Astrometry: '天体测量法',
  'Orbital Brightness Modulation': '轨道亮度调制法',
  'Pulsar Timing': '脉冲星计时法',
  'Pulsation Timing Variations': '脉动计时变化法',
  'Disk Kinematics': '星盘运动学',
};
const massKinds = {
  Mass: '归档质量',
  Msini: '最小质量 M sin i',
  'Msin(i)/sin(i)': '用倾角换算的质量',
  'M-R relationship': '质量与半径关系估计',
};
const number = new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 8 });

function el(tag, cls, text) {
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  if (text != null) element.textContent = text;
  return element;
}

function source(text, url) {
  const link = el('a', '', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function renderFacts(container, host, planet, date) {
  const record = planet || host;
  const uncertainty=planet && lookupErrors(planet,date);
  const sources = new Map();
  function section(title, fields, entry = record) {
    const rows = el('dl', 'ef-grid');
    container.append(el('h3', '', title), rows);
    for (const [key, label, unit, format] of fields) {
      const raw = entry[key];
      const row = el('div', 'ef-field');
      const term = el('dt', '', label);
      const value = el('dd');
      if (raw == null) {
        value.append(el('span', 'ef-null', '暂无数据'));
      } else {
        const limit = entry.limits?.[key];
        const qualifier = limit === 1 ? '< ' : limit === -1 ? '> ' : '';
        const formatted = format ? format(raw) : typeof raw === 'number' ? number.format(raw) : raw;
        value.append(el('span', '', qualifier + formatted));
        if (entry===planet && !limit) uncertainty.then(fields=>{
          const interval=fields?.[key];
          if(interval && interval[0]===raw) value.append(el('small','ef-interval',
            ' +'+number.format(interval[1])+' / '+number.format(interval[2])));
        });
        if (unit) value.append(el('small', '', unit));
        if (limit) term.append(el('span', 'ef-flag', limit === 1 ? '上限' : '下限'));
        if (entry.calculated?.includes(key)) term.append(el('span', 'ef-flag', '估算'));
      }
      const ref = entry.refs?.[key];
      if (ref) {
        if (!sources.has(ref.url)) sources.set(ref.url, { ...ref, titles: new Set() });
        sources.get(ref.url).titles.add(label);
      }
      row.append(term, value);
      rows.append(row);
    }
  }

  container.replaceChildren();
  container.scrollTop = 0;
  const stellar = planet?.stellar || host;
  if (planet) {
    const method = methods[planet.method] || planet.method || '发现方式未收录';
    const discovery = el('div', 'ef-discovery');
    discovery.append(
      el('span', '', [planet.year && planet.year + ' 年发现', method].filter(Boolean).join(' · ')),
    );
    const ref = planet.refs?.discovery;
    if (ref) discovery.append(source(ref.title + ' ↗', ref.url));
    container.append(discovery);
    section('行星特征', [
      ['radius', '行星半径', '地球半径'],
      ['mass', '行星质量', '地球质量'],
      ['temp', '平衡温度', 'K'],
      ['flux', '入射辐照', '倍地球辐照'],
    ]);
    const massInfo =
      planet.mass == null
        ? ''
        : '质量取值为' + (massKinds[planet.massType] || planet.massType || '目录值') + '。';
    container.append(
      el('p', 'ef-note', massInfo + '平衡温度用于描述辐射平衡，实际表面温度还受大气等因素影响。'),
    );
    section('公转轨道', [
      ['period', '公转周期', '天'],
      ['au', '轨道半长轴', 'AU'],
      ['e', '轨道偏心率'],
      ['inc', '轨道倾角', '°'],
    ]);
  }
  section(
    planet ? '宿主恒星 · ' + host.name : '恒星特征',
    [
      ['spect', '光谱型'],
      ['teff', '有效温度', 'K'],
      ['radius', '恒星半径', '太阳半径'],
      ['mass', '恒星质量', '太阳质量'],
      ['age', '年龄', '十亿年'],
      ['snum', '系统恒星数', '颗'],
    ],
    stellar,
  );
  if (planet?.stellar) {
    container.append(
      el('p', 'ef-note', '此处采用这颗行星对应的恒星记录，所引文献或取值与系统汇总可能不同。'),
    );
  }
  section(
    '天球位置与目录',
    [
      ['ra', '赤经', '°'],
      ['dec', '赤纬', '°'],
      ['dist', '日心距离', 'pc'],
      ['dist', '折合光年', '光年', (pc) => number.format(pc * 3.26156)],
      ['hip', 'HIP 编号'],
      ['hd', 'HD 编号'],
    ],
    stellar,
  );
  if (stellar.dist == null) {
    container.append(el('p', 'ef-note', '档案中缺少恒星距离，因此无法确定它在三维星图中的位置。'));
  }
  container.append(el('h3', '', '参数来源'));
  const list = el('ul', 'ef-citations');
  for (const { title, url, titles } of sources.values()) {
    const row = el('li');
    row.append(
      source((title === 'Calculated Value' ? '档案库计算方法' : title) + ' ↗', url),
      el('span', '', [...titles].join('、')),
    );
    list.append(row);
  }
  const metadata = el('div', 'ef-meta');
  metadata.append(
    source('NASA Exoplanet Archive · PSCompPars ↗', 'https://doi.org/10.26133/NEA13'),
    el('span', '', '快照 ' + date),
  );
  const note = el(
    'p',
    'ef-note',
    '复合参数表汇集不同研究的结果，部分数值由档案库估算。仅在同版档案字段匹配时列出正负误差，未列出不代表误差为零。AU 为天文单位，pc 为秒差距。',
  );
  note.append(
    ' ',
    source('字段与数据说明 ↗', (import.meta.env?.BASE_URL ?? '/') + 'catalog/exoplanets.txt'),
  );
  container.append(list, metadata, note);
}

export function showFacts(host, planet, date) {
  const existing = document.getElementById('exoFacts');
  if (existing?.open) return;
  existing?.remove();
  const dialog = el('dialog', 'exoFacts');
  dialog.id = 'exoFacts';
  dialog.setAttribute('aria-labelledby', 'exoFactsTitle');
  const head = el('div', 'ef-head');
  const title = el('h2');
  title.id = 'exoFactsTitle';
  title.setAttribute('aria-live', 'polite');
  const type = el('div', 'ef-kind');
  const identity = el('div');
  identity.append(type, title);
  const close = el('button', 'ef-close', '×');
  close.setAttribute('aria-label', '关闭天体数据');
  close.autofocus = true;
  close.onclick = () => dialog.close();
  head.append(identity, close);

  const choices = el('div', 'ef-choices');
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', '切换恒星或行星');
  const body = el('div', 'ef-body');
  body.tabIndex = 0;
  const bodies = [null, ...host.planets];
  function select(i) {
    const item = bodies[i];
    title.textContent = item ? item.name : host.name;
    type.textContent = item
      ? '系外行星  /  ' + host.name
      : '宿主恒星  /  ' + host.planets.length + ' 颗已确认行星';
    for (const [index, button] of [...choices.children].entries()) {
      button.setAttribute('aria-pressed', String(i === index));
    }
    renderFacts(body, host, item, date);
  }
  bodies.forEach((item, i) => {
    const button = el('button', '', item ? item.letter || item.name : '恒星');
    button.setAttribute('aria-label', item ? item.name : '恒星 ' + host.name);
    button.title = item?.name || host.name;
    button.onclick = () => select(i);
    choices.append(button);
  });
  dialog.append(head, choices, body);
  // Preserve native Escape, arrow scrolling and tab order without sending
  // the same keystroke to the 3D viewport underneath the modal.
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    ) {
      dialog.close();
    }
  });
  (document.getElementById('viewport') || document.body).append(dialog);
  select(
    planet
      ? Math.max(
          0,
          bodies.findIndex((p) => p?.name === planet.name),
        )
      : 0,
  );
  dialog.showModal();
}
