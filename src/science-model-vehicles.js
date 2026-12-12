import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (...xyz) => new T.Vector3(...xyz);
const pi = Math.PI;
const signs = [-1, 1];
const copies = (count, callback) => Array.from({ length: count }, (_, k) => callback(k));
const box = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);
const casing = (w, h, d, x, y, z, bevel = .03) =>
  new RoundedBoxGeometry(w, h, d, 2, bevel).translate(x, y, z);
const disk = (r, h, x, y, z, sides = 40) => new T.CylinderGeometry(r, r, h, sides).translate(x, y, z);
const rod = (a, b, radius, sides = 12) => {
  const start = V(...a), end = V(...b), d = end.sub(start);
  const center = start.addScaledVector(d, .5);
  return new T.CylinderGeometry(radius, radius, d.length(), sides)
    .applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()))
    .translate(...center.toArray());
};
const cable = (points, thickness) => new T.TubeGeometry(
  new T.CatmullRomCurve3(points.map(p => V(...p))), 24, thickness, 8,
);
const white = { color: 0xf3f1dd, roughness: .39, metalness: .19 };
const foil = { color: 0xd99733, emissive: 0x5b2d06, metalness: .65, roughness: .31 };

// A deployable infrared observatory. The mirror is a hexagonal lattice
// of two complete rings, with the central cell reserved for the light path.
export function buildTelescope(add, glow) {
  const mirrorZ = -.17, mirrorY = .47;
  const spacing = .276;
  const mirror = new Map();
  for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) {
    const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
    if (ring < 1 || ring > 2) continue;
    const x = Math.sqrt(3) * spacing * (q + r / 2);
    const y = 1.5 * spacing * r;
    const side = Math.abs(x) > .68 ? Math.sign(x) : 0;
    const name = side === 0 ? '主镜中段' : side > 0 ? '右侧主镜翼' : '左侧主镜翼';
    if (!mirror.has(name)) mirror.set(name, { tiles: [], rear: [], pins: [], shift: [side * 1.03, .36, .22] });
    const { tiles, rear, pins } = mirror.get(name);
    const z = mirrorZ + .072 * (x*x + y*y);
    const tile = (radius, depth, offset) =>
      new T.CylinderGeometry(radius, radius, depth, 6).rotateX(pi/2)
        .rotateY(-x*.15).rotateX(y*.15).translate(x, y + mirrorY, z + offset);
    tiles.push(tile(.265,.043,0));
    rear.push(tile(.274,.11,-.075));
    pins.push(...copies(3, i => disk(.038,.112,0,0,0,8).rotateX(pi/2)
      .translate(x+.132*Math.cos(i*2.094), y+mirrorY+.132*Math.sin(i*2.094),z-.178)));
  }
  for (const [name, { tiles, rear, pins, shift }] of mirror) {
    const gold = add(name, {
      color: 0xffc047, emissive: 0xb16d13, emissiveIntensity: .47, roughness: .17, metalness: .79,
    }, tiles, shift);
    // A broad moving reflection makes the facet normals apparent on rotation.
    const reflection = gold.material.onBeforeCompile;
    gold.material.onBeforeCompile = shader => {
      reflection(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        `float slope = normal.x*.55 + normal.y + vViewPosition.y*.054;
         outgoingLight += vec3(1.,.64,.12)*(.17+.71*exp(-42.*pow(abs(slope-.22),2.)));
         #include <opaque_fragment>`);
    };
    add(name, 'carbon', rear, shift);
    add(name, 'steel', pins, shift);
  }
  const back = [0,.13,-.82];
  add('镜背桁架', 'steel', [
    ...signs.flatMap(s => [
      rod([s*.58,-.57,-.61],[s*.44,1.29,-.44],.057),
      rod([s*.58,-.57,-.61],[-s*.44,1.29,-.44],.036),
      ...copies(4, i => rod([s*.79,-.06+i*.32,-.43],[0,.27+i*.32,-.5],.027)),
    ]),
    ...copies(4, i => box(1.49,.062,.095,0,-.03+i*.36,-.44)),
  ], back);
  add('科学仪器舱', foil, casing(.84,.67,.46,0,.37,-.75), [0,.26,-1.48]);
  add('科学仪器舱', 'steel', copies(10, i => box(.66,.018,.05,0,.10+i*.059,-.997)), [0,.26,-1.48]);
  const strut = [0,.48,.97];
  const end = [0,mirrorY,1.32];
  add('次镜支架','carbon', [[0,1.48,-.13],[-.91,.04,-.09],[.91,.04,-.09]]
    .flatMap(p => signs.map(s => rod([p[0]+s*.032,p[1],p[2]], [s*.044,mirrorY,1.32],.014))), strut);
  const secondary = [0,.57,1.47];
  add('次镜组件','alloy',disk(.168,.18,0,0,0,12).rotateX(pi/2).translate(...end),secondary);
  add('次镜组件','lens',disk(.147,.02,0,0,0).rotateX(pi/2).translate(0,mirrorY,1.417),secondary);
  add('次镜组件', 'gold', new T.TorusGeometry(.139,.012,8,44).translate(0,mirrorY,1.43),secondary);
  add('光路挡筒','gunmetal',new T.CylinderGeometry(.102,.224,.48,20,1,true)
    .rotateX(pi/2).translate(0, mirrorY, .11), [0,.27,.56]);
  add('光路挡筒','lens',disk(.1,.024,0,0,0).rotateX(pi/2).translate(0,mirrorY,.345),[0,.27,.56]);
  // Five separate kite-shaped membranes; facet folds and offset seams catch
  // the stage light, and all five spread apart when the user pulls the stack.
  for (let i = 0; i < 5; i++) {
    const shrink = 1 - i * .029, y = -.985 + i*.071;
    const corners = [[0,-1.96], [1.27,-.33], [1.16,.45], [0,2.19],[-1.16,.45],[-1.27,-.33]];
    const point = ([x,z], f = 1) => [x*shrink*f, y + .11*f + z*.033 + .053*Math.abs(x), z*shrink*f];
    const coords = [], seams = [];
    for (let j = 0; j < corners.length; j++) {
      const a = point(corners[j]), b = point(corners[(j+1)%6]);
      const m = a.map((x,k) => (x+b[k])*.5);
      m[1] -= .049;
      coords.push(0,y,0, ...a,...m, 0,y,0, ...m,...b);
      seams.push(rod(a,m,.008,6),rod(m,b,.008,6),rod([0,y,0],a,.006,6));
    }
    const sheet = new T.BufferGeometry();
    sheet.setAttribute('position',new T.Float32BufferAttribute(coords,3));
    sheet.computeVertexNormals();
    const name = '遮阳膜层 ' + (i+1), shift = [0,-.91+i*.24,0];
    add(name,{color:i%2?0x919ebf:0xc4d2f6,metalness:.57,roughness:.37,side:T.DoubleSide},sheet,shift);
    add(name,'steel',seams,shift);
  }
  const bus = [0,-1.27,0];
  add('观测平台','carbon',disk(.57,.43,0,-1.2,0,8),bus);
  add('观测平台',foil,[disk(.61,.07,0,-1.04,0,8),disk(.61,.07,0,-1.41,0,8)],bus);
  add('观测平台','alloy',copies(8,i=>box(.31,.21,.06,0,-1.221,.522).rotateY((i+.5)*pi/4)),bus);
  add('观测平台','solar',box(1.04,.045,.67,0,-1.305,-.919),bus);
  add('观测平台','ice',copies(5,i=>box(.007,.052,.65,.201*(i-2),-1.304,-.918)),bus);
  glow(add('观测平台','ice',box(.23,.025,.05,0,-1.223,.57),bus),0x50ceff,.38,.51,[[0,-1.22,.62]]);
}

