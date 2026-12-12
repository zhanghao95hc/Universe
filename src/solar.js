import * as THREE from 'three';
import { elementsAt, julianCenturies } from './ephemeris.js';

const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;
const SECONDS_PER_YEAR = 84;

// Source and display conventions are listed in public/solar/credits.txt.
// au, e, inc, peri and node are JPL J2000 values, orbit and radius are scene units.
// phase sets the illustrative starting longitude in degrees, not an ephemeris.
const definitions = [
  {
    id: 'sun',
    name: '太阳',
    kind: '恒星',
    color: '#ffc66f',
    radius: 0.46,
    radiusKm: 700000,
    au: 0,
    periodYears: 0,
    tilt: 7.25,
    spin: 0.034,
    description: '太阳的核心不断将氢聚变为氦。球面上方发光的外层大气叫作日冕。',
  },
  {
    id: 'mercury',
    name: '水星',
    kind: '类地行星',
    color: '#cfc4b8',
    radius: 0.105,
    radiusKm: 2439,
    ...elementsAt('mercury', 0),
    periodYears: 0.2408467,
    orbit: 1.04,
    phase: 132,
    tilt: 0.03,
    spin: 0.018,
    description: '离太阳最近的行星。遍布撞击坑的岩石表面记录了早期太阳系的碰撞。',
  },
  {
    id: 'venus',
    name: '金星',
    kind: '类地行星',
    color: '#f8c882',
    radius: 0.148,
    radiusKm: 6052,
    ...elementsAt('venus', 0),
    periodYears: 0.61519726,
    orbit: 1.61,
    phase: 42,
    tilt: 177.36,
    spin: 0.014,
    map: 'venus_surface',
    description: '浓厚的云层遮住了金星的地貌。这里展开的是云层下的地表示意图。',
  },
  {
    id: 'earth',
    name: '地球',
    kind: '类地行星',
    color: '#64c3ff',
    radius: 0.16,
    radiusKm: 6371,
    ...elementsAt('earth', 0),
    periodYears: 1.0000174,
    orbit: 2.11,
    phase: -39,
    tilt: 23.44,
    spin: 0.125,
    map: 'earth_daymap',
    description: '海洋覆盖了地球大部分表面。转向背光一面，可以看见陆地上的城市灯光。',
  },
  {
    id: 'mars',
    name: '火星',
    kind: '类地行星',
    color: '#fa8962',
    radius: 0.129,
    radiusKm: 3390,
    ...elementsAt('mars', 0),
    periodYears: 1.8808476,
    orbit: 2.7,
    phase: -114,
    tilt: 25.19,
    spin: 0.112,
    description: '表面的氧化铁尘埃让火星呈现红色。靠近两极，可以看到明亮的冰盖。',
  },
  {
    id: 'jupiter',
    name: '木星',
    kind: '气态巨行星',
    color: '#edc7ac',
    radius: 0.306,
    radiusKm: 69911,
    ...elementsAt('jupiter', 0),
    periodYears: 11.862615,
    orbit: 3.49,
    phase: 140,
    tilt: 3.13,
    spin: 0.205,
    description: '太阳系中最大的行星。深浅相间的云带在大气中沿不同方向流动。',
  },
  {
    id: 'saturn',
    name: '土星',
    kind: '气态巨行星',
    color: '#f5d79a',
    radius: 0.252,
    radiusKm: 58232,
    ...elementsAt('saturn', 0),
    periodYears: 29.447498,
    orbit: 4.58,
    phase: -26,
    tilt: 26.73,
    spin: 0.19,
    description: '土星环由无数冰粒和岩石碎块组成。绕到侧面，宽阔的环会收成一条细线。',
  },
  {
    id: 'uranus',
    name: '天王星',
    kind: '冰巨行星',
    color: '#92f0ed',
    radius: 0.206,
    radiusKm: 25362,
    ...elementsAt('uranus', 0),
    periodYears: 84.016846,
    orbit: 5.65,
    phase: 68,
    tilt: 97.77,
    spin: 0.154,
    description: '自转轴倾斜约 98°，天王星几乎横躺在轨道上。两极会经历漫长的昼与夜。',
  },
  {
    id: 'neptune',
    name: '海王星',
    kind: '冰巨行星',
    color: '#759efe',
    radius: 0.196,
    radiusKm: 24622,
    ...elementsAt('neptune', 0),
    periodYears: 164.79132,
    orbit: 6.39,
    phase: -153,
    tilt: 28.32,
    spin: 0.162,
    description: '八大行星中离太阳最远的一颗。海王星绕太阳一周约需 165 个地球年。',
  },
];

