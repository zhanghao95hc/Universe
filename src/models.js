import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finishMaterial, halo } from './model-lighting.js';
import { scienceModels } from './science-models.js';

const TAU = 2 * Math.PI;
const ring = (r, width, y = 0) =>
  new T.TorusGeometry(r, width, 8, 72).rotateX(Math.PI / 2).translate(0, y, 0);
const cylinder = (r, h, y = 0, sides = 64) =>
  new T.CylinderGeometry(r, r, h, sides).translate(0, y, 0);
const box = (w, h, d, x = 0, y = 0, z = 0) => new T.BoxGeometry(w, h, d).translate(x, y, z);
const sphere = (r, x = 0, y = 0, z = 0) => new T.SphereGeometry(r, 32, 20).translate(x, y, z);
const around = (count, make) =>
  Array.from({ length: count }, (_, i) => make(i).rotateY((TAU * i) / count));

const finishes = {
  alloy: { color: 0xd2deec, metalness: 0.68, roughness: 0.27 },
  steel: { color: 0x718197, metalness: 0.78, roughness: 0.21 },
  gunmetal: { color: 0x424c60, metalness: 0.79, roughness: 0.19 },
  carbon: { color: 0x232b39, metalness: 0.4, roughness: 0.51 },
  gold: { color: 0xffad46, metalness: 0.64, roughness: 0.22 },
  copper: { color: 0xb4542e, metalness: 0.72, roughness: 0.26 },
  glass: { color: 0xa4c1e3, transparent: true, opacity: 0.12, roughness: 0.18, depthWrite: false },
  ice: { color: 0xd4f4ff, emissive: 0x36baff, emissiveIntensity: 1.2, roughness: 0.28 },
  amber: { color: 0xff8822, emissive: 0xff5b0a, emissiveIntensity: 1.18 },
  plasma: { color: 0xffbe8b, emissive: 0xffcc7f, emissiveIntensity: 1.79 },
  solar: { color: 0x164bd2, emissive: 0x061a49, roughness: 0.26, metalness: 0.36 },
  solarAlt: { color: 0x1e46af, emissive: 0x04164a, roughness: 0.26, metalness: 0.38 },
  lens: { color: 0x12294a, emissive: 0x061133, roughness: 0.16, metalness: 0.84 },
  proton: { color: 0xff65ac, emissive: 0xc51578, roughness: 0.31, metalness: 0.21 },
  neutron: { color: 0x8254fc, emissive: 0x5d1fb5, roughness: 0.32, metalness: 0.18 },
  path: { color: 0xaf78ff, emissive: 0xa66efc, transparent: true, opacity: 0.88 },
  trail: {
    color: 0x6e2fec,
    emissive: 0x7620ff,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    blending: T.AdditiveBlending,
  },
  electron: { color: 0xeedbff, emissive: 0xeadbff, emissiveIntensity: 1.29 },
};

// Radial cross section of the housing. Bevels catch the opposing light strips.
function collar(inner, outer, h, y, bevel = 0.018) {
  const a = y - h / 2,
    b = y + h / 2;
  const profile = [
    [outer, a + bevel],
    [outer, b - bevel],
    [outer - bevel, b],
    [inner + bevel, b],
    [inner, b - bevel],
    [inner, a + bevel],
    [inner + bevel, a],
    [outer - bevel, a],
    [outer, a + bevel],
  ];
  return new T.LatheGeometry(
    profile.map(([x, y]) => new T.Vector2(x, y)),
    96,
  );
}

