import { END_UTC, START_UTC } from './ephemeris.js';
import './timeline.css';
import {mountScrub} from './time-scrub.js';

export function createTimeline({ container, playing, invalidate }) {
  const panel = document.createElement('section');
  panel.id = 'timeline';
  panel.hidden = true;
  panel.setAttribute('aria-label', '轨道时间控制');
  panel.innerHTML = `
    <div><span id="timeMode"></span><output id="timeReadout" aria-live="off"></output></div>
    <div class="time-actions">
      <button type="button" id="timeReverse" aria-pressed="false" title="切换时间方向">正向</button>
      <select id="timeRate" aria-label="每秒推进的模拟时间">
        <option value="${1 / 24}">1 小时 / 秒</option>
        <option value="1" selected>1 天 / 秒</option>
        <option value="30">30 天 / 秒</option>
        <option value="365.25">1 年 / 秒</option>
      </select>
      <button type="button" id="timePause">播放</button>
    </div>
    <small id="timeHint" hidden></small>`;
  if (container) container.append(panel);
  else playing.closest('label').after(panel);
  const find = (id) => panel.querySelector('#' + id);
  const mode = find('timeMode'),
    readout = find('timeReadout'),
    message = find('timeHint');
  const reverse = find('timeReverse'),
    speed = find('timeRate'),
    toggle = find('timePause');
  let asset,
    backward = false;
  const rate = () => Number(speed.value) * (backward ? -1 : 1);
  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }
  const scrub=mountScrub(panel,playing,changed);
  function refresh() {
    if (!asset || panel.hidden) return;
    const date = asset.getDate?.();
    scrub.show(asset,date);
    const atEnd = date && (backward ? date.getTime() <= START_UTC : date.getTime() >= END_UTC);
    if (atEnd) playing.checked = false;
    setText(mode, date ? 'UTC' : '相对时间');
    if (date) setText(readout, date.toISOString().slice(0, 19).replace('T', ' '));
    else {
      const days = asset.getDays();
      setText(readout, (days >= 0 ? '+' : '−') + Math.abs(days).toFixed(3) + ' 天');
    }
    const hint = atEnd
      ? '已到日期边界，请切换方向或重新定位'
      : asset.showingMoons
        ? '卫星轨道与相位为示意'
        : !date
          ? '初始相位为示意'
          : '';
    setText(message, hint);
    if (message.hidden === !!hint) message.hidden = !hint;
    setText(toggle, playing.checked ? '暂停' : '播放');
    const disabled = !!playing.disabled || !!atEnd;
    if (toggle.disabled !== disabled) toggle.disabled = disabled;
  }
  function changed() {
    refresh();
    invalidate?.();
  }
  reverse.onclick = () => {
    backward = !backward;
    reverse.setAttribute('aria-pressed', String(backward));
    setText(reverse, backward ? '反向' : '正向');
    changed();
  };
  toggle.onclick = () => {
    playing.checked = !playing.checked;
    playing.dispatchEvent(new Event('change', { bubbles: true }));
  };
  speed.onchange = changed;
  playing.addEventListener('change', changed);
  return {
    present(next, focus) {
      asset = next;
      panel.hidden = !asset || !!focus?.parentId || (!!focus && !asset.showingMoons) || playing.disabled;
      refresh();
    },
    get rate() {
      return rate();
    },
    refresh,
    dispose() {
      playing.removeEventListener('change', changed);
      scrub.dispose();
      panel.remove();
    },
  };
}
