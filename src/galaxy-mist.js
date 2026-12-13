import { AdditiveBlending, BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { SUN_X } from './stellar-data.js';

// Give the logarithmic spiral a finite inner radius, so the arms begin
// beside the central bar instead of wrapping around the core repeatedly.
export const barAngle = -0.14;
const start = 1.46;
const winding = 3.45;
const innerRadius = 1.5;
const scaleRadius = innerRadius + 1.65;

export function armAngle(arm, r) {
  if (arm === 4) return (r - SUN_X) * 0.91 + 0.03 * Math.sin(r * 6);
  const phase = start + (arm * Math.PI) / 2 + winding * Math.log((r + innerRadius) / scaleRadius);
  return phase + 0.077 * Math.sin(2.9 * r + phase) + 0.014 * Math.cos(5.4 * r + arm);
}

// Same approximate arm phase for the volume and the distant star layers.
export const spiralPhase = `
  float spiralPhase(float radius, float angle) {
    return angle - ${start} - ${winding} * log((radius + ${innerRadius}) / ${scaleRadius});
  }`;

// Integrate light towards the camera through a thin turbulent volume.
// Distances inside the integral use a stretched vertical axis, which keeps
// grazing sight lines finite and the detail fixed in galactic space.
const fragmentShader = `
  varying vec3 world;
  uniform highp sampler3D turbulence;
  uniform float galaxyOpacity;
  uniform float discOpacity;
  uniform float focusDistance;
  ${spiralPhase}

  void accumulate(inout vec3 light, vec3 p) {
    vec2 d = p.xz;
    float r = length(d);
    float height = exp(-16.*p.y*p.y);
    float theta = atan(d.y,d.x);
    float phase = spiralPhase(r, theta);

    // Spiral shear gives nested filaments at different scales, with a
    // separate, narrow string of ionised gas on the arms' leading edges.
    vec3 samplePos = p * vec3(.109,.105,.109);
    float low = texture(turbulence,samplePos).r - .5;
    float mid = texture(turbulence,samplePos * 2.91 + low * .046).r - .5;
    float fine = texture(turbulence,samplePos * 7.73 + mid * .035).r - .5;
    float grain = texture(turbulence,samplePos * 18.1 + low * .036).r - .5;
    float gas = low*.4 + mid*.29 + fine*.21 + grain*.13;
    float wave = phase - .084*sin(2.9*r+theta) + gas*.54;
    float arm = sin(2.*wave);
    float strength = .74 + .30*cos(2.*wave) + .11*sin(4.3*r+theta*2.);
    float spiral = strength * exp(-2.0*arm*arm);
    float edge = 1. - smoothstep(6.1,8.34,r + gas*.72);
    float ring = edge*smoothstep(.24,1.06,r);
    float lane = sin(2.*wave-.64);
    float filaments = sin(6.*wave + mid*1.74 + .92*sin(6.*r));
    float extinction = ring * min(1., .91*exp(-8.*lane*lane)*strength
      + .47*exp(-6.*filaments*filaments));
    float dust = smoothstep(-.24,.28,gas + .18 * grain);
    float folds = smoothstep(.12,.39,gas+fine*.34+grain*.22);
    float absorption = min(.98,extinction*(.19+.64*dust+.21*folds)) * height;
    light *= vec3(1.) - absorption*vec3(.9,1.,1.03);

    vec3 gold = vec3(1.,.45,.28);
    vec3 inner = vec3(.84,.67,.83);
    vec3 outer = vec3(.18,.35,.84);
    vec3 tint = mix(inner,outer,smoothstep(2.6,5.7,r));
    tint = mix(tint,gold,1.-smoothstep(.95,2.6,r + gas));
    float formation = smoothstep(.16,.33,gas+mid*.31);
    float stream = exp(-23.*lane*lane)*smoothstep(-.28,.41,low+gas+sin(5.6*r)*.19);
    tint += vec3(.82,.04,.33)*formation*smoothstep(2.1,4.8,r);
    tint += vec3(.09,.22,.24)*smoothstep(.11,.29,fine+.3*grain)*smoothstep(3.1,6.,r);
    float knots = .55 + 2.11*gas + .35*dust + .3*grain;
    float density = .022 * edge + ring * (spiral*.49 + .50/(1.+r*r*.16));
    float energy = density*max(.001,knots)*(1.-.96*extinction);
    vec3 glow = tint*energy + vec3(.17,.076,.39) * ring * stream * (grain+.51)*smoothstep(2.,4.2,r);

    // The central bar is softer and rounder than the thin gas disc.
    vec2 axis = vec2(cos(${barAngle}),sin(${barAngle}));
    float radius = length(vec2(dot(axis,d)*.83,dot(axis.yx*vec2(-1.,1.),d)*1.24));
    float nucleus = exp(-radius*1.82);
    glow += nucleus * vec3(1.84,1.02,.48) * (.81 + .53*gas) * (1.-extinction*.68);
    light += height*glow;
  }

  void main() {
    vec3 dir = normalize(world-cameraPosition);
    vec3 aspect = vec3(1.,16.,1.);
    vec3 axis = normalize(dir*aspect);
    vec3 eye = cameraPosition * aspect;
    vec3 nearest = eye - axis*dot(eye,axis);
    float fade = 1.-smoothstep(8.5,9.5,length(nearest));
    vec3 centre = nearest / aspect;
    float depth = dot(centre-cameraPosition,dir)/focusDistance;
    fade *= smoothstep(.06,.5,depth);
    // The particle layers take over for side views and close-ups.
    fade *= smoothstep(.08,.32,abs(dir.y));
    if (fade <= .0) discard;
    vec3 stepDistance = axis * 2.2 / aspect;
    vec3 light = vec3(.0);
    accumulate(light,centre+stepDistance);
    accumulate(light,centre);
    accumulate(light,centre-stepDistance);
    gl_FragColor = vec4(1.-exp(-light),fade*galaxyOpacity*discOpacity);
  }`;

export function createMist(uniforms) {
  const hull = new Mesh(
    new SphereGeometry(1, 32, 20),
    new ShaderMaterial({
      vertexShader: `
        varying vec3 world;
        void main() {
          world = (modelMatrix * vec4(position,1.)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
        }`,
      fragmentShader,
      uniforms,
      transparent: true,
      side: BackSide,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    }),
  );
  hull.name = '星际介质';
  hull.scale.set(10.4, 0.86, 10.4);
  hull.raycast = () => {};
  return hull;
}
