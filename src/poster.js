import {
  createElement,
  Download,
  X,
  Image,
  FileChartColumn,
  LayoutTemplate,
  LockKeyhole,
} from 'lucide';
import { drawPoster, posterFileName, sizes, styles } from './poster-layout.js';
import './poster.css';

const icons = { clean: Image, science: FileChartColumn, art: LayoutTemplate };
const icon = (shape) => createElement(shape, { 'aria-hidden': 'true', 'stroke-width': 1.7 });
const labels = {
  clean: '仅保留三维画面',
  science: '附名称、参数与来源',
  art: '大标题与装饰画框',
};
const quality = ['1080p', '2K', '4K'];

export function createPoster({ capture, describe, notify, record }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'poster';
  dialog.setAttribute('aria-labelledby', 'posterTitle');
  dialog.innerHTML = `
    <div class="dialog-head">
      <h2 id="posterTitle">导出三维画面</h2>
      <button id="posterClose" aria-label="关闭导出"></button>
    </div>
    <div class="poster-content">
      <div class="poster-frame">
        <canvas id="posterPreview" aria-label="导出预览"></canvas>
        <span id="posterError" role="alert" hidden></span>
      </div>
      <div class="poster-options">
        <strong>画面样式</strong>
        <div id="posterStyles" role="group" aria-label="画面样式"></div>
        <label for="posterSize">输出分辨率</label>
        <select id="posterSize"></select>
      </div>
    </div>
    <div class="poster-footer">
      <span id="posterNotice" role="status"></span>
      <button id="videoStart" title="最长 120 秒，仅录制三维画布，不含摄像头和声音">录制 WebM</button>
      <button id="posterDownload">下载 PNG</button>
    </div>`;
  const $ = (id) => dialog.querySelector('#' + id);
  const canvas = $('posterPreview');
  const download = $('posterDownload');
  $('videoStart').onclick=()=>{if(!busy){dialog.close();record();}};
  const size = $('posterSize');
  const error = $('posterError');
  const status = $('posterNotice');
  const close = $('posterClose');
  close.append(icon(X));
  download.prepend(icon(Download));
  let style = 'science',
    frame,
    meta,
    busy = false,
    generation = 0;
  const controls = [];
  for (const [mode, name] of Object.entries(styles)) {
    const button = document.createElement('button');
    button.id = 'poster' + mode[0].toUpperCase() + mode.slice(1);
    button.dataset.style = mode;
    button.innerHTML = '<b></b><small></small>';
    button.firstElementChild.textContent = name;
    button.lastElementChild.textContent = labels[mode];
    button.prepend(icon(icons[mode]));
    button.onclick = () => {
      style = mode;
      render();
    };
    controls.push(button);
    $('posterStyles').append(button);
  }
  for (const [i, width] of sizes.entries()) {
    size.add(new Option(quality[i] + '　' + width + ' × ' + (width * 9) / 16, String(width)));
  }
  function pending(active) {
    busy = active;
    size.disabled = active;
    $('videoStart').disabled=active;
    for (const button of controls) button.disabled = active;
    download.disabled = active || !error.hidden;
    status.replaceChildren(
      icon(LockKeyhole),
      active ? '正在生成 PNG…' : '画面不包含摄像头预览和手势信息',
    );
  }
  function render() {
    const width = Number(size.value);
    for (const button of controls)
      button.setAttribute('aria-pressed', String(button.dataset.style === style));
    try {
      // Capture once per resolution. All style changes and the download
      // use that exact frame, even if orbital animation continues behind us.
      if (!frame || frame.width !== width) {
        frame = null;
        meta = describe();
        frame = capture(width, (width * 9) / 16);
        if (frame?.width !== width) throw new Error('Unexpected capture resolution');
      }
      drawPoster(canvas, frame, style, meta);
      canvas.setAttribute('aria-label', (meta.name || 'Universe') + ' · ' + styles[style] + '预览');
      error.hidden = true;
      canvas.hidden = false;
    } catch {
      frame = null;
      canvas.hidden = true;
      error.hidden = false;
      error.textContent =
        width > sizes[0]
          ? '当前分辨率无法生成预览，请降低分辨率后重试。'
          : '无法生成画面，请等待场景加载完成后重试。';
    }
    pending(false);
  }
  function release() {
    generation++;
    frame = meta = null;
    canvas.width = canvas.height = 1;
    pending(false);
  }
  size.onchange = render;
  close.onclick = () => dialog.close();
  dialog.onclose = () => {
    if (!dialog.open) release();
  };
  download.onclick = () => {
    if (busy || !frame || !error.hidden) return;
    const request = generation;
    const filename = posterFileName(meta.name, style, canvas.width);
    pending(true);
    function failed() {
      pending(false);
      status.textContent = '生成失败，请重试或降低分辨率。';
    }
    try {
      canvas.toBlob((blob) => {
        if (request !== generation || !dialog.open) return;
        if (!blob?.size || blob.type !== 'image/png') return failed();
        try {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = filename;
          setTimeout(() => URL.revokeObjectURL(link.href), 10000);
          link.click();
          dialog.close();
          notify('已生成 PNG · ' + canvas.width + ' × ' + canvas.height);
        } catch {
          failed();
        }
      }, 'image/png');
    } catch {
      failed();
    }
  };
  return {
    open() {
      if (dialog.open || document.querySelector('dialog[open]')) return;
      generation++;
      frame = null;
      (document.fullscreenElement || document.body).append(dialog);
      dialog.showModal();
      render();
    },
    dispose() {
      dialog.onclose = null;
      release();
      dialog.remove();
    },
  };
}
