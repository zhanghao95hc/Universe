import { zone,zoneFraction,knownOrbit,PC_AU,separation } from './science.js';
import { shortName } from './exo-atlas.js';
import { SUN_X } from './stellar-data.js';
import { Vector3 } from 'three';
import './science-controls.css';
const format=n=>n.toLocaleString('zh-CN',{maximumSignificantDigits:5});
export function mountInstruments(host,{onScale,onGaia}) {
  const get=id=>document.getElementById(id);
  const box=document.createElement('div');
  box.id='instruments';
  box.innerHTML=`<div id="mapScience"><button id="gaiaToggle" aria-pressed="false">Gaia DR3</button><button id="measureOpen">星际测距</button><small id="gaiaCount" hidden></small><button id="retryGaia" hidden>重试失败分区</button></div>
    <div id="orbitScience" hidden><select id="scaleMode" aria-label="轨道比例">
    <option value="display">沉浸展示</option><option value="teaching">科教比例</option><option value="physical">真实比例</option></select>
    <button id="zoneToggle" aria-pressed="false" title="按类地行星模型估计，非生命判定">宜居带</button>
    <small id="zoneReadout"></small></div>`;
  get('reset').before(box);
  const mode=get('scaleMode'),hz=get('zoneToggle'),gaia=get('gaiaToggle');
  const config=()=>({scale:mode.value,habitable:hz.getAttribute('aria-pressed')==='true'});
  const gaiaOn=()=>gaia.getAttribute('aria-pressed')==='true';
  mode.onchange=()=>onScale(mode.value,mode.value!=='display' && config().habitable);
  hz.onclick=()=>onScale(mode.value==='display'?'teaching':mode.value,!config().habitable);
  gaia.onclick=()=>{
    gaia.setAttribute('aria-pressed',String(!gaiaOn()));
    get('gaiaCount').hidden=!gaiaOn();
    onGaia(gaiaOn());
  };
  let atlas;
  const dialog=document.createElement('dialog');
  dialog.id='measure';
  dialog.setAttribute('aria-label','星际测距');
  dialog.innerHTML=`<button id="measureClose">关闭</button><h2>星际测距</h2><p>输入恒星名称或目录编号。缺少距离时仅计算角距。</p>
  <label>起点<input id="measureA" list="measureStars" value="太阳系"></label>
  <label>终点<input id="measureB" list="measureStars" value="TRAPPIST-1"></label>
  <datalist id="measureStars"></datalist><output id="measureResult"></output>
  <p>以宿主星中心计算直线距离。光行时忽略恒星运动。</p>`;
  host.append(dialog);
  function measure(){
    const resolve=text=>['太阳','太阳系','sun'].includes(text.trim().toLowerCase())?
      {name:'太阳系',position:new Vector3(SUN_X,0,0)}:text.trim() && atlas?.search(text)[0];
    const a=resolve(get('measureA').value),b=resolve(get('measureB').value);
    const out=get('measureResult');
    if(!a||!b){out.textContent='请指定两个已收录的目标';return;}
    const {pc,angle}=separation(a,b);
    out.textContent=shortName(a)+' → '+shortName(b)+'\n'+(pc===null?'距离未知':
      format(pc*3.26156)+' 光年 · '+format(pc)+' pc\n'+format(pc*PC_AU)+' AU · 光行时 '+format(pc*3.26156)+' 年')+
      (angle===null?'':'\n地球视角夹角 '+format(angle)+'°');
  }
  dialog.oninput=e=>{
    if(e.target.matches('input')){
      get('measureStars').replaceChildren(...(atlas?.search(e.target.value).slice(0,12) || []).map(h=>new Option(shortName(h),h.name)));
      measure();
    }
  };
  get('measureOpen').onclick=()=>{measure();dialog.showModal();};
  get('measureClose').onclick=()=>dialog.close();
  return {config,gaiaOn,load(a){atlas=a;},apply(settings){
    mode.value=settings.scale;hz.setAttribute('aria-pressed',String(settings.habitable));
  },present(view) {
    get('mapScience').hidden=!['catalog','overview'].includes(view.mode);
    get('orbitScience').hidden=view.mode!=='solar'||!!view.focus;
    if(view.mode!=='solar'||view.focus)return;
    const h=view.system,edges=zone(h);
    hz.disabled=!edges;
    const incomplete=h?.planets.filter(p=>!knownOrbit(p)).length||0;
    const crossing=h?.planets.filter(p=>zoneFraction(p,edges)>0).map(p=>p.letter);
    const note=mode.value==='display'?'轨距与偏心率可能压缩':
      (mode.value==='physical'?'线性距离及天体半径':'线性距离，天体放大')+
      (incomplete?' · 缺参隐藏 '+incomplete+' 轨道':'');
    get('zoneReadout').textContent=note+(config().habitable && edges?
      ' · 估计 '+edges.map(format).join('–')+' AU'+(crossing?.length?' · 穿越 '+crossing.join('、'):''):'');
    if(h?.name==='Kepler-16') get('zoneReadout').textContent+=' · 双星绕质心，初相示意';
    if(h && !edges) get('zoneReadout').textContent+=' · 宜居带不适用';
  },dispose(){box.remove();dialog.remove();}};
}
