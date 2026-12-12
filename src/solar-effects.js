import * as T from 'three';

// Each bundle consists of thin 3D arches with both footpoints embedded
// below the photosphere. Only the raised part moves. Depth testing against
// the opaque star naturally hides arches passing behind its edge.
export function makeProminences(phase) {
  const positions = [], strands = [], normals = [];
  const normal = new T.Vector3(), east = new T.Vector3(), north = new T.Vector3();
  for (let i = 0; i < 28; ++i) {
    const angle = 2.399963 * i, y = (i + 0.5) / 14 - 1;
    const r = Math.sqrt(1 - y * y);
    normal.set(r * Math.cos(angle), y, r * Math.sin(angle));
    east.set(-Math.sin(angle), 0, Math.cos(angle)).applyAxisAngle(normal, i * .97);
    north.crossVectors(normal, east);
    const height = .08 + .18 * Math.sin(i * 2.76) ** 6;
    for (let j = 0; j < 7; j++) {
      const size = height * (1 - j * .075);
      for (let k = 0; k <= 55; k++) {
        const t = k / 55, theta = Math.PI * t;
        const p = normal.clone().multiplyScalar(.962 + size * Math.sin(theta))
          .addScaledVector(east, size * .76 * Math.cos(theta))
          .addScaledVector(north, .011 * (j - 3) + .02 * Math.sin(theta * 1.5 + i));
        positions.push(...p.toArray());
        normals.push(...normal.toArray());
        strands.push(i + j * .47, t, size);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('axis', new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('arc', new T.Float32BufferAttribute(strands, 3));
  const material = new T.ShaderMaterial({
    uniforms: { phase, pixels: { value: 720 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      uniform float phase, pixels;
      attribute vec3 arc, axis;
      varying float strength;
      void main() {
        float pulse = phase * .78 + arc.x;
        float lift = sin(arc.y * 3.14159);
        vec3 pos = position + axis * lift * arc.z *
          (.14 * sin(pulse) + .025 * sin(arc.y * 16. + pulse * 2.));
        vec4 view = modelViewMatrix * vec4(pos,1.);
        float radius = length(modelMatrix[0].xyz) * pixels / max(.00001,-view.z);
        gl_PointSize = clamp(.047 * radius, 1., 24.);
        gl_Position = projectionMatrix * view;
        strength = (.62 + .38 * sin(arc.y*14.-pulse*3.)) *
          smoothstep(18.,80.,radius) * (.18+.82*lift);
      }`,
    fragmentShader: `
      varying float strength;
      void main() {
        vec2 p = 2.*gl_PointCoord-1.;
        float f = exp(-5.*dot(p,p));
        gl_FragColor = vec4(1., .31 + .23*f, .04, .58 * strength * f);
      }`,
  });
  const loops = new T.Points(geometry, material);
  const buffer = new T.Vector2();
  loops.onBeforeRender = renderer => {
    material.uniforms.pixels.value = renderer.getDrawingBufferSize(buffer).y;
  };
  loops.name = 'solar-prominences';
  loops.raycast = () => {};
  return loops;
}

export function makeEarthLayers(geometry, vertexShader, uniforms) {
  const layer = (name, scale, fragmentShader, outer) => {
    const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false,
      side: outer ? T.BackSide : T.FrontSide,
      blending: outer ? T.AdditiveBlending : T.NormalBlending,
    }));
    mesh.name = name;
    mesh.scale.setScalar(scale);
    mesh.renderOrder = outer ? 3 : 2;
    mesh.raycast = () => {};
    return mesh;
  };
  const clouds = layer('earth-clouds', 1.005, `
    varying vec2 vUv;
    varying vec3 vNormal, vLight, vEye;
    uniform sampler2D clouds;
    uniform float cloudDrift;
    void main() {
      vec3 n = normalize(vNormal);
      float mu = dot(n,normalize(vLight));
      float day = smoothstep(-.14,.3,mu);
      float twilight = exp(-12.*abs(mu));
      float mist = texture2D(clouds,vec2(vUv.x + cloudDrift,vUv.y)).r;
      float edge = 1.-max(0.,dot(n,normalize(vEye)));
      vec3 color = mix(vec3(.009,.016,.042),vec3(.94,.97,1.),day);
      color += vec3(.5,.15,.015)*twilight;
      gl_FragColor = vec4(color, min(.98, pow(mist,.73) * (1.14+.35*edge)));
      #include <colorspace_fragment>
    }`, false);
  const atmosphere = layer('earth-atmosphere', 1.038, `
    varying vec3 vNormal, vLight, vEye;
    void main() {
      vec3 n = normalize(vNormal);
      float mu = dot(n,normalize(vLight));
      float depth = clamp(-dot(n,normalize(vEye)) * 3.75,0.,1.);
      float day = smoothstep(-.42,.11,mu);
      vec3 blue = mix(vec3(.17,.45,1.),vec3(.55,.87,1.),depth*depth);
      vec3 edge = mix(blue,vec3(1.,.41,.1),.78*exp(-16.*abs(mu+.1)));
      gl_FragColor = vec4(edge, pow(depth,2.3) * (.12+.7*day));
    }`, true);
  return [clouds, atmosphere];
}

export function makeRings(texture, sunCenter) {
  const ring = new T.Mesh(
    new T.RingGeometry(1.15, 2.25, 256),
    new T.ShaderMaterial({
      uniforms: { bands: texture, sunCenter },
      vertexShader: `
        uniform vec3 sunCenter;
        varying vec3 world, light;
        void main(){
          vec3 center = modelMatrix[3].xyz;
          world = mat3(modelMatrix) * position / length(modelMatrix[0].xyz);
          light = sunCenter - center;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        uniform sampler2D bands;
        varying vec3 world, light;
        void main(){
          vec3 sun = normalize(light);
          float u = (length(world)-1.15)/1.1;
          vec4 ice = texture2D(bands,vec2(u,.5));
          if (ice.a < .014) discard;
          float t = max(0.,-dot(world,sun));
          float visibility = smoothstep(.958,1.042,length(world+t*sun));
          float filament = .93+.07*cos(u*440.)*(1.-smoothstep(.002,.014,fwidth(u)));
          vec3 rgb = ice.rgb * vec3(2.,1.92,1.76) * filament *
            mix(vec3(.09,.105,.16),vec3(1.),visibility);
          gl_FragColor = vec4(rgb,ice.a);
          #include <colorspace_fragment>
        }`,
      side: T.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
    }),
  );
  ring.name = 'saturn-rings';
  ring.rotation.x = -Math.PI / 2;
  ring.userData.bodyId = 'saturn';
  return ring;
}
