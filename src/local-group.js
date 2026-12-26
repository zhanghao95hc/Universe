import * as T from 'three';
import {groupMembers} from './neighbors.js';
import {makeCloud} from './group-cloud.js';

// Try both sides before lengthening the connector. Only the text can move,
// never the marker at the projected catalog position.
const offsets=[
  [0,0],[23,0],[0,-42],[0,42],[36,-42],[36,42],[54,0],[0,-84],[0,84],
  [56,-84],[56,84],[82,-42],[82,42],[100,0],[100,-84],[100,84],
];
function placeLabel(pick,width,bounds,description,placed,anchors){
  const {caption,leader,x,y}=pick;
  const size=29+width;
  leader.hidden=false;
  const origin='translate('+x+'px,'+y+'px)';
  leader.style.transform=origin;
  leader.style.width='0px';
  for(const [dx,dy] of offsets){
    for(const side of [1,-1]){
      const px=x+side*dx,py=y+dy;
      const left=side>0?px-9:px+9-size,right=left+size;
      if(left<bounds.left||right>bounds.right||py<bounds.top+18||py>bounds.bottom-18||
        description&&left<description.right+8&&py>description.top-20&&py<description.bottom+20||
        placed.some(b=>left<b.right+7&&right>b.left-7&&Math.abs(py-b.y)<40)||
        anchors.some(a=>a.visible&&a!==pick&&Math.abs(py-a.y)<16&&a.x>left-4&&a.x<right+4))continue;
      placed.push({left,right,y:py});
      caption.hidden=false;
      caption.classList.toggle('west',side<0);
      caption.classList.toggle('shifted',!!(dx||dy));
      caption.style.transform='translate('+px+'px,'+py+'px)';
      if(dx||dy){
        leader.style.width=Math.hypot(dx,dy)+'px';
        leader.style.transform=origin+' rotate('+Math.atan2(dy,side*dx)+'rad)';
      }
      return;
    }
  }
}

export function makeLocal(root,reduce,invalidate,enter,resetZoom){
  const panel=root.querySelector('#lgPanel'),labels=root.querySelector('#lgLabels');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(47,1,.01,10000);
  scene.background=new T.Color(0x020713);
  // Balance the northern Leo A and southern WLM at the initial camera angle.
  const center=new T.Vector3(15,-38,165),focus=center.clone();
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
    caption.setAttribute('aria-label',item.name);
    const leader=document.createElement('i');
    leader.title=item.name;
    labels.append(leader,caption);picks.push({caption,leader});
    const b=document.createElement('button');
    b.textContent=index<5?item.name:item.id;
    b.dataset.galaxy=item.id;b.title=item.name;
    list.append(b);buttons.push(b);
    leader.onclick=b.onclick=caption.onclick=()=>go(index);
  });
  panel.querySelector('#lgAll').onclick=()=>go(-1);
  home.onclick=enter;
  const bg=new T.BufferGeometry(),pos=new Float32Array(32000*3),colors=new Float32Array(pos.length);
  let seed=3171;
  const random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  for(let i=0;i<pos.length;i+=3){
    const y=random()*2-1,r=Math.sqrt(1-y*y),a=random()*2*Math.PI;
    pos[i]=4600*r*Math.cos(a);pos[i+1]=4600*y;pos[i+2]=4600*r*Math.sin(a);
    const v=.014+random()**6*.72;
    colors[i]=v*.58;colors[i+1]=v*.7;colors[i+2]=v;
  }
  bg.setAttribute('position',new T.BufferAttribute(pos,3));
  bg.setAttribute('color',new T.BufferAttribute(colors,3));
  const stars=new T.Points(bg,new T.PointsMaterial({vertexColors:true,size:1.35,transparent:true,opacity:.7,sizeAttenuation:false}));
  scene.add(stars);
  let bounds,description;
  function resize(){
    const w=root.clientWidth,h=root.clientHeight;
    bounds=root.querySelector('#lgWindow').getBoundingClientRect();
    const desc=root.querySelector('#thDesc');
    description=desc.hidden?null:desc.getBoundingClientRect();
    // Fit both projection and labels to the available space. Portrait devices
    // keep a full view of the target above the controls instead of behind them.
    const span=Math.max(1,Math.min(bounds.height*1.18,bounds.width*1.08));
    camera.fov=2*Math.atan(Math.tan(47*Math.PI/360)*h/span)*180/Math.PI;
    camera.setViewOffset(w,h,(w-bounds.width)/2-bounds.left,(h-bounds.height)/2-bounds.top,w,h);
  }
  return {
    go,resize,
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
      eye.setFromSphericalCoords(dist/view.zoom,Math.PI/2-view.tilt,view.yaw);
      camera.position.copy(focus).add(eye);camera.lookAt(focus);
      camera.updateMatrixWorld();stars.position.copy(camera.position);
      const placed=[];
      for(const [i,mesh] of meshes.entries()){
        const pixel=mesh.scale.x*renderer.domElement.height*camera.projectionMatrix.elements[5]*.5/camera.position.distanceTo(mesh.position);
        mesh.material.uniforms.span.value=pixel;
        point.copy(mesh.position).project(camera);
        const x=Math.round((1+point.x)*w/2),y=Math.round((1-point.y)*h/2);
        const pick=picks[i];
        pick.caption.hidden=pick.leader.hidden=true;
        pick.x=x;pick.y=y;
        pick.visible=point.z>=-1&&point.z<=1&&x>=bounds.left+6&&x<=bounds.right-6&&
          y>=bounds.top+6&&y<=bounds.bottom-6&&i!==selected;
      }
      for(const [i,pick] of picks.entries()){
        if(!pick.visible)continue;
        const width=i===0?42:pick.caption.textContent.length*(w<=740?7:9);
        placeLabel(pick,width,bounds,description,placed,picks);
      }
      renderer.render(scene,camera);
    },
    dispose(){
      for(const object of scene.children){object.geometry.dispose();object.material.dispose();}
    },
  };
}
