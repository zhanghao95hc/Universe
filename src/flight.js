import * as T from 'three';
import {recordAt,galacticPc,distanceText,equatorial} from './flight-data.js';
import {createPointDwell,createDwell} from './navigation.js';
import {dwellMs} from './hand-settings.js';
import './flight.css';
import {photosphere} from './photosphere.js';

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt=(n,k=2)=>n.toLocaleString('zh-CN',{maximumFractionDigits:k});
const home=new T.Vector3(0,0,480);
const vertex=`
 attribute vec3 tint;
 attribute vec2 photometry;
 uniform float pixels;
 varying vec3 rgb;
 void main(){
   vec4 p=modelViewMatrix*vec4(position,1.);
   gl_Position=projectionMatrix*p;
   float light=clamp((21.-photometry.x*.1)*.115,.12,1.);
   float nearStar=clamp(8./max(1.,-p.z),0.,1.);
   gl_PointSize=pixels*(.75+light*1.25+nearStar*6.);
   rgb=tint*(.15+light*.73+nearStar);
 }`;
const fragment=`
 varying vec3 rgb;
 void main(){
   vec2 uv=gl_PointCoord*2.-1.;
   float r=dot(uv,uv);
   if(r>1.)discard;
   gl_FragColor=vec4(rgb,exp(-3.*r));
 }`;

