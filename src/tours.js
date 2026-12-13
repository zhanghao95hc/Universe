import {tourAudio} from './tour-audio.js';
import { routes } from './tour-routes.js';
import { createElement, Route } from 'lucide';
import './platform.css';

export function createTours({go, busy, host, start}) {
  const open = document.createElement('button');
  open.id = 'openTour';
  open.append(createElement(Route),'科普导览');
  document.querySelector('#openLab').after(open);
  const menu = document.createElement('dialog');
  menu.id = 'tourMenu';
  menu.setAttribute('aria-label','选择导览路线');
  menu.innerHTML = `<div><small>UNIVERSE ／ GUIDED TOUR</small><button id="tourClose">关闭</button></div>
    <h2>选择一条探索路线</h2>
    <p>手动调整视角会暂停导览。结束后可用上一位置回到起点。</p>
    <div class="sound-settings"><label><input type="checkbox" id="tourVoice">本机中文讲解</label><label><input type="checkbox" id="tourChime">到站音效</label><small id="tourAudioNote"></small></div>
    <label>每站停留 <select id="tourDuration"><option value="0">手动切站</option><option>10</option><option selected>12</option><option>20</option><option>30</option><option>60</option></select> 秒</label>`;
  const audio=tourAudio(menu);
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
  let duration = 12000;
  const interrupt = e => {
    if (e.target.closest('canvas,#targets,#skyLabels') && e.buttons) pause();
  };
  host.addEventListener('pointermove',interrupt);
  function pause(value = true) {
    if (bar.hidden) return;
    paused = value;
    if(paused)audio.stop();
    play.textContent = paused ? '继续' : '暂停';
    last = performance.now();
  }
  function end() {
    audio.stop();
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
    go(structuredClone(entry));
    audio.play(title,body);
  }
  function tick() {
    const now = performance.now();
    const blocked = busy() || document.hidden || !!document.querySelector('dialog[open]');
    if (!paused && !blocked) elapsed += Math.min(300, now-last);
    last = now;
    if (!paused && !blocked && elapsed>=duration && (!audio.busy() || elapsed>duration+45000)) jump(index+1);
    else bar.querySelector('i').style.width = Math.min(100,elapsed/duration*100)+'%';
  }
  function begin(route){
    if(busy() || !route?.stops.length)return;
    menu.close();end();start?.();
    const seconds=+menu.querySelector('select').value;
    duration=(seconds||12)*1000;
    journey=route;
    bar.hidden=false;
    pause(!seconds);
    jump(0);
    timer=setInterval(tick,100);
  }
  for (const [i,route] of routes.entries()) {
    const choice = document.createElement('button');
    choice.dataset.route = i;
    choice.innerHTML = '<strong>0'+(i+1)+'</strong><div><b>'+route.name+'</b><p>'+route.subtitle+'</p></div><small>'+route.stops.length+' 站 ›</small>';
    choice.onclick = () => begin(route);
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
  return { begin,end, pause, dispose() { host.removeEventListener('pointermove',interrupt); end(); audio.dispose();bar.remove(); menu.remove(); open.remove(); } };
}
