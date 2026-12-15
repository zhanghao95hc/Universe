import {Color, ShaderMaterial} from 'three';
import {turbulence} from './galaxy-detail.js';

// Project the same granulation pattern onto the unit sphere at every zoom.
export function photosphere(){
  const granules=turbulence();
  const color=new Color();
  const material=new ShaderMaterial({
    uniforms:{granules:{value:granules},tint:{value:color},phase:{value:0}},
    vertexShader:`
      varying vec3 pos,n,e;
      void main(){
        pos=position;
        n=normalMatrix*normal;
        vec4 v=modelViewMatrix*vec4(position,1.);
        e=-v.xyz;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      uniform highp sampler3D granules;
      uniform vec3 tint;
      uniform float phase;
      varying vec3 pos,n,e;
      void main(){
        float mu=clamp(dot(normalize(n),normalize(e)),0.,1.);
        vec3 p=normalize(pos);
        float level=1.-smoothstep(.01,.08,length(fwidth(p)));
        float a=phase*.018*(1.-.3*p.y*p.y);
        p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
        float region=texture(granules,p*.19).r;
        float plume=texture(granules,p*.63+region*.09+phase*.002).r;
        float cell=texture(granules,p*2.74+plume*.1+phase*.003).r;
        float grit=texture(granules,p*6.6+cell*.04).r;
        float spot=smoothstep(.73,.88,region+.11*(plume-.5));
        float flux=clamp(.48+level*(.61*(cell-.5)+.43*(grit-.5)+
          .67*(plume-.5)+.22*(region-.5)-spot*.55),0.,1.);
        vec3 c=tint*(.32+1.25*flux)+vec3(.82,.76,.69)*pow(flux,3.);
        c*=.26+.84*pow(mu,.43);
        c+=tint*.85*pow(1.-mu,16.);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  material.color=color;
  material.addEventListener('dispose',()=>granules.dispose());
  return material;
}
