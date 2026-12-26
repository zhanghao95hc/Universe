import {WebGLRenderer,MathUtils} from 'three';
import {makeOptics} from './theater-optics.js';
import {createDwell} from './navigation.js';
import {makeLocal} from './local-group.js';
import {mountBench} from './orbit-bench.js';
import {bindViewGestures} from './view-gestures.js';
import {watchContext} from './render-recovery.js';
import './theater.css';

const subjects=[
  ['黑洞','事件视界之影','EVENT HORIZON','拖动到侧面，看吸积盘背面的光如何绕过黑洞，在暗影上方形成弧线。亮度差异示意相对论性集束效应。'],
  ['脉冲星','转动的宇宙灯塔','PULSAR','倾斜的磁轴随中子星自转。只有当辐射束扫过观测者的方向，才会接收到周期性脉冲。这里放慢了转速。'],
  ['星云','尘埃与辉光','STELLAR NURSERY','转动云团，观察前景暗尘如何遮挡后方气体。色彩用来区分不同区域，画面展示体积发光与吸收。'],
  ['本星系群','银河系的邻居','LOCAL GROUP','位置取自 McConnachie (2012) 表 2，银河系中心沿用主星图原点。1 kpc 约为 3,262 光年。形状、大小、朝向及背景星点为示意。'],
  ['轨道实验','轨道与光照','ORBIT LAB','圆轨道演示，忽略行星质量。恒星质量和光度独立可调。轨距经压缩，8 秒代表 1 年。'],
];
export function mountTheater(viewport,{onStart,close,enter}){
  const root=document.createElement('dialog');
  root.id='theater';root.setAttribute('aria-label','天象剧场');
  root.innerHTML=`
    <canvas aria-label="可旋转的天象示意"></canvas>
    <div class="th-head"><strong>天象剧场 <small> / UNIVERSE</small></strong>
      <nav>${subjects.map(([name],i)=>'<button data-show="'+i+'">'+name+'</button>').join('')}</nav>
      <button id="thExit">退出　×</button></div>
    <div id="lgWindow" hidden></div><div id="lgLabels" hidden></div>
    <aside id="lgPanel" hidden><small>LOCAL GROUP　/　KPC</small><output></output>
      <button id="lgAll">返回全景</button><button id="lgHome" hidden>进入银河系 →</button>
      <div></div><nav><button id="lgPrev">上一页</button><small></small><button id="lgNext">下一页</button></nav></aside>
    <div id="bench" hidden></div>
    <section id="thDesc"><small></small><h2></h2><p></p></section>
    <div class="th-foot"><span>教学示意　 /　拖动旋转 · 滚轮缩放 · 双击复位</span>
      <div><button id="thPlay"></button><button id="thReset">复位</button>
      <button id="thQuiet">隐藏说明</button></div></div>`;
  viewport.append(root);
  const el=s=>root.querySelector(s);
  const canvas=el('canvas');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const resetHold=createDwell(700);
  let renderer,optics,mode,dirty,playing,time,tilt,yaw,zoom,raf,last,local;
  let bench,recovery;
  const help=el('.th-foot span'),standard=help.textContent;
  const tabs=[...root.querySelectorAll('[data-show]')];
  function reset(){
    tilt=[.18,-.24,.28,.43,-.65][mode];yaw=mode===3?-1.06:mode===4?.15:0;zoom=1;time=0;
    if(mode===3)local.go(-1,true);
    if(mode===4)bench.reset();
    dirty=true;
  }
  function choose(i){
    mode=i;
    root.dataset.mode=i;
    last=performance.now();
    if(mode<3)optics??=makeOptics();
    if(mode===3)local??=makeLocal(root,reduced,()=>{dirty=true;},()=>{root.close();enter();},()=>{zoom=1;});
    if(mode===4)bench??=mountBench(el('#bench'),()=>{dirty=true;},()=>play(false));
    el('#lgWindow').hidden=el('#lgLabels').hidden=el('#lgPanel').hidden=i!==3;
    el('#thPlay').hidden=i===3;
    el('#bench').hidden=i!==4;
    help.textContent=i===4?'教学示意　 /　拖动旋转 · 滚轮缩放 · 食指停留调参':standard;
    tabs.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)));
    const [,name,sub,caption]=subjects[i];
    el('#thDesc small').textContent='0'+(i+1)+'　 /　'+sub;
    el('#thDesc h2').textContent=name;
    el('#thDesc p').textContent=caption;
    reset();resize();
  }
  function resize(){
    if(!root.open)return;
    const w=root.clientWidth,h=root.clientHeight;
    if(!w||!h)return;
    const scale=Math.min(devicePixelRatio,Math.sqrt((mode===2?580000:1728000)/(w*h)));
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(width!==canvas.width||height!==canvas.height)renderer.setSize(width,height,false);
    if(mode===3)local.resize();
    if(mode===4)bench.resize(w,h);
    dirty=true;
  }
  function render(now){
    if(!root.open)return;
    raf=requestAnimationFrame(render);
    if(recovery.interrupted)return;
    const dt=Math.max(0,now-last);
    if(!dirty&&!(mode===3?local.moving():playing&&dt>=(mode===2?62:33)))return;
    const elapsed=playing?Math.min(dt*.001,.1):0;
    time+=elapsed;
    last=now;dirty=false;
    const aspect=root.clientWidth/root.clientHeight;
    if(mode===3)local.render(renderer,{yaw,tilt,zoom});
    else if(mode===4)bench.draw(renderer,elapsed,{yaw,tilt,zoom});
    else optics.render(renderer,{mode,time,yaw,tilt,zoom:zoom*Math.min(1,aspect*1.3),aspect});
    if(root.dataset.drawn!==String(mode))root.dataset.drawn=mode;
  }
  function turn(dx,dy){
    yaw+=dx;tilt=MathUtils.clamp(tilt+dy,-1.51,1.51);dirty=true;
  }
  function scale(d){zoom=MathUtils.clamp(zoom*Math.exp(-d),.52,3.8);dirty=true;}
  function play(run){
    playing=run;last=performance.now();
    el('#thPlay').textContent=run?'暂停':'播放';
  }
  function quiet(hide){
    el('#thDesc').hidden=hide;dirty=true;
    el('#thQuiet').textContent=hide?'显示说明':'隐藏说明';
    el('#thQuiet').setAttribute('aria-expanded',String(!hide));
  }
  function quit(){
    cancelAnimationFrame(raf);gestures.reset();resetHold.clear();
    delete root.dataset.drawn;close();
  }
  function releaseGraphics(){
    // Keep the CPU geometry and experiment state for the next upload.
    local?.dispose();bench?.dispose();optics?.dispose();
  }
  function suspend(){
    gestures.reset();resetHold.clear();delete root.dataset.drawn;
    releaseGraphics();
  }
  function resume(){
    last=performance.now();resize();
  }
  function open(mode){
    if(root.open)return;
    cancelAnimationFrame(raf);
    renderer??=new WebGLRenderer({canvas});
    recovery??=watchContext(canvas,suspend,resume);
    onStart();root.showModal();gestures.reset();
    quiet(false);play(!reduced.matches);choose(mode);
    tabs[mode].focus({preventScroll:true});
    raf=requestAnimationFrame(render);
  }
  tabs.forEach((b,i)=>b.onclick=()=>choose(i));
  el('#thExit').onclick=()=>root.close();
  root.onclose=()=>{if(!root.open)quit();};
  el('#thPlay').onclick=()=>play(!playing);
  el('#thQuiet').onclick=()=>{quiet(!el('#thDesc').hidden);resize();};
  el('#thReset').onclick=canvas.ondblclick=reset;
  const gestures=bindViewGestures(canvas,{rotate:(x,y)=>turn(x*.007,y*.005),zoom:scale});
  canvas.onwheel=e=>{e.preventDefault();scale(Math.sign(e.deltaY)*.11);};
  window.addEventListener('resize',resize);
  return {
    open,
    active:()=>root.open,
    hand(dialog,event){
      if(dialog!==root)return false;
      const {type,dx=0,dy=0,now}=event||{};
      if(type!=='reset')resetHold.clear();
      if(type==='open')turn(dx*4,dy*3);
      if(type==='zoom')scale(dy*4);
      if(type==='reset'&&resetHold.tick('reset',now).fire)reset();
      // The shared modal handler owns the pointer and dwell feedback.
      return false;
    },
    dispose(){
      root.onclose=null;recovery?.dispose();releaseGraphics();cancelAnimationFrame(raf);
      window.removeEventListener('resize',resize);
      renderer?.dispose();root.remove();
    },
  };
}
