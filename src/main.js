import '@fontsource/rajdhani/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './style.css';
import { mountUI, $, drawIcons } from './ui.js';
import { createHandCamera } from './camera.js';
import { createDwell, createPointDwell, stars } from './navigation.js';
import { createStudio } from './studio.js';
import { showHandSettings, previewGesture, dwellMs } from './hand-settings.js';
import './hand-settings.css';
import './console.css';
import './science-models.css';
import './sky.css';
import './deep-space.css';
import { setupWorkspace, updatePlayback } from './workspace.js';
import './responsive.css';

mountUI();
let dwell = createPointDwell(dwellMs());
const resetHold = createDwell(700);
const timing = (s) => s.replaceAll('1.5 秒', dwellMs() / 1000 + ' 秒');
const pointer = $('handPointer');
let current,
  studio,
  cameraState = 'idle',
  noticeTimer,
  activeHand,
  startPointer,
  handLossTimer;
const select = (el, state) => el.setAttribute('aria-pressed', String(state));
const buttons = document.querySelectorAll('.model');
const text = (el, value) => {
  if (el.textContent !== value) el.textContent = value;
};
$('labels').checked = $('orbits').checked = true;
$('skyLines').checked = true;
$('findStar').add(new Option('定位恒星 · 30 颗', ''));
for (const star of stars) $('findStar').add(new Option(star.name + ' / ' + star.id, star.id));

