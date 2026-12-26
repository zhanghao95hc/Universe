import { experiment } from './neighbors.js';
import { createOrbitScene } from './orbit-scene.js';

export function advanceOrbit(phase, years, period) {
  return (phase + years / period) % 1;
}

export function mountBench(node, dirty, pause) {
  node.innerHTML = `
    <div id="benchSky" aria-hidden="true"></div>
    <div id="benchLegend">
      <span id="benchTrack"></span><span id="benchGuide">1 AU 参考线</span>
      <span class="bench-clock"><span id="benchPhase"></span><span id="benchTime"></span></span>
    </div>
    <section aria-label="轨道实验参数">
      <small>KEPLER　/　ORBIT LAB</small>
      <h2>调整行星轨道</h2>
      <div id="benchInputs"></div>
      <div class="bench-presets">
        <button id="benchEarth">地球基准</button>
        <button id="benchDouble">半径 ×2</button>
        <button id="benchStep">推进 1 年</button>
      </div>
      <div id="benchValues" aria-live="polite">
        <div><span>公转周期</span><output id="benchPeriod"></output><small>P² = a³ / M</small></div>
        <div><span>辐照度</span><output id="benchFlux"></output><small>F = L / a²</small></div>
      </div>
      <p id="benchInsight"></p>
    </section>`;
  const get = id => node.querySelector('#'+id);
  const controls = get('benchInputs');
  const fields = [
    ['mass','恒星质量','M☉',5],
    ['au','轨道半径','AU',8],
    ['lum','恒星光度','L☉',8],
  ];
  const model = createOrbitScene();
  const time = get('benchTime');
  const progress = get('benchPhase');
  let phase, years, period, flux, au, lum;
  const rows = fields.map(([id,label,unit,max]) => {
    const row = document.createElement('div');
    row.className = 'bench-row';
    row.innerHTML = `<label for="bench${id}">${label}</label><output for="bench${id}"></output>
      <input type="range" id="bench${id}" min="0.25" max="${max}" value="1" step="0.25">
      <button type="button" aria-label="减少${label}">−</button>
      <button type="button" aria-label="增加${label}">＋</button>`;
    controls.append(row);
    const input = row.querySelector('input');
    const buttons = row.querySelectorAll('button');
    input.oninput = update;
    buttons.forEach((button,i) => button.onclick = () => {
      input.stepUp(i ? 1 : -1);
      update();
    });
    return { input, buttons, unit, readout: row.querySelector('output') };
  });
  function update() {
    const values = rows.map(({ input, unit, readout, buttons }) => {
      const v = input.valueAsNumber;
      readout.textContent = v+' '+unit;
      input.setAttribute('aria-valuetext',readout.textContent);
      buttons[0].disabled = v <= +input.min;
      buttons[1].disabled = v >= +input.max;
      return v;
    });
    const mass = values[0];
    [,au,lum] = values;
    ({period,flux} = experiment(mass,au,lum));
    get('benchPeriod').textContent = period.toFixed(3)+' 年';
    get('benchFlux').textContent = flux.toFixed(3)+' 倍';
    get('benchTrack').textContent = '实验轨道 · '+au+' AU';
    get('benchGuide').hidden = au === 1;
    get('benchDouble').disabled = au > 4;
    const comparison = (v, more, less) => Math.abs(v-1) < 1e-8 ? '相同' :
      (v > 1 ? more : less) + (Math.abs(v-1)*100).toLocaleString('zh-CN',{maximumFractionDigits:1})+'%';
    get('benchInsight').textContent = mass===1 && au===1 && lum===1
      ? '试试「半径 ×2」，比较周期和辐照度。'
      : '相比地球，周期'+comparison(period,'长','短')+'，辐照度'+comparison(flux,'高','低')+'。';
    dirty();
  }
  function reset() {
    for (const {input} of rows) input.value = 1;
    phase = years = 0;
    update();
  }
  function advance(dt) {
    years += dt;
    phase = advanceOrbit(phase,dt,period);
    const label = '已过 '+years.toFixed(2)+' 年';
    if (time.textContent !== label) time.textContent = label;
    const angle = '本圈 '+(phase * 360).toFixed(1)+'°';
    if (progress.textContent !== angle) progress.textContent = angle;
  }
  get('benchEarth').onclick = reset;
  get('benchDouble').onclick = () => { get('benchau').valueAsNumber *= 2; update(); };
  get('benchStep').onclick = () => { pause(); advance(1); dirty(); };
  return {
    reset,
    resize(width,height) { model.resize(width,height,get('benchSky').getBoundingClientRect()); },
    draw(renderer, dt, view) {
      advance(dt/8);
      model.draw(renderer,{...view,phase,years,au,lum,flux});
    },
    dispose: model.dispose,
  };
}