function makeOrbit(body) {
  const { orbit, periodYears } = body;
  const frame = new THREE.Matrix4();
  let shortAxis, e, initialMean;
  function atEccentricAnomaly(angle, out) {
    return out.set(orbit * (Math.cos(angle) - e), 0, -shortAxis * Math.sin(angle)).applyMatrix4(frame);
  }
  const line = new THREE.LineLoop(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({
      color: 0x5bbfea,
      opacity: 0.52,
      transparent: true,
      depthWrite: false,
    }),
  );
  line.name = body.id + '-orbit';
  line.raycast = () => {};
  function configure(elements) {
    const { inc, node, peri, phase } = elements;
    e = elements.e;
    initialMean = (phase - peri) * RAD;
    shortAxis = orbit * Math.sqrt(1 - e * e);
    // J2000 ecliptic (x, y, z) maps to Three's right-handed (x, z, -y).
    frame
      .makeRotationY(node * RAD)
      .multiply(new THREE.Matrix4().makeRotationX(inc * RAD))
      .multiply(new THREE.Matrix4().makeRotationY((peri - node) * RAD));
    const points = Array.from({ length: 256 }, (_, i) =>
      atEccentricAnomaly((i / 256) * TAU, new THREE.Vector3()),
    );
    line.geometry.setFromPoints(points);
    line.geometry.computeBoundingSphere();
  }
  function positionAt(years, out) {
    const mean = initialMean + (years / periodYears) * TAU;
    let angle = mean;
    for (let i = 0; i < 4; i++) {
      angle -= (angle - e * Math.sin(angle) - mean) / (1 - e * Math.cos(angle));
    }
    return atEccentricAnomaly(angle, out);
  }
  configure(body);
  return { line, positionAt, configure };
}

const sphereVertex = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying vec3 vLight;
  uniform vec3 sunCenter;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.);
    vUv = uv;
    vNormal = normalMatrix * normal;
    vEye = -view.xyz;
    vLight = (viewMatrix * vec4(sunCenter, 1.) - modelViewMatrix * vec4(0., 0., 0., 1.)).xyz;
    gl_Position = projectionMatrix * view;
  }
`;

// Evaluate lighting in the Sun's direction, independent of the lab's cyan studio lights.
const sphereFragment = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying vec3 vLight;
  uniform sampler2D albedo;
  uniform vec3 tint;
  uniform bool mapped;
  #ifdef EARTH
    uniform sampler2D clouds;
    uniform sampler2D night;
    uniform float cloudDrift;
  #endif
  void main() {
    vec3 n = normalize(vNormal);
    vec3 eye = normalize(vEye);
    float facing = max(0., dot(n, eye));
    vec3 base = mapped ? texture2D(albedo, vUv).rgb : tint;
    #ifdef SUN
      float plasma = clamp(dot(base, vec3(.35, .6, .05)), 0., 1.);
      vec3 color = base * vec3(1.8, 1.28, .85) + vec3(.42, .10, .006);
      color += vec3(1., .6, .17) * pow(plasma, 2.);
      color += vec3(.92, .53, .14) * (1. - smoothstep(0., .26, facing));
    #else
      float cosine = dot(n, normalize(vLight));
      float daylight = smoothstep(-.16, .42, cosine);
      #ifdef EARTH
        float vapor = texture2D(clouds, vec2(fract(vUv.x + cloudDrift), vUv.y)).r;
        base = mix(base, vec3(.94, .972, 1.), min(.95, vapor * 1.4));
      #endif
      vec3 color = base * (vec3(.17, .19, .24) + vec3(1.55, 1.52, 1.48) * sqrt(max(0., cosine)));
      color += base * .15 * daylight;
      #ifdef EARTH
        color += texture2D(night, vUv).rgb * 1.8 * (1. - daylight);
        color += vec3(.10, .39, 1.) * pow(1. - facing, 2.8) * (.48 + daylight);
      #else
        color += (tint + .13) * pow(1. - facing, 3.5) * (.15 + .28 * daylight);
      #endif
    #endif
    gl_FragColor = vec4(color, 1.);
    #include <colorspace_fragment>
  }
`;