function notify(msg) {
  clearTimeout(noticeTimer);
  text($('notice'), msg);
  $('notice').hidden = false;
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 2800);
}
const touch = matchMedia('(pointer:coarse)');
const searchKey = /Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl + K';
function navigationHint({ mode, isModel, focus, canExplode }) {
  const zoom = touch.matches ? '双指缩放' : '滚轮缩放';
  if (mode === 'deep') return '拖动旋转星云或星团 · ' + zoom;
  if (isModel) return canExplode ? '点选部件查看信息 · 拖动滑块拆解模型' : '拖动旋转 · 点选部件查看信息';
  if (focus) return '拖动旋转查看细节 · ' + zoom;
  if (mode === 'sky') return '点选恒星查看距离 · 金环可进入行星系统';
  if (mode === 'overview')
    return touch.matches ? '轻点标记进入系统 · 双指缩放' : '点击标记进入系统 · 滚轮缩放 · ' + searchKey + ' 搜索';
  if (mode === 'solar') return '点选天体查看特写 · ' + zoom;
  return '选择标记或通过恒星列表定位';
}
function report(message) {
  if (message && activeHand === 'point') $('notice').hidden = true;
  if (!message && cameraState !== 'running') {
    text($('gestureStatus'), navigationHint(current));
    return;
  }
  const { mode, isModel, focus } = current;
  const hint =
    mode === 'deep' ? '张掌旋转星云或星团 · 食指停留返回星图' :
    isModel && !current.canExplode
      ? '拖动旋转，点选部件查看信息'
      : isModel
        ? '点选部件，或指向拆解按钮停留 1.5 秒'
        : focus
          ? '拖动旋转查看细节，可返回上一级'
          : mode === 'sky'
            ? '张掌转动星空 · 指星停留 1.5 秒查看，金环可进入行星系统'
            : mode === 'overview'
              ? '食指选区，再伸出小指上移放大 · 指向星点停留 1.5 秒进入'
              : mode === 'solar'
                ? '点击天体或用食指停留 1.5 秒查看特写'
                : '选择标记或通过恒星列表定位';
  text($('gestureStatus'), message || timing(hint));
}
function updateSlider() {
  const amount = $('explode').value;
  $('explode').style.setProperty('--exploded', amount + '%');
  text($('explodeValue'), amount + '%');
  text($('separate').querySelector('span'), +amount > 0 ? '重新组装' : '拆解模型');
}
function onView(view) {
  $('notice').hidden = true;
  current = view;
  const { mode, focus, isModel, returnTo, system } = view;
  const solar = mode === 'solar',
    near = mode === 'catalog',
    sky = mode === 'sky',
    map = !solar && !isModel && mode !== 'deep';
  for (const button of buttons) select(button, button.dataset.model === (isModel ? mode : 'galaxy'));
  $('layers').hidden = !map;
  $('solarLink').hidden = sky;
  $('skyLink').hidden = $('skyLinesRow').hidden = !sky;
  $('findPlanet').hidden = !solar;
  $('findStar').hidden = !near;
  $('explosion').hidden = !view.canExplode;
  $('separate').hidden = !view.canExplode;
  $('orbitsRow').hidden = !solar || (!!focus && !view.moonGroup);
  // The time strip owns the play button. Keep one backing state for both input paths.
  $('playingRow').hidden = true;
  updatePlayback(solar && !focus ? system : null);
  $('wireframeRow').hidden = map || mode === 'deep';
  $('labelsRow').hidden = isModel || (!!focus && !view.moonGroup) || mode === 'deep';
  select($('overview'), mode === 'overview');
  select($('catalog'), near);
  select($('constellations'), sky);
  $('findStar').value = near && focus ? focus.id : '';
  if (solar) {
    $('findPlanet').replaceChildren(new Option(system ? '系统全景' : '太阳系全景', ''));
    for (const body of studio.bodies()) {
      const label = system && body.id === 'host' ? view.systemName : body.name;
      $('findPlanet').add(new Option(label, body.id));
    }
    $('findPlanet').value = focus?.id || '';
  }
  text(
    $('pointHint'),
    timing(
      mode === 'deep' ? '指向返回键，停留 1.5 秒' : isModel
        ? '指向并高亮模型部件'
        : focus
          ? '指向返回键，停留 1.5 秒'
          : solar
            ? '停留 1.5 秒查看天体'
            : sky
              ? '停留 1.5 秒查看恒星'
              : near
                ? '停留 1.5 秒定位恒星'
                : '选区，指星 1.5 秒进入',
    ),
  );
  text($('zoomHint'), mode === 'overview' ? '上移放大选区，下移缩小' : '上移放大，下移缩小');
  const crumbs = isModel ? [['model', $('sceneTitle').textContent]] : [['overview', '银河系']];
  if (near || (solar && returnTo === 'catalog')) crumbs.push(['catalog', '近邻星表']);
  if (sky || view.skyName) crumbs.push(['sky', view.skyName || '星座']);
  if (view.fromDirectory) crumbs.push(['directory', '系统目录']);
  if (mode === 'deep') crumbs.push(['deep', $('sceneTitle').textContent]);
  if (solar) crumbs.push(['solar', view.systemName]);
  if (view.moonParent) crumbs.push(['moons',view.moonParent.name+'卫星轨道']);
  if (focus) crumbs.push(['detail', system ? focus.planet?.letter || '恒星' : focus.name + (view.moonGroup ? '卫星轨道' : '')]);
  $('trail').replaceChildren();
  for (const [index, [id, label]] of crumbs.entries()) {
    if (index) {
      const arrow = document.createElement('i');
      arrow.dataset.lucide = 'chevron-right';
      $('trail').append(arrow);
    }
    const item = document.createElement(index === crumbs.length - 1 ? 'b' : 'button');
    item.textContent = label;
    item.onclick = () => {
      if (item.tagName !== 'BUTTON') return;
      if (id === 'moons') studio.back();
      else if (id === 'solar') studio.activate('systemView');
      else if (id === mode) studio.back();
      else if (mode === 'deep' && id === returnTo) studio.back();
      else if (id === 'directory') studio.backToMap(true);
      else if (solar && id === returnTo) studio.backToMap();
      else navigate(id);
    };
    $('trail').append(item);
  }
  drawIcons($('trail'));
  $('contextHint').textContent = isModel
    ? '概念展示'
    : mode === 'catalog'
      ? 'HYG 4.1  /  0–1,000 pc'
      : solar
        ? '轨道与天体大小为示意'
        : 'HYG 4.1  /  银河结构示意';
  cancelAim();
  updateSlider();
}
function navigate(mode) {
  if (mode === 'overview' && current.mode === 'overview') studio.reset();
  else studio.setView(mode);
}
function cancelAim() {
  dwell.cancel();
  pointer.hidden = true;
  studio?.mark(null);
}
function reset() {
  $('autoRotate').checked = false;
  cancelAim();
  studio.reset();
  notify('视角已复位');
}
function toggleExplosion() {
  if (!current.canExplode) return;
  $('explode').value = +$('explode').value > 0 ? 0 : 100;
  updateSlider();
  studio.explode(true);
}
function handEvent(event) {
  if (!studio) return;
  if (event && handLossTimer !== undefined) {
    clearTimeout(handLossTimer);
    handLossTimer = undefined;
  } else if (!event && cameraState === 'running' && handLossTimer === undefined) {
    // Schedule once, including a frozen stream that sends a single null.
    handLossTimer = setTimeout(() => {
      dwell.clear();
      studio.clearRegion(true);
    }, 2400);
  }
  if (previewGesture(event)) {
    cancelAim();
    studio.clearRegion();
    resetHold.clear();
    dwell.clear();
    return;
  }
  const type = event?.type;
  if (type !== activeHand) {
    for (const row of document.querySelectorAll('.gesture'))
      row.classList.toggle('active', row.dataset.gesture === type);
    activeHand = type;
  }
  if (type !== 'reset') resetHold.clear();
  const modal = document.querySelector('dialog[open]');
  if(studio.flightInput(modal,event)) {
    if(!pointer.hidden)cancelAim();
    dwell.clear();
    return;
  }
  studio.dialogPoint(modal,event);
  if(modal?.id==='lab' && type==='open') modal.dispatchEvent(new CustomEvent('spin',{detail:event}));
  if (modal) studio.clearRegion();
  const uncertain = !event || type === 'unknown';
  if (modal || (type !== 'point' && !uncertain)) {
    if (!pointer.hidden) cancelAim();
    dwell.clear();
  } else if (uncertain && !pointer.hidden && !dwell.pause(event?.now ?? performance.now())) {
    cancelAim();
  }
  if (
    modal ||
    studio.isFlying() ||
    ((!$('navigator').hidden || !$('skyDirectory').hidden) && type !== 'point')
  )
    return;
  if (uncertain) {
    report(
      !pointer.hidden
        ? '暂停计时 · 请保持指向'
        : !event
          ? '将一只手放入摄像头画面'
          : '正在识别手势…',
    );
    return;
  }
  const { x, y, dx, dy, now } = event;
  if (type === 'point') {
    pointer.hidden = false;
    pointer.style.left = x * 100 + '%';
    pointer.style.top = y * 100 + '%';
    const hit = studio.pick(x, y, true);
    // Both the named HYG label and the NASA point refer to the same host.
    const key = hit?.isMesh ? null : hit?.host?.id || hit?.id;
    const { progress, fire, blocked, paused } = dwell.tick(key, now, {
      x,
      y,
      width: studio.canvas.clientWidth,
      height: studio.canvas.clientHeight,
      control: !!hit?.button,
    });
    pointer.style.setProperty('--progress', 360 * progress + 'deg');
    pointer.dataset.phase = progress > .8 ? 'ready' : progress >= .3 ? 'hold' : 'aim';
    if (blocked || paused) {
      report(blocked ? '请先移开食指，再选择目标' : '暂停计时 · 请保持指向');
      return;
    }
    const aimingRegion = studio.pointRegion(x, y, hit);
    studio.mark(hit, progress);
    if (hit) report(hit.name + (key ? ' · 保持指向 ' + Math.floor(progress * 100) + '%' : ' · 已选中'));
    else if (aimingRegion) report('已指向星区 · 保持食指伸直，再伸出小指上移放大');
    else report();
    if (fire) {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const pulse = document.createElement('i');
        pulse.className = 'confirmed-point';
        pulse.style.left = pointer.style.left;
        pulse.style.top = pointer.style.top;
        pointer.after(pulse);
        setTimeout(() => pulse.remove(), 370);
      }
      cancelAim();
      if (key === 'separate') toggleExplosion();
      else studio.activate(key, true);
    }
  } else if (type === 'reset') {
    const { fire, progress } = resetHold.tick('reset', now);
    if (fire) reset();
    report(!fire && progress < 1 ? '保持剪刀手 · 正在复位' : '视角已复位');
  } else {
    studio.transform(type, dx, dy);
    report(
      { fist: '握拳 · 平移视角', zoom: '食指和小指 · 上移放大，下移缩小', open: '张开手掌 · 旋转视角' }[
        type
      ],
    );
  }
}
function cameraStatus({ state, message }) {
  if (state !== 'running') {
    clearTimeout(handLossTimer);
    handLossTimer = undefined;
    dwell.clear();
    if (!pointer.hidden) cancelAim();
    studio?.clearRegion();
    activeHand = undefined;
    document.querySelector('.gesture.active')?.classList.remove('active');
  }
  cameraState = state;
  if ($('handQuick')) $('handQuick').hidden=state!=='running';
  if(state!=='running') studio?.dialogPoint(null,null);
  $('system').dataset.state = state;
  text(
    $('headerStatus'),
    { running: '摄像头已连接', error: '摄像头不可用', loading: '正在连接', idle: '摄像头未开启' }[state],
  );
  $('cameraPlaceholder').hidden = state === 'running';
  text($('cameraMessage'), state === 'idle' ? '开启摄像头以使用单手控制' : message);
  const button = $('cameraButton');
  button.innerHTML =
    '<i data-lucide="' +
    (state === 'running' ? 'video-off' : 'video') +
    '"></i><span>' +
    { idle: '开启摄像头', loading: '取消连接', running: '关闭摄像头', error: '重新连接' }[state] +
    '</span>';
  button.dataset.state = state;
  text(
    $('cameraLive'),
    { idle: 'OFFLINE', loading: 'CONNECTING', running: 'LIVE', error: 'OFFLINE' }[state],
  );
  $('cameraLive').classList.toggle('connected', state === 'running');
  drawIcons(button);
  if (state === 'error') notify(message);
  if (current && state !== 'loading') report();
}
try {
  studio = createStudio({ onView, report, notify, cancelAim });
} catch (error) {
  console.error(error);
  $('preparing').hidden = true;
  $('renderError').dataset.reason=String(error?.message||error);
  $('renderError').hidden = false;
  for (const b of document.querySelectorAll('button,input,select'))
    if (!b.closest('#renderError,dialog') && !['sources', 'help'].includes(b.id)) b.disabled = true;
}
const hand = createHandCamera({
  video: $('video'),
  canvas: $('handCanvas'),
  onState: cameraStatus,
  onGesture: handEvent,
});
$('calibrate').onclick = () => {
  cancelAim();
  resetHold.clear();
  dwell.clear();
  showHandSettings();
};
window.addEventListener('handsettings', (e) => {
  dwell = createPointDwell(dwellMs());
  onView(current);
  report();
  notify(e.detail?.persisted === false ? '本机存储受限，设置仅在本次生效' : '单手设置已保存');
});
$('help').addEventListener('click', () => {
  for (const p of $('dialogBody').querySelectorAll('p')) p.textContent = timing(p.textContent);
});
$('importModel').onclick = () => $('modelFile').click();
$('modelFile').onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  e.target.value = '';
  const initialView = current;
  $('importModel').disabled = true;
  try {
    notify('正在本机读取模型…');
    const { loadLocalModel } = await import('./local-model.js');
    const asset = await loadLocalModel(file);
    if (current !== initialView) {
      asset.dispose();
      return;
    }
    $('wireframe').checked = $('autoRotate').checked = false;
    studio.setLocal(asset, file.name);
    notify(asset.canExplode ? '已导入，可点选或拆解部件' : '已导入，当前模型支持静态查看');
  } catch (error) {
    notify('导入失败 · ' + error.message);
  } finally {
    $('importModel').disabled = false;
  }
};
const dateString = (date) => date.toISOString().slice(0, 16);
$('dateButton').onclick = () => {
  cancelAim();
  $('solarDate').value = dateString(studio.getDate() || new Date());
  $('dateDialog').showModal();
};
$('closeDate').onclick = () => $('dateDialog').close();
function positionAt(value) {
  studio.setDate(value);
  $('dateDialog').close();
}
$('dateNow').onclick = () => positionAt(new Date());
$('demoPosition').onclick = () => positionAt(null);
$('ephemerisForm').onsubmit = (e) => {
  e.preventDefault();
  positionAt(new Date($('solarDate').value + 'Z'));
};
$('cameraButton').onclick = () =>
  cameraState === 'loading' || cameraState === 'running' ? hand.stop() : hand.start();
