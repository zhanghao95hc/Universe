import { skyNames, starNames } from './constellation-names.js';
import { shortName, lightYears } from './exo-atlas.js';
import { stars } from './navigation.js';
import { solarIndex, moonIndex } from './solar.js';

const aliases = {
  Aqr: '水瓶座',
  Sgr: '射手座',
  Vir: '处女座',
  Cap: '魔羯座',
  Lib: '天平座',
  UMa: '北斗 北斗七星',
  UMi: '小北斗',
  Ori: '猎户腰带 猎户座腰带 参宿三星',
  Lyr: '夏季大三角',
  Cyg: '夏季大三角 北十字',
  Aql: '夏季大三角',
  Tau: '昴星团 七姐妹',
  Dor: '箭鱼座',
  Ind: '印地安座',
  11767: '勾陈一',
  67301: '瑶光',
  91262: '织女星',
  97649: '牛郎星 河鼓二',
  80763: '大火',
};
const terms = (id) => aliases[id]?.split(' ') || [];
export const normalizeQuery = (s) =>
  String(s)
    .normalize('NFKD')
    .toLowerCase()
    .replaceAll('开普勒', 'kepler')
    .replaceAll('梅西耶', 'm')
    .replaceAll('messier', 'm')
    .replace(/[\p{M}\s'’·._‐‑–—-]/gu, '');

// Build on first use. A search row carries only the navigation address,
// never a reference to a mesh, material or full astronomical record.
export function createIndex({ atlas, sky, deep = [] } = {}) {
  const rows = [];
  const recommended = [];
  function add(address, name, category, detail, keys = [], feature = false, indexed = false) {
    const row = {
      name,
      category,
      detail,
      address,
      keys: indexed ? keys : [...new Set([name, ...keys].filter(Boolean).map(normalizeQuery))],
    };
    rows.push(row);
    if (feature) recommended.push(row);
  }
  add({ mode: 'overview' }, '银河系', '星图', '银河全景', ['银河', 'Milky Way']);
  const solar = { mode: 'solar', system: null, focus: null };
  add(solar, '太阳系', '行星系统', '太阳与八大行星', ['Solar System'], true);
  for (const body of solarIndex) {
    add({ ...solar, focus: body.id }, body.name, body.kind, '太阳系 · ' + body.id, [body.id]);
  }
  for (const moon of moonIndex) {
    add({ ...solar, focus:moon.id, moons:true }, moon.name, '天然卫星', moon.parentName + ' · ' + moon.english, [moon.english,moon.id === 'moon' && '月亮']);
  }
  for (const [mode,title] of Object.entries(scienceModels)) add({mode},title,'科教模型','三维拆解',[mode]);
  for (const h of atlas?.all || []) {
    const address = { mode: 'solar', system: h.id, focus: null };
    const name = shortName(h);
    const names = h.key.filter((key) => !h.planetNames.has(key));
    if (h.hip) names.push(h.hip.slice(4));
    let distance;
    const light = () => (distance ??= lightYears(h));
    add(
      address,
      name,
      '行星系统',
      () =>
        [name !== h.name && h.name, h.planets.length + ' 颗行星', light()]
          .filter(Boolean)
          .join(' · '),
      names,
      ['Proxima Cen', 'TRAPPIST-1'].includes(h.name),
      true,
    );
    const related = new Map(h.planets.map((p) => [p, []]));
    for (const [alias, planet] of h.planetNames) related.get(planet).push(alias);
    for (const planet of h.planets) {
      add(
        { ...address, focus: planet.name },
        planet.name,
        '系外行星',
        () => [name, light()].join(' · '),
        related.get(planet),
        false,
        true,
      );
    }
  }
  for (const [id, [cn, latin]] of Object.entries(skyNames)) {
    add(
      { mode: 'sky', id, depth: false },
      cn,
      '星座',
      id + ' · ' + latin,
      [id, latin, ...terms(id)],
      id === 'Ori',
    );
  }
  // Keep a named constellation ahead of deep-sky objects inside it.
  for (const d of deep) {
    const code = d.code || d.id.slice(5);
    add(
      { mode: 'deep', id: d.id },
      d.name,
      d.type || '深空天体',
      [code, d.ngc, d.english].filter(Boolean).join(' · '),
      [code, d.ngc, ...(d.english || '').split(','), d.type, d.constellation, d.constellationCN],
      ['M13', 'M42'].includes(code),
    );
  }
  const visited = new Set();
  for (const { id, lines } of sky?.constellations || []) {
    for (const hip of lines.flat()) {
      if (visited.has(hip) || !sky.stars[hip] || !skyNames[id]) continue;
      visited.add(hip);
      const proper = sky.stars[hip][5];
      const name = starNames[hip] || proper || 'HIP ' + hip;
      add(
        { mode: 'sky', id, depth: false, hip },
        name,
        '星座恒星',
        [skyNames[id][0], 'HIP ' + hip, proper && proper !== name && proper]
          .filter(Boolean)
          .join(' · '),
        [proper, 'HIP ' + hip, hip, ...terms(hip)],
      );
    }
  }
  for (const star of stars) {
    add(
      { mode: 'catalog', focus: star.id },
      star.name,
      '近邻星表',
      star.id + ' · ' + star.ly + ' 光年',
      [star.id],
    );
  }
  function search(value) {
    const literal = value.trim();
    const q = normalizeQuery(literal);
    if (!q) return recommended;
    const exact = [],
      equivalent = [],
      starts = [],
      rest = [];
    for (const row of rows) {
      // "55 Cnc B" is a host and "55 Cnc b" a planet.
      if (row.name === literal || (row.address.system === 'exo:' + literal && !row.address.focus)) {
        exact.push(row);
      } else if (row.keys.includes(q)) equivalent.push(row);
      else if (row.keys.some((key) => key.startsWith(q))) starts.push(row);
      else if (row.keys.some((key) => key.includes(q))) rest.push(row);
    }
    return exact.concat(equivalent, starts, rest);
  }
  return search;
}

const key = 'nexus.logbook.v1';
const capacity = { favorites: 200, history: 80 };
const scienceModels = { 'earth-core':'地球内部', 'sun-core':'太阳内部', telescope:'空间望远镜', rover:'火星车' };
const modes = [...Object.keys(scienceModels),'overview', 'solar', 'sky', 'deep', 'catalog', 'reactor', 'satellite', 'atom'];
const valid = (place) =>
  modes.includes(place?.mode) &&
  ['id', 'focus', 'system', 'date'].every(
    (field) => place[field] == null || typeof place[field] === 'string',
  );
export function destinationId(place) {
  return JSON.stringify([
    place.mode,
    place.system,
    place.focus,
    place.id,
    place.hip,
    !!place.moons,
    !!place.depth,
  ]);
}
export function visitCounts(records) {
  const systems = new Set(),
    planets = new Set(),
    constellations = new Set();
  for (const { address } of records) {
    const { mode, id, focus, system } = address;
    if (mode === 'sky' && id) constellations.add(id);
    if (mode !== 'solar') continue;
    systems.add(system ?? 'solar');
    if (focus && (system || !moonIndex.some(m => m.id === focus)) && focus !== 'sun' && focus !== 'host') planets.add(JSON.stringify([system, focus]));
  }
  return { systems: systems.size, planets: planets.size, constellations: constellations.size };
}
const stable=(k,v)=>v && typeof v==='object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(name=>[name,v[name]])) : v;
const identity = (record) =>
  record.view ? 'view:' + JSON.stringify(record.address,stable) : destinationId(record.address);

export function createRecords(storage, now = Date.now) {
  let persisted = !!storage;
  let raw;
  try {
    raw = JSON.parse(storage?.getItem(key) || '{}');
  } catch {
    raw = {};
  }
  const records = { favorites: [], history: [] };
  for (const bucket of Object.keys(records)) {
    if (!Array.isArray(raw?.[bucket])) continue;
    records[bucket] = raw[bucket]
      .filter((r) => valid(r?.address) && typeof r.name === 'string' && Number.isFinite(r.time))
      .slice(0, capacity[bucket]);
  }
  function save() {
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify(records));
      persisted = true;
    } catch {
      persisted = false;
    }
  }
  function visit(place) {
    if (!valid(place) || !place.name) return;
    const id = destinationId(place);
    records.history = records.history.filter((r) => destinationId(r.address) !== id);
    records.history.unshift({
      name: place.name,
      time: now(),
      view: true,
      address: structuredClone(place),
    });
    records.history.length = Math.min(capacity.history, records.history.length);
    save();
  }
  const find = (record) => {
    const id = identity(record);
    return records.favorites.find((r) => identity(r) === id);
  };
  function add(record) {
    const existing = find(record);
    if (existing) return existing;
    if (!valid(record.address) || records.favorites.length >= capacity.favorites) return null;
    const favorite = structuredClone({
      address: record.address,
      name: record.name,
      time: now(),
      view: !!record.view,
      category: record.category,
      detail: typeof record.detail === 'function' ? record.detail() : record.detail,
    });
    records.favorites.unshift(favorite);
    save();
    return favorite;
  }
  function remove(bucket, record) {
    records[bucket] = records[bucket].filter((r) => r !== record);
    save();
  }
  function clearHistory() {
    records.history = [];
    save();
  }
  function rename(record, label) {
    const name = label.trim().slice(0, 48);
    if (!name || !records.favorites.includes(record)) return;
    record.name = name;
    save();
  }
  return {
    records,
    add,
    find,
    visit,
    remove,
    rename,
    clearHistory,
    get persisted() {
      return persisted;
    },
  };
}