function buildReactor(add, glow) {
  const core = add('等离子体芯柱', 'plasma', [
    cylinder(0.032, 1.73).rotateZ(Math.PI / 2),
    sphere(0.1),
  ]);
  glow(core, 0xff3216, 3.6, 1.29);
  glow(core, 0xffb84c, 1.36, 1.64);
  glow(core, 0xff5409, 1.3, 0.74, [[-0.69], [0.69]]);
  core.add(new T.PointLight(0xff4c03, 0.85, 2.72));
  add('真空腔', 'glass', cylinder(0.78, 1.17), [0, 0, 0.54]);
  add(
    '芯柱稳定环',
    'copper',
    [-0.57, -0.4, 0.4, 0.57].map((x) => ring(0.124, 0.019, x).rotateZ(Math.PI / 2)),
  );
  // Each pair of loops converges near the transverse plasma column.
  const filaments = [-1, 1].flatMap((s) =>
    Array.from({ length: 8 }, (_, i) =>
      ring(0.393, 0.006)
        .scale(1, 1, 0.68 + i * 0.08)
        .translate(0.39 * s, 0, 0)
        .rotateX((i * Math.PI) / 8),
    ),
  );
  add('等离子体芯柱', 'amber', filaments);

  for (const s of [1, -1]) {
    const prefix = s === 1 ? '上' : '下';
    const cap = [0, s * 2.27, 0];
    const coil = [0, s * 0.73, 0];
    const shroud = [0, s * 1.67, 0];
    const name = prefix + '部磁约束线圈';
    const twist = Array.from({ length: 121 }, (_, i) => {
      const a = (TAU * i) / 24;
      return new T.Vector3(0.86 * Math.cos(a), s * (0.084 + i * 0.005), 0.86 * Math.sin(a));
    });
    add(name, 'copper', new T.TubeGeometry(new T.CatmullRomCurve3(twist), 220, 0.046, 8), coil);
    add(name, 'amber', [ring(0.85, 0.018, s * 0.042), ring(0.84, 0.023, s * 0.74)], coil);
    add(
      name,
      'steel',
      around(16, () => box(0.07, 0.74, 0.09, 0, s * 0.38, 0.835)),
      coil,
    );

    const support = prefix + '部磁体支架';
    add(support, 'carbon', collar(0.94, 1.62, 0.56, s * 0.42), shroud);
    add(
      support,
      'gunmetal',
      [
        collar(0.91, 1.69, 0.15, s * 0.69),
        ...around(40, () => box(0.151, 0.35, 0.124, 0, s * 0.38, 1.64)),
      ],
      shroud,
    );
    add(
      support,
      'steel',
      [
        ring(1.28, 0.027, s * 0.76),
        ring(1.54, 0.016, s * 0.14),
        ...around(24, () => box(0.08, 0.045, 0.31, 0, s * 0.15, 1.32)),
        ...around(24, () => cylinder(0.036, 0.04, s * 0.774, 6).translate(0, 0, 1.49)),
      ],
      shroud,
    );
    add(
      support,
      'amber',
      [ring(1.62, 0.022, s * 0.58), ring(0.91, 0.022, s * 0.725), ring(1.06, 0.012, s * 0.14)],
      shroud,
    );
    const lid = prefix + '端盖';
    add(
      lid,
      'gunmetal',
      [collar(0.93, 1.54, 0.11, s * 0.827), collar(1.1, 1.35, 0.07, s * 0.914)],
      cap,
    );
    add(
      lid,
      'carbon',
      [
        ring(1.22, 0.038, s * 0.959),
        ...around(12, () => box(0.31, 0.184, 0.55, 0, s * 0.91, 1.36)),
      ],
      cap,
    );
    add(
      lid,
      'copper',
      [
        ring(0.966, 0.025, s * 0.89),
        ring(1.48, 0.03, s * 0.891),
        ...around(12, () => box(0.323, 0.195, 0.118, 0, s * 0.91, 1.55)),
      ],
      cap,
    );
    add(
      lid,
      'steel',
      [
        ring(1.025, 0.019, s * 0.89),
        ring(1.36, 0.018, s * 0.93),
        ...around(12, () => box(0.218, 0.095, 0.294, 0, s * 0.997, 1.28)),
        ...around(24, () => box(0.032, 0.032, 0.063, 0, s * 0.955, 1.274)),
      ],
      cap,
    );
    add(
      lid,
      'gunmetal',
      [
        ...around(12, () => cylinder(0.038, 0.039, s * 1.049, 6).translate(0, 0, 1.28)),
        ...around(48, () => box(0.04, 0.031, 0.081, 0, s * 0.881, 1.46)),
        ...around(12, () => box(0.246, 0.028, 0.039, 0, s * 1.049, 1.193)),
        ...around(12, () => box(0.246, 0.028, 0.039, 0, s * 1.049, 1.367)),
      ],
      cap,
    );
    const emitters = add(
      lid,
      'amber',
      [
        ring(1.127, 0.017, s * 0.95),
        ring(1.405, 0.013, s * 0.889),
        ...around(12, () => box(0.09, 0.023, 0.043, 0, s * 1.018, 1.552)),
      ],
      cap,
    );
    glow(
      emitters,
      0xff5a14,
      0.47,
      0.69,
      Array.from({ length: 12 }, (_, i) => {
        const a = (TAU * i) / 12;
        return [Math.sin(a) * 1.552, s * 1.038, Math.cos(a) * 1.552];
      }),
    );
  }
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * TAU) / 6;
    const shift = [Math.sin(a) * 1.24, 0, Math.cos(a) * 1.24];
    const rotate = (g) => g.rotateY(a);
    const name = '冷却管组 ' + (i + 1);
    add(name, 'carbon', rotate(cylinder(0.132, 1.78, 0, 12).translate(0, 0, 1.755)), shift);
    add(
      name,
      'gunmetal',
      [-0.853, -0.66, -0.21, 0.21, 0.66, 0.853].map((y) =>
        rotate(cylinder(0.158, 0.079, y, 12).translate(0, 0, 1.755)),
      ),
      shift,
    );
    add(
      name,
      'amber',
      [-0.905, 0.905].map((y) => rotate(ring(0.072, 0.01, y).translate(0, 0, 1.755))),
      shift,
    );
  }
  add('赤道传感器环', 'gunmetal', collar(1.05, 1.77, 0.268, 0));
  add('赤道传感器环', 'amber', [ring(1.77, 0.018, 0.07), ring(1.77, 0.018, -0.07)]);
  add(
    '赤道传感器环',
    'steel',
    around(12, () => box(0.21, 0.33, 0.14, 0, 0, 1.77)),
  );
}

