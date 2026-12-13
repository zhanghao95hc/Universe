import { inputCenter } from './gestures.js';
import { calibrationTargets, createCalibration } from './hand-calibration.js';

const KEY = 'nexus.hand.v1';
const controls = [
  ['reach', '指针活动范围', 45, 100, 5, 100, '调小后，手移动较短距离就能触达屏幕边缘。'],
  ['sensitivity', '镜头灵敏度', 40, 200, 5, 100, '调高后，旋转、平移和缩放的幅度更大。'],
  [
    'zoomTravel',
    '缩放启动距离',
    1,
    5,
    0.5,
    2,
    '伸直食指和小指后，手掌上下移动超过画面高度的这一比例才开始缩放。容易误触时调高。',
  ],
  ['seconds', '食指停留时间', 0.8, 3, 0.1, 1.5, '调短可更快选中，调长可减少误选。'],
];

export function normalizeHandSettings(value) {
  const result = {};
  for (const [id, , min, max, step, initial] of controls) {
    const raw = value?.[id];
    const rounded = Number.isFinite(raw) ? Math.round(raw / step) * step : initial;
    result[id] = +Math.max(min, Math.min(max, rounded)).toFixed(1);
  }
  if (Number.isFinite(value?.center?.x) && Number.isFinite(value?.center?.y)) {
    result.center = inputCenter(result.reach, value.center);
  }
  return result;
}

