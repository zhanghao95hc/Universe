import * as T from 'three';
import { turbulence } from './galaxy-detail.js';

// Illustrative volumes and stellar populations, never presented as measured
// member positions. Each catalogue identifier has a repeatable orientation,
// gas field and population, even after leaving and returning to the object.
const tau = Math.PI * 2;
function generator(n) {
  let seed = (n + 1) * 98317;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const palette = {
  1: [0x3986fb, 0xff7839], 8: [0xff3659, 0x52dcff], 16: [0xffaf48, 0x3cb6dc],
  17: [0xde505a, 0x66e9f0], 20: [0xff3f5e, 0x508fff], 27: [0x34d4ab, 0xff5d48],
  42: [0xe53d8c, 0x59daff], 43: [0xff5d3e, 0x5370e9], 45: [0x2f6eff, 0x94ebff],
  57: [0x41eaca, 0xff7a38], 76: [0x6092e6, 0xf6884e], 78: [0x3844bf, 0x83cdff],
  97: [0x50d9dd, 0x3961fc],
};

// Integrate a noisy emissive volume in object space. The back surface of
// the sphere also works when the viewer zooms inside the gas.
const volumeShader = `
  varying vec3 local;
  varying vec3 origin;
  uniform highp sampler3D noise3;
  uniform vec3 cool, warm;
  uniform float seed;
  uniform int shape;
  uniform float power;
  void main() {
    vec3 ray = normalize(local - origin);
    float d = dot(-origin, ray);
    float h2 = 1. - dot(origin + d * ray, origin + d * ray);
    if (h2 <= 0.) discard;
    float h = sqrt(h2);
    float start = max(0., d-h);
    float stepLen = (d+h-start)/16.;
    float offset = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    vec3 light = vec3(0.);
    float transmission = 1.;
    for (int i = 0; i < 16; i++) {
      vec3 p = origin + ray * (start + (float(i)+offset) * stepLen);
      vec3 uv = p * .18 + seed;
      float a = texture(noise3,uv).r - .5;
      float b = texture(noise3,uv*2.3+a*.05).r - .5;
      float c = texture(noise3,uv*6.4+b*.06).r - .5;
      float f = .55*a+.32*b+.22*c;
      float ridge = exp(-30.*abs(f-.055));
      float edge = 1. - smoothstep(.62, .99, length(p));
      vec3 q = p * vec3(1.,1.21,1.31);
      float r = length(q) + f*.27;
      float band, hue;
      if (shape == 1) {
        // Filamentary remnant surrounding the blue interior.
        float shell = exp(-8.*abs(.69-r));
        band = .42*exp(-4.*r*r)+shell*(.48+3.7*ridge);
        hue = smoothstep(.4,.74,r+f*.3);
      } else if (shape == 2) {
        // Tilted rim with an optically thinner centre.
        float tube = length(vec2(length(q.xy)-.57,q.z*.68)) + .12*f;
        band = 1.7*exp(-62.*tube*tube)+.22*exp(-5.*r*r);
        hue = smoothstep(.50,.76,length(q.xy)+.2*f);
      } else if (shape == 3) {
        float lobes = length(vec3(abs(q.x)-.34,q.yz)) + .17*f;
        band = exp(-8.*abs(lobes-.32))+.4*exp(-4.*r*r);
        hue = smoothstep(.22,.41,lobes);
      } else {
        float lane = abs(q.y - .19*sin(6.*q.x + seed) - q.z*.4 + f*.35);
        float dust = exp(-18.*lane) * smoothstep(-.19,.1,b);
        transmission *= exp(-dust*stepLen*12.);
        band = exp(-3.6*r*r)*(.28+2.7*smoothstep(-.1,.22,f)+ridge);
        hue = smoothstep(-.08,.22,f-.17*q.x+.14*q.y);
      }
      light += mix(cool,warm,hue)*band*edge*transmission*stepLen*(.74+2.1*f+.48*ridge);
    }
    gl_FragColor = vec4(1. - exp(-power*max(light,vec3(0.))),1.);
  }`;

function volume(item, colors) {
  const shape = item.kind === 'SNR' ? 1 : item.kind === 'PN' ? ([27, 76].includes(item.n) ? 3 : 2) : 0;
  const mesh = new T.Mesh(
    new T.SphereGeometry(2.35, 36, 24),
    new T.ShaderMaterial({
      uniforms: {
        noise3: { value: turbulence() },
        cool: { value: colors[0] }, warm: { value: colors[1] },
        seed: { value: item.n * 0.761 },
        power: { value: item.n === 45 ? 0.31 : shape ? 1.62 : 1.22 },
        shape: { value: shape },
      },
      vertexShader: `
        varying vec3 local;
        varying vec3 origin;
        void main() {
          local = position / 2.35;
          origin = (inverse(modelMatrix) * vec4(cameraPosition,1.)).xyz / 2.35;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: volumeShader,
      transparent: true,
      side: T.BackSide,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  mesh.name = '发光气体 · 体积示意';
  return mesh;
}

function particles(item, colors, random) {
  const positions = [], tint = [], metrics = [];
  const add = (x, y, z, color, size, intensity) => {
    positions.push(x, y, z);
    tint.push(color.r, color.g, color.b);
    metrics.push(size, intensity);
  };
  const globular = item.kind === 'GCl', open = item.kind === 'OCl';
  const cloud = item.kind === '*Ass';
  const palette = [0xffc687, 0xfff1d4, 0xd9edff, 0x92bdff, 0x688bff].map(c => new T.Color(c));
  const count = globular ? 16000 : cloud ? 9000 : open ? 2050 : 650;
  const concentration = 1.23 + random() * .45;
  const tilt = random() * tau;
  for (let i = 0; i < count; i++) {
    const a = random() * tau, z = random() * 2 - 1;
    const radius = Math.sqrt(1 - z * z);
    const scale = 2.27 * random() ** (globular ? concentration : .54);
    const x = Math.cos(a) * radius * scale, y = Math.sin(a) * radius * scale;
    const bright = random() ** 9;
    const color = palette[Math.floor(random() * (globular ? 4 : 5))];
    const size = globular || cloud ? 1.6 + bright * 5 : 2.2 + bright * 9;
    add(x, y * (cloud ? .34 : open ? .8 : 1), z * scale * (cloud ? .68 : 1),
      color, size, .22 + bright * .95);
    if (i < (open ? 13 : globular ? 29 : 7)) {
      const star = open ? palette[3] : color;
      add(x, y * (cloud ? .34 : open ? .8 : 1), z * scale * (cloud ? .68 : 1),
        star, 22 + random() * 38, 1.4);
    }
  }
  if (globular) add(0, 0, 0, palette[0], -280, .54);
  if (item.kind === 'SNR' || item.kind === 'PN') add(0, 0, 0, palette[2], 32, 1.35);
  if (colors && item.n !== 45) {
    // Thin curved strands in 3D break up the broad clouds at high zoom.
    const strand = new T.Color();
    for (let j = 0; j < 100; j++) {
      const start = random() * tau;
      const z = random() * 2 - 1;
      const k = random() * tau;
      const radius = .65 + random() * 1.25;
      const width = .12 + random() * .7;
      strand.copy(colors[0]).lerp(colors[1], random());
      for (let i = 0; i < 55; i++) {
        const t = i / 55;
        const a = start + t * width;
        const ripple = Math.sin(t * 12 + k) * .045 + Math.sin(t * 22 + tilt) * .017 + random() * .025;
        let r = radius + ripple;
        let depth = z * .6 + .22 * Math.sin(t * 4 + k);
        if (item.kind === 'SNR') {
          r = (1.54 + ripple + .19 * Math.cos(k)) * Math.sqrt(1-z*z);
          depth = z * 1.26 + ripple;
        } else if (item.kind === 'PN') {
          r = 1.27 + .34 * Math.cos(k) + ripple;
          depth = .39 * Math.sin(k) + ripple;
          if (item.n === 27 || item.n === 76) r *= .66 + .4 * Math.abs(Math.cos(a));
        }
        add(Math.cos(a) * r, Math.sin(a) * r * .82, depth, strand,
          -3 - random() * 7, (.08 + random() * .26) * Math.sin(t * Math.PI));
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('tint', new T.Float32BufferAttribute(tint, 3));
  geometry.setAttribute('metric', new T.Float32BufferAttribute(metrics, 2));
  const material = new T.ShaderMaterial({
    uniforms: { pixels: { value: 720 } },
    vertexShader: `
      uniform float pixels;
      attribute vec3 tint;
      attribute vec2 metric;
      varying vec4 color;
      varying float spike;
      void main() {
        vec4 pos = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * pos;
        float scale = clamp(pixels / (90. * max(.01,-pos.z)),.38,4.);
        gl_PointSize = clamp(abs(metric.x) * scale, 1., 255.);
        color = vec4(tint,metric.y);
        spike = smoothstep(8.,24.,metric.x);
      }`,
    fragmentShader: `
      varying vec4 color;
      varying float spike;
      void main() {
        vec2 p = gl_PointCoord * 2.-1.;
        float r = dot(p,p);
        if(r>1.) discard;
        float light = exp(-9.*r) + .16*exp(-4.*r);
        float flare = exp(-125.*r)+.17*exp(-9.*r)+.38*exp(-55.*min(abs(p.x),abs(p.y)))*(1.-sqrt(r));
        gl_FragColor = vec4(color.rgb, color.a * mix(light,flare,spike));
      }`,
    blending: T.AdditiveBlending,
    transparent: true, depthWrite: false, toneMapped: false,
  });
  const layer = new T.Points(geometry, material);
  const size = new T.Vector2();
  layer.onBeforeRender = renderer => {
    material.uniforms.pixels.value = renderer.getDrawingBufferSize(size).y;
  };
  layer.name = '三维星点与纤维示意';
  return layer;
}

export function createDeepModel(item) {
  const group = new T.Group();
  const random = generator(item.n);
  const colors = palette[item.n]?.map(c => new T.Color(c));
  group.name = item.name;
  group.rotation.set(-.28 + random() * .24, .25 + random() * .25, random() * .88 - .44);
  if (colors) group.add(volume(item, colors));
  group.add(particles(item, colors, random));
  const noop = () => {};
  return {
    group, parts: [], canExplode: false, explode: noop, select: noop, wireframe: noop,
    dispose() {
      group.removeFromParent();
      for (const child of group.children) {
        child.material.uniforms.noise3?.value.dispose();
        child.material.dispose();
        child.geometry.dispose();
      }
      group.clear();
    },
  };
}
