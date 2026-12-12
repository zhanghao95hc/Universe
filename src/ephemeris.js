// JPL SSD, "Approximate Positions of the Planets", Table 1 (1800–2050).
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
// Rows: a (AU), e, I, L, longitude of perihelion, ascending node (degrees),
// followed by the corresponding changes per Julian century. Earth = EM Bary.
const table = {
  mercury: [
    [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  ],
  venus: [
    [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
    [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  ],
  earth: [
    [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
    [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  ],
  mars: [
    [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  ],
  jupiter: [
    [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  ],
  saturn: [
    [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  ],
  uranus: [
    [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503],
    [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
  ],
  neptune: [
    [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
    [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
  ],
};

export const DAY_MS = 86400000;
export const J2000_UTC = Date.UTC(2000, 0, 1, 12);
export const START_UTC = Date.UTC(1800, 0, 1);
export const END_UTC = Date.UTC(2051, 0, 1) - 1;

// Effective UTC months from the NAIF leapseconds kernel naif0012.tls.
// TAI - UTC = 10 s on 1972-01-01. No speculative leap seconds after 2017.
const leapEpochs = [
  197207, 197301, 197401, 197501, 197601, 197701, 197801, 197901, 198001, 198107, 198207, 198307, 198507,
  198801, 199001, 199101, 199207, 199307, 199407, 199601, 199707, 199901, 200601, 200901, 201207, 201507,
  201701,
];

// Before the modern UTC time scale use UT and an estimate of TT − UT from
// https://eclipse.gsfc.nasa.gov/SEcat5/deltatpoly.html (Espenak & Meeus).
const historicOffsets = [
  [
    1860,
    1800,
    [13.72, -0.332447, 0.0068612, 0.0041116, -0.00037436, 0.0000121272, -0.0000001699, 0.000000000875],
  ],
  [1900, 1860, [7.62, 0.5737, -0.251754, 0.01680668, -0.0004473624, 1 / 233174]],
  [1920, 1900, [-2.79, 1.494119, -0.0598939, 0.0061966, -0.000197]],
  [1941, 1920, [21.2, 0.84493, -0.0761, 0.0020936]],
  [1961, 1950, [29.07, 0.407, -1 / 233, 1 / 2547]],
  [1972, 1975, [45.45, 1.067, -1 / 260, -1 / 718]],
];

export function julianCenturies(date) {
  const year = date instanceof Date ? date.getUTCFullYear() : NaN;
  if (!(year >= 1800 && year <= 2050)) throw new RangeError('日期须在 1800 至 2050 年之间（UTC）');
  const month = date.getUTCMonth() + 1;
  let offset;
  if (year >= 1972) {
    offset = 32.184 + 10 + leapEpochs.filter((epoch) => year * 100 + month >= epoch).length;
  } else {
    const [, base, coefficients] = historicOffsets.find(([end]) => year < end);
    const t = year + (month - 0.5) / 12 - base;
    offset = coefficients.reduceRight((value, coeff) => value * t + coeff, 0);
  }
  const tt = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 1000 + offset;
  const mean = 6.239996 + 1.99096871e-7 * tt;
  const tdb = tt + 0.001657 * Math.sin(mean + 0.01671 * Math.sin(mean));
  return tdb / (86400 * 36525);
}

export function elementsAt(id, centuries) {
  const [atJ2000, rates] = table[id];
  const [au, e, inc, longitude, peri, node] = atJ2000.map((value, i) => value + rates[i] * centuries);
  // Keep the angle bounded before solving Kepler's equation. Table 2b is only
  // applicable to Table 2a's much longer date range, not to these elements.
  const mean = ((((longitude - peri) % 360) + 540) % 360) - 180;
  return { au, e, inc, peri, node, phase: peri + mean };
}
