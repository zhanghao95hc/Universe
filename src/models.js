import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = 2 * Math.PI;
const ring = (r, width, y = 0) =>
  new T.TorusGeometry(r, width, 8, 72).rotateX(Math.PI / 2).translate(0, y, 0);
const cylinder = (r, h, y = 0, sides = 64) => new T.CylinderGeometry(r, r, h, sides).translate(0, y, 0);
const box = (w, h, d, x = 0, y = 0, z = 0) => new T.BoxGeometry(w, h, d).translate(x, y, z);
const sphere = (r, x = 0, y = 0, z = 0) => new T.SphereGeometry(r, 32, 20).translate(x, y, z);
const around = (count, make) =>
  Array.from({ length: count }, (_, i) => make(i).rotateY((TAU * i) / count));

const finishes = {
  alloy: { color: 0xa6b8ca, metalness: 0.55, roughness: 0.31 },
  steel: { color: 0x435c78, metalness: 0.48, roughness: 0.29 },
  carbon: { color: 0x19293e, metalness: 0.34, roughness: 0.43 },
  gold: { color: 0xf6b561, metalness: 0.48, roughness: 0.28 },
  copper: { color: 0xcc602c, metalness: 0.5, roughness: 0.34 },
  glass: { color: 0x55cfff, transparent: true, opacity: 0.17, roughness: 0.14, depthWrite: false },
  ice: { color: 0x7aeaff, emissive: 0x07bde5, emissiveIntensity: 0.87, roughness: 0.28 },
  amber: { color: 0xffad52, emissive: 0xff6a14, emissiveIntensity: 0.65 },
  solar: { color: 0x2147a4, emissive: 0x07143a, roughness: 0.27, metalness: 0.42 },
  solarAlt: { color: 0x213880, emissive: 0x081c4a, roughness: 0.34, metalness: 0.34 },
  proton: { color: 0xff713b, emissive: 0xb24110, emissiveIntensity: 0.36, roughness: 0.26 },
  neutron: { color: 0x489ada, emissive: 0x07428c, emissiveIntensity: 0.4, roughness: 0.24 },
  path: { color: 0x5bb4de, emissive: 0x33719c, transparent: true, opacity: 0.68 },
};

function buildReactor(add) {
  add('等离子体芯柱', 'ice', cylinder(0.34, 2.8));
  add('真空腔', 'glass', cylinder(0.83, 2.61), [0, 0, 0.54]);
  add(
    '芯柱稳定环',
    'steel',
    [-1, -0.52, 0, 0.52, 1].map((y) => ring(0.365, 0.04, y)),
  );
  for (const s of [1, -1]) {
    const prefix = s === 1 ? '上' : '下';
    const cap = [0, s * 1.12, 0];
    const coil = [0, s * 0.5, 0];
    const shroud = [0, s * 0.83, 0];
    const twist = Array.from({ length: 121 }, (_, i) => {
      const a = (TAU * i) / 24;
      return new T.Vector3(0.625 * Math.cos(a), s * (0.24 + (0.9 * i) / 120), 0.625 * Math.sin(a));
    });
    add(
      prefix + '部磁约束线圈',
      'copper',
      new T.TubeGeometry(new T.CatmullRomCurve3(twist), 180, 0.056, 8),
      coil,
    );
    add(
      prefix + '部磁约束线圈',
      'gold',
      [ring(0.67, 0.035, s * 0.17), ring(0.67, 0.035, s * 1.19)],
      coil,
    );
    add(
      prefix + '部磁体支架',
      'carbon',
      [cylinder(1.22, 0.22, s * 1.37), cylinder(1.03, 0.1, s * 1.23)],
      shroud,
    );
    add(
      prefix + '部磁体支架',
      'ice',
      [ring(1.218, 0.027, s * 1.38), ring(1.005, 0.035, s * 1.2)],
      shroud,
    );
    add(
      prefix + '部磁体支架',
      'alloy',
      around(16, () => box(0.21, 0.23, 0.095, 0, s * 1.37, 1.215)),
      shroud,
    );
    add(prefix + '端盖', 'steel', [cylinder(1.09, 0.12, s * 1.54), cylinder(0.71, 0.15, s * 1.65)], cap);
    add(
      prefix + '端盖',
      'alloy',
      [
        ring(1.045, 0.045, s * 1.6),
        ring(0.69, 0.039, s * 1.725),
        ...around(12, () => cylinder(0.045, 0.055, s * 1.617, 6).translate(0.9, 0, 0)),
      ],
      cap,
    );
    add(prefix + '端盖', 'gold', ring(0.516, 0.033, s * 1.73), cap);
    add(prefix + '端盖', 'ice', cylinder(0.419, 0.025, s * 1.736), cap);
    add(
      prefix + '端盖',
      'carbon',
      around(6, () => box(0.034, 0.03, 0.395, 0, s * 1.75, 0.206)),
      cap,
    );
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    const shift = [Math.sin(a) * 0.94, 0, Math.cos(a) * 0.94];
    const rotate = (g) => g.rotateY(a);
    const name = '冷却管组 ' + (i + 1);
    add(name, 'steel', rotate(cylinder(0.081, 2.52, 0, 12).translate(0, 0, 1.052)), shift);
    add(
      name,
      'alloy',
      [-1.105, -0.925, 0.925, 1.105].map((y) =>
        rotate(cylinder(0.113, 0.095, y, 12).translate(0, 0, 1.052)),
      ),
      shift,
    );
    add(name, 'ice', rotate(box(0.037, 1.704, 0.022, 0, 0, 1.133)), shift);
  }
  add('赤道传感器环', 'carbon', ring(1.255, 0.096));
  add('赤道传感器环', 'amber', [ring(1.32, 0.018, 0.062), ring(1.32, 0.018, -0.062)]);
  add(
    '赤道传感器环',
    'alloy',
    around(12, () => box(0.245, 0.23, 0.12, 0, 0, 1.324)),
  );
}

