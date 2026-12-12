import { solarIndex } from './solar.js';
import { shortName } from './exo-atlas.js';
import { normalizeQuery } from './logbook-data.js';

// NASA/JPL Solar System Dynamics, Planetary Physical Parameters, mass in 10^24 kg.
// https://ssd.jpl.nasa.gov/planets/phys_par.html
const masses = {
  mercury: 0.330103,
  venus: 4.86731,
  earth: 5.97217,
  mars: 0.641691,
  jupiter: 1898.125,
  saturn: 568.317,
  uranus: 86.8099,
  neptune: 102.4092,
};
const positive = (v) => Number.isFinite(v) && v > 0;
const fmt = new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 5 });
export const number = (value) => (Number.isFinite(value) ? fmt.format(value) : '未知');
export const usable = (body, field) =>
  !body.limits?.[field] &&
  (field === 'e' ? Number.isFinite(body.e) && body.e >= 0 && body.e < 1 : positive(body[field]));

export function measure(body, field) {
  const value = body[field];
  if (!Number.isFinite(value)) return '未知';
  const direction = body.limits?.[field];
  const bound = direction === 1 ? '< ' : direction === -1 ? '> ' : '';
  const kind = field === 'mass' ? body.massType : null;
  const estimate = body.calculated?.includes(field) || kind === 'M-R relationship';
  const label =
    kind === 'Msini' ? '最小值' : kind === 'Msin(i)/sin(i)' ? '倾角换算' : estimate ? '估算' : null;
  return bound + number(value) + (label ? ' · ' + label : '');
}

export function radiusRatios(bodies) {
  const radii = bodies.map((p) => (usable(p, 'radius') ? p.radius : null));
  const largest = Math.max(0, ...radii);
  return radii.map((v) => (v ? v / largest : null));
}

// The system plot shares a single linear scale, starting at the host star.
// No minimum separation is inserted, even for very compact inner systems.
export function systemScale(bodies) {
  const rows = bodies.map((body) => ({ body, au: usable(body, 'au') ? body.au : null }));
  const max = Math.max(0, ...rows.map((r) => r.au));
  rows.sort((a, b) => (a.au ?? Infinity) - (b.au ?? Infinity));
  for (const row of rows) row.fraction = row.au ? row.au / max : null;
  return { rows, max };
}

export function orbitShape(body) {
  if (!usable(body, 'au') || !usable(body, 'e')) return null;
  const { au: a, e } = body;
  const b = a * Math.sqrt(1 - e * e);
  return {
    a,
    b,
    e,
    near: a * (1 - e),
    far: a * (1 + e),
    estimated: !!body.calculated?.some((k) => k === 'au' || k === 'e'),
  };
}

// Orbital-plane coordinates relative to the focus, following JPL's Kepler
// equation. Phase is elapsed fraction of a period from periapsis, not a date.
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
export function orbitPoint(shape, phase) {
  const { a, b, e } = shape;
  const mean = Math.PI * 2 * phase;
  let lo = 0,
    hi = Math.PI * 2;
  for (let i = 0; i < 46; i++) {
    const angle = (lo + hi) / 2;
    if (angle - e * Math.sin(angle) < mean) lo = angle;
    else hi = angle;
  }
  const x = a * (Math.cos(lo) - e),
    y = b * Math.sin(lo);
  return { x, y, distance: Math.hypot(x, y) };
}

export function createLabCatalog(atlas) {
  const all = new Map(),
    systems = new Map();
  const earth = solarIndex.find((body) => body.id === 'earth');
  function append(planet) {
    all.set(planet.address.focus, planet);
    const id = planet.address.system;
    if (!systems.has(id)) systems.set(id, []);
    systems.get(id).push(planet);
  }
  for (const body of solarIndex) {
    if (!Object.hasOwn(masses, body.id)) continue;
    append({
      name: body.name,
      host: '太阳系',
      au: body.au,
      e: body.e,
      radius: body.radiusKm / earth.radiusKm,
      mass: masses[body.id] / masses.earth,
      period: body.periodYears * 365.25,
      address: { mode: 'solar', system: null, focus: body.id },
      aliases: [body.id, body.name, '太阳系'],
    });
  }
  for (const h of atlas?.all || []) {
    const aliases = new Map(h.planets.map((p) => [p, []]));
    for (const [name, p] of h.planetNames) aliases.get(p).push(name);
    const keys = h.key.filter((key) => !h.planetNames.has(key));
    for (const p of h.planets)
      append({
        name: p.name,
        host: shortName(h),
        au: p.au,
        e: p.e,
        period: p.period,
        radius: p.radius,
        mass: p.mass,
        limits: p.limits,
        calculated: p.calculated,
        massType: p.massType,
        address: { mode: 'solar', system: h.id, focus: p.name },
        aliases: [...aliases.get(p), ...keys],
      });
  }
  function search(value = '') {
    const q = normalizeQuery(value);
    if (!q)
      return [
        'earth',
        'mars',
        'jupiter',
        'saturn',
        'TRAPPIST-1 e',
        'HD 80606 b',
        'Proxima Cen b',
        'Kepler-452 b',
        '55 Cnc e',
        'mercury',
        'venus',
        'uranus',
        'neptune',
      ]
        .map((id) => all.get(id))
        .filter(Boolean);
    const exact = [],
      start = [],
      other = [];
    for (const p of all.values()) {
      if (p.name === value.trim()) exact.unshift(p);
      else if (p.aliases.includes(q)) exact.push(p);
      else if (p.aliases.some((s) => s.startsWith(q))) start.push(p);
      else if (p.aliases.some((s) => s.includes(q))) other.push(p);
    }
    return exact.concat(start, other);
  }
  return { all, systems, search };
}
