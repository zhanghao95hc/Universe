import {
  createIcons,
  BookOpen,
  Video,
  VideoOff,
  Hand,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Database,
  Focus,
  Plus,
  Minus,
  Camera,
  Orbit,
  LockKeyhole,
  Check,
  X,
  Info,
  SlidersHorizontal,
  Layers,
  Box,
  ExternalLink,
  Mouse,
  Crosshair,
  Sun,
  Search,
  List,
  CalendarDays,
  Upload,
  Waypoints,
  Plane,
  PanelLeftClose,
} from 'lucide';
import { handSymbols } from './hand-symbols.js';

const icons = {
  BookOpen,
  Video,
  VideoOff,
  Hand,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Database,
  Focus,
  Plus,
  Minus,
  Camera,
  Orbit,
  LockKeyhole,
  Check,
  X,
  Info,
  SlidersHorizontal,
  Layers,
  Box,
  ExternalLink,
  Mouse,
  Crosshair,
  Sun,
  Search,
  List,
  CalendarDays,
  Upload,
  Waypoints,
  Plane,
  PanelLeftClose,
};
export const $ = (id) => document.getElementById(id);
export function drawIcons(root = document) {
  createIcons({ root, icons, attrs: { 'stroke-width': 1.7, 'aria-hidden': 'true' } });
}
const icon = (name) => `<i data-lucide="${name}"></i>`;
const tool = (id, name, label) =>
  `<button id="${id}" class="tool" title="${label}" aria-label="${label}">${icon(name)}</button>`;
const models = [
  ['galaxy', '银河系星图', 'MILKY WAY'],
  ['reactor', '聚变核心', 'FUSION CORE'],
  ['satellite', '轨道卫星', 'SATELLITE'],
  ['atom', '原子结构', 'LITHIUM-7'],
  ['earth-core', '地球内部', 'EARTH'],
  ['sun-core', '太阳内部', 'SUN'],
  ['telescope', '空间望远镜', 'TELESCOPE'],
  ['rover', '火星车', 'MARS ROVER'],
];
function setupModelLibrary() {
  const buttons = [$('classicModels'), $('scienceModels')];
  const cards = [...document.querySelectorAll('.library .model')];
  function show(page) {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(page === i)));
    cards.forEach((card, i) => card.hidden = Math.floor(i / 4) !== page);
  }
  buttons.forEach((button, i) => button.onclick = () => show(i));
  const sync = new MutationObserver(() => {
    const index = cards.findIndex(card => card.getAttribute('aria-pressed') === 'true');
    if (index >= 0) show(Math.floor(index / 4));
  });
  for (const card of cards) sync.observe(card, { attributeFilter: ['aria-pressed'] });
  show(0);
}
const gestures = [
  ['open', '张开手掌', '移动手掌旋转视角', '旋转'],
  ['point', '食指指向', '停留 1.5 秒进入系统', '选择'],
  ['zoom', '食指和小指伸直', '上移放大，下移缩小', '缩放'],
  ['fist', '握拳', '移动拳头平移视角', '平移'],
  ['reset', '剪刀手', '保持 0.7 秒复位', '重置'],
];
const activeTips = {
  open:[[16,6],[27,4],[37,9],[44,18]],
  point:[[33,5]], zoom:[[11,5],[40,10]],
  fist:[[24,19]], reset:[[22,5],[38,7]],
};
const toggle = (id, label, symbol) =>
  `<label class="toggle" id="${id}Row">${icon(symbol)}<span>${label}</span><input type="checkbox" role="switch" id="${id}"><i></i></label>`;
const heading = (title) => `<div class="panel-head"><h2>${title}</h2></div>`;

