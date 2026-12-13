export const sizes = [1920, 2560, 3840];
export const styles = { clean: '纯净画面', science: '科学标注', art: '探索海报' };

export function posterFileName(name, style, width) {
  // Keep the UTF-8 filename below the desktop filesystem's component limit.
  // Strip path separators, control codes and bidirectional overrides.
  const safe = String(name || '')
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const label = Array.from(safe)
    .slice(0, 48)
    .join('')
    .replace(/^[. ]+|[. ]+$/g, '');
  return (
    'Universe-' +
    (label || 'Universe') +
    '-' +
    styles[style] +
    '-' +
    width +
    'x' +
    (width * 9) / 16 +
    '.png'
  );
}

const text = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const sans = '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
const mono = '"IBM Plex Mono", Consolas, ' + sans;
const cyan = '#78edff';
const bright = '#f5fcff';

// Keep each caption inside its allotted space even for very long catalogue IDs.
export function fitText(ctx, value, available) {
  const label = text(value);
  if (ctx.measureText(label).width <= available) return label;
  if (ctx.measureText('…').width > available) return '';
  const chars = Array.from(label);
  let low = 0,
    high = chars.length;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (ctx.measureText(chars.slice(0, mid).join('') + '…').width <= available) low = mid;
    else high = mid;
  }
  return chars.slice(0, low).join('') + '…';
}

function caption(ctx, value, x, y, maxWidth, size, color, opts = {}) {
  if (!value) return;
  const set = (px) => {
    ctx.font = (opts.bold ? '700 ' : '500 ') + px + 'px ' + (opts.mono ? mono : sans);
  };
  set(size);
  const natural = ctx.measureText(value).width;
  if (natural > maxWidth) set(Math.max(opts.min || size, Math.floor((size * maxWidth) / natural)));
  ctx.fillStyle = color;
  ctx.textAlign = opts.right ? 'right' : 'left';
  ctx.fillText(fitText(ctx, value, maxWidth), x, y);
}

function shade(ctx, y, to, opacity) {
  const gradient = ctx.createLinearGradient(0, y, 0, to);
  gradient.addColorStop(0, 'rgba(1,9,18,' + opacity + ')');
  gradient.addColorStop(0.52, 'rgba(1,9,18,' + opacity * 0.76 + ')');
  gradient.addColorStop(1, 'rgba(1,9,18,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, Math.min(y, to), 1920, Math.abs(y - to));
}

function rule(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function sourceLine(ctx, value, x, y, width) {
  const raw = text(value);
  if (!raw) return;
  const label = /^(来源|数据源|数据来源|素材|SOURCE)/i.test(raw) ? raw : '来源　' + raw;
  caption(ctx, label, x, y, width, 20, '#c4d7df', { min: 16 });
}

function science(ctx, meta) {
  shade(ctx, 0, 264, 0.93);
  shade(ctx, 1080, 737, 0.98);
  rule(ctx, 66, 57, 5, 98, cyan);
  caption(ctx, meta.eyebrow || 'UNIVERSE', 94, 79, 1190, 24, cyan, { mono: true });
  caption(ctx, meta.name, 91, 151, 1190, 58, bright, { bold: true, min: 32 });
  caption(ctx, meta.subtitle, 94, 199, 1700, 25, '#d5e8ef', { min: 19 });
  const side = { right: true, mono: true, min: 18 };
  caption(ctx, meta.scale, 1850, 82, 510, 26, cyan, side);
  caption(ctx, meta.date, 1850, 128, 510, 23, '#d6e9f4', side);
  caption(ctx, meta.summary, 68, 895, 1784, 30, bright, { min: 22, bold: true });
  caption(ctx, meta.details, 68, 950, 1784, 25, '#d5e8ef', { min: 19 });
  rule(ctx, 68, 985, 1784, 1.5, '#8bd1ed88');
  rule(ctx, 68, 984, 94, 4, cyan);
  sourceLine(ctx, meta.source, 68, 1030, 1550);
  caption(ctx, 'UNIVERSE', 1852, 1030, 210, 23, cyan, { mono: true, right: true });
}

function art(ctx, meta) {
  shade(ctx, 0, 194, 0.78);
  shade(ctx, 1080, 594, 0.98);
  const gold = '#ffcb85';
  ctx.strokeStyle = '#b4e9fe6b';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(39, 39, 1842, 1002);
  for (const x of [39, 1881])
    for (const y of [39, 1041]) {
      rule(ctx, x, y, x === 39 ? 44 : -44, 3, gold);
      rule(ctx, x, y, 3, y === 39 ? 44 : -44, gold);
    }
  caption(ctx, 'N E X U S   /   L A B', 92, 109, 480, 23, bright, { mono: true });
  caption(ctx, meta.date || meta.scale, 1827, 109, 1120, 22, '#d5eaf3', {
    mono: true,
    right: true,
  });
  rule(ctx, 92, 777, 86, 4, gold);
  caption(ctx, meta.eyebrow || 'UNIVERSE', 201, 788, 1550, 27, gold, { mono: true });
  caption(ctx, meta.name, 85, 906, 1740, 104, bright, { min: 54, bold: true });
  caption(ctx, meta.subtitle || meta.summary, 94, 963, 1730, 28, '#daebf2', { min: 22 });
  sourceLine(ctx, meta.source, 94, 1011, 1730);
}

export function drawPoster(output, frame, style, meta) {
  const ctx = output.getContext('2d', { alpha: false });
  if (!ctx || !frame || !sizes.includes(frame.width) || frame.height !== (frame.width * 9) / 16)
    throw new Error('Invalid export frame');
  if (output.width !== frame.width) output.width = frame.width;
  if (output.height !== frame.height) output.height = frame.height;
  ctx.save();
  try {
    ctx.fillStyle = '#06111b';
    ctx.fillRect(0, 0, output.width, output.height);
    // The single, trusted image input is the captured WebGL scene. No UI,
    // webcam video or landmark canvas is read during compositing.
    ctx.drawImage(frame, 0, 0);
    if (style === 'clean') return;
    ctx.scale(output.width / 1920, output.height / 1080);
    const data = Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, text(v)]));
    data.name ||= 'Universe';
    if (style === 'science') science(ctx, data);
    else art(ctx, data);
  } finally {
    ctx.restore();
  }
}
