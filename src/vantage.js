import {Vector3} from 'three';
import {originPc,sightline} from './expedition.js';
import {skyData} from './sky-data.js';
import {shortName} from './exo-atlas.js';

// Equal angular coordinates in both panels, so a change of origin never
// masquerades as a new camera direction. Aitoff projection centred on pattern.
export function skyPanel(canvas,data,pattern,observer){
  const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const fwd=pattern.members.reduce((s,m)=>s.add(m.direction),new Vector3()).normalize();
  const right=fwd.clone().cross(new Vector3(0,1,0)).normalize(), up=right.clone().cross(fwd);
  const stars=new Map();
  function point(d){
    const lon=Math.atan2(d.dot(right),d.dot(fwd));
    const s=Math.min(1,Math.max(-1,d.dot(up))),c=Math.sqrt(1-s*s);
    const a=Math.acos(c*Math.cos(lon/2));
    const k=(a<1e-6?1:a/Math.sin(a))*.94/Math.PI;
    return [w*(.5+k*c*Math.sin(lon/2)),h*(.5-k*s)];
  }
  g.clearRect(0,0,w,h);g.fillStyle='#020716';g.strokeStyle='#234f69';g.lineWidth=2;
  g.beginPath();g.ellipse(w/2,h/2,w*.47,h*.47,0,0,2*Math.PI);g.fill();g.stroke();
  for(const s of data.stars.values()){
    const view=sightline(s,observer);
    if(!view)continue;
    const [x,y]=point(view.direction);
    stars.set(s.hip,{x,y,view});
    g.fillStyle=s.bv>.8?'#ffd4a4':'#b1d9ff';
    g.globalAlpha=Math.min(1,Math.max(.12,(8-view.mag)/6));
    g.beginPath();g.arc(x,y,Math.min(6,Math.max(1,4-view.mag*.5)),0,2*Math.PI);g.fill();
  }
  g.globalAlpha=1;
  g.strokeStyle='#22bfd7';g.lineWidth=2;
  for(const [a,b] of pattern.lines){
    const A=stars.get(a),B=stars.get(b);
    if(!A||!B || Math.abs(A.x-B.x)>w*.48)continue;
    g.beginPath();g.moveTo(A.x,A.y);g.lineTo(B.x,B.y);g.stroke();
  }
  let count=0;
  for(const s of pattern.members){
    const p=stars.get(s.hip);if(!p)continue;
    g.fillStyle='#7effff';g.beginPath();g.arc(p.x,p.y,4,0,2*Math.PI);g.fill();
    if(count++===0){g.font='21px sans-serif';g.fillText(s.name,p.x+10,p.y-9);}
  }
  if(observer.length()){
    const [x,y]=point(observer.clone().negate());
    g.fillStyle='#ffbf6c';g.beginPath();g.arc(x,y,6,0,2*Math.PI);g.fill();
    g.font='20px sans-serif';g.fillText('太阳',Math.min(w-60,x+8),y-10);
  }
  return count;
}
export function createVantage(root){
  const dialog=document.createElement('dialog');
  dialog.id='vantage';
  dialog.innerHTML='<button id="vantageClose">关闭</button><h2>从另一颗恒星看星座</h2>'+
   '<select id="otherStar" aria-label="观测位置"></select><select id="otherPattern" aria-label="对比星座"></select>'+
   '<div class="pair"><figure><figcaption>太阳附近</figcaption><canvas width="1080" height="540"></canvas></figure>'+
   '<figure><figcaption id="otherName"></figcaption><canvas width="1080" height="540"></canvas></figure></div><p></p>';
  root.append(dialog);
  const select=dialog.querySelector('#otherStar'),pattern=dialog.querySelector('#otherPattern');
  let atlas,stars;
  function draw(){
    if(!stars)return;
    const h=atlas.hosts.get(select.value), origin=originPc(h);
    const target=stars.patterns.find(t=>t.id===pattern.value);
    if(!origin||!target)return;
    dialog.querySelector('#otherName').textContent=shortName(h)+' · '+h.dist.toFixed(2)+' pc';
    const [a,b]=dialog.querySelectorAll('canvas');
    const count=skyPanel(a,stars,target,new Vector3());
    skyPanel(b,stars,target,origin);
    dialog.querySelector('p').textContent='同一朝向的全天投影 · '+target.name+'有距离的成员 '+count+' / '+target.members.length+
      '。青线沿用地球星座连法，橙点标出太阳。仅用 HYG 星座样本推算方向与亮度，恒星自行、消光和光行时未计入。';
  }
  select.onchange=pattern.onchange=draw;
  dialog.querySelector('button').onclick=()=>dialog.close();
  return {load(a){atlas=a;}, async open(current){
    if(!atlas)return;
    if(!stars){
      const r=await fetch('/catalog/constellations.json');
      stars=skyData(await r.json());
      pattern.replaceChildren(...stars.patterns.map(t=>new Option(t.name,t.id)));
    }
    const options=[current,...['TRAPPIST-1','Proxima Cen','alf Tau','Kepler-16','KOI-351'].map(x=>atlas.hosts.get('exo:'+x))];
    select.replaceChildren(...[...new Set(options)].filter(h=>originPc(h)).map(h=>new Option(shortName(h),h.id)));
    draw();
    if(root.isConnected && !dialog.open)dialog.showModal();
  },dispose(){dialog.remove();}};
}