export function mountUI() {
  $('app').innerHTML = `
<header><div class="brand"><svg viewBox="0 0 48 48" aria-hidden="true" fill="currentColor" stroke="#031320" stroke-width="1.25" stroke-linejoin="round">${Array.from({ length: 6 }, (_, i) => `<path transform="rotate(${i * 60} 24 24)" d="M12 3.22H26L32.5 14.47H5.5Z"/>`).join('')}</svg><strong>UNI<em>VERSE</em></strong></div>
 <span class="product">三维天文实验室</span><nav id="workspaceModes" aria-label="工作区"><button data-mode="explore" title="沉浸探索 (I)">探索</button><button data-mode="teaching" title="模型、镜头与手势教学">教学</button><button data-mode="research" title="观测数据与分析工具">研究</button></nav><div id="system"><i></i><span id="headerStatus">摄像头未开启</span></div>
 <button class="help" id="help" aria-label="操作指南">${icon('book-open')}<span>操作指南</span></button></header>
<main data-pane="camera">
 <aside class="left">
  <section class="panel camera-panel">
   <div class="panel-head"><h2>摄像头预览</h2><button id="calibrate" title="单手校准" aria-label="单手校准">${icon('crosshair')}校准</button></div>
   <div class="camera-frame">
    <video id="video" playsinline muted></video><canvas id="handCanvas"></canvas>
    <div id="cameraPlaceholder"><div class="sensor" aria-hidden="true"></div>
    <span id="cameraMessage" role="status">开启摄像头以使用单手控制</span></div>
    <span class="live" id="cameraLive">OFFLINE</span>
   </div>
   <button class="primary" id="cameraButton">${icon('video')}<span>开启摄像头</span></button>
   <p class="privacy">${icon('lock-keyhole')}视频仅在本机处理，不上传或保存</p>
  </section>
  <section class="panel guide">${heading('单手操作')}
   <div class="gestures">${gestures
     .map(
       ([key, title, hint, tag]) => `<div class="gesture" data-gesture="${key}">
    <svg viewBox="0 0 48 48" aria-hidden="true"><path d="${handSymbols[key]}"/>${activeTips[key].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3"/>`).join('')}</svg>
    <div><b>${title}</b><span id="${key}Hint">${hint}</span></div><em>${tag}</em></div>`,
     )
     .join('')}</div>
  </section>
 </aside>
 <section id="viewport" aria-label="三维交互视图">
  <div class="viewport-head"><nav id="trail" aria-label="星图导航"></nav>
   <div class="tools"><div class="journey">${tool('goPrev', 'chevron-left', '上一位置 (Alt+←)')}${tool('goNext', 'chevron-right', '下一位置 (Alt+→)')}</div><button id="launchTheater" title="天象剧场 (T)" aria-label="天象剧场 (T)">天象</button><button id="launchFlight" title="自由飞行 (G)" aria-label="自由飞行 (G)">${icon('plane')}飞行</button>${tool('immersive', 'panel-left-close', '沉浸探索 (I)')}${tool('screenshot', 'camera', '保存三维画面')}${tool('fullscreen', 'maximize', '全屏')}</div>
  </div>
  <div id="scene">
   <div id="preparing" role="status">正在绘制银河系…</div>
   <div class="scene-label"><small id="eyebrow"></small><h1 id="sceneTitle"></h1><span id="subtitle"></span>
    <div id="regionCoords" aria-label="取景中心相对银心的示意坐标，单位秒差距"></div>
   </div>
   <div id="targets"></div><div id="regionAim" aria-hidden="true" hidden></div><div id="handPointer" hidden></div>
   <button id="unlockRegion" title="解除选区 (U)" hidden>${icon('crosshair')}<span>选区已锁定</span>${icon('x')}</button>
   <div id="handMonitor">
    <canvas id="skeleton" width="160" height="100" hidden></canvas>
    <button id="monitorToggle">${icon('video')}<span>开启摄像头</span></button>
   </div>
   <svg id="diskLocator" viewBox="-52 -52 104 104" role="img" aria-label="银河俯视方位图，白色为银心，金色为太阳，青色为取景中心">
    <circle r="49" fill="#030e1cce" stroke="#285269"/>
    <g fill="none" stroke="#376480" stroke-width=".75">
      <circle r="41" stroke-dasharray="1 3"/><circle r="21"/>
      <path d="M-46 0H46M0 -46V46" opacity=".6"/>
      <path d="M-49 0h6M49 0h-6M0 -49v6M0 49v-6" stroke="#7eb6d0" stroke-width="1.5"/>
    </g>
    <path id="diskArms" fill="none" stroke="#71a5cd" stroke-width="2.6" opacity=".4" stroke-linecap="round"/>
    <ellipse rx="8" ry="3.3" transform="rotate(-22)" fill="#b5d8ed66"/>
    <g id="coverageMap" fill="#35edff" style="display:none"></g>
    <path id="coverageArrow" stroke="#ffe4ab" stroke-dasharray="1.8 1.8" stroke-width="1.2" fill="none"/>
    <circle r="2.4" fill="#fff"/>
    <circle id="locatorSun" r="2.6" stroke="#55391b" fill="#ffc168"/>
    <g id="locatorTarget" fill="#60ffff">
      <circle id="locatorField" fill="#3bf5ff21" stroke="#4af6ff" stroke-width="1.2"/>
      <circle r="2" />
    </g>
   </svg>
   <button id="coverageToggle" aria-pressed="false" title="显示已收录的行星系统分布">${icon('layers')}星表覆盖</button>
   <span id="coverageNote" hidden></span>
   <div id="hostReticle" aria-hidden="true" hidden></div>
   <div id="systemHover" hidden></div>
   <div id="destinations" hidden aria-label="推荐行星系统"></div>
   <button id="browseSystems" class="map-action" data-aim="browse" aria-label="搜索行星系统" title="搜索行星系统" hidden>${icon('search')}<span>系统目录</span></button>
   <button id="skyEntry" data-aim="sky:enter" title="探索全天 88 个星座" hidden>${icon('waypoints')}星座</button>
   <div id="skyUI" hidden>
     <div id="skyLabels"></div>
     <div id="skyStar" hidden><b></b><span></span><button data-aim="sky:unpin" aria-label="收起恒星信息">${icon('x')}</button></div>
     <div id="skyDock" aria-label="星座控制">
       <button data-aim="sky:left" aria-label="上一个星座" title="上一个星座">${icon('chevron-left')}</button>
       <button data-aim="sky:list" id="skyList">${icon('search')}星座目录</button>
       <button data-aim="sky:right" aria-label="下一个星座" title="下一个星座">${icon('chevron-right')}</button>
       <i></i>
       <button data-aim="sky:earth" id="skyEarth">地球视角</button>
       <button data-aim="sky:depth" id="skyDepth">三维纵深</button>
     </div>
   </div>
   <section id="skyDirectory" aria-label="星座目录" hidden></section>
   <button id="facts" class="map-action" hidden>${icon('info')}天体数据</button>
   <button id="dateButton" class="map-action" hidden>${icon('calendar-days')}行星位置</button>
   <div id="distances" hidden aria-label="星图缩放刻度">
     <div class="scale-track" aria-hidden="true"><i></i></div>
     <input type="range" id="zoomRail" min="0" max="4" step="0.01" value="0" aria-label="星图连续缩放" title="拖动缩放，点击下方刻度定位">
     <div id="scaleStops"></div>
   </div>
   <section id="navigator" aria-label="行星系统目录" hidden>
     <div class="navigator-head"><h2>行星系统</h2><small id="systemCount"></small><button class="tool" aria-label="关闭目录" data-aim="dismiss">${icon('x')}</button></div>
     <label class="system-input">${icon('search')}<input id="systemQuery" type="search" autocomplete="off" placeholder="搜恒星、行星或 HIP / HD 编号" aria-label="搜索行星系统" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="systemResults"></label>
     <div class="filter-bar"><button data-aim="filter:near">按距离</button><button data-aim="filter:multi">多行星</button><button data-aim="filter:imaged">直接成像</button><button data-aim="filter:unknown">距离未知</button></div>
     <div id="systemResults" role="listbox" aria-label="匹配的系统与行星"></div>
     <div id="systemEmpty" hidden></div>
     <div class="navigator-foot"><button data-aim="prev" aria-label="上一页">${icon('chevron-left')}上一页</button><output id="pageReadout"></output><button data-aim="next" aria-label="下一页">下一页${icon('chevron-right')}</button></div>
   </section>
   <button id="back" hidden>${icon('chevron-left')}<span></span></button>
   <button id="separate" hidden>${icon('layers')}<span>拆解模型</span></button>
   <div class="zoom">${tool('plus', 'plus', '放大')}${tool('fit', 'focus', '视角复位')}${tool('minus', 'minus', '缩小')}</div>
   <div id="contextHint"></div>
   <div id="renderError" role="alert" hidden>三维视图暂时无法显示，请检查图形加速后重新加载。<button id="reloadScene">重新加载</button></div>
  </div>
  <div id="infoCard" hidden></div>
  <dialog id="dateDialog" aria-labelledby="dateTitle">
    <div class="dialog-head"><h2 id="dateTitle">太阳系行星位置</h2>${tool('closeDate', 'x', '关闭日期选择')}</div>
    <form id="ephemerisForm"><label for="solarDate">起始时刻 · UTC</label>
      <input id="solarDate" type="datetime-local" min="1800-01-01T00:00" max="2050-12-31T23:59" required>
      <p>按 NASA/JPL 近似轨道根数计算，适用 1800 至 2050 年。地球用地月质心近似，轨距仍按展示比例压缩。</p>
      <p>定位后暂停公转。再次开启公转将从选定时刻加速演示。</p>
      <div class="date-actions"><button type="button" id="demoPosition">恢复演示</button><button type="button" id="dateNow">此刻</button><button type="submit">定位</button></div>
    </form>
  </dialog>
  <div class="status"><div>${icon('hand')}<span id="notice" role="status" hidden></span><span id="gestureStatus"></span></div><output id="magnification">1.0×</output></div>
 </section>
 <div class="mobile-tabs">${[
   ['camera', 'video', '手势'],
   ['models', 'box', '模型'],
   ['display', 'sliders-horizontal', '控制'],
 ]
   .map(([id, ico, n]) => `<button data-pane="${id}">${icon(ico)}${n}</button>`)
   .join('')}</div>
 <aside class="right">
  <section class="panel library"><div class="panel-head"><h2>模型选择</h2><button id="importModel">${icon('upload')}导入 GLB</button></div>
   <input id="modelFile" type="file" accept=".glb,model/gltf-binary" hidden>
   <div class="model-pages" role="group" aria-label="模型分类">
    <button id="classicModels">基础模型</button><button id="scienceModels">科教模型</button>
   </div>
   <div class="models">${models.map(([id, cn, en], index) => `<button class="model" data-model="${id}" ${index >= 4 ? 'hidden' : ''}><i class="model-art" aria-hidden="true"></i><span><b>${cn}</b><small>${en}</small></span>${icon('check')}</button>`).join('')}</div>
  </section>
  <section class="panel controls">${heading('显示控制')}
   <div class="control-body">
    <div id="layers"><div class="segmented"><button id="overview">银河星图</button><button id="catalog">近邻星表</button><button id="constellations">星座</button></div>
     <select aria-label="定位恒星" id="findStar" hidden></select>
     <button class="link" id="solarLink">${icon('sun')}进入太阳系${icon('chevron-right')}</button>
     <button class="link" id="skyLink" hidden>${icon('waypoints')}星座目录 · 88${icon('chevron-right')}</button>
    </div>
    ${toggle('skyLines', '星座连线', 'waypoints')}
    <button class="link" id="systemsLink" disabled>${icon('list')}<span>加载行星系统…</span>${icon('chevron-right')}</button>
    <select id="findPlanet" aria-label="定位天体" hidden></select>
    <div id="explosion"><label for="explode">拆解程度 <output id="explodeValue">0%</output></label><input type="range" id="explode" min="0" max="100" value="0" aria-label="拆解程度"></div>
    ${toggle('autoRotate', '自动旋转', 'orbit')}${toggle('labels', '天体标记', 'crosshair')}${toggle('orbits', '显示轨道', 'orbit')}${toggle('playing', '行星公转', 'sun')}<small id="periodNote" hidden></small>${toggle('wireframe', '线框模式', 'box')}
    <button class="secondary" id="reset">${icon('rotate-ccw')}重置视角<kbd>R</kbd></button>
   </div>
  </section>
 </aside>
</main>
<footer><div>${icon('mouse')}拖动旋转<span>·</span>滚轮缩放<span>·</span>右键平移</div><button id="sources">${icon('database')}数据与素材来源 ${icon('external-link')}</button></footer>
<dialog id="details"><div class="dialog-head"><h2 id="dialogTitle"></h2>${tool('close', 'x', '关闭')}</div><div id="dialogBody"></div></dialog>`;
  drawIcons();
  setupModelLibrary();
  $('reloadScene').onclick = () => location.reload();
  $('close').onclick = () => $('details').close();
  $('details').onclick = (e) => {
    if (e.target === $('details')) $('details').close();
  };
  $('help').onclick = () =>
    dialog(
      '操作指南',
      `
  <h3>自由探索银河</h3><p>伸出食指指向任意星区。看到青色准星后，保持食指伸直，再伸出同一只手的小指。预览中两个指尖亮起金环后，整只手上移放大、下移拉远，收起小指停止缩放。按 U 或点击锁定提示解除选区。也可用滚轮放大光标处，或点选空白星区，再拖动下方滑块连续缩放。点击刻度文字可直达对应范围。选择「银河全景」返回银心。</p>
  <p>按 I 收起或恢复两侧面板，按 F 全屏。摄像头开启时，沉浸模式只显示手部骨架。选择「校准」可按中心和四角的提示调整指针范围。短时丢失跟踪将暂停选择计时，成功后请移开食指。</p>
  <p>想看太阳附近的恒星，短暂指向金色太阳，再伸出小指并上移。想进入系统，保持食指指向太阳或已标记的宿主星 1.5 秒。未收录系统的区域仍可探索，示意星点不会触发进入。</p>
  <p>左上角显示取景中心相对银心的示意坐标，X 轴朝向太阳，Y 轴垂直银盘，Z 轴位于盘面。刻度表示取景半径，单位 pc（秒差距）。放大后的右上角是银盘俯视图，白点代表银心，金点代表太阳，青色圆圈标出当前星区。</p>
  <p>进入系统后，移开食指，再指向行星停留可放大查看。返回时保留原来的位置和倍率。返回、目录、筛选与翻页也支持停留。目录可搜索行星或恒星，缺距离的记录保留在目录和天球方向图层。点击「天体数据」查看参数与文献。</p>
  <p>切换到近邻星表，可选择恒星查看距离和光谱型。选择其他模型后，食指指向“拆解模型”或“重新组装”停留 1.5 秒即可操作。也可拖动拆解滑块或按 E 键。</p>
  <h3>星座</h3><p>在银河星图选择「星座」，从地球视角辨认全天星座。通过星座目录搜索星座、恒星或 HIP 编号。点选或用食指停留 1.5 秒可切换星座、查看星名和距离，指向带金环的恒星可进入行星系统。</p>
  <p>选择「三维纵深」，张掌旋转，观察组成星座的恒星离太阳有多远。虚线指向太阳，缺少距离的恒星只在地球视角显示。「地球视角」按 J2000 星表方向展示全天，未按当地时刻和地平线裁剪。</p>
  <h3>探索记录与天区</h3><p>按 Ctrl + K 或打开顶栏搜索，可直达太阳系天体、星座、深空目标或指定行星。收藏视角可以保存当前取景，在本机重新打开。选中「星表覆盖」查看已收录系统的投影密度，距离提示以三维取景中心为起点。</p>
  <p>在系统目录或星座目录的搜索框里，按 ↑ 或 ↓ 选择结果，Page Up 或 Page Down 翻页，回车进入，Esc 关闭目录。从行星系统返回同一张星图时，系统目录会保留刚才的筛选和选中项。</p>
  <h3>飞行与天象剧场</h3><p>按 G 进入自由飞行。拖动转向，滚轮或双指缩放可前进、后退。W、S 前后移动，A、D 左右移动，空格刹停。输入系统名或 Gaia DR3 编号，按回车飞向目标。</p>
  <p>按 T 打开天象剧场，按 L 直达本星系群。试试「轨道实验」里的「半径 ×2」，再按「推进 1 年」看行星走了多远。虚线标出 1 AU，轨距经过压缩。模型采用圆轨道，忽略行星质量，恒星质量和光度可单独调整。</p>
  <p>星座的天区系统按天球边界归类。天区中投影相邻的系统，在三维空间中可能相距遥远。缺少距离的目标只在方向图层和目录展示。</p>
  <h3>单手控制</h3><p>手掌朝向镜头，整只手放入取景框。尽量保持光线均匀。握拳平移、张掌旋转。缩放时伸直食指和小指，收起中指和无名指，拇指自然放松。伸出食指和中指保持 0.7 秒复位。单手校准可调整指针范围、灵敏度、缩放启动距离和停留时间。</p>
  <h3>星绘与导出</h3><p>在星座的地球视角切换「星绘」，图案为原创艺术示意。相机按钮可以导出纯净画面、科学标注或探索海报，最高 3840 × 2160。图片只包含三维场景和选定的题注。</p>
  <h3>时间与卫星</h3><p>太阳系默认按当前 UTC 时刻近似定位，可通过「行星位置」更改。右侧选择速度、正向或反向，再按播放。进入行星特写后，选择「卫星轨道」并指向卫星即可查看资料。系外行星仅按相对时间演示。</p>
  <h3>科教工具</h3><p>「行星对比」可同时查看 2 至 5 颗行星，切换「轨道分析」可拖动公转进度。顶栏「科普导览」有三条可暂停的路线。在地球或太阳特写里点「内部结构」进入分层模型。「导入 GLB」仅支持内嵌资源的本地模型，切换模型后需重新选择文件。</p>
  <p>需要更新系外行星目录时，打开「搜索与收藏」中的「版本与星表」。可主动检查 GitHub 上的快照，也可导入本地文件。安装前请核对日期和校验值。</p>
  <h3>鼠标与键盘</h3><p>左键拖动旋转，右键拖动平移，滚轮缩放。触屏可单指旋转、双指缩放或平移。</p>
  <p>方向键旋转，＋ / − 缩放，R 复位，F 全屏，Esc 退出全屏或返回上一级。相机图标可导出 PNG 或录制无声 WebM，均不包含摄像头画面。</p>`,
    );
  $('sources').onclick = () =>
    dialog(
      '数据与素材来源',
      `
  <h3>银河系与近邻恒星</h3><p>银河旋臂、中心棒、局部星云和背景星团均为三维程序化示意，不参与系统选择。近邻视图取自 <a href="/catalog/LICENSE.txt" target="_blank" rel="noopener">HYG 4.1 · David Nash / Astronomy Nexus</a>，共 109,400 条距离太阳不超过 1,000 秒差距的恒星记录。星表覆盖不完整，颜色及亮度经过显示调整。</p>
  <p>星表经筛选、压缩和坐标变换，衍生数据按 <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a> 共享。</p>
  <p>Gaia DR3 为太阳周边约 500 pc 内的抽样，在星图中作为背景，在自由飞行中可按编号定位。部分记录与 HYG 重叠。真实比例保留已知半径和线性轨距，系外轨道方向、初相为示意。宜居带只表示辐照条件。<a href="/catalog/observations.txt" target="_blank" rel="noopener">ESA Gaia、NASA 误差与模型来源</a></p>
  <h3>全天星座</h3><p>连线取自 Stellarium 现代星空，中文星名参考 Stellarium 中国星空，坐标、视星等和距离估计取自 HYG 4.1。星座连线用于辨认图案，与天区边界及恒星的物理联系无关。地球视角以日心近似，背景星云为装饰。<a href="/catalog/constellations.txt" target="_blank" rel="noopener">数据处理、署名与 CC BY-SA 4.0 许可</a></p>
  <p>天区边界和归属计算来自 <a href="/catalog/sky-boundaries.txt" target="_blank" rel="noopener">Astronomy Engine · MIT</a>，独立于星座连线。</p>
  <h3>深空天体</h3><p>位置与编号改编自 OpenNGC © Mattia Verga（CC BY-SA 4.0）。距离与亮度参考 NASA 哈勃梅西耶目录及摄影指南表 4。近景由程序生成，颜色和内部结构为示意。<a href="/catalog/deep-space.txt" target="_blank" rel="noopener">逐项来源与许可说明</a></p>
  <h3>系外行星</h3><p>宿主和已确认行星取自 <a href="https://doi.org/10.26133/NEA13" target="_blank" rel="noopener">NASA Exoplanet Archive · PSCompPars</a>，由加州理工学院运营。按宿主名称分组，距离缺失的记录不绘制在三维银河中。<a href="/catalog/exoplanets.txt" target="_blank" rel="noopener">数据处理与署名</a></p>
  <p>Kepler-16 展示双星绕质心运动，其他多星系统只绘制目标宿主与已归档行星。恒星颜色参考温度，行星表面和方位均为想象示意。沉浸展示会压缩轨距和部分偏心率。公转按已知周期比例加速，缺少有效周期的行星静止。每个系统可查各项参数的原始出处和估算标记。</p>
  <h3>太阳系</h3><p><a href="/solar/credits.txt" target="_blank" rel="noopener">Solar System Scope / INOVE · CC BY 4.0</a> 提供表面贴图。轨道参数参考 NASA/JPL。三维轨道距离经压缩，星体放大。<a href="/solar/satellites.txt" target="_blank" rel="noopener">21 颗天然卫星</a>使用简化轨道。<a href="/catalog/science-models.txt" target="_blank" rel="noopener">天体内部与探测器模型</a>用于教学示意。</p>
  <h3>手势与其他模型</h3><p><a href="/vision/NOTICE.txt" target="_blank" rel="noopener">Google MediaPipe</a> 在设备本地识别单手。聚变核心和卫星是概念模型，锂原子中的电子轨道为教学示意。手掌全息图、模型封面与背景星云为 AI 绘制的示意美术，不代表观测数据。</p>`,
    );
}
function dialog(title, html) {
  $('dialogTitle').textContent = title;
  $('dialogBody').innerHTML = html;
  $('details').showModal();
}
