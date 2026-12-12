import * as T from 'three';

// A few broad studio strip lights reflected in the metal, without fetching an
// HDR map or running a post-processing pass for the transparent model viewer.
function studioReflections(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `vec3 reflection = transformDirectionByInverseViewMatrix(
      reflect(-geometryViewDir, normal), viewMatrix);
    float blur = 0.5 * roughnessFactor;
    float strip = 1.0 - smoothstep(0.05, 0.06 + blur, abs(reflection.y - 0.43));
    float rim = 1.0 - smoothstep(0.01, 0.025 + blur, abs(reflection.x + 0.84));
    float lower = 1.0 - smoothstep(0.015, 0.04 + blur, abs(reflection.y + 0.54));
    vec3 panels = vec3(0.90, 0.94, 1.0) * strip
      + vec3(0.32, 0.59, 1.0) * rim + vec3(0.58, 0.36, 0.29) * lower;
    float edge = pow(1.0 - saturate(dot(geometryViewDir, normal)), 3.0);
    outgoingLight += panels * mix(material.specularColorBlended, vec3(0.9), edge)
      * (1.0 - roughnessFactor);
    #include <opaque_fragment>`,
  );
}

export function finishMaterial(properties) {
  const material = new T.MeshStandardMaterial(properties);
  if (material.metalness > 0) material.onBeforeCompile = studioReflections;
  return material;
}

// Put each halo at the emitter's local position. It travels with that part
// through the exploded view and never contributes a separate picking target.
export function halo(parent, color, width, intensity, points) {
  const material = new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Color(color) }, strength: { value: intensity } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = position.xy * 2.0;
        vec4 point = modelViewMatrix * instanceMatrix[3];
        point.xy += position.xy * instanceMatrix[0].x;
        gl_Position = projectionMatrix * point;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float strength;
      varying vec2 coord;
      void main() {
        float d = dot(coord, coord);
        float glow = exp(-5.5 * d) * 0.34 + exp(-29.0 * d) * 0.66;
        gl_FragColor = vec4(tint, glow * strength);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), material, points.length);
  const transform = new T.Matrix4().makeScale(width, width, width);
  points.forEach(([x = 0, y = 0, z = 0], i) => mesh.setMatrixAt(i, transform.setPosition(x, y, z)));
  parent.add(mesh);
  return mesh;
}