function makeCorona() {
  // Camera-facing corona stays centred on the 3D star at any viewing angle.
  const material = new THREE.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    uniforms: { phase: { value: 0 } },
    vertexShader: `
      varying vec2 vDisk;
      void main() {
        vDisk = uv * 2. - 1.;
        vec4 view = modelViewMatrix * vec4(0.,0.,0.,1.);
        view.xy += vDisk * length(modelMatrix[0].xyz) * 3.8;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      varying vec2 vDisk;
      uniform float phase;
      void main() {
        float r = length(vDisk);
        if (r > 1.) discard;
        float d = max(0., r*3.8 - 1.);
        float angle = atan(vDisk.y, vDisk.x);
        float rays = .85 + .12*sin(17.*angle + sin(phase + 5.*angle))
                         + .10*sin(43.*angle + 2.*sin(phase + 9.*angle));
        float arcs = pow(.5 + .5*sin(angle*9. + d*4. + sin(angle*23. + phase)), 4.);
        float alpha = ((1.05 + .45*arcs)*exp(-7.*d) + .52*exp(-1.47*d)) * rays;
        alpha *= 1. - smoothstep(.72, 1., r);
        gl_FragColor = vec4(mix(vec3(1.,.24,.03), vec3(1.,.72,.27), exp(-5.*d)), alpha);
      }
    `,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), material);
  glow.raycast = () => {};
  return glow;
}

function makeRings(texture) {
  const inner = 1.15,
    outer = 2.25;
  const geometry = new THREE.RingGeometry(inner, outer, 192);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getY(i));
    uv.setXY(i, (r - inner) / (outer - inner), 0.5);
  }
  const ring = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      map: texture,
      color: new THREE.Color(2, 1.92, 1.8),
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.02,
    }),
  );
  ring.name = 'saturn-rings';
  ring.rotation.x = -Math.PI / 2;
  ring.userData.bodyId = 'saturn';
  return ring;
}

// The full set of 2K maps with mip levels would occupy about 120 MiB on the GPU.
// Keep the compressed originals and decode 2K only for close-ups. Hysteresis avoids
// repeatedly reallocating textures when a hand trembles near the switching distance.
function createMaps(onChange) {
  const textures = new Set();
  const controller = new AbortController();
  let disposed = false;
  const loader = typeof document === 'undefined' ? null : new THREE.TextureLoader();
  function load(file, onLoad, details) {
    if (!loader) return null;
    const url = `/solar/${file}`;
    const ready = () => {
      if (disposed) return;
      onLoad?.();
      onChange?.();
    };
    // The ring is already only 125 px tall and needs all of its radial detail.
    const adaptive = details && typeof createImageBitmap === 'function';
    const texture = adaptive ? new THREE.Texture() : loader.load(url, ready);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    textures.add(texture);
    if (adaptive) {
      const source = fetch(url, { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error('Solar texture unavailable: ' + file);
        return response.blob();
      });
      let requested = null;
      const decode = async (large) => {
        if (large === requested || disposed) return;
        requested = large;
        try {
          const blob = await source;
          if (disposed || requested !== large) return;
          const bitmap = await createImageBitmap(blob, {
            imageOrientation: 'flipY',
            premultiplyAlpha: 'none',
            colorSpaceConversion: 'none',
            ...(!large && { resizeWidth: 512, resizeHeight: 256, resizeQuality: 'high' }),
          });
          if (disposed || requested !== large) return bitmap.close();
          if (texture.image) {
            texture.dispose(); // Reallocate immutable WebGL storage at the new dimensions.
            texture.image.close();
          }
          texture.image = bitmap;
          texture.needsUpdate = true;
          ready();
        } catch (error) {
          if (disposed || requested !== large || error.name === 'AbortError') return;
          if (texture.image) return; // Keep the existing resolution on a decode failure.
          requested = 'fallback';
          new THREE.ImageLoader().load(url, (image) => {
            if (disposed) return;
            texture.image = image;
            texture.needsUpdate = true;
            ready();
          });
        }
      };
      details.push((large) => {
        if (requested !== 'fallback') decode(large);
      });
      decode(false);
    }
    return texture;
  }
  function dispose() {
    disposed = true;
    controller.abort();
    for (const texture of textures) {
      texture.dispose();
      texture.image?.close?.();
    }
    textures.clear();
  }
  return { load, dispose };
}

