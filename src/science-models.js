import * as T from 'three';
import { buildTelescope, buildRover } from './science-model-vehicles.js';

// The thin outer layers are deliberately enlarged for picking. See
// public/catalog/science-models.txt for the references and scale convention.
const earth = [
  ['地壳', 1.73, 0x784938, 0x39221c],
  ['地幔', 1.605, 0xc33e15, 0x872505],
  ['外核', .96, 0xff8a15, 0xff5804],
  ['内核', .36, 0xffe6a7, 0xffc346],
];
const sun = [
  ['光球层', 1.73, 0xee5913, 0xc52c04],
  ['对流层', 1.58, 0xde3b12, 0x8e1301],
  ['辐射层', 1.13, 0xff951b, 0xf34601],
  ['太阳核心', .397, 0xfff0c2, 0xffdc74],
];
const opening = 1.32;
const azimuth = 1.33;
const start = Math.PI / 2 + azimuth + opening;
const extent = 2 * (Math.PI - opening);
const shifts = [-1.75, -.26, 1.29, 2.55];

// The same two annular cut faces meet both spherical walls at the opening.
function face(inner, outer, angle) {
  const xyz = [], uv = [], indices = [];
  for (let i = 0; i <= 96; i++) {
    const a = (i * Math.PI) / 96;
    for (const radius of [inner, outer]) {
      const radial = Math.sin(a) * radius;
      xyz.push(-Math.cos(angle) * radial, Math.cos(a) * radius, Math.sin(angle) * radial);
      uv.push(radial, Math.cos(a) * radius);
    }
    const k = i * 2;
    if (i < 96) indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Warm, mottled cross sections are generated in local coordinates. Their
// bands stay attached to each shell when the viewer rotates or separates it.
function marbling(shader) {
  shader.vertexShader = 'varying vec3 layerPoint;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlayerPoint=position;');
  shader.fragmentShader = 'varying vec3 layerPoint;\n' + shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `vec3 p = layerPoint;
     float r = length(p);
     float swirl = sin(19.*p.y+3.*sin(11.*p.x+8.*p.z)) + .5*sin(35.*r+cos(23.*p.x));
     float vein = sin(57.*r+2.9*swirl+sin(23.*p.z));
     float fine = sin(144.*r+4.*vein+8.*swirl);
     outgoingLight *= .79 + .104*swirl + .092*vein + .062*fine;
     outgoingLight += vec3(.22,.078,.008) * smoothstep(.87,1.,vein) * smoothstep(-.18,.65,swirl);
     #include <opaque_fragment>`,
  );
}

function section(layers, add, glow, invalidate) {
  const stellar = layers === sun;
  let disposed = false;
  let atlas;
  if (typeof document !== 'undefined') {
    atlas = new T.TextureLoader().load(stellar ? '/solar/2k_sun.jpg' : '/solar/2k_earth_daymap.jpg', () => {
      if (!disposed) invalidate?.();
    });
    atlas.colorSpace = T.SRGBColorSpace;
    atlas.anisotropy = 4;
  }
  for (const [index, [name, outer, color, emissive]] of layers.entries()) {
    const inner = layers[index + 1]?.[1] || 0;
    const offset = new T.Vector3(Math.sin(azimuth), .085, Math.cos(azimuth))
      .multiplyScalar(shifts[index]).toArray();
    const material = { color, emissive, emissiveIntensity: .74, roughness: .67, side: T.DoubleSide };
    const surface = (r) => new T.SphereGeometry(r, 120, 96, start, extent);
    if (!inner) {
      const core = add(name, material, new T.SphereGeometry(outer, 80, 56), offset);
      core.material.onBeforeCompile = marbling;
      glow(core, stellar ? 0xff9f21 : 0xff760b, 1.63, .45);
      continue;
    }
    if (index === 0) {
      const skin = {
        color: atlas ? 0xffffff : stellar ? 0xff8422 : 0x175796,
        roughness: .74, side: T.DoubleSide,
        emissive: stellar ? 0xffbd50 : 0x78aaff, emissiveIntensity: stellar ? .9 : .31,
      };
      if (atlas) skin.map = skin.emissiveMap = atlas;
      const wall = surface(outer);
      // Map the original longitude range, leaving a real gap in the texture.
      const uv = wall.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, .185 + uv.getX(i) * extent / (Math.PI * 2));
      add(name, skin, wall, offset);
    } else {
      add(name, material, surface(outer), offset).material.onBeforeCompile = marbling;
    }
    const edges = add(name, material, [
      surface(inner + .006), face(inner, outer, start), face(inner, outer, start + extent),
    ], offset);
    edges.material.onBeforeCompile = marbling;
    const trim = [start, start + extent].map(angle => {
      const curve = new T.CatmullRomCurve3(Array.from({ length: 65 }, (_, i) => {
        const t = i * Math.PI / 64, radius = outer * Math.sin(t);
        return new T.Vector3(-radius * Math.cos(angle), outer * Math.cos(t), radius * Math.sin(angle));
      }));
      return new T.TubeGeometry(curve, 96, .0075, 6);
    });
    add(name, index === 0 && !stellar ? 'ice' : 'amber', trim, offset);
  }
  return () => {
    disposed = true;
    atlas?.dispose();
  };
}

export const scienceModels = {
  'earth-core': (add, glow, invalidate) => section(earth, add, glow, invalidate),
  'sun-core': (add, glow, invalidate) => section(sun, add, glow, invalidate),
  telescope: buildTelescope,
  rover: buildRover,
};
