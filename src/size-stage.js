import * as T from 'three';

export function sizeStage(dialog,panel,planets,ratios,maps) {
  const canvas=document.createElement('canvas'),labels=document.createElement('div');
  canvas.id='labSpace';
  labels.id='labSizeLabels';
  const note=document.createElement('p');
  note.textContent='真实相对直径 · 间隔与表面示意 · 不显示限值和未知半径 · 张掌移动或拖动同步旋转';
  panel.append(canvas,labels,note);
  const r=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  const n=planets.length,scene=new T.Scene(),camera=new T.OrthographicCamera(-n,n,1,-1,.01,20);
  camera.position.z=5;
  const light=new T.DirectionalLight(0xfff4e4,3);
  light.position.set(-4,2,4);
  scene.add(light,new T.HemisphereLight(0xbadaff,0x554433,1.15));
  const geo=new T.SphereGeometry(1,64,48),meshes=[],loader=new T.TextureLoader();
  let disposed=false;
  const draw=()=>{if(!disposed)r.render(scene,camera);};
  planets.forEach((p,i)=>{
    const label=document.createElement('span');
    label.textContent=p.name+' · '+(ratios[i]?p.radius.toLocaleString('zh-CN')+' R⊕':'无有效值');
    labels.append(label);
    if(!ratios[i])return;
    const name=maps[p.address.focus];
    const map=name?loader.load('/solar/2k_'+name+'.jpg',draw):null;
    if(map)map.colorSpace=T.SRGBColorSpace;
    const ball=new T.Mesh(geo,new T.MeshStandardMaterial({map,color:map?0xffffff:[0x8fd0e2,0xffb055,0xee9e92,0xa5baff,0x82d7d0][i]}));
    ball.position.x=2*i-n+1;
    ball.scale.setScalar(.9*ratios[i]);
    ball.rotation.y=-1;
    scene.add(ball);meshes.push(ball);
  });
  const resize=new ResizeObserver(()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h || disposed)return;
    camera.top=n*h/w;camera.bottom=-camera.top;
    const scale=Math.min(1,camera.top);
    meshes.forEach(m=>{m.userData.radius??=m.scale.x;m.scale.setScalar(m.userData.radius*scale);});
    camera.updateProjectionMatrix();
    r.setPixelRatio(Math.min(2,devicePixelRatio));r.setSize(w,h,false);draw();
  });
  resize.observe(canvas);
  function rotate(x,y){
    if(!Number.isFinite(x+y))return;
    for(const m of meshes){m.rotateOnWorldAxis(new T.Vector3(0,1,0),x);m.rotateOnWorldAxis(new T.Vector3(1,0,0),y);}
    draw();
  }
  const spin=e=>rotate(e.detail.dx*6,e.detail.dy*6);
  dialog.addEventListener('spin',spin);
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))rotate(e.movementX*.014,e.movementY*.014);};
  return ()=>{
    disposed=true;
    resize.disconnect();dialog.removeEventListener('spin',spin);
    geo.dispose();
    meshes.forEach(m=>{m.material.map?.dispose();m.material.dispose();});
    r.dispose();r.forceContextLoss();
  };
}
