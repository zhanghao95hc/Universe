import { AdditiveBlending, BufferAttribute, BufferGeometry, LineSegments, ShaderMaterial, Vector2 } from 'three';

// Camera-local star trails appear only in the middle of an approach.
// The same positions and easing run in reverse on the return leg.
export function createStreaks() {
  const data = [], ends = [];
  const n = 780;
  for (let i=0; i<n; ++i) {
    const a = 2.39996323*i;
    const phase = (i * .73205080757) % 1;
    for (const head of [0,1]) { data.push(Math.cos(a),Math.sin(a),phase); ends.push(head); }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(data),3));
  geometry.setAttribute('endPoint',new BufferAttribute(new Float32Array(ends),1));
  const opacity = { value: 0 }, center = { value: new Vector2() };
  const material = new ShaderMaterial({
    uniforms: { t: {value:0}, intensity:opacity, origin:center, aspect:{value:1} },
    vertexShader: `
      attribute float endPoint;
      uniform float t, intensity, aspect;
      uniform vec2 origin;
      varying float alpha;
      void main(){
        float z = fract(position.z + t*1.65);
        float brightness = fract(position.z*121.46);
        float r = .075 + 2.5*z*z;
        r += endPoint * (.004 + .11*z*z*brightness*intensity);
        vec2 p = origin + vec2(position.x/aspect,position.y)*r;
        gl_Position = vec4(p,0.,1.);
        alpha = intensity * endPoint * (.10+.67*brightness) * smoothstep(.07,.36,z) * (1.-smoothstep(.72,1.,z));
      }`,
    fragmentShader: `
      varying float alpha;
      void main(){ gl_FragColor = vec4(.54,.82,1.,alpha); }`,
    transparent:true, depthWrite:false, depthTest:false, blending:AdditiveBlending,
  });
  const points = new LineSegments(geometry,material);
  points.visible = false;
  points.frustumCulled = false;
  points.renderOrder = 90;
  return { points,
    update(t, origin, aspect) {
      points.visible = t > .04 && t < .96;
      opacity.value = Math.sin(Math.PI*t) ** 3;
      material.uniforms.t.value = t;
      material.uniforms.aspect.value = aspect;
      center.value.set(origin.x,origin.y);
    },
    dispose() { points.removeFromParent(); material.dispose(); geometry.dispose(); },
  };
}
