import {createVantage} from './vantage.js';
import './observatory.css';
const photos={
  'deep:M1':['M1','蟹状星云','NASA, ESA, J. Hester & A. Loll (Arizona State University)','哈勃拼接影像 · 超新星遗迹','8x10-ai-15'],
  'deep:M42':['M42','猎户座大星云','NASA, ESA, M. Robberto (STScI/ESA) & the Hubble Space Telescope Orion Treasury Project Team','哈勃多波段拼接，地面影像补充','orion-nebula-xlarge_web'],
};
export function observatory(host,notify,capture){
  const vantage=createVantage(host);
  const button=document.createElement('button'),pair=document.createElement('dialog');
  button.id='observe';button.hidden=true;
  pair.id='observation';
  pair.innerHTML='<button>关闭</button><h2></h2><div class="pair"><figure><figcaption>当前位置 · 三维示意</figcaption><canvas width="860" height="620"></canvas></figure>'+
    '<figure><figcaption></figcaption><img alt=""></figure></div><p>视角、颜色和尺度独立，不能逐像素对应。</p><p></p><a href="/catalog/observations.txt" target="_blank" rel="noopener">影像与数据出处 ↗</a>';
  host.append(button,pair);
  pair.querySelector('button').onclick=()=>pair.close();
  let system,id;
  button.onclick=async()=>{
    try{
      const photo=photos[id];
      if(!photo)return await vantage.open(system);
      const [code,title,credit,desc]=photo;
      pair.querySelector('h2').textContent=code+' · '+title;
      pair.querySelector('figure+figure figcaption').textContent=desc;
      pair.querySelector('p:last-of-type').textContent=credit;
      const img=pair.querySelector('img');
      img.alt=title+'观测影像';
      img.src='/observations/'+code+'.jpg';
      capture(pair.querySelector('canvas'));
      await img.decode();
      pair.showModal();
    }catch{notify('对照资料暂不可用');}
  };
  return {load:vantage.load,present(view,target){
    system=view.system;
    id=view.mode==='deep'?target?.id:null;
    button.hidden=!photos[id] && (view.mode!=='catalog'||!!view.focus) && !(system?.position && !view.focus);
    button.textContent=photos[id]?'观测影像对照':'异星观测站';
  },dispose(){button.remove();pair.remove();vantage.dispose();}};
}