function buildSatellite(add) {
  // Panels and their bus bars share one displacement for each wing.
  for (const side of [-1, 1]) {
    const name = side < 0 ? '左侧太阳能阵列' : '右侧太阳能阵列';
    const frame = [side * 1.09, 0, 0],
      cx = side * 2.32;
    add(name, 'alloy', box(2.45, 1.53, 0.1, cx), frame);
    const cells = [[], []],
      traces = [],
      bars = [];
    for (let col = 0; col < 10; col++) {
      const x = cx + (col - 4.5) * 0.235;
      for (let row = 0; row < 6; row++) {
        cells[(col + row) % 2].push(box(0.223, 0.225, 0.14, x, (row - 2.5) * 0.237));
      }
      for (const s of [-1, 1]) traces.push(box(0.008, 1.41, 0.002, x, 0, s * 0.071));
    }
    for (const x of [-1.19, 0, 1.19]) bars.push(box(0.029, 1.51, 0.161, cx + x));
    add(name, 'solar', cells[0], frame);
    add(name, 'solarAlt', cells[1], frame);
    add(name, 'steel', traces, frame);
    add(name, 'gold', bars, frame);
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
  add('卫星平台', 'carbon', box(1.35, 1.4, 1.27));
  add('卫星平台', 'gold', [
    box(1.434, 0.145, 1.31, 0, 0.632),
    box(1.434, 0.145, 1.31, 0, -0.632),
    ...around(4, () => box(0.1, 1.22, 0.09, 0.63, 0, 0.615)),
  ]);
  add(
    '散热鳍片',
    'alloy',
    [-1, 1].flatMap((s) =>
      Array.from({ length: 9 }, (_, i) => box(0.045, 0.038, 1.04, s * 0.69, (i - 4) * 0.119, 0)),
    ),
    [0, 0, -0.45],
  );
  add('散热器面板', 'steel', box(1.04, 1.09, 0.09, 0, 0, -0.68), [0, 0, -0.86]);
  const lens = [0, 0, 0.99];
  const forward = (g) => g.rotateX(Math.PI / 2);
  add('光学相机', 'steel', forward(cylinder(0.48, 0.36, 0.81)), lens);
  add(
    '光学相机',
    'alloy',
    [0.72, 0.81, 0.91, 0.984].map((z) => forward(ring(0.478, 0.022, z))),
    lens,
  );
  add('光学相机', 'carbon', forward(cylinder(0.414, 0.05, 1.01)), lens);
  add(
    '光学相机',
    'ice',
    [forward(ring(0.346, 0.022, 1.04)), forward(cylinder(0.21, 0.019, 1.044))],
    lens,
  );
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
  add('通信天线支架', 'gold', [cylinder(0.127, 0.48, 0.922), cylinder(0.27, 0.1, 0.78)], [0, 0.37, 0]);
  // Concave antenna face, rolled lip and feed assembled along the same axis.
  const dish = [0, 0.92, 0];
  const orient = (g) => g.rotateX(0.53).translate(0, 1.12, 0);
  const profile = Array.from({ length: 12 }, (_, i) => new T.Vector2(i * 0.07, (i / 11) ** 2 * 0.279));
  const reflector = add('抛物面天线', 'alloy', orient(new T.LatheGeometry(profile, 64)), dish);
  reflector.material.side = T.DoubleSide;
  add(
    '抛物面天线',
    'steel',
    [orient(ring(0.77, 0.032, 0.28)), orient(cylinder(0.034, 0.56, 0.28))],
    dish,
  );
  add('抛物面天线', 'amber', orient(cylinder(0.075, 0.125, 0.58)), dish);
}

function buildAtom(add) {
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
    add(proton ? '质子' : '中子', proton ? 'proton' : 'neutron', sphere(0.239, x, y, z), [
      x * 0.83,
      y * 0.83,
      z * 0.83,
    ]);
  });
  const paths = [
    [1.66, 0.15, 0, -0.25, 2.85],
    [1.66, 0.45, 0.18, 1.97, 3.08],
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
    add(guide, 'path', orient(ring(radius, 0.015)), shift);
    const x = radius * Math.cos(phase),
      z = radius * Math.sin(phase);
    add(electron, 'ice', orient(sphere(0.129, x, 0, z)), shift);
    add(electron, 'glass', orient(sphere(0.19, x, 0, z)), shift);
  });
}

