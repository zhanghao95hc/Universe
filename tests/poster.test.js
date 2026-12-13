import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawPoster, fitText, posterFileName, sizes } from '../src/poster-layout.js';

// Record drawing calls without a browser or a physical display.
function surface() {
  const images = [],
    lines = [],
    scale = [];
  const ctx = {
    save() {},
    restore() {},
    fillRect() {},
    strokeRect() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    measureText: (s) => ({ width: Array.from(s).length * 20 }),
    drawImage(...args) {
      images.push(args);
    },
    fillText(label, x, y) {
      lines.push({ label, x, y });
    },
    scale(...args) {
      scale.push(args);
    },
  };
  return { ctx, images, lines, scale, output: { getContext: () => ctx } };
}

const meta = {
  name: '猎户座大星云',
  eyebrow: 'DEEP SKY / M42',
  subtitle: '星云与星团 · 猎户座',
  summary: '距太阳约 1,500 光年',
  details: '距离为估计值 · 结构与色彩为三维示意',
  date: '星表 2026-12-12',
  scale: '1.4×',
  source: 'OpenNGC · NASA / 三维结构示意',
  unrelated: '摄像头已连接',
};
test('PNG 文件名保留中文和分辨率且不含路径、控制符和 Windows 保留字符', () => {
  const filename = posterFileName('../地球\\<>:"/|?*\n\u202e', 'art', 3840);
  assert.equal(filename, 'Universe-地球-探索海报-3840x2160.png');
  assert.equal(posterFileName('...  ', 'clean', 2560), 'Universe-Universe-纯净画面-2560x1440.png');
  const long = posterFileName('🪐'.repeat(250), 'science', 1920);
  assert.ok(Buffer.byteLength(long) < 255);
});
test('三种分辨率下纯净画面仅绘制传入的渲染帧，不访问其他画面或绘制文字', () => {
  assert.deepEqual(sizes, [1920, 2560, 3840]);
  for (const width of sizes) {
    const { output, images, lines } = surface();
    const scene = { width, height: (width * 9) / 16 };
    drawPoster(output, scene, 'clean', meta);
    assert.deepEqual(images, [[scene, 0, 0]]);
    assert.equal(lines.length, 0);
    assert.equal(output.width, width);
    assert.equal(output.height, scene.height);
  }
});
test('科学标注保留参数和来源，海报突出标题，非导出字段不应出现在图中', () => {
  for (const style of ['art', 'science']) {
    const { output, images, lines, scale } = surface();
    const scene = { width: 3840, height: 2160 };
    drawPoster(output, scene, style, meta);
    assert.deepEqual(images, [[scene, 0, 0]]);
    assert.deepEqual(scale, [[2, 2]]);
    const labels = lines.map((line) => line.label);
    for (const key of ['name', 'eyebrow', 'subtitle', 'date'])
      assert.ok(labels.includes(meta[key]));
    assert.ok(labels.some((line) => line.includes(meta.source)));
    assert.ok(!labels.includes(meta.unrelated));
    for (const field of ['details', 'summary', 'scale'])
      assert.equal(labels.includes(meta[field]), style === 'science');
    assert.ok(lines.every(({ x, y }) => x >= 0 && x <= 1920 && y >= 0 && y <= 1080));
  }
});
test('文字溢出受限、换行归一化，分辨率无法匹配时拒绝伪高清导出', () => {
  const { ctx, output } = surface();
  assert.equal(fitText(ctx, '🪐🪐🪐🪐', 60), '🪐🪐…');
  assert.equal(fitText(ctx, 'A\n  B', 80), 'A B');
  assert.equal(fitText(ctx, '天体', 0), '');
  assert.throws(() => drawPoster(output, { width: 1024, height: 768 }, 'clean', meta));
  assert.throws(() => drawPoster(output, { width: 3840, height: 1080 }, 'clean', meta));
});