function buildSatellite(add, glow) {
  // Panels and their bus bars share one displacement for each wing.
  for (const side of [-1, 1]) {
    const name = side < 0 ? '左侧太阳能阵列' : '右侧太阳能阵列';
    const frame = [side * 1.09, 0, 0],
      cx = side * 2.32;
    add(
      name,
      'alloy',
      [box(2.45, 1.53, 0.065, cx), ...[-1, 1].map((s) => box(2.46, 0.038, 0.162, cx, s * 0.746))],
      frame,
    );
    const cells = [[], []],
      traces = [],
      bars = [];
    for (let col = 0; col < 10; col++) {
      const x = cx + (col - 4.5) * 0.235;
      for (let row = 0; row < 6; row++) {
        cells[(col + row) % 2].push(box(0.223, 0.225, 0.14, x, (row - 2.5) * 0.237));
      }
      for (const s of [-1, 1]) {
        for (const dx of [-0.052, 0.052])
          traces.push(box(0.006, 1.41, 0.002, x + dx, 0, s * 0.071));
      }
    }
    for (const x of [-1.19, 0, 1.19]) bars.push(box(0.029, 1.51, 0.161, cx + x));
    add(name, 'solar', cells[0], frame);
    add(name, 'solarAlt', cells[1], frame);
    add(name, 'alloy', traces, frame);
    add(name, 'steel', bars, frame);
    add(
      name,
      'gold',
      [-1, 1].flatMap((s) =>
        [-1.19, 0, 1.19].map((x) => box(0.101, 0.09, 0.19, cx + x, s * 0.725)),
      ),
      frame,
    );
    const hinge = [side * 0.47, 0, 0];
    add(
      '阵列转轴',
      'steel',
      cylinder(0.113, 0.63, 0, 14)
        .rotateZ(Math.PI / 2)
        .translate(0.95 * side, 0, 0),
      hinge,
    );
    add(
      '阵列转轴',
      'gold',
      [-1, 1].map((s) =>
        cylinder(0.18, 0.08, 0, 12)
          .rotateZ(Math.PI / 2)
          .translate(0.92 * side + s * 0.105, 0, 0),
      ),
      hinge,
    );
  }
  const forward = (g) => g.rotateX(Math.PI / 2);
  add('卫星平台', 'steel', forward(cylinder(0.694, 1.285)));
  add('卫星平台', 'gunmetal', [
    forward(collar(0.223, 0.689, 0.068, 0.642)),
    forward(cylinder(0.201, 0.037, 0.656)),
  ]);
  add('卫星平台', 'alloy', [
    forward(ring(0.458, 0.013, 0.674)),
    ...around(16, () => cylinder(0.024, 0.042, 0.674, 6).translate(0.58, 0, 0)).map(forward),
    ...[-0.589, 0.22, 0.594].map((z) => forward(collar(0.567, 0.752, 0.086, z))),
    ...around(16, () => box(0.221, 1.108, 0.038, 0, 0, 0.693)).map(forward),
  ]);
  add(
    '卫星平台',
    'gold',
    [-0.484, -0.225, 0.482].map((z) => forward(collar(0.684, 0.742, 0.068, z))),
  );
  add('卫星平台', 'amber', forward(ring(0.721, 0.012, -0.427)));
  add('卫星平台', 'carbon', [
    ...around(12, () => box(0.26, 0.259, 0.065, 0, -0.373, 0.684)).map(forward),
    box(0.7, 0.176, 1.04, 0, -0.63),
  ]);
  add(
    '散热鳍片',
    'alloy',
    [-1, 1].flatMap((s) =>
      Array.from({ length: 7 }, (_, i) =>
        box(0.127, 0.031, 0.42, s * 0.689, (i - 3) * 0.081, -0.379),
      ),
    ),
    [0, 0, -0.45],
  );
  add('散热器面板', 'steel', box(1.04, 1.09, 0.09, 0, 0, -0.68), [0, 0, -0.86]);
  const lens = [0, 0, 0.99];
  add(
    '光学相机',
    'steel',
    [
      forward(cylinder(0.54, 0.59, 0.892)),
      forward(collar(0.42, 0.506, 0.34, 1.33)),
      ...around(28, () => box(0.055, 0.24, 0.07, 0, 1.34, 0.509)).map(forward),
    ],
    lens,
  );
  add(
    '光学相机',
    'alloy',
    [
      forward(collar(0.514, 0.582, 0.246, 0.849)),
      forward(collar(0.395, 0.518, 0.095, 1.499)),
      ...[0.709, 1.01, 1.124].map((z) => forward(ring(0.54, 0.016, z))),
    ],
    lens,
  );
  add('光学相机', 'gold', forward(collar(0.503, 0.573, 0.064, 1.06)), lens);
  add(
    '光学相机',
    'carbon',
    [
      forward(collar(0.284, 0.429, 0.23, 1.339)),
      ...[0.291, 0.336, 0.381].map((r) => forward(ring(r, 0.014, 1.462))),
    ],
    lens,
  );
  const glass = add(
    '光学相机',
    'lens',
    sphere(0.288).scale(1, 1, 0.42).translate(0, 0, 1.364),
    lens,
  );
  glow(glass, 0x377bff, 0.98, 0.76, [[-0.094, 0.066, 1.525]]);
  add('光学相机', 'ice', forward(ring(0.283, 0.008, 1.418)), lens);
  add(
    '轨道控制组件',
    'steel',
    around(4, () => new T.CylinderGeometry(0.124, 0.185, 0.303, 16).translate(0.35, -0.844, 0.35)),
    [0, -0.79, 0],
  );
  add(
    '轨道控制组件',
    'ice',
    around(4, () => ring(0.134, 0.021, -0.999).translate(0.35, 0, 0.35)),
    [0, -0.79, 0],
  );
  add(
    '通信天线支架',
    'gold',
    [cylinder(0.127, 0.48, 0.922), cylinder(0.27, 0.1, 0.78)],
    [0, 0.37, 0],
  );
  // Concave antenna face, rolled lip and feed assembled along the same axis.
  const dish = [0, 0.92, 0];
  const orient = (g) => g.rotateX(0.53).translate(0, 1.12, 0);
  const profile = Array.from(
    { length: 12 },
    (_, i) => new T.Vector2(i * 0.07, (i / 11) ** 2 * 0.279),
  );
  const reflector = add('抛物面天线', 'alloy', orient(new T.LatheGeometry(profile, 64)), dish);
  reflector.material.side = T.DoubleSide;
  add(
    '抛物面天线',
    'steel',
    [orient(ring(0.77, 0.032, 0.28)), orient(cylinder(0.034, 0.56, 0.28))],
    dish,
  );
  add('抛物面天线', 'gold', orient(cylinder(0.075, 0.125, 0.58)), dish);
  add(
    '抛物面天线',
    'steel',
    around(3, () => cylinder(0.011, 0.79, 0, 8).rotateX(-1.18).translate(0, 0.425, 0.391)).map(
      orient,
    ),
    dish,
  );
}

