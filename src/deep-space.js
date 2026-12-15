import { Vector3 } from 'three';
import { skyNames } from './constellation-names.js';
import { positionFor, parsecsToScene } from './exo-atlas.js';
import { deepCatalog, guide, hubble } from './deep-catalog.js';
export { createDeepModel } from './deep-model.js';

const names = {
  1: '蟹状星云', 6: '蝴蝶星团', 7: '托勒密星团', 8: '礁湖星云', 11: '野鸭星团',
  13: '武仙座大星团', 16: '鹰状星云', 17: '欧米伽星云', 20: '三叶星云',
  22: '人马座大星团', 24: '人马座小恒星云', 27: '哑铃星云', 42: '猎户座大星云',
  43: '梅兰星云', 44: '蜂巢星团', 45: '昴星团', 57: '环状星云', 76: '小哑铃星云',
  97: '猫头鹰星云',
};
const kinds = {
  GCl: '球状星团', OCl: '疏散星团', SNR: '超新星遗迹', 'Cl+N': '星云与星团',
  Neb: '星云', HII: '电离氢区', PN: '行星状星云', RfN: '反射星云', '*Ass': '恒星云',
};

export const deepObjects = deepCatalog.map(row => {
  const code = 'M' + row.n;
  const type = kinds[row.kind];
  // OpenNGC codes the two portions of Serpens as Se1 and Se2.
  const [constellationCN, constellation] = skyNames[/^Se[12]$/.test(row.con) ? 'Ser' : row.con];
  const dist = row.ly / 3.26156;
  return {
    ...row, code, type, constellation, constellationCN, dist,
    id: 'deep:' + code,
    name: names[row.n] || code + ' ' + type,
    position: positionFor({ ...row, dist }),
    source: row.guide ? guide : hubble + 'messier-' + row.n + '/',
  };
});

// Keep markers at their real projected centres. In a crowded patch, the
// selector still reaches every target, including clusters beyond the disk.
const priority = [1, 42, 13, 57, 45, 16, 27, 97, 8, 22, 20, 24, 2, 3, 5, 11, 15];
const rank = o => priority.includes(o.n) ? priority.indexOf(o.n) : 20 + o.magnitude;
const ordered = deepObjects.slice().sort((a, b) => rank(a) - rank(b));
const v = new Vector3();

export function projectDeepObjects(eye, w, h, field) {
  const result = [];
  const radius = parsecsToScene(field.pc);
  const sun = v.copy(field.sun).project(eye);
  const sx = (1 + sun.x) * w / 2, sy = (1 - sun.y) * h / 2;
  const budget = Math.min(15, Math.max(4, Math.floor(w * h / 72000)));
  for (const item of ordered) {
    if (item.position.distanceTo(field.center) > radius * 1.4) continue;
    v.copy(item.position).project(eye);
    if (Math.abs(v.z) >= 1) continue;
    const x = (1 + v.x) * w / 2, y = (1 - v.y) * h / 2;
    if (x < 20 || x > w - 68 || y < 65 || y > h - 128) continue;
    if ((x < 225 && y < 270) || (x > w - 197 && y < 188)) continue;
    if (Math.abs(x + 17 - sx) < 49 && Math.abs(y - sy) < 26) continue;
    if (result.some(p => Math.abs(p.x - x) < 80 && Math.abs(p.y - y) < 38)) continue;
    result.push({ item, x, y });
    if (result.length === budget) break;
  }
  return result;
}

