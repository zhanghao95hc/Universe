import * as T from 'three';
import { STAR_COUNT } from './stellar-data.js';
import { turbulence } from './galaxy-detail.js';
import { fitSkyEdges, skyEdges } from './sky-regions.js';
import { createSkyArt } from './sky-art.js';

// An illustrative, camera-independent dust band along the Galactic equator.
// Its pole is the J2000 Galactic-north row used by toGalaxyPosition,
// expressed here in the sky scene's X,Z,-Y order.
function milkyBand() {
  const material = new T.ShaderMaterial({
    uniforms: { noiseMap: { value: turbulence() } },
    side: T.BackSide,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform highp sampler3D noiseMap;
      varying vec3 ray;
      void main(){
        vec3 p=normalize(ray);
        float y=dot(p,vec3(-.867666,.455984,.198076));
        float a=texture(noiseMap,p*.39).r-.5;
        float b=texture(noiseMap,p*1.28+.04*a).r-.5;
        float c=texture(noiseMap,p*4.35+.04*b).r-.5;
        float d=texture(noiseMap,p*14.3+.03*c).r-.5;
        float f=a*.53+b*.36+c*.23+d*.17;
        float h=y+.16*a+.07*b+.024*c;
        float arm=exp(-h*h*28.);
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        float glow=arm*max(.0, .53+f*1.85)*(.78+grain*.46);
        vec3 col=mix(vec3(.035,.10,.255),vec3(.219,.068,.27),smoothstep(-.28,.29,b-a));
        gl_FragColor=vec4(vec3(.007,.018,.060)+glow*col,1.);
      }`,
  });
  const band = new T.Mesh(new T.SphereGeometry(4000, 36, 22), material);
  band.renderOrder = -2;
  return band;
}

// Preserve the directions of the same HYG records used in the Milky Way.
// Apparent magnitudes are reconstructed from the packed absolute magnitudes.
function field(buffer) {
  const data = new DataView(buffer);
  const xyz = new Float32Array(STAR_COUNT * 3),
    rgb = new Float32Array(STAR_COUNT * 3),
    sizes = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    const j = i * 14,
      x = data.getFloat32(j, true),
      y = data.getFloat32(j + 4, true),
      z = data.getFloat32(j + 8, true);
    const r = Math.hypot(x, y, z);
    const mag = data.getUint8(j + 13) / 8 - 10 + 5 * Math.log10(r) - 5;
    const bv = data.getUint8(j + 12);
    xyz[i*3] = x;
    xyz[i*3+1] = z;
    xyz[i*3+2] = -y;
    const c = tint(bv === 255 ? 0.3 : (bv - 40) / 100);
    rgb.set(c, i*3);
    sizes[i] = Math.max(0.46, Math.min(4.3, (11 - mag) * 0.39));
  }
  return lights(xyz, rgb, sizes, true);
}
const clamp = T.MathUtils.clamp;
function tint(bv) {
  const blue = clamp((0.62 - bv) * 1.25, 0, 1);
  const red = clamp((bv - 0.6) * 1.15, 0, 1);
  return [1 - 0.62 * blue, 0.95 - 0.27 * blue - 0.43 * red, 1 - 0.82 * red];
}
function lights(xyz, rgb, sizes, background = false) {
  const geo = new T.BufferGeometry();
  const Attribute = background ? T.BufferAttribute : T.Float32BufferAttribute;
  geo.setAttribute('position', new Attribute(xyz, 3));
  geo.setAttribute('color', new Attribute(rgb, 3));
  geo.setAttribute('radius', new Attribute(sizes, 1));
  const material = new T.ShaderMaterial({
    uniforms: { dpr: { value: 1 }, power: { value: 1 } },
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: T.AdditiveBlending,
    defines: background ? { FIELD: 1 } : {},
    vertexShader: `
      attribute float radius;
      uniform float dpr;
      varying vec3 shade;
      varying float light;
      void main() {
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        shade=color; light=radius;
        #ifdef FIELD
          // The catalogue is Sun-centred and magnitude-limited. Attenuate
          // stars seen from farther away to avoid a false bright solar core.
          float ratio=clamp(length(position)/max(.001,distance(position,cameraPosition)),.0,1.);
          light *= ratio*ratio;
          gl_PointSize=max(1.,radius*mix(.9,2.45,ratio)*dpr);
        #else
          gl_PointSize=radius*dpr;
        #endif
      }`,
    fragmentShader: `
      varying vec3 shade;
      varying float light;
      uniform float power;
      void main() {
        vec2 p=abs(gl_PointCoord*2.-1.);
        float r=length(p);
        #ifdef FIELD
          float brightness=(exp(-r*r*6.)+.08*exp(-r*r*2.))*min(1.,light*.42);
          vec3 col=mix(shade,vec3(.78,.85,1.),.5)*brightness;
        #else
          float flare=pow(max(0.,1.-r),4.)*exp(-min(p.x,p.y)*113.);
          float glow=.52*exp(-r*5.)+1.36*exp(-r*15.);
          vec3 col=shade*(glow+1.65*flare+exp(-r*r*230.))+vec3(1.5)*exp(-r*r*570.);
        #endif
        gl_FragColor=vec4(col,power*(1.-smoothstep(.84,1.,r)));
      }`,
  });
  const points = new T.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = background ? 0 : 4;
  return points;
}
function lines(xyz, color, opacity, dashed = false) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  const props = { color, opacity, transparent: true, depthWrite: false, depthTest: false };
  const mat = dashed
    ? new T.LineDashedMaterial({ ...props, dashSize: 1, gapSize: 1 })
    : new T.LineBasicMaterial(props);
  const mesh = new T.LineSegments(geo, mat);
  if (dashed) mesh.computeLineDistances();
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}
function clear(group) {
  for (const part of group.children) {
    part.geometry.dispose();
    part.material.dispose();
  }
  group.clear();
}

export function createSkyScene({ patterns, stars }, texture) {
  const scene = new T.Scene();
  const art = createSkyArt();
  scene.add(art.mesh);
  const edges = skyEdges();
  const outline = lines([], 0x52b9d7, 0.46);
  const hosts = new T.Points(
    new T.BufferGeometry(),
    new T.ShaderMaterial({
      uniforms: { dpr: { value: 1 }, opacity: { value: 1 } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        uniform float dpr;
        attribute float flags;
        varying float state;
        void main() {
          state=flags;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_PointSize=dpr*(state>=2. ? 10. : 6.);
        }`,
      fragmentShader: `
        uniform float opacity;
        varying float state;
        void main() {
          float r=length(gl_PointCoord*2.-1.);
          bool here=state>=2.;
          bool directionOnly=mod(state,2.)>.5;
          vec3 col=directionOnly ? vec3(1.,.58,.86) : vec3(.98,.73,.32);
          float ring=smoothstep(.24,.47,r)*(1.-smoothstep(.51,.78,r));
          float core=directionOnly ? 0. : 1.-smoothstep(.05,.46,r);
          float glow=.3*(1.-smoothstep(.0,1.,r));
          gl_FragColor=vec4(col,(here ? .95 : .46)*opacity*min(1.,ring+core+glow));
        }`,
    }),
  );
  hosts.frustumCulled = false;
  hosts.renderOrder = 3;
  hosts.visible = false;
  scene.add(outline, hosts);
  let directions = [];
  function setDirections(items) {
    directions = items;
    hosts.geometry.dispose();
    hosts.geometry = new T.BufferGeometry();
    const xyz = items.flatMap((i) => i.direction.toArray());
    hosts.geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    hosts.geometry.setAttribute(
      'flags',
      new T.Float32BufferAttribute(new Float32Array(items.length), 1),
    );
    if (current) flagRegion(current);
  }
  function flagRegion(pattern) {
    if (!directions.length) return;
    const flags = hosts.geometry.getAttribute('flags');
    for (const [i, { system, region }] of directions.entries())
      flags.array[i] = (region === pattern.id ? 2 : 0) + (system.dist == null ? 1 : 0);
    flags.needsUpdate = true;
  }
  const active = new T.Group(),
    neighbours = new T.Group(),
    backdrop = new T.Group();
  const band = milkyBand();
  scene.add(backdrop, neighbours, active, band);
  let solarRays = null,
    current,
    inDepth = false;
  const sun = { hip: 0, name: '太阳', position: new T.Vector3(), bv: 0.72, mag: 0, dist: 0 };
  function layer(figures, group, depth, bright) {
    const xyz = [],
      rgb = [],
      sizes = [],
      edges = [];
    const members = new Set(figures.flatMap((f) => f.members));
    for (const star of members) {
      if (depth && star.dist == null) continue;
      xyz.push(...star.position.toArray());
      rgb.push(...tint(star.bv));
      sizes.push((bright ? (depth ? 0.92 : 1.27) : 0.45) * clamp(90 - star.mag * 15, 23, 96));
    }
    for (const pattern of figures) {
      for (const [a, b] of pattern.lines) {
        const start = stars.get(a),
          end = stars.get(b);
        if (depth && (start.dist == null || end.dist == null)) continue;
        edges.push(...start.position.toArray(), ...end.position.toArray());
      }
    }
    if (depth) {
      xyz.push(0, 0, 0);
      rgb.push(1, 0.64, 0.18);
      sizes.push(78);
      const rays = [];
      for (const s of members) if (s.dist != null) rays.push(0, 0, 0, ...s.position.toArray());
      solarRays = lines(rays, 0x74bfff, 0.17, true);
      group.add(solarRays);
    }
    const dots = lights(xyz, rgb, sizes);
    dots.material.uniforms.power.value = bright ? 1 : 0.66;
    group.add(lines(edges, bright ? 0x47f1ff : 0x619bde, bright ? 0.86 : 0.2), dots);
    return [...members].filter((s) => !depth || s.dist != null).concat(depth ? [sun] : []);
  }
  function select(pattern, depth) {
    clear(active);
    solarRays = null;
    if (current !== pattern) {
      outline.geometry.dispose();
      outline.geometry = new T.BufferGeometry();
      outline.geometry.setAttribute(
        'position',
        new T.Float32BufferAttribute(edges.get(pattern.id), 3),
      );
      flagRegion(pattern);
      clear(neighbours);
      layer(
        patterns.filter((p) => p !== pattern),
        neighbours,
        false,
        false,
      );
    }
    current = pattern;
    inDepth = depth;
    return layer([pattern], active, depth, true);
  }
  function load(buffer) {
    clear(backdrop);
    backdrop.add(field(buffer));
  }
  function render(renderer, camera, showLines, overlay = {}) {
    const fade = overlay.opacity ?? 0;
    art.draw(current, camera, overlay.art ? fade : 0);
    outline.visible = !!overlay.bounds && fade > 0;
    outline.material.opacity = 0.46 * fade;
    hosts.visible = !!overlay.systems && !!directions.length && fade > 0;
    hosts.material.uniforms.dpr.value = renderer.getPixelRatio();
    hosts.material.uniforms.opacity.value = fade;
    // Put angular overlays at optical infinity as the camera leaves Earth.
    outline.position.copy(camera.position);
    hosts.position.copy(camera.position);
    const depthAmount = overlay.depth ?? Number(inDepth);
    const neighbourPower = 1 - T.MathUtils.smoothstep(depthAmount, 0, 0.32);
    neighbours.visible = neighbourPower > 0;
    neighbours.position.copy(camera.position);
    for (const part of neighbours.children) {
      if (part.isPoints) part.material.uniforms.power.value = 0.66 * neighbourPower;
      else part.material.opacity = 0.2 * neighbourPower;
    }
    scene.background = texture.image ? texture : new T.Color(0x04091a);
    scene.backgroundIntensity = 0.045;
    band.position.copy(camera.position);
    if (backdrop.children.length)
      backdrop.children[0].material.uniforms.power.value = 0.77 - 0.38 * depthAmount;
    for (const group of [backdrop, neighbours, active]) {
      for (const part of group.children) {
        if (part.isPoints) part.material.uniforms.dpr.value = renderer.getPixelRatio();
        else part.visible = showLines;
      }
    }
    if (solarRays) {
      solarRays.material.opacity = 0.17 * depthAmount;
      const size = camera.position.length() * 0.006;
      solarRays.material.dashSize = solarRays.material.gapSize = Math.max(0.001, size);
    }
    renderer.render(scene, camera);
  }
  return {
    select,
    load,
    setDirections,
    fitBounds(pose, id, aspect) {
      return fitSkyEdges(pose, edges.get(id), aspect);
    },
    render,
    dispose() {
      clear(active);
      clear(neighbours);
      clear(backdrop);
      art.dispose();
      for (const part of [outline, hosts]) {
        part.geometry.dispose();
        part.material.dispose();
      }
      band.geometry.dispose();
      band.material.uniforms.noiseMap.value.dispose();
      band.material.dispose();
    },
  };
}