function buildAtom(add, glow) {
  // A schematic lithium-7 atom. Each orbital guide and electron use the
  // same basis and translation, even when the layers are pulled apart.
  const cores = [
    [0, 0, 0],
    [0.354, 0.21, 0.09],
    [-0.354, -0.21, -0.09],
    [-0.17, 0.334, 0.16],
    [0.17, -0.334, -0.16],
    [0.08, -0.135, 0.367],
    [-0.08, 0.135, -0.367],
  ];
  cores.forEach(([x, y, z], i) => {
    const proton = [1, 3, 4].includes(i);
    const particle = add(
      proton ? '质子' : '中子',
      proton ? 'proton' : 'neutron',
      sphere(0.239, x, y, z),
      [x * 0.83, y * 0.83, z * 0.83],
    );
    glow(particle, proton ? 0xfe3ac7 : 0x713cff, 1.8, 0.88, [[x, y, z]]);
  });
  const paths = [
    [1.66, 0.15, 0, -0.25, 2.85],
    [1.66, -0.19, 0.18, 2.14, 3.08],
    [2.18, 0.31, 0.1, 0.88, 0.08],
  ];
  paths.forEach(([radius, rx, ry, rz, phase], i) => {
    const rotation = new T.Euler(rx, ry, rz, 'ZXY');
    const orient = (g) => g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(rotation));
    const shift = new T.Vector3(0, 1, 0)
      .applyEuler(rotation)
      .multiplyScalar(i === 1 ? -0.87 : 0.87)
      .toArray();
    const guide = '轨道示意 ' + (i + 1);
    const electron = '电子 ' + (i + 1);
    add(guide, 'path', orient(ring(radius, 0.009)), shift);
    add(guide, 'trail', orient(ring(radius, 0.027)), shift);
    // Tapered motes emphasize the local tangent without suggesting extra electrons.
    const motes = Array.from({ length: 42 }, (_, n) => {
      const t = (n + 1) / 42;
      const a = phase - t * 1.54;
      const r = radius + Math.sin(n * 4.82) * 0.057;
      return new T.SphereGeometry(0.019 * (1 - t * 0.84), 6, 4).translate(
        r * Math.cos(a),
        Math.cos(n * 2.81) * 0.044,
        r * Math.sin(a),
      );
    });
    add(guide, 'path', motes.map(orient), shift);
    const x = radius * Math.cos(phase),
      z = radius * Math.sin(phase);
    const center = new T.Vector3(x, 0, z).applyEuler(rotation);
    const body = add(electron, 'electron', orient(sphere(0.084, x, 0, z)), shift);
    add(electron, 'trail', orient(sphere(0.121, x, 0, z)), shift);
    glow(body, 0xa75bff, 1.25, 1.35, [center.toArray()]);
  });
}

