import { createGestureFilter } from './gestures.js';
import { handSettings } from './hand-settings.js';

const edges = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

async function loadDetector(threaded = true) {
  if (threaded && globalThis.Worker && globalThis.createImageBitmap && globalThis.OffscreenCanvas) {
    try {
      const { startHandThread } = await import('./hand-thread.js');
      return await startHandThread();
    } catch {
      // Older embedded browsers may lack WASM in workers.
    }
  }
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const base = import.meta.env.BASE_URL + 'vision';
  const vision = await FilesetResolver.forVisionTasks(base);
  const create = (delegate) =>
    HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: base + '/hand_landmarker.task', delegate },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.6,
      minTrackingConfidence: 0.55,
    });
  try {
    return await create('GPU');
  } catch {
    return create('CPU');
  }
}

function cameraError(error) {
  switch (error.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '未获摄像头权限，请在系统或浏览器中允许访问后重试';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '未找到可用摄像头，请连接设备后重试';
    case 'NotReadableError':
    case 'AbortError':
      return '无法读取摄像头，请关闭占用它的应用后重试';
    default:
      return '摄像头启动失败，请检查设备后重试';
  }
}

function drawLandmarks(ctx, video, hand, gesture) {
  const { videoWidth: w, videoHeight: h } = video;
  const { canvas } = ctx;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.clearRect(0, 0, w, h);
  if (!hand) return;
  const unit = w / 640;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  // The palm is a faint filled outline. The dark under-stroke keeps the
  // skeleton legible against bright rooms as well as dark backgrounds.
  ctx.fillStyle = '#17e8ff24';
  ctx.beginPath();
  for (const i of [0, 1, 5, 9, 13, 17]) ctx.lineTo(hand[i].x * w, hand[i].y * h);
  ctx.fill();
  ctx.beginPath();
  for (const [a, b] of edges) {
    ctx.moveTo(hand[a].x * w, hand[a].y * h);
    ctx.lineTo(hand[b].x * w, hand[b].y * h);
  }
  ctx.strokeStyle = '#001f3bb0';
  ctx.lineWidth = 6 * unit;
  ctx.stroke();
  ctx.strokeStyle = '#33f4ff';
  ctx.lineWidth = 2.8 * unit;
  ctx.stroke();
  ctx.strokeStyle = '#033347';
  ctx.lineWidth = 1.7 * unit;
  const highlighted = gesture === 'zoom' ? [8, 20] : [8];
  for (const [i, p] of hand.entries()) {
    const active = highlighted.includes(i);
    ctx.fillStyle = active ? '#ffc364' : '#d4ffff';
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, (active ? 8 : 4.5) * unit, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffd887';
  ctx.lineWidth = 2.5 * unit;
  for (const i of highlighted) {
    ctx.beginPath();
    ctx.arc(hand[i].x * w, hand[i].y * h, 15 * unit, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

const release = (stream) => stream?.getTracks().forEach((track) => track.stop());

export function createHandCamera({ video, canvas, onState, onGesture }, createDetector = loadDetector) {
  const ctx = canvas.getContext('2d');
  const filter = createGestureFilter();
  let session,
    disposed = false;

  function finish(state, message) {
    const active = session;
    session = null;
    if (active) {
      cancelAnimationFrame(active.frame);
      release(active.stream);
      video.srcObject = null;
      filter.reset();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      onGesture(null);
      active.detector?.close();
    }
    onState({ state, message });
  }

  function stop() {
    if (session) finish('idle', '摄像头已关闭');
  }

  function track(active) {
    let lastVideo = -1,
      lastFrame = -Infinity,
      lastSeen = performance.now(),
      cleared = false;
    let busy = false;
    async function analyze(now) {
      busy = true;
      try {
        const result = await active.detector.detectForVideo(video, now);
        if (session !== active || performance.now() - now > 240 || document.hidden) return;
        cleared = false;
        lastSeen = now;
        const hand = result.landmarks[0];
        const aspect = video.videoWidth / video.videoHeight;
        const preview = video.clientWidth && video.clientHeight ? video.clientWidth / video.clientHeight : aspect;
        const event = filter.update(hand, result.worldLandmarks?.[0], now, aspect, preview, handSettings());
        drawLandmarks(ctx, video, event ? hand : null, event?.type);
        if (event) event.latency = performance.now()-now;
        onGesture(event);
      } catch {
        if (session !== active) return;
        if (active.detector.threaded) {
          active.detector.close();
          try {
            const local = await loadDetector(false);
            if (session !== active) local.close();
            else active.detector = local;
            return;
          } catch { /* Report the error below. */ }
        }
        if (session === active) finish('error', '手势识别中断，请重新开启摄像头');
      } finally {
        busy = false;
      }
    }
    const frame = (now) => {
      if (session !== active) return;
      // Ignore duplicates and leave render time for the 3D scene.
      if (!busy && video.readyState >= 2 && video.currentTime !== lastVideo && now - lastFrame >= 1000 / 30 - 1) {
        lastVideo = video.currentTime;
        lastFrame = now;
        void analyze(now);
      }
      if (now - lastSeen > 8000) {
        finish('error', '摄像头画面已中断，请重新开启');
        return;
      } else if (!cleared && now - lastSeen > 240) {
        // Some drivers freeze a frame without ending the track. Do not
        // leave a stale finger on a running dwell timer.
        cleared = true;
        filter.reset();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        onGesture(null);
      }
      if (session === active) active.frame = requestAnimationFrame(frame);
    };
    active.frame = requestAnimationFrame(frame);
  }

  async function start() {
    if (disposed || session) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      finish('error', '请使用本机 localhost 或 HTTPS 地址访问摄像头');
      return;
    }
    const active = {};
    session = active;
    onState({ state: 'loading', message: '请允许访问摄像头' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      // A browser permission prompt can resolve after cancellation or retry.
      if (session !== active) return release(stream);
      active.stream = stream;
      const [track] = stream.getVideoTracks();
      if (!track || track.readyState === 'ended') {
        finish('error', '摄像头已断开，请重新连接');
        return;
      }
      track.addEventListener(
        'ended',
        () => {
          if (session === active) finish('error', '摄像头已断开，请重新连接');
        },
        { once: true },
      );
      video.srcObject = stream;
      await video.play();
    } catch (error) {
      if (session === active) finish('error', cameraError(error));
      return;
    }
    if (session !== active) return;
    onState({ state: 'loading', message: '正在加载本地手势模型' });
    try {
      const detector = await createDetector();
      if (session !== active) return detector.close();
      active.detector = detector;
    } catch {
      if (session === active) finish('error', '本地识别模型加载失败，请刷新后重试');
      return;
    }
    onState({ state: 'running', message: '摄像头已连接' });
    track(active);
  }

  function dispose() {
    disposed = true;
    window.removeEventListener('pagehide', stop);
    stop();
  }
  window.addEventListener('pagehide', stop);
  return { start, stop, dispose };
}
