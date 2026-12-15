import { AU_KM, knownOrbit, zone, zoneMesh, extent, solve, binaryAt } from './science.js';
import * as THREE from 'three';

// The view compresses AU and exaggerates planet radii. Keep presentation values
// separate from the source data, including when a measured parameter is absent.
const TAU = Math.PI * 2;
const positive = (value) => Number.isFinite(value) && value > 0;
const clamp = THREE.MathUtils.clamp;

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  // Adjacent planet names usually differ only in their final letter.
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function starTone(teff) {
  if (!positive(teff)) return new THREE.Color('#fff5dc');
  const stops = [
    [2100, '#ff5231'],
    [3200, '#ff883d'],
    [4300, '#ffbb63'],
    [5700, '#ffe69b'],
    [7000, '#fff8ed'],
    [11000, '#a3ccff'],
    [24000, '#779fff'],
  ];
  const index = stops.findIndex(([temp]) => temp >= teff);
  if (index < 0) return new THREE.Color(stops.at(-1)[1]);
  if (index === 0) return new THREE.Color(stops[0][1]);
  const [low, from] = stops[index - 1];
  const [high, to] = stops[index];
  return new THREE.Color(from).lerp(new THREE.Color(to), (teff - low) / (high - low));
}

// Illustrative palettes only. In particular, a blue surface is not evidence of water.
const palettes = {
  ember: ['#341822', '#a14b30', '#ffb35e'],
  ochre: ['#472931', '#c88355', '#f6dfb3'],
  slate: ['#172638', '#788ca7', '#eeead9'],
  frost: ['#263259', '#6c96c0', '#e5fcff'],
  jade: ['#082c3f', '#46a8a6', '#dcf7e5'],
  dune: ['#542937', '#bd8778', '#ffe4bc'],
  pearl: ['#352442', '#967fa8', '#fff0e3'],
};

// Visual bins only. Neither equilibrium temperature nor size establishes
// composition. Never treat a bound or a projected mass as an exact value.
export function planetAppearance(planet) {
  const usable = key => positive(planet[key]) && !planet.limits?.[key];
  const sizeField = usable('radius') ? 'radius'
    : usable('mass') && planet.massType !== 'Msini' ? 'mass' : null;
  const temperature = usable('temp') ? planet.temp : null;
  const basis = [sizeField, temperature && 'temp'].filter(Boolean);
  const inferred = basis.some(key => planet.calculated?.includes(key)) ||
    (sizeField === 'mass' && planet.massType === 'M-R relationship');
  const bins = sizeField === 'radius' ? [1.8, 5] : [7, 50];
  const scale = !sizeField ? 'unknown'
    : planet[sizeField] >= bins[1] ? 'large'
      : planet[sizeField] >= bins[0] ? 'medium' : 'small';
  const size = { large: '大型行星', medium: '中型行星', small: '小型行星', unknown: '行星' };
  const thermal = !temperature ? '' : temperature >= 1000 ? '高温'
    : temperature >= 430 ? '暖色' : temperature < 180 ? '低温' : '';
  const seed = hash(planet.name + '-tone');
  const palette = !basis.length ? 'slate'
    : thermal === '高温' ? 'ember'
      : thermal === '暖色' ? (seed > .45 ? 'ochre' : 'dune')
        : thermal === '低温' ? (seed > .5 ? 'frost' : 'jade')
          : scale === 'large' ? (seed > .5 ? 'pearl' : 'ochre')
            : scale === 'medium' ? (seed > .5 ? 'jade' : 'frost')
              : seed > .5 ? 'slate' : 'dune';
  const label = !basis.length ? '参数不足 · 通用示意'
    : thermal + size[scale] + (inferred ? ' · 估算示意' : ' · 示意');
  return { scale, basis, inferred, palette, label };
}

const vertex = `
  varying vec3 vSurface;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying vec3 vLight;
  uniform vec3 hostCenter;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.);
    vSurface = position;
    vNormal = normalMatrix * normal;
    vEye = -view.xyz;
    vLight = (viewMatrix * vec4(hostCenter, 1.) - modelViewMatrix * vec4(0., 0., 0., 1.)).xyz;
    gl_Position = projectionMatrix * view;
  }
`;