const builders = { reactor: buildReactor, satellite: buildSatellite, atom: buildAtom, ...scienceModels };

export function createModel(id, invalidate) {
  if (!Object.hasOwn(builders, id)) throw new RangeError('未知模型 ' + id);
  const group = new T.Group(),
    parts = [];
  const movements = new Map();
  const key = new T.DirectionalLight(0xffefd8, 3.8);
  key.position.set(-3, 5, 2);
  const rim = new T.DirectionalLight(0x80bdff, 5.1);
  rim.position.set(5, 1, -3);
  group.add(new T.HemisphereLight(0xb3d2ff, 0x514f78, 0.73), key, rim);
  const effects = [];
  const glow = (parent, color, width, intensity, points = [[0, 0, 0]]) =>
    effects.push(halo(parent, color, width, intensity, points));

  function add(name, finish, geometry, delta = [0, 0, 0]) {
    // Merge repeated geometry per finish and logical assembly. This keeps
    // hundreds of screws, photovoltaic cells and fins out of the draw loop.
    if (Array.isArray(geometry)) {
      const merged = mergeGeometries(geometry);
      geometry.forEach((g) => g.dispose());
      geometry = merged;
    }
    const material = finishMaterial(typeof finish === 'string' ? finishes[finish] : finish);
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    movements.set(mesh, { delta: new T.Vector3(...delta), emissive: material.emissive.clone() });
    parts.push(mesh);
    group.add(mesh);
    return mesh;
  }
  const release = builders[id](add, glow, invalidate);
  if (id === 'satellite') group.rotation.set(-0.08, -0.09, -0.34);
  function explode(fraction) {
    const amount = T.MathUtils.clamp(fraction, 0, 1);
    // Turn the chamber slightly as the layers open so they can be seen apart.
    if (id === 'reactor') group.rotation.set(1.12, 0.16 - 1.02 * amount, -0.24, 'YXZ');
    for (const [mesh, { delta }] of movements) mesh.position.copy(delta).multiplyScalar(amount);
    group.updateMatrixWorld(true);
  }
  explode(0);
  function select(selected) {
    for (const [mesh, { emissive }] of movements) {
      if (mesh.name === selected?.name) mesh.material.emissive.setHex(0xff730e);
      else mesh.material.emissive.copy(emissive);
    }
  }
  function wireframe(enabled) {
    for (const mesh of parts) mesh.material.wireframe = enabled;
    for (const mesh of effects) mesh.visible = !enabled;
  }
  function dispose() {
    release?.();
    group.removeFromParent();
    for (const mesh of [...parts, ...effects]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const effect of effects) effect.dispose();
    group.clear();
    effects.length = 0;
    movements.clear();
    parts.length = 0;
  }
  return { group, parts, explode, select, wireframe, dispose };
}