const builders = { reactor: buildReactor, satellite: buildSatellite, atom: buildAtom };

export function createModel(id) {
  if (!Object.hasOwn(builders, id)) throw new RangeError('未知模型 ' + id);
  const group = new T.Group(),
    parts = [];
  const movements = new Map();
  const key = new T.DirectionalLight(0xf8f4ec, 2.65);
  key.position.set(5, 8, 6);
  const rim = new T.DirectionalLight(0x82d7ff, 2.9);
  rim.position.set(-5, 2, -3);
  group.add(new T.HemisphereLight(0xd6edff, 0x8291b3, 1.14), key, rim);

  function add(name, finish, geometry, delta = [0, 0, 0]) {
    // Merge repeated geometry per finish and logical assembly. This keeps
    // hundreds of screws, photovoltaic cells and fins out of the draw loop.
    if (Array.isArray(geometry)) {
      const merged = mergeGeometries(geometry);
      geometry.forEach((g) => g.dispose());
      geometry = merged;
    }
    const material = new T.MeshStandardMaterial(finishes[finish]);
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    movements.set(mesh, { delta: new T.Vector3(...delta), emissive: material.emissive.clone() });
    parts.push(mesh);
    group.add(mesh);
    return mesh;
  }
  builders[id](add);
  function explode(fraction) {
    const amount = T.MathUtils.clamp(fraction, 0, 1);
    for (const [mesh, { delta }] of movements) mesh.position.copy(delta).multiplyScalar(amount);
    group.updateMatrixWorld(true);
  }
  function select(selected) {
    for (const [mesh, { emissive }] of movements) {
      if (mesh.name === selected?.name) mesh.material.emissive.setHex(0xff730e);
      else mesh.material.emissive.copy(emissive);
    }
  }
  function wireframe(enabled) {
    for (const mesh of parts) mesh.material.wireframe = enabled;
  }
  function dispose() {
    group.removeFromParent();
    for (const mesh of parts) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    group.clear();
    movements.clear();
    parts.length = 0;
  }
  return { group, parts, explode, select, wireframe, dispose };
}