export const solarIndex = definitions.map(({ id, name, kind }) => ({ id, name, kind }));
export function createSolarSystem({ onChange } = {}) {
  const group = new THREE.Group();
  group.name = 'solar-system';
  const geometry = new THREE.SphereGeometry(1, 80, 48);
  const sunCenter = new THREE.Vector3();
  let disposed = false;
  const maps = createMaps(onChange);

  const corona = makeCorona();
  const bodies = definitions.map((def) => {
    const mapped = { value: false };
    const details = [];
    const uniforms = {
      tint: { value: new THREE.Color(def.color) },
      sunCenter: { value: sunCenter },
      albedo: {
        value: maps.load(
          `2k_${def.map || def.id}.jpg`,
          () => {
            mapped.value = true;
          },
          details,
        ),
      },
      mapped,
    };
    if (def.id === 'earth') {
      uniforms.clouds = { value: maps.load('2k_earth_clouds.jpg', null, details) };
      uniforms.night = { value: maps.load('2k_earth_nightmap.jpg', null, details) };
      uniforms.cloudDrift = { value: 0 };
    }
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: sphereVertex,
      fragmentShader: sphereFragment,
      defines: { SUN: def.id === 'sun', EARTH: def.id === 'earth' },
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = def.id;
    mesh.userData.bodyId = def.id;
    mesh.scale.setScalar(def.radius);
    mesh.rotation.order = 'ZXY';
    mesh.rotation.z = def.tilt * RAD;
    mesh.rotation.y = def.id === 'earth' ? -1.6 : 0.28;
    if (details.length) {
      const eye = new THREE.Vector3();
      let detailed = false;
      mesh.onBeforeRender = (_, __, camera) => {
        eye.setFromMatrixPosition(camera.matrixWorld);
        mesh.worldToLocal(eye);
        const large = eye.lengthSq() < (detailed ? 15 * 15 : 11 * 11);
        if (large === detailed) return;
        detailed = large;
        for (const decode of details) decode(large);
      };
    }
    group.add(mesh);
    const path = def.id === 'sun' ? null : makeOrbit(def);
    if (path) {
      group.add(path.line);
      path.positionAt(0, mesh.position);
    } else {
      mesh.add(corona);
    }
    if (def.id === 'saturn') mesh.add(makeRings(maps.load('2k_saturn_ring_alpha.png')));
    return { ...def, mesh, path };
  });

  let elapsed = 0;
  function setDate(date) {
    if (disposed) return;
    const centuries = date === null ? null : julianCenturies(date);
    elapsed = 0;
    for (const [index, body] of bodies.entries()) {
      body.mesh.rotation.y = body.id === 'earth' ? -1.6 : 0.28;
      if (!body.path) continue;
      Object.assign(body, elementsAt(body.id, centuries ?? 0));
      if (centuries === null) body.phase = definitions[index].phase;
      body.path.configure(body);
      body.path.positionAt(0, body.mesh.position);
    }
    corona.material.uniforms.phase.value = 0;
    bodies.find((body) => body.id === 'earth').mesh.material.uniforms.cloudDrift.value = 0;
    onChange?.();
  }
  function update({ delta = 0, playing = false, orbitsVisible = true, wireframe = false } = {}) {
    if (disposed) return;
    const step = playing ? delta : 0;
    elapsed += step;
    group.getWorldPosition(sunCenter);
    for (const body of bodies) {
      const { mesh, path } = body;
      if (path) {
        path.line.visible = orbitsVisible;
        if (step) path.positionAt(elapsed / SECONDS_PER_YEAR, mesh.position);
      }
      mesh.rotation.y += step * body.spin;
      mesh.material.wireframe = wireframe;
      if (body.id === 'earth') mesh.material.uniforms.cloudDrift.value = elapsed * 0.003;
      if (body.id === 'saturn') mesh.children[0].material.wireframe = wireframe;
    }
    corona.visible = !wireframe;
    corona.material.uniforms.phase.value = elapsed * 0.19;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    const geometries = new Set();
    group.traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      obj.material?.dispose();
    });
    for (const g of geometries) g.dispose();
    maps.dispose();
    group.removeFromParent();
    group.clear();
  }
  return { group, bodies, update, setDate, dispose };
}
