import * as T from 'three';
import {turbulence} from './galaxy-detail.js';

// Normalized image plane, in units of half the height. All three scenes
// are qualitative models. In particular, disk images are not geodesics.
const optics=`
uniform float time, yaw, tilt, zoom, aspect;
uniform int mode;
uniform highp sampler3D field;
varying vec2 uv0;
mat2 rot(float t){return mat2(cos(t),sin(t),-sin(t),cos(t));}
float sample3(vec3 v){return texture(field,v).r;}
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
vec3 stars(vec2 xy,float n,float threshold){
  vec2 cell=xy*n;
  vec2 id=floor(cell);
  vec2 f=fract(cell)-.7*vec2(hash(id*1.7),hash(id+17.))-.15;
  float h=hash(id);
  float r=length(f);
  float flux=pow(h,14.);
  float intensity=exp(-r*r*threshold)+flux*.36*exp(-r*11.);
  return mix(vec3(.44,.69,1.),vec3(1.,.78,.62),hash(id-8.))*intensity*flux;
}
vec3 dustSky(vec2 v){
  v+=.16*vec2(yaw,tilt);
  float fog=sample3(vec3(v*.17,.24))+.5*sample3(vec3(v*.61,.53));
  return vec3(.008,.018,.046)+vec3(.033,.071,.14)*pow(fog,3.)+
    stars(v,99.,29.)*.72+stars(v,17.,1000.)*1.6;
}
vec3 filament(float r,float a,float offset){
  float k=1./(.5+r*r);
  vec3 p=vec3(r*1.6,cos(a+time*k+yaw)*.073,sin(a+time*k+yaw)*.073+offset);
  float grain=sample3(p)+.48*sample3(p*2.8)+.21*sample3(p*6.8);
  float width=exp(-3.9*abs(r-.28));
  float f=width*(.24+1.28*grain*grain)*smoothstep(-.02,.2,r);
  f*=.95+.59*cos(a)*cos(tilt);
  return vec3(1.,.35,.073)*f+vec3(.32,.48,.32)*pow(f,2.);
}
vec3 shadow(vec2 v){
  vec2 p=v/.318;
  float r=max(length(p),.0001);
  float a=atan(p.y,p.x);
  float s=sin(tilt);
  float y=s<0.?-p.y:p.y;
  float b=abs(s);
  vec3 col=dustSky(v*(1.-.8/(r*r+.32)));
  float u=length(vec2(p.x,y/(.08+b)));
  // Front side crosses the silhouette. The two arcs map the disk far side.
  float back=length(vec2(p.x,y*(1.05-.34*b)))-1.;
  float arc=mix(.52,1.,smoothstep(-.28,.3,y));
  float ridge=back/(.48+arc*.76);
  col+=filament(ridge,a,.5)*arc*smoothstep(.0,.5,abs(y)+b);
  col+=vec3(.94,.30,.095)*(.3+.19*cos(a))*exp(-2.*abs(r-1.18));
  col*=smoothstep(.973,1.003,r);
  col+=vec3(1.,.62,.27)*(1.45*exp(-167.*abs(r-1.))+.34*exp(-36.*abs(r-1.03)));
  float vPlane=(u-1.33)/2.62;
  float nearSide=(1.-smoothstep(-.18,.12,y))*smoothstep(1.12,1.78,u);
  col+=filament(vPlane,atan(y/(.08+b),p.x),.1)*nearSide*1.46;
  col+=vec3(.84,.22,.06)*.21*exp(-5.8*abs(y+.26))*exp(-.39*abs(p.x));
  return col;
}
vec3 pulsar(vec2 p){
  vec3 axis=vec3(.58*cos(time*.93+yaw),.815,.58*sin(time*.93+yaw));
  axis.yz=rot(tilt)*axis.yz;
  float r=length(p);
  float h=dot(p,normalize(axis.xy));
  float w=length(p-normalize(axis.xy)*h);
  vec3 ice=vec3(.14,.60,1.35);
  float beam=w/(.019+abs(h)*.13);
  vec3 c=dustSky(p)+ice*(.35*exp(-2.65*r)+1.27*exp(-12.*abs(r-.137)));
  float spark=.87+.13*sin(31.*h-time*3.);
  c+=ice*(.56*exp(-beam*beam)+1.65*exp(-8.*beam*beam))*exp(-1.5*abs(h))*spark;
  c+=vec3(.54,.22,.84)*exp(-2.6*abs(p.x)-4.9*abs(p.y));
  c+=vec3(.35,.65,1.)*exp(-65.*abs(p.y)-2.3*abs(p.x));
  if(r<.136){
    vec3 n=vec3(p/.136,sqrt(max(0.,1.-r*r/.018496)));
    float cap=pow(abs(dot(n,axis)),9.);
    float f=sample3(n*.39+time*.009)+.44*sample3(n*3.);
    c=ice*(.7+.95*f+cap)+vec3(1.8,1.82,2.3)*(n.z*.74+.3*f+cap);
  }
  return c;
}
vec3 nebula(vec2 v){
  vec3 sum=vec3(0.);
  float trans=1.;
  vec3 origin=vec3(v,0.);
  vec3 view=vec3(0.,0.,1.);
  origin.yz=rot(-tilt)*origin.yz; view.yz=rot(-tilt)*view.yz;
  origin.xz=rot(yaw)*origin.xz; view.xz=rot(yaw)*view.xz;
  float j=hash(gl_FragCoord.xy);
  for(int i=0;i<30;i++){
    vec3 p=origin+view*((float(i)+j)*.076-1.14);
    vec3 q=p*.21+vec3(.15,.32,.5);
    float a=sample3(q+time*.0009);
    float b=sample3(q*3.2+.12*a);
    float noise=.6*a+.31*b+.14*sample3(9.*q+.06*b)+.063*sample3(18.*q+.034*a);
    float r=length(p*vec3(.76,1.16,1.));
    float rim=r-.56+1.28*(noise-.55);
    float shell=exp(-5.2*abs(rim));
    float density=clamp((1.26-r)*1.5,0.,1.)*shell;
    vec3 tint=mix(vec3(.08,.76,1.5),vec3(1.5,.23,.072),
      smoothstep(-.24,.42,p.x-p.y*.62+.73*(a-.5)));
    tint=mix(tint,vec3(.5,.18,1.25),smoothstep(.1,.27,rim));
    float dust=smoothstep(.56,.83,noise);
    float light=exp(-31.*abs(rim))+.23;
    sum+=trans*tint*(.04+light*.41)*density*(1.-dust);
    trans*=exp(-density*(.1+dust*.89));
  }
  return sum+trans*(dustSky(v)*1.7+stars(v,9.,2200.)*4.);
}
void main(){
  vec2 v=(uv0-.5)*vec2(aspect,1.)*2./zoom;
  vec3 color;
  if(mode==0)color=shadow(v);
  else if(mode==1)color=pulsar(v);
  else color=nebula(v);
  color=1.-exp(-color*1.28);
  color*=1.-.43*dot(uv0-.5,uv0-.5);
  gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(.87)),1.);
}`;