function load() {
  try {
    return normalizeHandSettings(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return normalizeHandSettings();
  }
}

let saved = load(),
  preview;
export function handSettings() {
  if (!preview?.dialog.open) return saved;
  // Measure raw camera positions without retaining a previous correction.
  return preview.calibration ? { ...preview.draft, reach: 100, center: undefined } : preview.draft;
}
export const dwellMs = () => Math.round(saved.seconds * 1000);
const poseNames = {
  open: '张开手掌',
  zoom: '食指和小指 · 缩放',
  fist: '握拳',
  point: '食指指向',
  reset: '剪刀手 · 复位',
  unknown: '正在识别…',
};

// Returns true while the dialog owns the hand. The host should suspend its
// navigation, including any dwell already started, until the dialog closes.
export function previewGesture(event) {
  if (!preview?.dialog.open) return false;
  const p = preview;
  const { board, dot, target, feedback, pose, video, handCanvas, draw } = p;
  if (video.readyState >= 2 && video.videoWidth) {
    const ratio =
      video.clientWidth && video.clientHeight
        ? video.clientWidth / video.clientHeight
        : video.videoWidth / video.videoHeight;
    const w = Math.min(video.videoWidth, video.videoHeight * ratio);
    const h = w / ratio;
    const frame = [
      (video.videoWidth - w) / 2,
      (video.videoHeight - h) / 2,
      w,
      h,
      0,
      0,
      480,
      480 / ratio,
    ];
    if (draw.canvas.height !== Math.round(480 / ratio)) {
      draw.canvas.height = Math.round(480 / ratio);
      board.style.aspectRatio = String(ratio);
    }
    draw.setTransform(-1, 0, 0, 1, draw.canvas.width, 0);
    draw.drawImage(video, ...frame);
    if (handCanvas.width === video.videoWidth) draw.drawImage(handCanvas, ...frame);
  }
  const gesture = event?.type;
  if(event) {
    const frames=p.frames;
    frames.push({t:event.now,type:gesture});
    while (frames[0].t < event.now-1000) frames.shift();
    const stable=Math.round(100*frames.filter(f=>f.type===gesture && gesture!=='unknown').length/frames.length);
    p.metrics.textContent=frames.length+' 帧/秒 · 推理 '+Math.round(event.latency||0)+' ms · 动作一致 '+stable+'%';
  } else p.metrics.textContent='等待有效手部数据';
  pose.textContent = poseNames[gesture] || '等待单手进入画面';
  const pointing = gesture === 'point';
  dot.hidden = !pointing;
  if (pointing) {
    dot.style.left = event.x * 100 + '%';
    dot.style.top = event.y * 100 + '%';
  }
  if (p.calibration) {
    const { progress, name, result } = p.calibration.tick(event);
    if (result) {
      p.finish(result);
      return true;
    }
    const step = p.calibration.step;
    const [, sx, sy] = calibrationTargets[step];
    const center = p.calibration.center;
    const position = (axis, sign) =>
      100 * Math.max(0.14, Math.min(0.86, (center?.[axis] ?? 0.5) + sign * 0.35)) + '%';
    target.style.left = position('x', sx);
    target.style.top = position('y', sy);
    target.style.setProperty('--completed', progress * 360 + 'deg');
    feedback.textContent =
      step +
      1 +
      '/5 · ' +
      name +
      '　' +
      (progress
        ? '保持不动 ' + Math.round(progress * 100) + '%'
        : step
          ? '向' + name + '舒适伸展，停稳半秒。无需碰到圆环。'
          : '食指自然指向中间，停稳半秒。');
    return true;
  }
  let message = '伸出食指，尝试对准中央圆环。';
  if (pointing) {
    const offset = Math.hypot(
      (event.x - 0.5) * board.clientWidth,
      (event.y - 0.5) * board.clientHeight,
    );
    const centered = offset < 23;
    if (!centered || event.now - p.last > 250) p.start = null;
    if (centered) p.start ??= event.now;
    p.last = event.now;
    const progress = centered ? Math.min(1, (event.now - p.start) / (p.draft.seconds * 1000)) : 0;
    target.style.setProperty('--completed', progress * 360 + 'deg');
    message =
      progress === 1
        ? '已选中圆环，停留测试成功。'
        : centered
          ? '保持指向 · ' + Math.round(progress * 100) + '%'
          : '将橙色指针移入中央圆环。';
  } else {
    p.start = null;
    target.style.setProperty('--completed', '0deg');
    if (gesture === 'zoom') {
      message =
        Math.abs(event.dy) < 1e-6
          ? '手势已识别。保持食指和小指伸直，整只手上移放大，下移缩小。'
          : event.dy < 0
            ? '上移 · 放大'
            : '下移 · 缩小';
    } else if (gesture === 'unknown') {
      message = '试试伸直食指和小指，收起中指和无名指。拇指自然放松。';
    } else if (gesture === 'open' || gesture === 'fist') {
      message = '镜头响应幅度 ' + Math.round(Math.hypot(event.dx, event.dy) * 1000) / 10 + '% / 帧';
    }
  }
  feedback.textContent = message;
  return true;
}

export function showHandSettings() {
  if (preview?.dialog.open) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'handSettings';
  dialog.setAttribute('aria-labelledby', 'handSettingsTitle');
  dialog.innerHTML = `
    <div class="dialog-head">
      <h2 id="handSettingsTitle">单手校准</h2>
      <button id="hsClose" aria-label="关闭校准" title="关闭">×</button>
    </div>
    <div class="hs-content">
      <div class="hs-preview">
        <div class="hs-board">
          <canvas width="480" height="360"></canvas>
          <div class="hs-boundary"></div>
          <i class="hs-target"></i><i class="hs-dot" hidden></i>
          <span class="hs-pose">摄像头未开启</span>
        </div>
        <p class="hs-feedback"></p><output id="hsMetrics"></output>
        <div class="hs-buttons">
          <button id="hsCamera"></button>
          <button id="hsCalibrate" disabled>五点自动校准</button>
        </div>
        <div class="hs-result" hidden>
          <span role="status"></span><button id="hsUndo">撤销</button>
        </div>
        <p class="hs-note">校准时暂停场景操作。本机只保存参数。</p>
      </div>
      <div class="hs-fields">
        ${controls
          .map(
            ([id, label, min, max, step, , tip]) => `
          <div class="hs-field">
            <label for="hs-${id}">${label}</label>
            <output for="hs-${id}"></output>
            <input type="range" id="hs-${id}" name="${id}" min="${min}" max="${max}" step="${step}" aria-describedby="hs-${id}-tip">
            <p id="hs-${id}-tip">${tip}</p>
          </div>
        `,
          )
          .join('')}
      </div>
    </div>
    <div class="hs-actions">
      <button id="hsReset">恢复默认</button>
      <button id="hsCancel">取消</button>
      <button id="hsSave">保存设置</button>
    </div>`;
  document.body.append(dialog);
  const el = (selector) => dialog.querySelector(selector);
  const cameraButton = document.getElementById('cameraButton');
  const p = (preview = {
    dialog, frames:[], metrics:el('#hsMetrics'),
    draft: { ...saved },
    board: el('.hs-board'),
    target: el('.hs-target'),
    pose: el('.hs-pose'),
    dot: el('.hs-dot'),
    feedback: el('.hs-feedback'),
    draw: el('canvas').getContext('2d'),
    video: document.getElementById('video'),
    handCanvas: document.getElementById('handCanvas'),
  });
  function syncFields() {
    for (const [id] of controls) {
      el('#hs-' + id).value = p.draft[id];
      el('output[for="hs-' + id + '"]').value =
        id === 'seconds' ? p.draft[id].toFixed(1) + ' 秒' : p.draft[id] + '%';
    }
    const { reach, center } = p.draft;
    const origin = inputCenter(reach, center);
    Object.assign(el('.hs-boundary').style, {
      left: origin.x * 100 - reach / 2 + '%',
      top: origin.y * 100 - reach / 2 + '%',
      width: reach + '%',
      height: reach + '%',
    });
    el('.hs-result').hidden = !p.undo;
    el('.hs-result span').textContent = p.undo ? '已试用校准 · 范围 ' + reach + '% · 缩放门槛 '+p.draft.zoomTravel+'%' : '';
    p.start = null;
  }
  function sampling(active) {
    p.calibration = active ? createCalibration() : null;
    el('#hsCalibrate').textContent = active ? '取消校准' : '五点自动校准';
    el('#hsCalibrate').setAttribute('aria-pressed', String(active));
    el('#hsSave').disabled = active;
    el('.hs-boundary').hidden = active;
    p.board.classList.toggle('hs-sampling', active);
    for (const input of dialog.querySelectorAll('input')) input.disabled = active;
    p.target.style.removeProperty('left');
    p.target.style.removeProperty('top');
    p.target.style.setProperty('--completed', '0deg');
    p.start = null;
    p.feedback.textContent = active
      ? '1/5 · 中心　食指自然指向中间，停稳半秒。'
      : '伸出食指，尝试对准中央圆环。';
    el('.hs-result').hidden = active || !p.undo;
  }
  p.finish = (result) => {
    p.undo = { reach: p.draft.reach, center: p.draft.center, zoomTravel:p.draft.zoomTravel };
    Object.assign(p.draft, result);
    sampling(false);
    syncFields();
  };
  function syncCamera() {
    const state = cameraButton.dataset.state || 'idle';
    const running = state === 'running';
    el('#hsCalibrate').disabled = !running;
    if (!running && p.calibration) sampling(false);
    el('#hsCamera').textContent = {
      idle: '开启摄像头',
      error: '重新连接',
      running: '关闭摄像头',
      loading: '取消连接',
    }[state];
    p.board.classList.toggle('hs-live', running);
    if (running) {
      p.pose.textContent = '等待单手进入画面';
      p.feedback.textContent = '伸出食指，尝试对准中央圆环。';
    } else {
      p.draw.clearRect(0, 0, p.draw.canvas.width, p.draw.canvas.height);
      p.dot.hidden = true;
      p.pose.textContent = { idle: '摄像头未开启', error: '摄像头不可用', loading: '正在连接' }[
        state
      ];
      p.feedback.textContent =
        state === 'idle'
          ? '开启摄像头可实时试用，也可直接调整参数。'
          : document.getElementById('cameraMessage').textContent;
    }
  }
  const observer = new MutationObserver(syncCamera);
  observer.observe(cameraButton, { attributes: true, attributeFilter: ['data-state'] });
  el('#hsCamera').onclick = () => cameraButton.click();
  el('#hsCalibrate').onclick = () => sampling(!p.calibration);
  el('#hsUndo').onclick = () => {
    Object.assign(p.draft, p.undo);
    p.undo = null;
    syncFields();
  };
  for (const input of dialog.querySelectorAll('input')) {
    input.oninput = () => {
      p.draft[input.name] = input.valueAsNumber;
      syncFields();
    };
  }
  el('#hsReset').onclick = () => {
    if (p.calibration) sampling(false);
    p.undo = null;
    p.draft = normalizeHandSettings();
    syncFields();
  };
  el('#hsClose').onclick = el('#hsCancel').onclick = () => dialog.close();
  el('#hsSave').onclick = () => {
    saved = normalizeHandSettings(p.draft);
    let persisted = true;
    try {
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {
      persisted = false;
    }
    dialog.close();
    window.dispatchEvent(new CustomEvent('handsettings', { detail: { persisted } }));
  };
  dialog.onclose = () => {
    observer.disconnect();
    if (preview === p) preview = null;
    dialog.remove();
  };
  syncFields();
  syncCamera();
  dialog.showModal();
}
