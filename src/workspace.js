import { $ } from './ui.js';
import './workspace.css';
import './console-modes.css';

export function updatePlayback(system) {
  const missing = system?.planets.filter(p => !(p.period > 0) || p.limits?.period).length || 0;
  const unavailable = missing > 0 && missing === system.planets.length;
  $('playing').disabled = unavailable;
  if (unavailable) $('playing').checked = false;
  $('periodNote').hidden = !missing;
  $('periodNote').textContent = unavailable ? '缺少确定的公转周期，仅展示系统结构'
    : missing + ' 颗行星的周期未确定，保持静止';
}

// Mirror just the landmark overlay. The camera image never enters the 3D canvas.
export function setupWorkspace() {
  const main = document.querySelector('main');
  const toggle = $('immersive');
  const display = $('skeleton');
  const src = $('handCanvas');
  const ctx = display.getContext('2d');
  const camera = $('cameraButton');
  let timer;
  function refresh() {
    const compact = main.dataset.workspace!=='teaching' || !!document.fullscreenElement;
    const live = compact && camera.dataset.state === 'running';
    $('monitorToggle').querySelector('span').textContent = camera.querySelector('span').textContent;
    display.hidden = !live;
    clearInterval(timer);
    if (live) timer = setInterval(() => {
      ctx.clearRect(0, 0, display.width, display.height);
      const scale = Math.min(display.width / src.width, display.height / src.height);
      const w = src.width * scale, h = src.height * scale;
      if (w && h) ctx.drawImage(src, (display.width - w)/2, (display.height - h)/2, w, h);
    }, 66);
  }
  const modes=[...document.querySelectorAll('#workspaceModes button')];
  let previous='teaching';
  function choose(name) {
    if(!modes.some(b=>b.dataset.mode===name))name='teaching';
    const on=name==='explore';
    if(!on)previous=name;
    main.dataset.workspace=name;
    main.classList.toggle('exploring',on);
    for(const b of modes)b.setAttribute('aria-pressed',String(b.dataset.mode===name));
    try{localStorage.setItem('universe-workspace',name);}catch{}
    toggle.setAttribute('aria-pressed', String(on));
    toggle.title = on ? '恢复侧栏 (I)' : '沉浸探索 (I)';
    toggle.setAttribute('aria-label', toggle.title);
    refresh();
  };
  toggle.onclick=()=>choose(main.classList.contains('exploring')?previous:'explore');
  modes.forEach(b=>b.onclick=()=>choose(b.dataset.mode));
  let saved;
  try{saved=localStorage.getItem('universe-workspace');}catch{}
  choose(saved);
  $('monitorToggle').onclick = () => camera.click();
  const observer = new MutationObserver(refresh);
  observer.observe(camera, { attributes:true, attributeFilter:['data-state'] });
  document.addEventListener('fullscreenchange', refresh);
  refresh();
  return { dispose() {
    clearInterval(timer);
    observer.disconnect();
    document.removeEventListener('fullscreenchange', refresh);
  }};
}