// The noise field lives on a sphere in object space, so there is no longitude
// seam or pinching at either pole, even in a magnified rotating view.
const fragment = `
  varying vec3 vSurface;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying vec3 vLight;
  uniform vec3 lowTone;
  uniform vec3 midTone;
  uniform vec3 highTone;
  uniform vec3 illumination;
  uniform float seed;
  uniform float clockPhase;

  float hash3(vec3 p) {
    p = fract(p * vec3(.1031, .1030, .0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float field3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    vec3 s = vec3(1.,0.,0.);
    return mix(
      mix(mix(hash3(i),hash3(i+s.xyy),f.x),mix(hash3(i+s.yxy),hash3(i+s.xxy),f.x),f.y),
      mix(mix(hash3(i+s.yyx),hash3(i+s.xyx),f.x),mix(hash3(i+s.yxx),hash3(i+s.xxx),f.x),f.y),
      f.z);
  }
  float terrain(vec3 p) {
    float value = 0.;
    float weight = .52;
    for (int i=0; i<5; i++) {
      value += field3(p) * weight;
      p = p.yzx * 2.09 + vec3(8.3, -7.2, 6.8);
      weight *= .5;
    }
    return value;
  }
  void main() {
    vec3 sphere = normalize(vSurface);
    vec3 p = sphere + vec3(seed * 12.7, seed * 3.2, seed * -5.6);
    vec3 n = normalize(vNormal);
    float facing = clamp(dot(n,normalize(vEye)), 0., 1.);
    vec3 rgb;
    #ifdef HOST_STAR
      float convection = terrain(4.1*p + clockPhase*.05);
      float cell = terrain(27.*p + 4.*convection);
      float grain = field3(185.*p + 1.1*cell);
      float hot = smoothstep(.31,.81,cell*.60 + grain*.18 + convection*.22);
      rgb = midTone * (.63 + .78 * hot) + vec3(.59, .47, .37) * hot * hot;
      float spot = smoothstep(.69,.8,convection+.14*(cell-.5));
      rgb *= (.54 + .46 * sqrt(facing))*(1.-spot*.63);
      rgb += .37*midTone*pow(grain,3.)*smoothstep(.52,.75,convection);
      rgb += midTone * .67 * pow(1. - facing, 6.);
    #else
      float clouds = terrain(p * 5.8);
      float lightCos = dot(n,normalize(vLight));
      float daylight = sqrt(max(lightCos,0.));
      vec3 base;
      #if defined(GIANT) || defined(MIDSIZE)
        float spin = .015*clockPhase + .22*sin(sphere.y*11.+seed*19.);
        mat2 jet = mat2(cos(spin),-sin(spin),sin(spin),cos(spin));
        vec3 flowPoint = p;
        flowPoint.xz = jet*sphere.xz;
        float flow = terrain(flowPoint * vec3(3.,18.,3.) + 2.6 * clouds);
        float latitude = sphere.y + .067*(flow-.5) + .04*(clouds-.5);
        float belts = .48 + .23*sin(latitude*28. + seed*17.) + .14*sin(latitude*81.)
                    + .07*sin(latitude*167.) + .35*(flow-.5);
        #ifdef MIDSIZE
          belts = mix(.23+.62*clouds,belts,.28);
          belts += .21*flow-.095;
        #else
          vec3 center = normalize(vec3(cos(seed*59.),(seed-.5)*.8,sin(seed*59.)));
          vec3 storm = flowPoint;
          storm.y = sphere.y;
          float eye = length((storm - center)*vec3(1.,2.3,1.)) + .045*(flow-.5);
          belts += exp(-40.*eye*eye)*(.22*cos(eye*75.-clockPhase*.47)+.18);
        #endif
        base = mix(lowTone, midTone, smoothstep(.05,.49,belts));
        base = mix(base, highTone, smoothstep(.43,.89,belts));
        base *= .65 + flow*.64;
      #elif defined(GENERIC)
        base = mix(lowTone,midTone,.38+.56*clouds);
        base = mix(base,highTone,.29*smoothstep(.53,.73,clouds));
      #else
        float rocks = terrain(p*17. + clouds*3.);
        float relief = .74*clouds + .26*rocks + .035*field3(p*180.);
        float slope = clamp(.54 + 5.*(dFdx(relief) - dFdy(relief)), .1, 1.);
        base = mix(lowTone,midTone,smoothstep(.32,.53,relief));
        base = mix(base,highTone,smoothstep(.54,.75,relief));
        base *= .72 + slope*.45;
        float haze = smoothstep(.54,.8,terrain(p*vec3(7.,20.,7.) + clouds + clockPhase*.019));
        base = mix(base,highTone,.42*haze);
      #endif
      rgb = base * (vec3(.095,.12,.15) + illumination * daylight * 1.55);
      rgb += (highTone+.14)*pow(1.-facing,3.6) * (.12 + daylight * .56);
      // Grazing illumination is strongest along the sunlit limb.
      float limb = pow(1.-facing,5.) * smoothstep(-.26,.37,lightCos);
      rgb += mix(vec3(.16,.38,.66),highTone,.5)*limb*.46;
      #if defined(GIANT) || defined(MIDSIZE)
        rgb += highTone * pow(1.-abs(lightCos),6.) * (.022+.12*clouds);
      #endif
      #ifdef HOT
        float veins = pow(max(0.,1.-abs(clouds-.46)*37.),2.);
        rgb += vec3(.82,.109,.011)*veins*(.68+.25*sin(clockPhase*1.3+11.*sphere.y));
      #endif
    #endif
    gl_FragColor = vec4(rgb,1.);
    #include <colorspace_fragment>
  }
`;

