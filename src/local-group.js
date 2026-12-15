import * as T from 'three';
import {groupMembers,toGroup} from './neighbors.js';

// All point clouds are generated in local units. Their centers alone come
// from the catalogue. Scale point sprites with apparent size, not distance.
function makeCloud(item,index){
  const spiral=item.kind==='spiral', cloud=item.kind==='cloud';
  const n=spiral?45000:cloud?8500:4700;
  const vertices=new Float32Array(n*3),colors=new Float32Array(n*3);
  let state=75+index*187;
  const rnd=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const rand=()=>rnd()+rnd()+rnd()-1.5;
  const arms=index===0?4:index===1?2:3;
  const shade=new T.Color();
  for(let i=0;i<n;i++){
    const bulge=spiral&&i<n*.19;
    const r=Math.pow(rnd(),bulge?2:.82)*(bulge ? .34 : 1);
    const a=(i%arms)*2*Math.PI/arms+Math.log(.21+r)*4.46+rand()*(i%4 ? .52 : 1.86);
    let x,y,z;
    if(spiral&&!bulge){
      x=r*Math.cos(a);z=r*Math.sin(a);y=rand()*(.073-.04*r)+.019*z*z;
    }else{
      x=r*rand();y=r*rand()*(cloud ? .48 : .62);z=r*rand()*(spiral ? 1 : .78);
      if(cloud){x+=.22*Math.sin(z*8+index);y+=.13*Math.cos(x*12+index);}
    }
    vertices.set([x,y,z],i*3);
    const hot=rnd();
    shade.set(bulge||(!cloud&&!spiral)||r<.18?0xffce90:
      hot<.15?0xff6396:hot<.35?0xefe5ff:hot<.7?0x61a4ff:0x9973ff);
    shade.multiplyScalar(.35+hot*.50);
    colors.set(shade.toArray(),i*3);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  const material=new T.ShaderMaterial({
    vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{span:{value:1}},
    vertexShader:`
      uniform float span;
      varying vec3 tint;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        float f=fract(sin(dot(position,vec3(73.,195.,19.)))*1191.);
        gl_PointSize=clamp(span*(.012+.048*pow(f,10.)),1.6,42.);
        tint=color*(.18+.82*f)*smoothstep(.01,.75,span*.04);
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        float halo=exp(-5.*r*r)+1.4*exp(-35.*r*r);
        gl_FragColor=vec4(tint,halo*.49);
      }`,
  });
  const mesh=new T.Points(geometry,material);
  mesh.scale.setScalar(item.radius);
  mesh.rotation.set(index===1?-.09:.21+index*.17,index*.37,index===1 ? .42 : -.23);
  mesh.position.fromArray(toGroup(item));
  return mesh;
}

export function makeLocal(root,reduce,invalidate,enter,resetZoom){
  const panel=root.querySelector('#lgPanel'),labels=root.querySelector('#lgLabels');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(47,1,.01,10000);
  scene.background=new T.Color(0x020713);
  const center=new T.Vector3(15,-180,165),focus=center.clone();
  const eye=new T.Vector3(),target=center.clone(),point=new T.Vector3();
  const picks=[],buttons=[],meshes=[];
  let selected=-1,travel,dist=2350;
  const list=panel.querySelector('div'),home=panel.querySelector('#lgHome');
  const prev=panel.querySelector('#lgPrev'),next=panel.querySelector('#lgNext');
  const perPage=8, pages=Math.ceil(groupMembers.length/perPage);
  let page=0;
  function showPage(n){
    page=T.MathUtils.clamp(n,0,pages-1);
    buttons.forEach((b,i)=>b.hidden=Math.floor(i/perPage)!==page);
    prev.disabled=page===0;next.disabled=page===pages-1;
    panel.querySelector('nav small').textContent=(page+1)+'/'+pages;
  }
  prev.onclick=()=>showPage(page-1);
  next.onclick=()=>showPage(page+1);
  function go(index,immediate=false){
    const item=groupMembers[index];
    selected=index;
    target.copy(item?meshes[index].position:center);
    const end=item?item.radius*4.1:2350;
    const wide=focus.distanceTo(target)*1.7;
    travel={from:focus.clone(),dist,end,wide,start:performance.now()};
    if(reduce.matches||immediate){travel=null;focus.copy(target);dist=end;}
    showPage(index<0?0:Math.floor(index/perPage));
    resetZoom();
    const info=panel.querySelector('output');
    info.textContent=item?
      item.name+'\n日心距离 '+(index===0?'约 '+item.d.toFixed(2):item.d+' ± '+item.error)+' kpc'+
      '\n银经 '+item.l+'° · 银纬 '+item.b+'°':
      '日心坐标 · 21 个星系\n选择名称或星系标记靠近';
    home.hidden=index!==0;
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
    panel.dataset.target=item?.id||'group';
    invalidate();
  }
  groupMembers.forEach((item,index)=>{
    const mesh=makeCloud(item,index);
    meshes.push(mesh);scene.add(mesh);
    const caption=document.createElement('button');
    caption.textContent=index===0?'银河系':item.id;
    caption.title=item.name;caption.dataset.member=item.id;
    const leader=document.createElement('i');
    labels.append(leader,caption);picks.push({caption,leader});
    const b=document.createElement('button');
    b.textContent=index<5?item.name:item.id;
    b.dataset.galaxy=item.id;b.title=item.name;
    list.append(b);buttons.push(b);
    b.onclick=caption.onclick=()=>go(index);
  });
  panel.querySelector('#lgAll').onclick=()=>go(-1);
  home.onclick=enter;
  const bg=new T.BufferGeometry(),pos=[];
  for(let i=0;i<16000;i++){
    const y=(i+.5)/8000-1,r=Math.sqrt(1-y*y);
    pos.push(4600*r*Math.cos(i*2.39996),4600*y,4600*r*Math.sin(i*2.39996));
  }
  bg.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  const stars=new T.Points(bg,new T.PointsMaterial({color:0xa1b9e2,size:1.58,transparent:true,opacity:.64,sizeAttenuation:false}));
  scene.add(stars);
  return {
    go,
    moving:()=>!!travel,
    render(renderer,view){
      if(travel){
        const t=T.MathUtils.smootherstep(performance.now()-travel.start,0,1650);
        // Pull back before crossing between widely separated targets.
        const from=travel.dist,to=travel.end,span=travel.wide;
        if(span>Math.min(from,to)*1.8){
          const peak=Math.max(from,to,span);
          const out=Math.log(peak/from),into=Math.log(peak/to);
          const mid=(out+.16)/(out+into+.32);
          const cross=T.MathUtils.smootherstep(t,Math.max(0,mid-.22),Math.min(1,mid+.22));
          focus.lerpVectors(travel.from,target,cross);
          dist=t<mid?from*Math.exp(out*t/mid):peak*Math.exp(-into*(t-mid)/(1-mid));
        }else{
          focus.lerpVectors(travel.from,target,t);
          dist=from*(to/from)**t;
        }
        if(t>=1)travel=null;
      }
      const w=root.clientWidth,h=root.clientHeight;
      camera.setViewOffset(w,h,135,0,w,h);
      eye.setFromSphericalCoords(dist/view.zoom,Math.PI/2-view.tilt,view.yaw);
      camera.position.copy(focus).add(eye);camera.lookAt(focus);
      camera.updateMatrixWorld();stars.position.copy(camera.position);
      const placed=[],desc=!root.querySelector('#thDesc').hidden;
      for(const [i,mesh] of meshes.entries()){
        const pixel=mesh.scale.x*renderer.domElement.height*1.15/camera.position.distanceTo(mesh.position);
        mesh.material.uniforms.span.value=pixel;
        point.copy(mesh.position).project(camera);
        const x=(1+point.x)*w/2,y=(1-point.y)*h/2;
        const {caption,leader}=picks[i];
        caption.hidden=leader.hidden=true;
        if(point.z< -1||point.z>1||x<55||x>w-346||y<95||y>h-104||i===selected)continue;
        for(const dy of [0,-43,43,-86,86]){
          const py=y+dy;
          if(py<95||py>h-104||desc&&x<w*.28&&py>h*.62||
            placed.some(([a,b])=>Math.abs(x-a)<110&&Math.abs(py-b)<41))continue;
          placed.push([x,py]);
          caption.hidden=false;
          caption.style.transform='translate('+Math.round(x)+'px,'+Math.round(py)+'px)';
          if(dy){
            leader.hidden=false;
            leader.style.cssText='left:'+x+'px;top:'+Math.min(y,py)+'px;height:'+Math.abs(dy)+'px';
          }
          break;
        }
      }
      renderer.render(scene,camera);
    },
    dispose(){
      for(const object of scene.children){object.geometry.dispose();object.material.dispose();}
    },
  };
}