// Dipole field lines in magnetic coordinates, r = L sin²(theta).
export function dipole(L,theta,azimuth){
  const r=L*Math.sin(theta)**2;
  return [r*Math.sin(theta)*Math.cos(azimuth),r*Math.cos(theta),r*Math.sin(theta)*Math.sin(azimuth)];
}
export function makeOptics(){
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-1,1,1,-1,.01,20);
  camera.position.z=5;
  const field=turbulence();
  const uniforms={field:{value:field}};
  for(const k of ['mode','time','yaw','tilt','zoom','aspect'])uniforms[k]={value:0};
  const mat=new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 uv0;
      void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:optics,
  });
  const screen=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  screen.frustumCulled=false;
  const points=[];
  for(let i=0;i<12;i++)for(const L of [.38,.61,.87,1.16]){
    const a=Math.asin(Math.sqrt(.136/L));
    for(let k=0;k<64;k++)for(let d=0;d<=1;d++)
      points.push(...dipole(L,a+(Math.PI-2*a)*(k+d)/64,i*Math.PI/6));
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  const lines=new T.LineSegments(geo,new T.LineBasicMaterial({
    color:0x589eff,transparent:true,opacity:.29,blending:T.AdditiveBlending,depthWrite:false,
  }));
  lines.rotation.z=-.619;
  const spin=new T.Group(),pole=new T.Group();
  spin.add(lines);pole.add(spin);scene.add(screen,pole);
  return {
    render(renderer,values){
      for(const [k,v] of Object.entries(values))uniforms[k].value=v;
      pole.visible=values.mode===1;
      const w=values.aspect/values.zoom;
      camera.left=-w;camera.right=w;camera.top=1/values.zoom;camera.bottom=-camera.top;
      camera.updateProjectionMatrix();
      spin.rotation.y=-values.time*.93-values.yaw;
      pole.rotation.x=values.tilt;
      renderer.render(scene,camera);
    },
    dispose(){
      screen.geometry.dispose();mat.dispose();field.dispose();lines.material.dispose();geo.dispose();
    },
  };
}
