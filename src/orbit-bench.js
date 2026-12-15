import {experiment} from './neighbors.js';

export function mountBench(node,dirty){
  node.innerHTML=`
    <div id="benchSky"><i></i><div id="benchOrbit"><i></i></div></div>
    <section><small>KEPLER　 /　INVERSE SQUARE</small>
    <h2>移动行星</h2><p>把轨道半径加倍，观察公转周期和收到的辐照度。</p>
    <div id="benchInputs"></div><output id="benchValues"></output>
    <div><button id="benchEarth">地球基准</button><button id="benchDouble">半径 ×2</button></div>
    <p>P² = a³ / M　　F = L / a²</p></section>`;
  const get=id=>node.querySelector('#'+id);
  const controls=get('benchInputs');
  const fields=[
    ['mass','恒星质量','M☉',.25,5,.25],
    ['au','轨道半径','AU',.25,8,.25],
    ['lum','光度','L☉',.25,8,.25],
  ];
  let period=1,phase=0;
  for(const [id,label,unit,min,max,step] of fields){
    const row=document.createElement('div');
    row.className='bench-row';
    row.innerHTML='<span>'+label+'</span> <output></output><input aria-label="'+label+'" type="range" id="bench'+id+
      '" min="'+min+'" max="'+max+'" value="1" step="'+step+'"><button type="button" aria-label="减少'+label+
      '">−</button><button type="button" aria-label="增加'+label+'">＋</button>';
    controls.append(row);
    const el=row.querySelector('input');
    el.oninput=update;
    row.querySelectorAll('button').forEach((button,i)=>button.onclick=e=>{
      e.preventDefault();el.stepUp(i?1:-1);update();
    });
    el.title=unit;
  }
  function update(){
    const [m,a,l]=fields.map(([id])=>{
      const input=get('bench'+id);
      input.parentNode.querySelector('output').textContent=input.value+' '+input.title;
      return input.valueAsNumber;
    });
    const result=experiment(m,a,l);
    period=result.period;
    get('benchValues').textContent='公转周期　'+period.toFixed(3)+' 年\n辐照度　　'+result.flux.toFixed(3)+' 倍地球接收值';
    get('benchOrbit').style.width=(16+73*Math.sqrt(a/8))+'%';
    node.style.setProperty('--brightness',Math.min(1.6,Math.pow(l,.25)));
    node.style.setProperty('--sunlight',Math.min(2,Math.pow(result.flux,.25)));
    get('benchDouble').disabled=a>4;
    dirty();
  }
  function reset(){
    for(const [id] of fields)get('bench'+id).value=1;
    phase=0;update();
  }
  get('benchEarth').onclick=reset;
  get('benchDouble').onclick=()=>{get('benchau').valueAsNumber*=2;update();};
  return {reset,draw(dt){
    phase=(phase+dt/(8*period))%1;
    get('benchOrbit').style.transform='rotate('+phase+'turn)';
  }};
}
