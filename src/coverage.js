import { parsecsToScene, shortName } from './exo-atlas.js';
import { GALAXY_RADIUS } from './galactic-zoom.js';

// Bin XZ projections only for the plan view. Coverage counts below always use 3D distances.
export function densityBins(hosts) {
  const bins = new Map();
  for (const { position: p } of hosts) {
    if (!p || Math.hypot(p.x, p.z) > GALAXY_RADIUS) continue;
    const x = Math.round(p.x * 41 / GALAXY_RADIUS);
    const y = Math.round(p.z * 41 / GALAXY_RADIUS);
    const key = x + ',' + y;
    if (!bins.has(key)) bins.set(key, { x, y, count: 0 });
    bins.get(key).count++;
  }
  return [...bins.values()];
}

export function sampleRegion(hosts, center, pc) {
  const r2 = parsecsToScene(pc) ** 2;
  let nearest, min = Infinity, count = 0;
  for (const host of hosts) {
    if (!host.position) continue;
    const d2 = center.distanceToSquared(host.position);
    if (d2 < min) { min = d2; nearest = host; }
    if (d2 <= r2) ++count;
  }
  return { count, nearest, pc: Math.sqrt(min) / parsecsToScene(1) };
}

export function coverageLayer(invalidate) {
  const layer = document.getElementById('coverageMap');
  const button = document.getElementById('coverageToggle');
  const tip = document.getElementById('coverageNote');
  const locator = document.getElementById('diskLocator');
  const arrow = document.getElementById('coverageArrow');
  let hosts, enabled = false, last, sample;
  button.onclick = () => {
    enabled = !enabled;
    button.setAttribute('aria-pressed', String(enabled));
    locator.classList.toggle('coverage', enabled);
    invalidate();
  };
  return {
    load(atlas) {
      hosts = atlas.placed;
      last = null;
      // Numeric bins, not names or markup from a catalog.
      layer.innerHTML = densityBins(hosts).map(({x,y,count}) =>
        `<circle cx="${x}" cy="${y}" r="${.67 + Math.log10(count) * .6}" opacity="${Math.min(.93,.39 + .17 * Math.log2(count))}"/>`
      ).join('');
    },
    project({zoom,center,pc}, visible, state) {
      layer.style.display = enabled ? '' : 'none';
      tip.hidden = !enabled && !(zoom > 3.5 && !visible);
      arrow.style.display = 'none';
      if (tip.hidden) return;
      let note = state === 'error' ? '星表未加载 · 可在系统目录重试' : '正在读取星表';
      if (hosts) {
        if (!last || !last.center.equals(center) || last.pc !== pc) {
          sample = sampleRegion(hosts, center, pc);
          last = { center: center.clone(), pc };
        }
        const { count, nearest } = sample;
        note = zoom < 2.5 ? '青色为已收录系统的分布 · ' + hosts.length.toLocaleString('zh-CN') + ' 个可定位'
          : count ? '半径内收录 ' + count.toLocaleString('zh-CN') + ' 个系统' +
            (visible ? '' : ' · 旋转或放大分辨星点')
          : '半径内暂无记录';
        if (!count && nearest) {
          note += ' · 最近 ' + shortName(nearest) + ' 约 ' + Math.ceil(sample.pc) + ' pc';
          const unit = 41 / GALAXY_RADIUS;
          arrow.setAttribute('d', `M${center.x*unit} ${center.z*unit} L${nearest.position.x*unit} ${nearest.position.z*unit}`);
          arrow.style.display = '';
        }
      }
      if (tip.textContent !== note) tip.textContent = note;
    },
  };
}
