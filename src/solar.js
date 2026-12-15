import {AU_KM,extent,zone,zoneMesh} from './science.js';
import * as THREE from 'three';
import { elementsAt, julianCenturies, DAY_MS, START_UTC, END_UTC, J2000_UTC } from './ephemeris.js';
import { turbulence } from './galaxy-detail.js';
import { makeProminences, makeEarthLayers, makeRings } from './solar-effects.js';
import { createSatellites } from './satellites.js';
export { satellites as moonIndex } from './satellites.js';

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
  const { periodYears } = body;
  let orbit=body.orbit;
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
  function configure(elements, rebuild = true) {
    const { inc, node, peri, phase } = elements;
    orbit = elements.unit ? elements.au*elements.unit : body.orbit;
    e = elements.e;
    initialMean = (phase - peri) * RAD;
    shortAxis = orbit * Math.sqrt(1 - e * e);
    // J2000 ecliptic (x, y, z) maps to Three's right-handed (x, z, -y).
    frame
      .makeRotationY(node * RAD)
      .multiply(new THREE.Matrix4().makeRotationX(inc * RAD))
      .multiply(new THREE.Matrix4().makeRotationY((peri - node) * RAD));
    if (!rebuild) return;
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
  varying vec3 surface;
  varying vec3 pole;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying vec3 vLight;
  uniform vec3 sunCenter;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.);
    vUv = uv;
    surface = position;
    pole = normalMatrix * vec3(0.,1.,0.);
    vNormal = normalMatrix * normal;
    vEye = -view.xyz;
    vLight = (viewMatrix * vec4(sunCenter, 1.) - modelViewMatrix * vec4(0., 0., 0., 1.)).xyz;
    gl_Position = projectionMatrix * view;
  }
`;

// Evaluate lighting in the Sun's direction, independent of the lab's cyan studio lights.
const sphereFragment = `
  varying vec2 vUv;
  varying vec3 surface, pole;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying vec3 vLight;
  uniform sampler2D albedo;
  uniform vec3 tint;
  uniform bool mapped;
  uniform float phase;
  uniform highp sampler3D structure;
  #ifdef SATURN
    uniform sampler2D bands;
  #endif
  #ifdef EARTH
    uniform sampler2D clouds;
    uniform sampler2D night;
    uniform float cloudDrift;
  #endif
  void main() {
    vec3 n = normalize(vNormal);
    vec3 eye = normalize(vEye);
    float facing = clamp(dot(n, eye),0.,1.);
    vec3 p = normalize(surface);
    vec2 st = vUv;
    #ifdef GIANT
      float jet = sin(19.*p.y) + .5*sin(37.*p.y);
      st.x += .008*sin(phase*.24)*jet;
    #endif
    vec3 base = mapped ? texture2D(albedo, st).rgb : tint;
    #ifdef SUN
      vec3 drift = .026 * vec3(sin(phase*.75),cos(phase*.66),sin(phase*.49));
      float wave = texture(structure,p*.31+drift*.46).r;
      float granules = texture(structure,p*1.9+drift+.056*wave).r;
      float fine = texture(structure,p*6.4+drift+.062*granules).r;
      float detail = 1.-smoothstep(.004,.023,length(fwidth(p)));
      float flux = .49*base.r + .24*base.g + .28*wave
        + detail*(.32*(granules-.5)+.23*(fine-.5));
      float plasma = smoothstep(.24,.93,flux);
      vec3 color = mix(vec3(.64,.048,.002),vec3(1.5,.58,.035),plasma);
      color += vec3(.16,.42,.32)*pow(plasma,4.);
      // Penumbra and dark umbra. Follow the existing texture drift.
      float activity = texture(structure,p*.24+drift*.36).r + .13*(granules-.5);
      float spots = .37*smoothstep(.79,.86,activity)+.46*smoothstep(.86,.90,activity);
      color *= (.58+.42*sqrt(facing))*(1.-spots*detail);
      color += detail*vec3(.41,.20,.045)*pow(fine,4.)*smoothstep(.5,.75,activity);
      color += vec3(.69,.23,.035)*pow(1.-facing,8.);
    #else
      vec3 light = normalize(vLight);
      float cosine = dot(n, light);
      float daylight = smoothstep(-.17, .32, cosine);
      #ifdef GIANT
        float flow = texture(structure,p*vec3(.8,5.8,.8)+.01*phase).r;
        float jets = texture(structure,p*vec3(1.4,12.,1.4)+.07*flow-.009*phase).r;
        float micro = texture(structure,p*vec3(3.7,22.,3.7)+jets*.081).r;
        float detail = 1.-smoothstep(.003,.03,length(fwidth(p)));
        base *= .94+.12*flow+detail*(.19*(jets-.5)+.10*(micro-.5));
      #endif
      #ifdef ROCKY
        // Directional microrelief estimated from albedo, not a height dataset.
        float value = dot(base, vec3(.27,.63,.10));
        float noise = texture(structure, p * 5.).r;
        float h = value + .037 * noise;
        float slope = dot(vec2(dFdx(h), dFdy(h)), light.xy);
        float detail = 1. - smoothstep(.007,.036,length(fwidth(p)));
        base *= clamp(1. + 1.55*slope*detail,.69,1.31);
      #endif
      float diffuse = sqrt(max(0., cosine));
      #ifdef SATURN
        vec3 axis = normalize(pole);
        float elevation = dot(light, axis);
        float t = -dot(n,axis) / (abs(elevation) < .0001 ? .0001 : elevation);
        float u = (length(n+t*light)-1.15)/1.10;
        float shade = texture2D(bands,vec2(u,.5)).a;
        if (t > 0. && u >= 0. && u <= 1.) diffuse *= 1.-.78*shade;
      #endif
      vec3 color = base * (vec3(.10,.116,.155)+vec3(1.53,1.49,1.42)*diffuse);
      #ifdef EARTH
        float shadow = texture2D(clouds,st+vec2(cloudDrift-.0018,.0013)).r;
        color *= .58+.42*daylight;
        color *= 1.-.41*shadow*daylight;
        // The colour mask is a visual approximation of open water.
        float water = smoothstep(.024,.098,base.b-max(base.r,base.g));
        float sparkle = texture(structure,p*9.+.017*phase).r;
        float mirror = max(0.,dot(reflect(-light,n),eye));
        float glint = .85*pow(mirror,128.)+.14*pow(mirror,18.);
        color += vec3(1.,.94,.77)*water*glint*(.7+.53*sparkle)*daylight;
        // Sunlight through the atmosphere at the terminator, strongest near the limb.
        float edge = exp(-58.*cosine*cosine)*pow(1.-facing,1.6);
        color += edge*vec3(.95,.29,.088);
        vec3 cities = texture2D(night,st).rgb;
        color += cities * vec3(2.15,1.82,1.46) * (1.-smoothstep(-.25,.03,cosine));
        color += vec3(.045,.25,.94)*pow(1.-facing,3.3)*(.18+daylight);
        color += vec3(.39,.099,.018)*exp(-21.*abs(cosine))*pow(1.-facing,1.9);
      #else
        color += (tint + .13) * pow(1. - facing, 4.) * (.085 + .28 * daylight);
      #endif
    #endif
    gl_FragColor = vec4(color, 1.);
    #include <colorspace_fragment>
  }