function wheel(add, side, index, x) {
  const z = side * .896, y = -.69;
  const name = (side > 0 ? '右侧' : '左侧') + '驱动轮 ' + (index+1);
  const shift = [x*.57,-.63,side*.85];
  const center = geometry => geometry.translate(x,y,z);
  const hub = (r, d) => center(disk(r,d,0,0,0).rotateX(pi/2));
  add(name,'gunmetal',hub(.374,.292),shift);
  add(name,'steel',copies(28, i => center(
    box(.032,.031,.29,0,.38,0).rotateY(i%2 ? -.12 : .12).rotateZ(i*pi/14))),shift);
  add(name,'alloy',[
    ...signs.map(s=>center(new T.TorusGeometry(.285,.016,8,48).translate(0,0,s*.152))),
    ...copies(8,i=>center(box(.034,.226,.041,0,.163,side*.153).rotateZ(i*pi/4))),
  ],shift);
  add(name,foil,hub(.116,.36),shift);
  add(name,'carbon',hub(.077,.39),shift);
}

export function buildRover(add, glow) {
  const chassis = [0,0,0];
  add('车体设备舱', white, casing(2.31,.56,1.29,0,-.098,0,.07), chassis);
  add('车体设备舱','carbon',[
    box(2.42,.08,1.37,0,.185,0),box(2.19,.084,1.19,0,-.376,0),
    ...signs.flatMap(s => copies(6,k=>box(.276,.255,.038,-.88+k*.35,-.068,s*.649))),
  ], chassis);
  add('车体设备舱',foil,signs.flatMap(s => [
    ...copies(6,i=>box(.23,.211,.042,-.88+i*.35,-.068,s*.656)),
    box(2.37,.024,.036,0,.211,.671*s),
  ]), chassis);
  add('仪器甲板', white, casing(2.52,.094,1.48,0,.259,0,.022),[0,.52,0]);
  add('仪器甲板','steel',signs.flatMap(s => [
    ...copies(12,i=>disk(.024,.026,-1.13+.204*i,.312,s*.675,6)),
    ...copies(3,i=>box(.16,.045,.23,-.1+i*.24,.32,s*.49)),
  ]),[0,.52,0]);
  for (const side of signs) {
    const prefix = side > 0 ? '右侧' : '左侧';
    const name = prefix + '摇臂悬架';
    const z = side * .703, shift = [0,-.155,.49*side];
    const p = [[-1.066,-.69,z],[-.59,-.305,z],[-.02,-.69,z],
      [.11,-.155,z],[.68,-.29,z],[1.066,-.69,z]];
    const links = [[0,1],[1,2],[1,3],[3,4],[4,5]];
    add(name, 'alloy', links.map(([a,b])=>rod(p[a],p[b],.065,8)),shift);
    add(name, 'steel', p.map(([x,y]) => rod([x,y,z-.053],[x,y,z+.053],.102)),shift);
    add(name, 'gold', p.map(([x,y]) => rod([x,y,z-.07],[x,y,z+.07],.053,8)),shift);
    add(name,'carbon', [
      cable([p[0],p[1],p[3],p[4],p[5]].map(([x,y,z])=>[x,y+.083,z]),.018),
      ...[0,2,5].map(i => rod(p[i],[p[i][0],p[i][1],side*.925],.087)),
    ], shift);
    for (const [index, x] of [-1.066,-.02,1.066].entries()) wheel(add,side,index,x);
  }
  const mast = [.12,.84,-.08];
  add('遥感桅杆',white,[disk(.08,.844,.57,.762,-.32),disk(.18,.078,.57,.35,-.32)],mast);
  add('遥感桅杆','gunmetal',[
    disk(.108,.16,.57,1.125,-.32),disk(.126,.18,.57,.46,-.32),
    cable([[.456,.357,-.32],[.434,.936,-.32],[.47,1.18,-.32]],.024),
    ...copies(4,i=>disk(.089,.026,.57,.64+i*.098,-.32)),
  ],mast);
  const cam = [.41,1.265,-.05];
  add('双目相机',white,casing(.75,.274,.336,.57,1.307,-.29,.048),cam);
  add('双目相机','carbon',[
    box(.672,.188,.055,.57,1.307,-.108),
    ...signs.map(s=>disk(.079,.116,0,0,0).rotateX(pi/2).translate(.57+s*.242,1.31,-.034)),
  ],cam);
  add('双目相机','lens',signs.map(s=>disk(.058,.05,0,0,0).rotateX(pi/2)
    .translate(.57+s*.242,1.31,.017)),cam);
  add('双目相机','ice',signs.map(s=>new T.TorusGeometry(.055,.005,8,32)
    .translate(.57+s*.242,1.31,.043)),cam);
  const comm = [-.44,.98,0];
  add('高增益天线','alloy',[
    disk(.068,.31,-.597,.472,.19),
    disk(.329,.047,0,0,0,8).rotateX(.72).translate(-.597,.735,.19),
  ],comm);
  add('高增益天线',foil,disk(.28,.05,0,0,0,8).rotateX(.72).translate(-.597,.758,.209),comm);
  const cooler = [-.91,.06,0];
  add('电源散热组件', 'carbon', rod([-1.08,-.045,0],[-1.75,.116,0],.214,12),cooler);
  add('电源散热组件','alloy',copies(12,i=>box(.559,.155,.025,0,.25,0)
    .rotateX(i*pi/6).rotateZ(-.235).translate(-1.457,.05,0)),cooler);
  add('电源散热组件',foil,rod([-1.747,.116,0],[-1.805,.13,0],.229,12),cooler);
  const arm = [.731,.26,.43];
  const pivots = [[1.1,.08,.4],[1.463,.593,.476],[1.78,.075,.683]];
  add('采样机械臂',white,[
    rod(pivots[0],pivots[1],.075,8),rod(pivots[1],pivots[2],.071,8),
  ],arm);
  add('采样机械臂','steel',pivots.map(([x,y,z])=>rod([x,y,z-.112],[x,y,z+.112],.119,16)),arm);
  add('采样机械臂',foil,pivots.map(([x,y,z])=>rod([x,y,z+.112],[x,y,z+.137],.073,10)),arm);
  add('采样机械臂','carbon',cable(pivots.map(([x,y,z])=>[x+.074,y+.085,z-.072]),.022),arm);
  const probe = [1.02,-.45,.64];
  add('岩石分析仪',white,disk(.173,.175,1.779,-.087,.681,10),probe);
  add('岩石分析仪', 'gunmetal',[disk(.125,.148,1.779,-.205,.681),disk(.048,.116,1.779,-.31,.681)],probe);
  const lens = add('岩石分析仪','amber',disk(.144,.025,1.779,-.166,.681),probe);
  glow(lens,0xff7623,.42,.51,[[1.779,-.162,.74]]);
}