for (const b of buttons)
  b.onclick = () => navigate(b.dataset.model === 'galaxy' ? 'overview' : b.dataset.model);
$('overview').onclick = () => navigate('overview');
$('catalog').onclick = () => navigate('catalog');
$('constellations').onclick = $('skyEntry').onclick = () => navigate('sky');
$('solarLink').onclick = () => studio.activate('solar');
$('back').onclick = () => studio.back();
$('separate').onclick = toggleExplosion;
$('findStar').onchange = $('findPlanet').onchange = (e) =>
  e.target.value ? studio.activate(e.target.value) : current.mode==='solar' ? studio.activate('systemView') : studio.back();
$('explode').oninput = () => {
  updateSlider();
  studio.explode();
};
for (const id of ['labels', 'orbits', 'playing', 'autoRotate', 'wireframe', 'skyLines'])
  $(id).onchange = () => studio.refresh();
$('reset').onclick = $('fit').onclick = reset;
$('plus').onclick = () => studio.zoom(0.8);
$('minus').onclick = () => studio.zoom(1.25);
$('screenshot').onclick = () => studio.save();
const viewport = $('viewport');
const workspace = setupWorkspace();
// Keep one live region. In full screen the browser only exposes children
// of the viewport, and on a phone feedback needs to stay beside the scene.
const desktop = matchMedia('(min-width: 1051px)');
const statusBar = viewport.querySelector('.status');
const footer = document.querySelector('footer');
function placeStatus() {
  if (desktop.matches && !document.fullscreenElement) footer.prepend(statusBar);
  else viewport.append(statusBar);
}
desktop.addEventListener('change', placeStatus);
placeStatus();
function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (viewport.requestFullscreen)
    viewport.requestFullscreen().catch(() => notify('当前窗口暂不支持全屏'));
  else notify('当前窗口暂不支持全屏');
}
$('fullscreen').onclick = fullscreen;
document.addEventListener('fullscreenchange', () => {
  placeStatus();
  const f = !!document.fullscreenElement,
    button = $('fullscreen');
  button.innerHTML = '<i data-lucide="' + (f ? 'minimize' : 'maximize') + '"></i>';
  button.title = f ? '退出全屏' : '全屏';
  button.setAttribute('aria-label', button.title);
  drawIcons(button);
});
function hitAt(event) {
  const box = studio.canvas.getBoundingClientRect();
  return studio.pick((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
}
if (studio) {
  const canvas = studio.canvas;
  canvas.onpointerdown = (e) => {
    startPointer = [e.clientX, e.clientY];
    studio.mark(null);
    if (current.isModel) report();
  };
  canvas.onpointermove = (e) => {
    if (e.buttons || e.pointerType === 'touch' || activeHand === 'point' || current.isModel) return;
    const hit = hitAt(e);
    studio.mark(hit);
    canvas.style.cursor = hit ? 'pointer' : 'grab';
  };
  canvas.onpointerleave = () => {
    if (!current.isModel && activeHand !== 'point') studio.mark(null);
  };
  canvas.onclick = (e) => {
    if (!startPointer || Math.hypot(e.clientX - startPointer[0], e.clientY - startPointer[1]) > 5)
      return;
    const hit = hitAt(e);
    if (current.isModel) {
      studio.mark(hit);
      report(hit?.name);
    } else if (hit) studio.activate(hit.id);
    else if (current.mode === 'overview') {
      const box = canvas.getBoundingClientRect();
      studio.pointRegion(
        (e.clientX - box.left) / box.width,
        (e.clientY - box.top) / box.height,
        null,
        true,
      );
    }
  };
  window.addEventListener('keydown', (e) => {
    if (e.altKey && ['ArrowLeft','ArrowRight'].includes(e.key) && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      $(e.key==='ArrowLeft'?'goPrev':'goNext').click();
      return;
    }
    if (
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      document.querySelector('dialog[open]') ||
      ((!$('navigator').hidden || !$('skyDirectory').hidden) && e.key !== 'Escape') ||
      (e.target.matches('input,select,textarea') &&
        !(e.target === $('zoomRail') && ['r', 'f', 'escape'].includes(e.key.toLowerCase())))
    )
      return;
    const arrows = {
      arrowup: [0, -0.06],
      arrowdown: [0, 0.06],
      arrowleft: [-0.06, 0],
      arrowright: [0.06, 0],
    };
    const k = e.key.toLowerCase();
    if (arrows[k]) studio.transform('open', ...arrows[k]);
    else if (k === '+' || k === '=') studio.zoom(0.85);
    else if (k === '-') studio.zoom(1 / 0.85);
    else if (k === 'l' && !e.repeat) $('groupEntry').click();
    else if (k === 't' && !e.repeat) $('launchTheater').click();
    else if (k === 'g' && !e.repeat) $('launchFlight').click();
    else if (k === 'r') reset();
    else if (k === 'f') fullscreen();
    else if (k === 'i' && !e.repeat) $('immersive').click();
    else if (k === 'u' && !$('unlockRegion').hidden) studio.clearRegion();
    else if (k === 'escape' && !document.fullscreenElement) studio.back();
    else if (k === 'e' && current.isModel && !e.repeat) toggleExplosion();
    else return;
    e.preventDefault();
  });
}
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    desktop.removeEventListener('change', placeStatus);
    workspace.dispose();
    hand.dispose();
    studio?.dispose();
  });
