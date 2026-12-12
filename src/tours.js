import { routes } from './tour-routes.js';
import { createElement, Route } from 'lucide';
import './platform.css';

export function createTours({go, busy, host}) {
  const open = document.createElement('button');
  open.id = 'openTour';
  open.append(createElement(Route),'科普导览');
  document.querySelector('#openLab').after(open);
  const menu = document.createElement('dialog');
  menu.id = 'tourMenu';
  menu.setAttribute('aria-label','选择导览路线');
  menu.innerHTML = `<div><small>NEXUS ／ GUIDED TOUR</small><button id="tourClose">关闭</button></div>
    <h2>选择一条探索路线</h2>
    <p>每站停留 12 秒。可暂停并自由操作，结束后留在当前画面。</p>`;
  const bar = document.createElement('section');
  bar.id = 'tourBar';
  bar.hidden = true;
  bar.innerHTML = `<div><small></small><b></b><span></span>
    <button id="tourPrev">上一站</button><button id="tourPause">暂停</button>
    <button id="tourNext">下一站</button><button id="tourExit">结束</button></div>
    <p aria-live="polite"></p><i></i>`;
  host.append(bar);
  const get = id => bar.querySelector('#'+id);
  const next = get('tourNext'), prev = get('tourPrev'), play = get('tourPause');
  let journey, index, paused = false, elapsed = 0, timer, last;
  const duration = 12000;
  function pause(value = true) {
    if (bar.hidden) return;
    paused = value;
    play.textContent = paused ? '继续' : '暂停';
    last = performance.now();
  }
  function end() {
    clearInterval(timer);
    bar.hidden = true;
    journey = null;
  }
  function jump(i) {
    if (!journey || i<0 || busy()) return;
    if (i >= journey.stops.length) return end();
    const [entry,title,body] = journey.stops[index = i];
    elapsed = 0;
    last = performance.now();
    bar.querySelector('small').textContent = (i+1)+' / '+journey.stops.length;
    bar.querySelector('b').textContent = title;
    bar.querySelector('p').textContent = body;
    bar.querySelector('i').style.width = '0%';
    prev.disabled = i === 0;
    next.textContent = i === journey.stops.length-1 ? '完成' : '下一站';
    go(entry);
  }
  function tick() {
    const now = performance.now();
    const blocked = busy() || document.hidden || !!document.querySelector('dialog[open]');
    if (!paused && !blocked) elapsed += Math.min(300, now-last);
    last = now;
    if (elapsed>=duration) jump(index+1);
    else bar.querySelector('i').style.width = (elapsed/duration*100)+'%';
  }
  for (const [i,route] of routes.entries()) {
    const choice = document.createElement('button');
    choice.dataset.route = i;
    choice.innerHTML = '<strong>0'+(i+1)+'</strong><div><b>'+route.name+'</b><p>'+route.subtitle+'</p></div><small>'+route.stops.length+' 站 ›</small>';
    choice.onclick = () => {
      if (busy()) return;
      menu.close();
      end();
      journey = route;
      bar.hidden = false;
      pause(false);
      jump(0);
      timer = setInterval(tick,100);
    };
    menu.append(choice);
  }
  open.onclick = () => {
    (document.fullscreenElement || document.body).append(menu);
    menu.showModal();
  };
  menu.querySelector('#tourClose').onclick = () => menu.close();
  next.onclick = () => jump(index+1);
  prev.onclick = () => jump(index-1);
  play.onclick = () => pause(!paused);
  get('tourExit').onclick = end;
  return { end, pause, dispose() { end(); bar.remove(); menu.remove(); open.remove(); } };
}