export function createDeepLayer(activate, invalidate) {
  const scene = document.getElementById('scene');
  const root = document.createElement('div');
  root.id = 'deepLayer';
  root.hidden = true;
  root.innerHTML = `<div class="deep-controls">
    <button id="deepToggle" aria-pressed="false" title="叠加星团、星云与超新星遗迹">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true">
        <circle cx="10" cy="10" r="8"/><path d="m10 3 1.6 5.4L17 10l-5.4 1.6L10 17l-1.6-5.4L3 10l5.4-1.6Z"/>
      </svg>深空天体
    </button>
    <button id="groupEntry" title="缩小到本星系群 (L)">本星系群 ↗</button>
    <select id="deepSelect" aria-label="进入深空天体" hidden></select>
  </div>`;
  const toggle = root.querySelector('button'), chooser = root.querySelector('select');
  const group=root.querySelector('#groupEntry');
  chooser.add(new Option('选择目标 · ' + deepObjects.length, ''));
  const markers = new Map();
  for (const item of deepObjects) {
    const label = item.name.startsWith(item.code + ' ') ? item.name : item.code + ' ' + item.name;
    chooser.add(new Option(label, item.id));
    const button = document.createElement('button');
    button.className = 'deep-spot';
    button.dataset.deep = item.id;
    button.title = label + ' · 约 ' + item.ly.toLocaleString('zh-CN') + ' 光年';
    button.setAttribute('aria-label', '进入' + label);
    button.hidden = true;
    const caption = document.createElement('span');
    caption.textContent = item.code;
    button.append(document.createElement('i'), caption);
    button.onclick = () => activate(item.id);
    root.append(button);
    markers.set(item.id, button);
  }
  scene.append(root);
  let enabled = false, visible = [], aimed;
  function mark(hit, progress = 0) {
    const button = hit?.id === 'deep:toggle' ? toggle : hit?.id==='local-group'?group:markers.get(hit?.id);
    if (button !== aimed) aimed?.classList.remove('aimed');
    aimed = button;
    if (aimed) {
      aimed.classList.add('aimed');
      aimed.style.setProperty('--phase', 360 * progress + 'deg');
    }
  }
  function clear() {
    for (const { item } of visible) markers.get(item.id).hidden = true;
    visible = [];
    mark(null);
  }
  function action(id) {
    if (id !== 'deep:toggle') return;
    enabled = !enabled;
    toggle.setAttribute('aria-pressed', String(enabled));
    chooser.hidden = !enabled;
    if (!enabled) clear();
    invalidate();
  }
  toggle.onclick = () => action('deep:toggle');
  chooser.onchange = () => {
    const id = chooser.value;
    chooser.value = '';
    if (id) activate(id);
  };
  function project(eye, w, h, field) {
    root.hidden = false;
    if (!enabled) return;
    const next = projectDeepObjects(eye, w, h, field);
    for (const previous of visible) {
      if (!next.some(p => p.item === previous.item)) markers.get(previous.item.id).hidden = true;
    }
    visible = next;
    for (const { item, x, y } of visible) {
      const b = markers.get(item.id);
      b.hidden = false;
      b.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    }
  }
  function pick(x, y, hand) {
    if (root.hidden || !root.offsetWidth) return null;
    const pad = hand ? 6 : 0;
    const controls = toggle.parentElement;
    if (x >= controls.offsetLeft - pad && x < controls.offsetLeft + toggle.offsetWidth + pad &&
        y >= controls.offsetTop - pad && y < controls.offsetTop + toggle.offsetHeight + pad)
      return { id: 'deep:toggle', name: enabled ? '收起深空天体' : '显示深空天体', button: true };
    if(x>=controls.offsetLeft-pad&&x<controls.offsetLeft+group.offsetWidth+pad&&
      y>=controls.offsetTop+group.offsetTop-pad&&y<controls.offsetTop+group.offsetTop+group.offsetHeight+pad)
      return {id:'local-group',name:'本星系群',button:true};
    for (const { item, x: cx, y: cy } of visible) {
      if (Math.abs(y - cy) <= 12 + pad && x >= cx - 12 - pad && x <= cx + 50 + pad)
        return { id: item.id, name: item.name, button: true };
    }
    return null;
  }
  return {
    project, pick, mark, action,
    hide() {
      root.hidden = true;
      clear();
    },
    dispose() {
      clear();
      root.remove();
      markers.clear();
    },
  };
}
