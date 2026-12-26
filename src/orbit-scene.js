import * as T from 'three';
import { photosphere } from './photosphere.js';

// A logarithmic display scale keeps all five doublings of the radius in
// frame. Never use this radius for the period, irradiance or phase.
export const orbitRadius = au => .74 + .145 * Math.log2(au);
const tau = Math.PI * 2;

// The track, ticks and trail live in the orbital plane. Using derivatives
// keeps the lines legible when it is tilted or the drawing buffer changes.
const vertex = `
  varying vec2 disc;
  void main(){
    disc=uv*2.-1.;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const track = `
  varying vec2 disc;
  uniform float radius, angle, reference;
  void main(){
    vec2 p=disc*1.4;
    float r=length(p), a=atan(p.y,p.x);
    float aa=max(fwidth(r),.0001);
    float lag=fract((angle-a)/6.2831853);
    float dash=smoothstep(-.32,.32,cos(72.*a));
    float guide=1.-smoothstep(.2,1.2,abs(r-reference)/aa);
    float line=1.-smoothstep(.1,1.5,abs(r-radius)/aa);
    float wake=exp(-abs(r-radius)/(aa*3.)-lag*7.);
    float tick=smoothstep(.965,.998,cos(a*36.))*(1.-smoothstep(.006,.018,abs(r-radius)));
    float ray=1.-smoothstep(.1,1.,abs(dot(p,vec2(-sin(angle),cos(angle))))/aa);
    ray*=step(.03,dot(p,vec2(cos(angle),sin(angle))))*step(r,radius);
    vec3 c=vec3(.58,.69,.9)*guide*dash*.56*step(.002,abs(reference-radius));
    c+=vec3(.18,.8,1.)*(line*(.52+.5*exp(-lag*6.))+wake*.73+tick*.48+ray*.32);
    gl_FragColor=vec4(c,1.);
  }`;
const glow = `
  varying vec2 disc;
  uniform float intensity;
  void main(){
    float r=length(disc);
    float halo=(exp(-r*5.4)*.37+exp(-abs(r-.145)*23.)*.40)*(1.-smoothstep(.7,1.,r));
    gl_FragColor=vec4(vec3(1.,.45,.13)*halo*intensity,1.);
  }`;

// Illustrative ocean world. Use world-space starlight, so the terminator
// stays normal to the star–planet vector even after rotating the view.
const planetVertex = `
  varying vec3 surface, n;
  void main(){
    surface=position;
    n=normalMatrix*normal;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const planetFragment = `
  varying vec3 surface, n;
  uniform highp sampler3D field;
  uniform vec3 lightDir;
  uniform float exposure;
  void main(){
    vec3 normal=normalize(n);
    vec3 p=normalize(surface);
    float mu=clamp(normal.z,0.,1.);
    float coast=texture(field,p*.12).r+.21*texture(field,p*.56).r;
    float clouds=texture(field,p*.26+vec3(0.,p.x*.045,.4)).r+.38*texture(field,p*.89).r;
    float day=max(0.,dot(normal,normalize(lightDir)));
    vec3 albedo=mix(vec3(.04,.39,.95),vec3(.16,.74,.53),smoothstep(.61,.69,coast));
    albedo=mix(albedo,vec3(.9,.96,1.),smoothstep(.77,.95,clouds));
    vec3 c=vec3(.012,.046,.12)+albedo*pow(day,.69)*exposure;
    c+=vec3(.25,.77,1.)*pow(1.-mu,2.55)*(.3+1.3*day);
    gl_FragColor=vec4(c,1.);
  }`;

export function createOrbitScene() {
  const scene = new T.Scene();
  scene.background = new T.Color(0x020815);
  const camera = new T.OrthographicCamera(-2,2,2,-2,.1,20);
  camera.position.z = 5;
  const plane = new T.Group();
  scene.add(plane);
  const star = new T.Mesh(new T.SphereGeometry(.149,64,40), photosphere());
  star.material.color.set(0xffab43);
  scene.add(star);

  function overlay(size, fragmentShader, uniforms) {
    return new T.Mesh(new T.PlaneGeometry(size,size),new T.ShaderMaterial({
      uniforms, vertexShader:vertex, fragmentShader, transparent:true,
      blending:T.AdditiveBlending, depthWrite:false, side:T.DoubleSide, forceSinglePass:true,
    }));
  }
  const halo = overlay(2,glow,{ intensity:{value:1} });
  scene.add(halo);
  const orbit = overlay(2.8,track,{
    radius:{value:1}, reference:{value:orbitRadius(1)}, angle:{value:0},
  });
  plane.add(orbit);
  const world = new T.Mesh(new T.SphereGeometry(.078,40,28), new T.ShaderMaterial({
    uniforms:{
      field:{value:star.material.uniforms.granules.value},
      lightDir:{value:new T.Vector3()}, exposure:{value:1},
    },
    vertexShader:planetVertex,fragmentShader:planetFragment,
  }));
  plane.add(world);
  const vertices = new Float32Array(3200*3), colors = new Float32Array(vertices.length);
  let seed = 387;
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0)/4294967296;
  for(let i=0;i<vertices.length;i+=3){
    vertices[i]=random()*12-6;
    vertices[i+1]=random()*8-4;
    vertices[i+2]=-4;
    const v=.015+random()**7*.48;
    colors[i]=v*.6; colors[i+1]=v*.75; colors[i+2]=v;
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  const stars=new T.Points(geometry,new T.PointsMaterial({vertexColors:true,size:1.25,sizeAttenuation:false}));
  scene.add(stars);
  let layout;
  return {
    resize(width,height,rect){
      layout={width,height,x:rect.left+rect.width/2,y:rect.top+rect.height/2,
        scale:Math.max(1, Math.min(rect.width,rect.height*1.16)/2.7)};
    },
    draw(renderer,{phase,years,au,lum,flux,tilt,yaw,zoom}){
      const {width,height,x,y,scale}=layout;
      const unit=scale*zoom;
      camera.left=-x/unit;
      camera.right=(width-x)/unit;
      camera.top=y/unit;
      camera.bottom=(y-height)/unit;
      camera.updateProjectionMatrix();
      stars.scale.setScalar(Math.max(width,height)/(unit*4));
      plane.rotation.set(tilt,0,yaw,'ZXY');
      const radius=orbitRadius(au), angle=phase*tau;
      orbit.material.uniforms.radius.value=radius;
      orbit.material.uniforms.angle.value=angle;
      star.material.uniforms.phase.value=years*6;
      halo.material.uniforms.intensity.value=lum**.36;
      world.position.set(radius*Math.cos(angle),radius*Math.sin(angle),0);
      world.rotation.y=years*3;
      world.getWorldPosition(world.material.uniforms.lightDir.value).negate().normalize();
      world.material.uniforms.exposure.value=T.MathUtils.clamp(flux**.25,.32,1.8);
      renderer.render(scene,camera);
    },
    dispose(){
      scene.traverse(obj=>{obj.geometry?.dispose();obj.material?.dispose();});
    },
  };
}