`;

function makeCorona(phase) {
  // Camera-facing corona stays centred on the 3D star at any viewing angle.
  const material = new THREE.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    uniforms: { phase },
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
        float t = phase * .29;
        float wind = angle + .042*sin(angle*6.+t+d*2.);
        float rays = .81 + .18*sin(17.*wind + sin(t + 5.*angle))
                         + .12*sin(43.*wind + 2.*sin(t + 9.*angle));
        float fine = pow(.5+.5*sin(113.*wind + 2.*sin(29.*angle-t)),4.);
        float alpha = (.59*exp(-12.*d) + .28*exp(-1.82*d)) * rays;
        alpha += .28*fine*exp(-3.*d)*(1.-smoothstep(.014,.06,fwidth(angle)));
        alpha *= 1. - smoothstep(.72, 1., r);
        gl_FragColor = vec4(mix(vec3(1.,.22,.04), vec3(1.,.53,.12), exp(-5.*d)), alpha);
      }
    `,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), material);
  glow.raycast = () => {};
  return glow;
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
    if (details) texture.wrapS = THREE.RepeatWrapping;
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

export const solarIndex = definitions.map(({ id, name, kind, au, e, periodYears, radiusKm }) => ({
  id, name, kind, au, e, periodYears, radiusKm,
}));
export function createSolarSystem({ onChange, scale='display', habitable=false } = {}) {
  const unit=scale==='display'?0:6/extent(definitions);
  const edges=zone(null);
  const group = new THREE.Group();
  group.name = 'solar-system';
  const belt=unit && habitable ? zoneMesh(edges,unit) : null;
  if(belt) group.add(belt);
  const geometry = new THREE.SphereGeometry(1, 112, 72);
  const sunCenter = new THREE.Vector3();
  let disposed = false;
  const maps = createMaps(onChange);

  const phase = { value: 0 };
  const structure = { value: turbulence() };
  const cloudDrift = { value: 0 };
  const corona = makeCorona(phase);
  const prominences = makeProminences(phase);
  const overlays = [corona, prominences];
  const bodies = definitions.map((source) => {
    const def = unit ? {...source,unit,orbit:unit*source.au,
      radius:scale==='physical'?source.radiusKm*unit/AU_KM:Math.min(source.radius*.18,source.au?source.au*unit*.14:.028)} : source;
    const mapped = { value: false };
    const details = [];
    const uniforms = {
      phase, structure,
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
      uniforms.cloudDrift = cloudDrift;
    }
    if (def.id === 'saturn') uniforms.bands = { value: maps.load('2k_saturn_ring_alpha.png') };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: sphereVertex,
      fragmentShader: sphereFragment,
      defines: {
        SUN: def.id === 'sun', EARTH: def.id === 'earth', SATURN: def.id === 'saturn',
        ROCKY: ['mercury', 'venus', 'mars'].includes(def.id),
        GIANT: ['jupiter', 'saturn', 'uranus', 'neptune'].includes(def.id),
      },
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
      mesh.add(corona, prominences);
    }
    if (def.id === 'earth') {
      const layers = makeEarthLayers(geometry, sphereVertex, uniforms);
      overlays.push(...layers);
      mesh.add(...layers);
    }
    if (def.id === 'saturn') mesh.add(makeRings(uniforms.bands, uniforms.sunCenter));
    return { ...def, mesh, path };
  });

  const companions = createSatellites(group, bodies, structure);
  let days = 0, epoch = null, frozen = null, atBoundary = false;
  let lastGeometry = 0;
  const getDate = () => epoch === null ? null : new Date(epoch);
  const moonTime = () => epoch === null ? days : (epoch - J2000_UTC) / DAY_MS;
  function movePlanets(rebuild = false) {
    const centuries = epoch === null ? null : julianCenturies(getDate());
    // The osculating path changes slowly. Regenerate line vertices at most
    // every quarter year, while solving the position at every drawn epoch.
    const redraw = rebuild || (epoch !== null && Math.abs(epoch - lastGeometry) >= 90 * DAY_MS);
    if (redraw) lastGeometry = epoch;
    for (const [index, body] of bodies.entries()) {
      if (!body.path || body === frozen) continue;
      if (centuries !== null || rebuild) {
        Object.assign(body, elementsAt(body.id, centuries ?? 0));
        if (centuries === null) body.phase = definitions[index].phase;
        body.path.configure(body, redraw);
      }
      body.path.positionAt(centuries === null ? days / 365.25 : 0, body.mesh.position);
    }
  }
  function setDate(date) {
    if (disposed) return;
    if (date !== null) julianCenturies(date);
    epoch = date === null ? null : date.getTime();
    days = 0;
    atBoundary = false;
    for (const body of bodies) body.mesh.rotation.y = body.id === 'earth' ? -1.6 : 0.28;
    movePlanets(true);
    companions.update(moonTime(), true, false);
    onChange?.();
  }
  function focusMoons(focus) {
    if (disposed) return;
    const next = focus?.parentId ? bodies.find((b) => b.id === focus.parentId) : focus;
    if (frozen && frozen !== next) {
      frozen = null;
      movePlanets(true);
    }
    frozen = next || null;
    companions.setFocus(focus);
    companions.update(moonTime(), true, false);
  }
  companions.update(0, false, false);
  // Atmospheric effects have a visual clock independent of the orbital epoch.
  function animate(time) {
    if (disposed || !Number.isFinite(time)) return;
    phase.value = time;
    cloudDrift.value = (time * .0012) % 1;
  }
  function update({ delta = 0, playing = false, orbitsVisible = true, wireframe = false, rate = 365.25 / SECONDS_PER_YEAR } = {}) {
    if (disposed) return;
    if (belt) belt.visible=orbitsVisible && !frozen;
    const step = playing && Number.isFinite(rate) && Number.isFinite(delta) && delta > 0 ? delta * rate : 0;
    if (step) {
      if (epoch !== null) {
        const requested = epoch + step * DAY_MS;
        epoch = THREE.MathUtils.clamp(requested, START_UTC, END_UTC);
        atBoundary = epoch <= START_UTC || epoch >= END_UTC;
      } else days += step;
      if (!frozen) movePlanets();
    }
    group.getWorldPosition(sunCenter);
    // Axial rotation is a visual cue, independent of the Keplerian period.
    const spin = step ? delta * THREE.MathUtils.clamp(rate * SECONDS_PER_YEAR / 365.25, -3, 3) : 0;
    for (const body of bodies) {
      const { mesh, path } = body;
      if (path) path.line.visible = !frozen && orbitsVisible;
      mesh.rotation.y += spin * body.spin;
      mesh.material.wireframe = wireframe;
      if (body.id === 'saturn') mesh.children[0].material.wireframe = wireframe;
    }
    if (frozen || step) companions.update(moonTime(), orbitsVisible, wireframe);
    for (const effect of overlays) effect.visible = !wireframe;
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
    structure.value.dispose();
    maps.dispose();
    group.removeFromParent();
    group.clear();
  }
  return {
    group, bodies, update, animate, setDate, getDate, dispose, habitable,scale,unit,
    getDays: () => days,
    get atBoundary() { return atBoundary; },
    get showingMoons() { return !!frozen; },
    moons: companions.moons,
    satellites: companions.satellites,
    focusMoons,
  };
}
