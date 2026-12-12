import * as T from 'three';

// NASA/JPL SSD mean elements at J2000 and volume-equivalent radii.
// Columns: code, local name, English name, R km, a km, P days, e, i, node,
// argument of periapsis, mean anomaly (degrees), illustrative surface colours.
// The local plane references and model limits are in public/solar/satellites.txt.
const rows = [
  [
    301,
    '月球',
    'Moon',
    1737.4,
    384400,
    27.322,
    0.0554,
    5.16,
    125.08,
    318.15,
    135.27,
    '#716a68',
    '#d6d0c2',
  ],
  [401, '火卫一', 'Phobos', 11.08, 9375, 0.3187, 0.015, 1.1, 169.2, 216.3, 189.7, '#67574a', '#c8a791'],
  [402, '火卫二', 'Deimos', 6.2, 23457, 1.2625, 0, 1.8, 54.3, 0, 205, '#755c53', '#cbb09c'],
  [501, '木卫一', 'Io', 1821.49, 421800, 1.762732, 0.004, 0, 0, 49.1, 330.9, '#94410f', '#ffda64'],
  [502, '木卫二', 'Europa', 1560.8, 671100, 3.525463, 0.009, 0.5, 184, 45, 345.4, '#ae7548', '#f5e6c9'],
  [
    503,
    '木卫三',
    'Ganymede',
    2631.2,
    1070400,
    7.155588,
    0.001,
    0.2,
    58.5,
    198.3,
    324.8,
    '#604e41',
    '#c4b69f',
  ],
  [
    504,
    '木卫四',
    'Callisto',
    2410.3,
    1882700,
    16.69044,
    0.007,
    0.3,
    309.1,
    43.8,
    87.4,
    '#47382f',
    '#a9a394',
  ],
  [601, '土卫一', 'Mimas', 198.2, 186000, 0.942422, 0.02, 1.6, 66.2, 160.4, 275.3, '#766c66', '#ddd3c7'],
  [602, '土卫二', 'Enceladus', 252.1, 238400, 1.370218, 0.005, 0, 0, 119.5, 57, '#9ebdce', '#ecf7fd'],
  [603, '土卫三', 'Tethys', 531.1, 295000, 1.887802, 0.001, 1.1, 273, 335.3, 0, '#8a8a85', '#dededc'],
  [604, '土卫四', 'Dione', 561.4, 377700, 2.736916, 0.002, 0, 0, 116, 212, '#837d79', '#e7dfd4'],
  [605, '土卫五', 'Rhea', 763.5, 527200, 4.517503, 0.001, 0.3, 133.7, 44.3, 31.5, '#706c66', '#d0c9bf'],
  [
    606,
    '土卫六',
    'Titan',
    2574.76,
    1221900,
    15.945448,
    0.029,
    0.3,
    78.6,
    78.3,
    11.7,
    '#a96417',
    '#fac460',
  ],
  [
    608,
    '土卫八',
    'Iapetus',
    734.3,
    3561700,
    79.331002,
    0.028,
    7.6,
    86.5,
    254.5,
    74.8,
    '#4d392d',
    '#e4dfd9',
  ],
  [
    705,
    '天卫五',
    'Miranda',
    235.8,
    129846,
    1.413479,
    0.001,
    4.4,
    100.9,
    154.8,
    73,
    '#787779',
    '#c2c7c8',
  ],
  [701, '天卫一', 'Ariel', 578.9, 190929, 2.520379, 0.001, 0, 0, 9.6, 193.5, '#858182', '#dcd6cc'],
  [
    702,
    '天卫二',
    'Umbriel',
    584.7,
    265986,
    4.144177,
    0.004,
    0.1,
    174.8,
    183.4,
    253,
    '#423b3b',
    '#938678',
  ],
  [703, '天卫三', 'Titania', 788.9, 436298, 8.705869, 0.002, 0.1, 29.5, 184, 68.1, '#796f66', '#c7bcb8'],
  [
    704,
    '天卫四',
    'Oberon',
    761.4,
    583511,
    13.463237,
    0.002,
    0.1,
    76.8,
    132.2,
    143.6,
    '#54453c',
    '#b2a08f',
  ],
  [808, '海卫八', 'Proteus', 208, 117700, 1.1229, 0.001, 0.6, 355.5, 357.2, 297.4, '#4b4748', '#918679'],
  [801, '海卫一', 'Triton', 1352.6, 354800, 5.8792, 0, 157.3, 177.7, 0, 63, '#aa7567', '#ebdacf'],
];
const planets = {
  3: ['earth', '地球'],
  4: ['mars', '火星'],
  5: ['jupiter', '木星'],
  6: ['saturn', '土星'],
  7: ['uranus', '天王星'],
  8: ['neptune', '海王星'],
};
export const satellites = rows.map(
  ([code, name, english, radiusKm, axisKm, periodDays, e, inc, node, peri, mean, low, high]) => {
    const [parentId, parentName] = planets[Math.floor(code / 100)];
    const direction = inc > 90 ? '逆行' : '公转';
    const description =
      english +
      ' · 绕' +
      parentName +
      direction +
      '一周约 ' +
      periodDays.toLocaleString('zh-CN', { maximumSignificantDigits: 6 }) +
      ' 天，平均轨道半长轴 ' +
      axisKm.toLocaleString('zh-CN') +
      ' km。';
    return {
      id: english.toLowerCase(),
      code,
      name,
      english,
      parentId,
      parentName,
      kind: '天然卫星',
      radiusKm,
      axisKm,
      periodDays,
      e,
      inc,
      node,
      peri,
      mean,
      low,
      high,
      description,
    };
  },
);