export function mountFlight(viewport,{catalog,current,onStart,enter,close}){
  const dialog=document.createElement('dialog');
  dialog.id='flight';
  dialog.setAttribute('aria-label','自由飞行');
  dialog.innerHTML=`<canvas aria-label="近邻恒星三维飞行视野"></canvas>
    <div class="fl-top"><div><small>FLIGHT  /  GAIA DR3</small><strong>自由飞行</strong></div>
    <form><input type="search" aria-label="搜索飞行目标" placeholder="恒星系统或 Gaia DR3 编号"><button>定位</button></form>
    <button id="flightClose">退出飞行　×</button></div>
    <div id="flightReadout"></div><div id="flightMark" hidden></div>
    <aside><small id="flKind">NAVIGATION</small><h2 id="flName"></h2><div id="flStats"></div>
    <div class="fl-actions"><button id="flGo">自动巡航</button><button id="flEnter">进入系统</button></div></aside>
    <div class="fl-bottom"><div id="flightLoad" role="status"></div><div class="fl-actions">
    <button id="flPrior">上个位置</button><button id="flHome">初始视角</button><button id="flSample">已匹配恒星</button>
    <button id="flStop">停止</button><button id="flRetry" hidden>重新加载</button></div>
    <span>拖动转向 · 滚轮前进 / 后退 · WASD 移动 · 空格刹停　|　食指停留巡航 · 剪刀手停止</span></div>
    <i id="flPointer" hidden></i>`;
  viewport.append(dialog);
  const el=s=>dialog.querySelector(s),canvas=el('canvas'),mark=el('#flightMark'),pointer=el('#flPointer');
  const camera=new T.PerspectiveCamera(58,1,.000001,100000);
  camera.rotation.order='YXZ';
  const scene=new T.Scene(),matrix=new T.Matrix4(),keys=new Set(),history=[];
  let renderer,worker,cloud,data,target,cruise,epoch=0,raf,prev,down,drag,dirty,step=1;
  let speed=0,selected=-1,aim,request=0,lastPick=0,lastDraw=0,shoot,resetHold;
  const status=s=>el('#flightLoad').textContent=s;
  const body=new T.Mesh(new T.SphereGeometry(1,48,32),photosphere());
  const halo=new T.Sprite(new T.SpriteMaterial({blending:T.AdditiveBlending,depthWrite:false}));
  const image=document.createElement('canvas');image.width=image.height=128;
  const ctx=image.getContext('2d'),grad=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [r,a] of [[0,1],[.13,.88],[.29,.23],[.54,.055],[1,0]])grad.addColorStop(r,'rgba(255,255,255,'+a+')');
  ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);halo.material.map=new T.CanvasTexture(image);
  scene.add(body,halo);
  function snapshot(){
    if(history.length===12)history.shift();
    history.push({p:camera.position.clone(),q:camera.quaternion.clone(),target});
    el('#flPrior').disabled=false;
  }
  function stop(){
    cruise=null;speed=0;keys.clear();el('#flGo').textContent='自动巡航';dirty=true;
  }
  function hostTarget(h){
    const position=h?galacticPc(h.position):new T.Vector3();
    return {position,host:h?.name||'太阳系',system:h?.id||'solar',...equatorial(position)};
  }
  function choose(item){
    stop();target=item;
    const h=item.host && catalog()?.hosts.get('exo:'+item.host);
    const d=item.position.length();
    const color=item.bp==null?0xffd387:item.bp>1.9?0xff8d57:item.bp<.55?0xa5d9ff:0xffde9e;
    body.material.color.set(color);halo.material.color.set(color);
    el('#flKind').textContent=item.id?'GAIA DR3  /  恒星样本':'NASA  /  行星系统';
    el('#flName').textContent=item.host || 'Gaia DR3 '+item.id;
    el('#flStats').textContent=[
      item.id && item.host && 'DR3 '+item.id,
      d>0?'距太阳 '+fmt(d*3.26156)+' 光年':'日心坐标原点',
      d>0 && '赤经 '+fmt(item.ra,3)+'°　赤纬 '+fmt(item.dec,3)+'°',
      item.id && 'G '+fmt(item.g)+' 等　BP−RP '+(item.bp==null?'未知':fmt(item.bp)),
      h && '已确认行星 '+h.planets.length+' 颗',
      h?.teff && '恒星温度 '+fmt(h.teff)+' K',
      !h && !item.system && '本地未匹配行星系统',
      '恒星外观与半径为示意'
    ].filter(Boolean).join('\n');
    el('#flEnter').hidden=!h && !item.system;
    body.position.copy(item.position);halo.position.copy(item.position);
    mark.hidden=false;
  }
  function reset(){
    stop();camera.position.copy(home);camera.rotation.set(0,0,0,'YXZ');choose(hostTarget(null));
  }
  function fly(item=target){
    snapshot();choose(item);
    const dir=item.position.clone().sub(camera.position);
    if(dir.length()<.00002)dir.set(0,0,-1);
    dir.normalize();
    const dest=item.position.clone().addScaledVector(dir,-.000012);
    const q=camera.quaternion.clone();
    camera.lookAt(item.position);
    const to=camera.quaternion.clone();
    camera.quaternion.copy(q);
    cruise={from:camera.position.clone(),dest,dir,q,to,t:performance.now(),length:camera.position.distanceTo(item.position)};
    el('#flGo').textContent='结束巡航';
    if(reduced()){camera.position.copy(dest);camera.quaternion.copy(to);stop();}
  }
  function move(x,y,z){
    stopCruise();
    const scale=T.MathUtils.clamp(camera.position.distanceTo(target.position),.00005,450);
    camera.translateX(x*scale);camera.translateY(y*scale);camera.translateZ(z*scale);
    if(camera.position.length()>60000)camera.position.setLength(60000);
  }
  function turn(x,y){
    stop();camera.rotation.y-=x;
    camera.rotation.x=T.MathUtils.clamp(camera.rotation.x-y,-1.565,1.565);
  }
  function resize(){
    if(!dialog.open||!renderer)return;
    const w=dialog.clientWidth,h=dialog.clientHeight;
    if(!w||!h)return;
    camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);dirty=true;
  }
  function tick(now){
    if(!dialog.open||!renderer)return;
    raf=requestAnimationFrame(tick);
    const dt=Math.min(.05,(now-prev)*.001);prev=now;
    if(keys.size){
      const pressed=k=>Number(keys.has(k));
      move((pressed('d')-pressed('a'))*dt,0,(pressed('s')-pressed('w'))*dt);

    }
    if(cruise){
      const t=Math.min(1,(now-cruise.t)/4300);
      const a=T.MathUtils.smoothstep(t,0,.28);
      camera.quaternion.slerpQuaternions(cruise.q,cruise.to,a);
      const travel=T.MathUtils.smoothstep(t,.16,1);
      const remaining=Math.max(.000012,cruise.length)*Math.pow(.000012/Math.max(.000012,cruise.length),travel);
      const last=camera.position.distanceTo(target.position);
      camera.position.copy(target.position).addScaledVector(cruise.dir,-remaining);
      speed=Math.abs(last-remaining)/Math.max(dt,.001);
      dirty=true;
      if(t>=1){camera.position.copy(cruise.dest);stop();}
    }
    const stride=cloud&&(cruise||keys.size||drag)?4:1;
    const closeup=camera.position.distanceToSquared(target.position)<1e-8;
    if(!dirty && stride===step && !(closeup&&!reduced()&&now-lastDraw>50))return;
    if(now-lastDraw<24)return;
    dirty=false;lastDraw=now;
    if(cloud&&stride!==step){
      step=stride;
      cloud.geometry.setDrawRange(0,Math.ceil(data.ids.length/step));
    }
    const r=camera.position.distanceTo(target.position);
    const size=Math.max(.0000018,r*.004);
    body.material.uniforms.phase.value=reduced()?0:now/1000;
    body.scale.setScalar(size);halo.scale.setScalar(size*10);
    renderer.render(scene,camera);
    const p=target.position.clone().project(camera);
    mark.hidden=Math.abs(p.x)>1||Math.abs(p.y)>1||p.z>1||p.z< -1||r<.00003;
    mark.style.left=(50+50*p.x)+'%';mark.style.top=(50-50*p.y)+'%';
    el('#flightReadout').textContent='日心 XYZ / pc　'+camera.position.toArray().map(n=>fmt(n,3)).join('   ·   ')+
      '\n距目标 '+distanceText(r)+'　'+(cruise?'巡航 '+distanceText(speed)+'/s':'手动飞行');
  }
  function select(i,go){
    const rec=data&&recordAt(data,i);
    if(!rec)return;
    selected=i;
    if(go)fly(rec);else if(target.id!==rec.id)choose(rec);
  }
  function pick(x,y,click=false){
    if(!data||cruise||drag||keys.size)return;
    const now=performance.now();
    if(!click&&now-lastPick<80)return;
    lastPick=now;
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const id=++epoch;
    if(click)request=id;
    worker.postMessage({epoch:id,pick:[matrix.toArray(),canvas.clientWidth,canvas.clientHeight,x,y,step,click?20:10]});
  }
  function clearData(){
    worker?.terminate();worker=null;data=null;
    if(cloud){scene.remove(cloud);cloud.geometry.dispose();cloud.material.dispose();cloud=null;}
  }
  function load(){
    clearData();step=1;selected=-1;
    status('校验 Gaia DR3 离线星表…');
    el('#flSample').disabled=true;el('#flRetry').hidden=true;
    worker=new Worker(new URL('./flight-worker.js',import.meta.url),{type:'module'});
    function failed(){
      clearData();status('Gaia 读取失败 · 可继续按系统名称导航');el('#flRetry').hidden=false;
    }
    worker.onerror=failed;
    worker.postMessage({start:true});
    worker.onmessage=({data:m})=>{
      if(m.error)return failed();
      if(m.progress)return status('解码星区 '+m.progress+' / '+m.total);
      if(m.ready){
        data=m;
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.BufferAttribute(m.xyz,3));
        geo.setAttribute('photometry',new T.BufferAttribute(m.mag,2));
        geo.setAttribute('tint',new T.BufferAttribute(m.color,3,true));
        const order=new Uint32Array(m.ids.length);
        let n=0;
        for(let k=0;k<4;k++)for(let i=k;i<order.length;i+=4)order[n++]=i;
        geo.setIndex(new T.BufferAttribute(order,1));
        cloud=new T.Points(geo,new T.ShaderMaterial({
          uniforms:{pixels:{value:renderer.getPixelRatio()}},vertexShader:vertex,fragmentShader:fragment,
          depthWrite:false,transparent:true,blending:T.AdditiveBlending
        }));
        cloud.frustumCulled=false;scene.add(cloud);dirty=true;
        el('#flSample').disabled=false;
        status('已加载 '+m.ids.length.toLocaleString('zh-CN')+' 颗 · 太阳附近 500 pc 样本');
      }else if(m.lookup){
        if(m.found>=0)select(m.found,true);
        else status('此 DR3 编号不在本地样本中');
      }else if(!cruise && (m.epoch===epoch || m.epoch===request)){
        if(m.selected<0){selected=-1;return;}
        select(m.selected,m.epoch===request);
      }
    };
  }
  el('form').onsubmit=e=>{
    e.preventDefault();
    const raw=el('input').value.trim(),id=raw.replace(/^gaia\s*dr3\s*/i,'');
    if(/^\d{12,20}$/.test(id)){
      if(!data)return status('请等待星表完成加载');
      worker.postMessage({lookup:id});return;
    }
    if(/^(太阳系?|sun|sol)$/i.test(raw))return fly(hostTarget(null));
    const h=raw&&catalog()?.search(raw).find(h=>h.position);
    if(!h)return status('未找到带三维坐标的目标');
    fly(hostTarget(h));
  };
  let sample=0;
  el('#flSample').onclick=()=>{
    const names=Object.keys(data.links);
    worker.postMessage({lookup:names[sample++%names.length]});
  };
  el('#flGo').onclick=()=>cruise?stop():fly();
  el('#flPrior').onclick=()=>{
    const s=history.pop();if(!s)return;
    choose(s.target);camera.position.copy(s.p);camera.quaternion.copy(s.q);
    el('#flPrior').disabled=!history.length;
  };
  el('#flStop').onclick=stop;
  el('#flHome').onclick=()=>{snapshot();reset();};
  el('#flRetry').onclick=load;
  el('#flEnter').onclick=()=>{
    const id=target.system||catalog()?.hosts.get('exo:'+target.host)?.id;
    if(id){dialog.close();enter(id);}
  };
  el('#flightClose').onclick=()=>dialog.close();
  function localPoint(e){
    const b=canvas.getBoundingClientRect();
    return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height];
  }
  canvas.onpointerdown=e=>{down=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{
    if(!down)return;
    if(Math.hypot(e.clientX-down[0],e.clientY-down[1])>3)drag=true;
    if(drag)turn(e.movementX*.004,e.movementY*.004);
  };
  canvas.onpointerup=e=>{
    if(!drag&&down)pick(...localPoint(e),true);
    down=null;drag=false;
  };
  canvas.onpointercancel=()=>{down=null;drag=false;};
  canvas.onwheel=e=>{e.preventDefault();move(0,0,.18*Math.sign(e.deltaY));};
  dialog.addEventListener('keydown',e=>{
    if(e.target===el('input'))return;
    const k=e.key.toLowerCase();
    if(k===' '){stop();e.preventDefault();}
    if(['w','s','a','d'].includes(k)){stopCruise();keys.add(k);e.preventDefault();}
  });
  function stopCruise(){if(cruise)stop();}
  dialog.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  function blur(){keys.clear();drag=false;down=null;}
  window.addEventListener('blur',blur);
  window.addEventListener('resize',resize);
  function quit(){
    cancelAnimationFrame(raf);blur();stop();clearData();
    aim=null;request=0;epoch++;
    history.length=0;pointer.hidden=true;
    close();
  }
  dialog.onclose=()=>{if(!dialog.open)quit();};
  const trigger=document.getElementById('launchFlight');
  trigger.onclick=()=>{
    if(dialog.open)return;
    if(worker||cloud)quit();
    onStart();dialog.showModal();el('#flightClose').focus();
    shoot=createPointDwell(dwellMs());resetHold=createDwell(700);
    renderer??=new T.WebGLRenderer({canvas,antialias:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setClearColor(0x010610);
    reset();resize();load();
    el('#flPrior').disabled=true;
    if(current()?.position){
      choose(hostTarget(current()));
      camera.position.copy(target.position).add(new T.Vector3(0,0,1.5));
    }
    prev=performance.now();raf=requestAnimationFrame(tick);
  };
  function hand(modal,e){
    if(modal!==dialog)return false;
    if(e?.type!=='reset')resetHold.clear();
    if(!e||e.type==='unknown'){
      if(!shoot.pause(e?.now??performance.now()))pointer.hidden=true;
      return true;
    }
    const {type,x,y,dx,dy,now}=e;
    pointer.hidden=type!=='point';
    if(type==='point'){
      const b=dialog.getBoundingClientRect();
      pointer.style.left=x*100+'%';pointer.style.top=y*100+'%';
      const control=document.elementFromPoint(b.left+x*b.width,b.top+y*b.height)?.closest('button:enabled');
      if(!control&&!cruise){
        if(!aim||Math.hypot(x-aim.x,y-aim.y)>.012){
          aim={x,y};selected=-1;pick(x,y,true);request=0;
        }else if(selected<0)pick(x,y);
      }else aim=null;
      const key=control || (!cruise&&selected>=0?'star:'+selected:null);
      const state=shoot.tick(key,now,{x,y,width:b.width,height:b.height,control:true});
      pointer.style.setProperty('--part',state.progress*360+'deg');
      if(state.fire){
        if(control)control.click();
        else {select(selected,true);selected=-1;aim=null;}
      }
    }else{
      aim=null;shoot.clear();
      if(type==='reset'&&resetHold.tick('stop',now).fire)stop();
      if(dx||dy){
        if(type==='open')turn(dx*3,dy*3);
        if(type==='zoom')move(0,0,dy*4);
        if(type==='fist')move(-dx,dy,0);
      }
    }
    return true;
  }
  return {hand,active:()=>dialog.open,dispose(){
    dialog.onclose=null;
    if(renderer){quit();renderer.dispose();renderer=null;}
    window.removeEventListener('resize',resize);window.removeEventListener('blur',blur);
    body.geometry.dispose();body.material.dispose();halo.material.map.dispose();halo.material.dispose();dialog.remove();
  }};
}