function makeGlow(color, clockPhase) {
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.ShaderMaterial({
      uniforms: { colorTone: { value: color }, clockPhase },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      varying vec2 vCoord;
      void main() {
        vCoord = uv * 2. - 1.;
        vec4 view = modelViewMatrix * vec4(0.,0.,0.,1.);
        view.xy += vCoord * length(modelMatrix[0].xyz) * 3.5;
        gl_Position = projectionMatrix * view;
      }
    `,
      fragmentShader: `
      varying vec2 vCoord;
      uniform vec3 colorTone;
      uniform float clockPhase;
      void main() {
        float r = length(vCoord);
        float d = max(0.,3.5*r-1.);
        float a = atan(vCoord.y,vCoord.x);
        float warp = sin(9.*a+clockPhase*.23);
        float rays = .81 + .14*sin(a*19.+warp) + .09*sin(a*47.+d*warp*2.);
        float lightness = (exp(-8.*d) + .48 * exp(-1.5*d)) * rays * (1.-smoothstep(.65,1.,r));
        gl_FragColor = vec4(colorTone,lightness);
        #include <colorspace_fragment>
      }
    `,
    }),
  );
  glow.raycast = () => {};
  return glow;
}

function displayAxes(planets) {
  if (planets.length === 1) {
    const au = planets[0].au;
    return [positive(au) ? 3.85 + 0.65 * Math.tanh(Math.log(au) / 3) : 3.85];
  }
  // Missing semimajor axes are given a display slot between known neighbours.
  // Monotonise inconsistent catalog entries before applying the spacing floor.
  let last = -Infinity;
  const logs = planets.map((p) => (positive(p.au) ? (last = Math.max(last, Math.log(p.au))) : null));
  const first = logs.findIndex((value) => value !== null);
  const span = last - logs[first];
  const end = planets.length - 1;
  const slack = Math.min(1.85, Math.max(0, 4.42 - 0.54 * end));
  const slots = logs.map((value, i) => {
    if (!(span > 0)) return i / end;
    if (value !== null) return (value - logs[first]) / span;
    const lo = logs.findLastIndex((v, j) => j < i && v !== null);
    const hi = logs.findIndex((v, j) => j > i && v !== null);
    if (lo < 0 || hi < 0) return lo < 0 ? 0 : 1;
    return (THREE.MathUtils.lerp(logs[lo], logs[hi], (i - lo) / (hi - lo)) - logs[first]) / span;
  });
  return slots.map((value, i) => 1.65 + (4.42 - slack) * (i / end) + slack * value);
}

function createOrbit(index, axes, planet, linear) {
  const distance = axes[index];
  const left = index === 0 ? distance - 1.18 : 0.5 * (distance - axes[index - 1] - 0.48);
  const right = index === axes.length - 1 ? 6.39 - distance : 0.5 * (axes[index + 1] - distance - 0.48);
  const maxE = Math.max(0, Math.min(left, right) / distance);
  const e = positive(planet.e) && planet.e < 1 && !planet.limits?.e ? linear ? planet.e : Math.min(planet.e, maxE) : 0;
  const minor = distance * Math.sqrt(1 - e * e);
  // Offset alternating targets on opposing sides even for eight-planet systems.
  const start = (0.09 + 0.38196601125 * index) * TAU;
  const startE = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(start), e + Math.cos(start));
  const initialMean = startE - e * Math.sin(startE);
  const hasPeriod = positive(planet.period) && !planet.limits?.period;
  const tilt = linear?0:((index % 3) - 1) * 0.028;
  const point = (phase, output) =>
    output.set(
      (Math.cos(phase) - e) * distance,
      Math.sin(phase) * minor * Math.sin(tilt),
      -Math.sin(phase) * minor * Math.cos(tilt),
    );
  const line = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 192 }, (_, i) => point((TAU * i) / 192, new THREE.Vector3())),
    ),
    new THREE.LineBasicMaterial({
      transparent: true,
      depthWrite: false,
      color: 0x5bbfea,
      opacity: 0.52,
    }),
  );
  line.raycast = () => {};
  function place(days, output) {
    const mean = initialMean + (hasPeriod ? TAU * (days % planet.period) / planet.period : 0);
    if (linear) return point(solve(mean,e),output);
    let angle = mean;
    for (let k = 0; k < 5; k++)
      angle -= (angle - e * Math.sin(angle) - mean) / (1 - e * Math.cos(angle));
    return point(angle, output);
  }
  return { line, place, distance, eccentricity: e };
}

export function createExoSystem(host,{scale='display',habitable=false}={}) {
  const edges=zone(host);
  const linear=scale!=='display';
  const binary=host.name==='Kepler-16';
  const unit=linear?6/Math.max(extent(host.planets),habitable&&edges?edges[1]:0):0;
  const group = new THREE.Group();
  const geometry = new THREE.SphereGeometry(1, 64, 40);
  const center = new THREE.Vector3();
  const tone = starTone(host.teff);
  const illumination = new THREE.Color(1, 1, 1).lerp(tone, 0.29);
  const clockPhase = { value: 0 };
  const glow = makeGlow(tone, clockPhase);
  const planets = [...host.planets];
  // Choose a single ordering key for all rows to avoid mixing days with AU.
  const key = planets.every((p) => positive(p.au)) ? 'au' : 'period';
  planets.sort(
    (a, b) => (positive(a[key]) ? a[key] : Infinity) - (positive(b[key]) ? b[key] : Infinity),
  );
  const base = Math.min(
    ...planets
      .filter((p) => !p.limits?.period)
      .map((p) => p.period)
      .filter(positive),
  );
  const axes = linear ? planets.map(p=>knownOrbit(p)?p.au*unit:0) : displayAxes(planets);
  const belt=linear && edges && habitable ? zoneMesh(edges,unit):null;
  if(belt) group.add(belt);
  const bodies = [null, ...planets].map((planet, order) => {
    const id = planet ? planet.name : 'host';
    const name = planet ? planet.name : host.name;
    const seed = hash(name);
    const appearance = planet ? planetAppearance(planet) : null;
    const colors = planet
      ? palettes[appearance.palette].map((value) => new THREE.Color(value))
      : [tone, tone, tone];
    const radiusKm=planet?(!planet.limits?.radius && planet.radius>0 ? planet.radius*6371 : 0)
      : !host.limits?.radius && host.radius>0 ? host.radius*695700 : 0;
    const missing=!!(linear && planet && !knownOrbit(planet));
    const radius = scale==='physical' ? radiusKm*unit/AU_KM : linear ?
      planet?Math.min(.08,axes[order-1]*(1-planet.e)*.18 || .03):.14 : !planet
      ? 0.52
      : appearance.basis.includes('radius')
        ? clamp(0.122 + 0.046 * Math.log2(1 + planet.radius), 0.13, planets.length > 7 ? 0.228 : 0.26)
        : 0.174;
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      defines: {
        HOST_STAR: !planet, GIANT: appearance?.scale === 'large',
        MIDSIZE: appearance?.scale === 'medium', GENERIC: appearance?.scale === 'unknown',
        HOT: appearance?.palette === 'ember' && appearance.scale === 'small',
      },
      uniforms: {
        lowTone: { value: colors[0] },
        midTone: { value: colors[1] },
        highTone: { value: colors[2] },
        hostCenter: { value: center },
        seed: { value: seed },
        illumination: { value: illumination },
        clockPhase,
      },
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.userData.bodyId = id;
    mesh.scale.setScalar(radius);
    mesh.rotation.order = 'ZXY';
    mesh.rotation.z = 0.4 * (seed - 0.5);
    mesh.rotation.y = TAU * seed;
    group.add(mesh);
    const orbit = planet && !missing ? createOrbit(order - 1, axes, planet, linear) : null;
    if (orbit) {
      group.add(orbit.line);
      orbit.place(0, mesh.position);
    } else {
      if(!planet) mesh.add(glow);
    }
    return { id, name, radius, missing, mesh, planet, orbit, appearance, color: '#' + colors[1].getHexString() };
  });
  const companion=binary ? new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:0xff9363})):null;
  if(companion) {
    companion.scale.setScalar(scale==='physical' ? .22623*695700*unit/AU_KM : linear?.085:.19);
    group.add(companion);
  }
  const defaultRate = Number.isFinite(base) ? base / 38 : 0;
  let elapsed = 0,
    disposed = false;
  function animate(time) {
    if (!disposed && Number.isFinite(time)) clockPhase.value = time;
  }
  function update({ delta = 0, playing = false, wireframe = false, orbitsVisible = true, rate = defaultRate } = {}) {
    if (disposed) return;
    group.getWorldPosition(center);
    const step = playing && positive(delta) && Number.isFinite(rate) && defaultRate ? delta * rate : 0;
    elapsed += step;
    // The archive does not constrain surface rotation. Keep illustrative spin
    // legible even on a short-period planet at the highest orbital speed.
    const spin = step ? delta * Math.max(-3, Math.min(3, rate / defaultRate)) : 0;
    for (const { mesh, orbit } of bodies) {
      mesh.material.wireframe = wireframe;
      mesh.rotation.y += spin * (orbit ? 0.08 : 0.032);
      if (orbit) {
        orbit.line.visible = orbitsVisible;
        if (step) orbit.place(elapsed, mesh.position);
      }
    }
    if(companion) {
      const [a,b]=binaryAt(elapsed);
      companion.visible=bodies[0].mesh.visible && bodies.some(b=>b.planet && b.mesh.visible);
      bodies[0].mesh.position.copy(a).multiplyScalar(companion.visible?unit||4.3:0);
      companion.position.copy(b).multiplyScalar(unit||4.3);
    }
    if(belt) belt.visible=orbitsVisible;
    glow.visible = !wireframe;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    geometry.dispose();
    group.traverse((node) => {
      if (node.geometry && node.geometry !== geometry) node.geometry.dispose();
      node.material?.dispose();
    });
    group.removeFromParent();
    group.clear();
  }
  return { group, bodies, update, animate, dispose, habitable,scale,unit, getDays: () => elapsed };
}