const rad = Math.PI / 180;
const tau = 2 * Math.PI;
const tilt = (a) => new T.Matrix4().makeRotationX(a * rad);
const turn = (a) => new T.Matrix4().makeRotationY(a * rad);
// Each orbit uses its own fixed local plane. Omit precession and perturbations.
// Inclinations above 90° naturally reverse apparent motion (Triton).
function orbitFor(moon, parent, index, total) {
  const first = parent.id === 'saturn' ? 2.78 : 2.05;
  const a = parent.radius * (total === 1 ? 4.9 : T.MathUtils.lerp(first, 6.65, index / (total - 1)));
  const b = a * Math.sqrt(1 - moon.e ** 2);
  const frame = new T.Matrix4()
    .makeRotationZ((parent.id === 'earth' ? 0 : parent.tilt) * rad)
    .multiply(turn(moon.node))
    .multiply(tilt(moon.inc))
    .multiply(turn(moon.peri));
  const at = (theta, out) =>
    out.set(a * (Math.cos(theta) - moon.e), 0, -b * Math.sin(theta)).applyMatrix4(frame);
  const points = Array.from({ length: 192 }, (_, i) => at((tau * i) / 192, new T.Vector3()));
  const line = new T.LineLoop(
    new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({
      color: moon.inc > 90 ? 0xffc981 : 0x62d1fc,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  line.raycast = () => {};
  line.visible = false;
  line.name = moon.id + '-orbit';
  function place(days, out) {
    const mean = moon.mean * rad + tau * ((days % moon.periodDays) / moon.periodDays);
    let theta = mean;
    for (let n = 0; n < 4; n++)
      theta -= (theta - moon.e * Math.sin(theta) - mean) / (1 - moon.e * Math.cos(theta));
    line.position.copy(parent.mesh.position);
    at(theta, out).add(line.position);
    return theta;
  }
  return { line, place, axis: a };
}

const vertexShader = `
  varying vec3 p, n, eye;
  void main(){
    p=position;
    n=normalMatrix*normal;
    vec4 v=modelViewMatrix*vec4(position,1.);
    eye=-v.xyz;
    gl_Position=projectionMatrix*v;
  }`;
const fragmentShader = `
  varying vec3 p,n,eye;
  uniform vec3 lowTone,highTone;
  uniform float seed, kind;
  uniform highp sampler3D structure;
  float hash(vec3 q) {
    return fract(sin(dot(q,vec3(119.1,117.7,84.3)))*4375.375);
  }
  float crater(vec3 position) {
    vec3 cell=floor(position);
    vec3 uv=fract(position)-.5;
    float f=hash(cell+seed);
    float size=mix(.09,.37,f);
    vec3 d=uv+.11*(vec3(hash(cell+5.),hash(cell+2.),hash(cell+9.))-.5);
    float r=length(d)/size;
    float rim=1.-smoothstep(.0,.29,abs(r-.93));
    float basin=1.-smoothstep(.49,1.,r);
    return .45*rim-.64*basin;
  }
  void main(){
    vec3 q=normalize(p);
    vec3 normal=normalize(n);
    float a=texture(structure,q*.4+seed).r;
    float b=texture(structure,q*1.8+seed+.1*a).r;
    float c=texture(structure,q*6.5+seed).r;
    float detail=1.-smoothstep(.006,.042,length(fwidth(q)));
    float h=clamp(.5+1.65*(a-.5)+.81*(b-.5)+.55*(c-.5)*detail,0.,1.);
    vec3 color=mix(lowTone,highTone,h);
    float pits=crater(q*6.+seed)+.74*crater(q*16.)+.5*crater(q*45.);
    if (kind==1.) {
      // Broad haze and latitudinal gradients for Titan.
      color=mix(lowTone,highTone,.53+.16*sin(6.*q.y+.24*a)+.15*c+.15*q.y);
    } else if (kind==2.) {
      float seam=abs(sin(24.*(q.x*q.z+.19*q.y)+a*3.));
      float split=abs(sin(21.*(q.x+q.z)+b*2.));
      color=mix(highTone,lowTone,.13+.27*h+.47*(1.-smoothstep(.02,.17,min(seam,split))));
    } else {
      color*=clamp(1.+pits*detail,.18,1.68);
      if (kind==3.) color=mix(color,vec3(.17,.041,.01),smoothstep(.71,.81,c));
    }
    vec3 light=normalize(vec3(-.72,.47,.57));
    float relief=clamp(1.+dot(vec2(dFdx(h),dFdy(h)),light.xy)*.81,.62,1.45);
    float sun=dot(normal,light);
    float limb=1.-clamp(dot(normal,normalize(eye)),0.,1.);
    vec3 reflected=color*(.086+1.37*max(sun,0.))*mix(1.,relief,detail);
    reflected+=vec3(.16,.22,.31)*pow(limb,kind==1.?2.6:5.)*.55;
    gl_FragColor=vec4(reflected,1.);
    #include <colorspace_fragment>
  }`;

export function createSatellites(group, bodies, structure) {
  const shared = new T.SphereGeometry(1, 72, 48);
  const byPlanet = new Map();
  const moons = [];
  for (const parent of bodies) {
    const descriptions = satellites.filter((s) => s.parentId === parent.id);
    const items = descriptions.map((moon, i) => {
      const radius = parent.radius * (0.105 + 0.174 * Math.sqrt(moon.radiusKm / 2631.2));
      const kind =
        moon.id === 'titan'
          ? 1
          : ['europa', 'enceladus'].includes(moon.id)
            ? 2
            : moon.id === 'io'
              ? 3
              : 0;
      const material = new T.ShaderMaterial({
        uniforms: {
          structure,
          lowTone: { value: new T.Color(moon.low) },
          highTone: { value: new T.Color(moon.high) },
          seed: { value: moon.code * 0.013 },
          kind: { value: kind },
        },
        vertexShader,
        fragmentShader,
      });
      const mesh = new T.Mesh(shared, material);
      mesh.scale.setScalar(radius);
      if (moon.radiusKm < 20) mesh.scale.multiply(new T.Vector3(1.23, 0.85, 0.94));
      mesh.name = moon.id;
      mesh.userData.bodyId = moon.id;
      mesh.visible = false;
      const path = orbitFor(moon, parent, i, descriptions.length);
      group.add(mesh, path.line);
      return { ...moon, radius, mesh, path };
    });
    byPlanet.set(parent.id, items);
    moons.push(...items);
  }
  let selected = null;
  function setFocus(focus) {
    selected = focus;
    for (const moon of moons) {
      moon.mesh.visible = moon === selected || moon.parentId === selected?.id;
      moon.path.line.visible = moon.parentId === selected?.id;
    }
  }
  function update(days, orbitsVisible, wireframe) {
    for (const moon of moons) {
      moon.mesh.rotation.y = moon.path.place(days, moon.mesh.position);
      moon.path.line.visible = orbitsVisible && moon.parentId === selected?.id;
      moon.mesh.material.wireframe = wireframe;
    }
  }
  return { moons, satellites: (id) => byPlanet.get(id) ?? [], setFocus, update };
}
