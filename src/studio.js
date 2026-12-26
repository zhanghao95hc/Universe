import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGalaxy } from './galaxy.js';
import { SUN_X } from './stellar-data.js';
import { createSolarSystem } from './solar.js';
import { createModel } from './models.js';
import { describePart } from './parts.js';
import { createTargets } from './targets.js';
import { backgroundStars, fitDistance, stars } from './navigation.js';
import { $ } from './ui.js';
import { createExoSystem } from './exo-scene.js';
import { loadExoplanets } from './exo-data.js';
import { createHostLayer, buildAtlas, lightYears, shortName } from './exo-atlas.js';
import {
  GALAXY_RADIUS,
  FIELD_PC,
  MAX_ZOOM,
  createRegionFocus,
  mapPoint,
  rescaleMap,
  createZoomMotion,
  approachPose,
} from './galactic-zoom.js';
import { createExplorer, describeWorld } from './explorer.js';
import { mountInstruments } from './science-controls.js';
import { scales } from './science.js';
import { coverageLayer, sampleRegion } from './coverage.js';
import { createLogbook } from './logbook.js';
import { createStreaks } from './flight-light.js';
import { captureScene } from './scene-capture.js';
import {observatory} from './observatory.js';
import {crossScale} from './expedition.js';
import {recorder} from './recording.js';
import { createPoster } from './poster.js';
import { createLab } from './lab.js';
import { createCatalogDialog } from './catalog-dialog.js';
import { createDeck } from './hand-deck.js';
import { makeJourney, readDisplay, restoreDisplay, cluster } from './journey.js';
import { createTours } from './tours.js';
import { createTimeline } from './timeline.js';
import { deepObjects, createDeepLayer, createDeepModel } from './deep-space.js';
import { createPlaybackClock, frameKind, mountQualityControl } from './render-settings.js';
import './render-settings.css';

const zero = new T.Vector3();
const sunPosition = new T.Vector3(SUN_X, 0, 0);
// Roll the camera, never the catalogue. Projection, picking and exported frames
// all use the same orientation, including the approach to a planetary system.
const discRoll = -0.37;
const overviewDistance = (aspect) =>
  fitDistance(GALAXY_RADIUS, aspect) * T.MathUtils.clamp(0.87 / aspect, 0.65, 0.86);

class StudioCamera extends T.PerspectiveCamera {
  roll = 0;

  // OrbitControls also calls lookAt from pointer and touch handlers between
  // frames. Keep the actual camera rolled then too, so picking never jumps.
  lookAt(...args) {
    super.lookAt(...args);
    if (this.roll) this.rotateZ(this.roll);
  }
}
const headings = {
  overview: ['MILKY WAY', '银河系', '银盘与旋臂为结构示意'],
  catalog: ['HYG 4.1', '近邻星表', '距太阳 1,000 秒差距以内'],
  sky: ['CONSTELLATIONS', '星座', '地球视角 · J2000'],
  solar: ['SOLAR SYSTEM', '太阳系', '轨道间距已压缩，天体大小经放大'],
  reactor: ['FUSION CORE', '聚变核心', '概念模型'],
  satellite: ['ORBITAL SATELLITE', '轨道卫星', '结构示意'],
  atom: ['LITHIUM-7', '锂原子', '锂-7 · 电子轨道为教学示意'],
  'earth-core': ['EARTH INTERIOR', '地球内部', '分层剖面 · 厚度为示意'],
  'sun-core': ['SOLAR INTERIOR', '太阳内部', '分层剖面 · 厚度为示意'],
  telescope: ['SPACE TELESCOPE', '空间望远镜', '光学系统与平台 · 概念模型'],
  rover: ['MARS ROVER', '火星车', '移动探测平台 · 概念模型'],
  local: ['LOCAL  /  GLB', '本地模型', '仅在本机查看'],
  deep: ['DEEP SKY', '深空天体', '星团与星云三维示意'],
};
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
export function createStudio({ onView, report, notify, cancelAim }) {
  const host = $('scene'),
    canvas = document.createElement('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const quality = mountQualityControl(document.querySelector('.controls .panel-head'), notify);
  const clock = createPlaybackClock();
  renderer.setPixelRatio(quality.sample(performance.now(), false));
  host.prepend(canvas);
  canvas.setAttribute('aria-label', '三维模型，可拖动旋转、滚轮缩放和右键平移');
  const scene = new T.Scene(),
    eye = new StudioCamera(38, 1, 0.003, 150);
  const night = new T.Color('#020410');
  scene.background = night;
  const orbit = new OrbitControls(eye, canvas);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.11;
  orbit.autoRotateSpeed = 0.85;
  orbit.zoomSpeed = 1.15;
  orbit.panSpeed = 0.8;
  orbit.screenSpacePanning = true;
  orbit.zoomToCursor = false;
  const bg = backgroundStars();
  const streaks = createStreaks();
  scene.add(streaks.points);
  scene.add(bg);
  // A distant illustrative sky, behind both the interactive disk and the
  // stars. A WebGL background keeps it in the exported PNG as well.
  const skyMap = new T.TextureLoader().load('/deep-sky.webp', () => {
    if (!destroyed) invalidate();
  });
  skyMap.colorSpace = T.SRGBColorSpace;
  function setSky(strength) {
    scene.background = model && mode !== 'deep' ? null : strength && skyMap.image ? skyMap : night;
    scene.backgroundIntensity = strength * strength;
  }
  const targets = createTargets(activate);
  const explorer = createExplorer({ activate, seekZoom, cancelAim });
  const motion = createZoomMotion();
  const region = createRegionFocus();
  const reticle = $('regionAim');
  const projected = new T.Vector3();
  let wheelOrigin = null;
  const releaseTarget = $('unlockRegion');
  releaseTarget.onclick = clearRegion;
  const field = {
    zoom: 1,
    pixelRatio: renderer.getPixelRatio(),
    pc: FIELD_PC,
    center: orbit.target,
    anchorId: null,
    sun: sunPosition,
    ranked: [],
  };
  let passage = null,
    resetArc = null;
  let atlas,
    starLayer,
    system = null,
    priorStar = null,
    destroyed = false;
  let previousMap = null,
    showMoons = false,
    coreReturn = null,
    localName = '',
    date = null;
  let sky,
    skyRequest,
    skyOrigin,
    starBuffer,
    skyPending = false;
  const ray = new T.Raycaster(),
    cursor = new T.Vector2(),
    offset = new T.Vector3();
  let warming, galaxy,
    solar,
    model,
    mode = 'overview',
    focus = null,
    returnTo = 'overview',
    catalogState = 'loading';
  let w = 1,
    h = 1,
    standard = 1,
    flight = null,
    locked = false,
    selected = null,
    halted = false,
    elapsed = 0,
    dirty = true;
  let lastDraw = 0,
    assembly = null,
    fraction = 0;
  const invalidate = () => {
    dirty = true;
  };
  const recording=recorder(canvas,host,notify,invalidate);
  const observe=observatory(host,notify,target=>{
    renderer.render(scene,eye);
    const s=Math.min(target.width/canvas.width,target.height/canvas.height);
    const w=canvas.width*s,h=canvas.height*s;
    const ctx=target.getContext('2d');
    ctx.clearRect(0,0,target.width,target.height);
    ctx.drawImage(canvas,(target.width-w)/2,(target.height-h)/2,w,h);
    invalidate();
  });
  let bodyPin=null;
  const coverage = coverageLayer(invalidate);
  const deep = createDeepLayer(activate, invalidate);
  const deck = createDeck(host,activate);
  const tools=$('viewport').querySelector('.tools');
  // Keep the map controls clear of the toolbar, including in fullscreen.
  const toolSize=new ResizeObserver(()=>{
    host.style.setProperty('--toolSpan',Math.ceil(tools.getBoundingClientRect().width)+'px');
  });
  toolSize.observe(tools);
  // Keep the optional renderers, their shaders and event listeners out of
  // the initial map. Only the latest requested view may open after a load.
  let free, theater, entryRequest = 0;
  const modalOptions = {
    onStart() { tours.pause(); cancelAim(); },
    close: resetTiming,
  };
  async function openExhibit(button, page) {
    const request = ++entryRequest;
    const stale = () => destroyed || request !== entryRequest || document.querySelector('dialog[open]');
    button.setAttribute('aria-busy', 'true');
    try {
      if (page === 'flight') {
        if (!free) {
          const { mountFlight } = await import('./flight.js');
          if (stale()) return;
          free = mountFlight($('viewport'), {
            ...modalOptions, catalog: () => atlas, current: () => system,
            enter(id) { navigate({ mode:'solar', system:id === 'solar' ? null : id }); },
          });
        }
        free.open();
      } else {
        if (!theater) {
          const { mountTheater } = await import('./theater.js');
          if (stale()) return;
          theater = mountTheater($('viewport'), {
            ...modalOptions, enter() { navigate({ mode:'overview' }); },
          });
        }
        theater.open(page);
      }
    } catch (error) {
      if (!destroyed) {
        console.warn('无法打开三维视图', error);
        notify('视图加载失败，请重试或重新加载页面');
      }
    } finally {
      button.removeAttribute('aria-busy');
    }
  }
  for (const [id, page] of [['launchFlight','flight'],['launchTheater',0],['groupEntry',3]]) {
    const button = $(id);
    button.onclick = () => openExhibit(button, page);
  }
  let neighbors=[];
  const visits = makeJourney();
  function syncVisits() {
    for (const [key, state, title] of [['goPrev',visits.previous,'上一位置'],['goNext',visits.next,'下一位置']]) {
      const el = $(key);
      el.disabled = !state || mode==='local';
      el.title = state ? title+' · '+state.name : title;
    }
  }
  function remember() {
    visits.record(snapshot());
    syncVisits();
  }
  function revisit(forward) {
    const entry = visits.move(forward, snapshot());
    if (!entry) return;
    tours.end();
    travel(entry);
    syncVisits();
  }
  $('goPrev').onclick = () => revisit(false);
  $('goNext').onclick = () => revisit(true);
  const navigate = (entry) => { tours.end(); remember(); travel(entry); };
  const logbook = createLogbook({ snapshot, restore: navigate, navigate, notify });
  const lab = createLab({ notify, navigate });
  const catalogs = createCatalogDialog(logbook.dialog);
  const timeline = createTimeline({ container:document.querySelector('.control-body'), playing:$('playing'), invalidate });
  $('reset').before($('timeline'));
  function replaceSystem(entry) {
    const saved=previousMap, origin=returnTo;
    travel(entry);
    previousMap=saved;returnTo=origin;
    present();
  }
  const instruments=mountInstruments(host,{
    onScale(scale,habitable){
      const entry=solar && !focus && snapshot();
      if (!entry) {
        if(solar) instruments.apply(solar);
        return;
      }
      remember();
      delete entry.camera;
      entry.display.orbits=true;
      replaceSystem({...entry,scale,habitable});
    },
    onGaia(value){galaxy?.gaia.enable(value);invalidate();}
  });
  const actions = document.createElement('div');
  actions.id = 'bodyActions';
  actions.innerHTML = '<button id="openMoons" hidden>卫星轨道</button><button id="openCore" hidden>内部结构</button>';
  host.append(actions);
  $('openMoons').onclick = () => activate('openMoons');
  $('openCore').onclick = () => activate('openCore');
  const tours = createTours({
    host,
    start: remember,
    busy:() => !!passage || !!flight || skyPending || (mode === 'sky' && sky.flying),
    go(entry) {
      if (!entry.sky && entry.mode==='sky' && mode==='sky' && entry.id===sky.snapshot().id && entry.depth!==sky.snapshot().depth) {
        sky.action(entry.depth ? 'sky:depth' : 'sky:earth');
        return;
      }
      travel(entry);
      if (entry.split && mode === entry.mode && model) $('separate').click();
    },
  });
  logbook.dialog.addEventListener('routeplay',event=>tours.begin(event.detail));
  const parentOf = (moon) => solar?.bodies.find(body => body.id === moon?.parentId);
  const isGroup = () => showMoons && !!focus && !focus.parentId;
  const bodyById = (asset,id) => asset.bodies?.find(b => b.planet?.name === id || b.id === id)
    || asset.moons?.find(b => b.id === id);
  logbook.setDeep(deepObjects);
  let deepTarget, skyTrip, atlasState = 'loading';
  orbit.addEventListener('change', invalidate);
  const disposeMode = (keepGalaxy = false) => {
    if (model) {
      model.dispose();
      model = null;
    }
    if (solar) {
      clock.reset();
      solar.dispose();
      solar = null;
    }
    if (galaxy && !keepGalaxy) {
      scene.remove(galaxy.group);
      galaxy.dispose();
      galaxy = null;
    }
  };
  const isMap = () => mode === 'overview' || mode === 'catalog';
  const itemTitle = () =>
    system
      ? focus?.planet?.name || shortName(system)
      : focus?.name || (mode === 'local' ? localName : mode === 'deep' ? deepTarget.name : headings[mode][1]);
  const reading = () =>
    mode === 'catalog'
      ? catalogState === 'ready'
        ? starLayer
          ? '109,400 条 HYG 记录 · 青色星点可进入'
          : '109,400 颗恒星 · J2000'
        : catalogState === 'error'
          ? '星表读取失败'
          : '星表加载中'
      : headings[mode][2];
  function catalogChange({ state }) {
    catalogState = state;
    $('catalog').disabled = state === 'loading';
    $('catalog').textContent = state === 'error' ? '重试星表' : '近邻星表';
    if (state === 'error') notify('近邻星表读取失败，请在显示控制中点「重试星表」');
    if (mode === 'catalog' && !focus) $('subtitle').textContent = reading();
    invalidate();
  }
  function pose() {
    let center = zero.clone(),
      dir = new T.Vector3(0, 16, 22),
      radius = GALAXY_RADIUS;
    if (mode === 'overview') {
      dir.set(6.5, 10.6, 22);
    } else if (mode === 'catalog') {
      center.copy(focus?.position || galaxy.sunPosition);
      radius = focus ? Math.max(0.004, Math.min(0.072, focus.dist * 0.00045)) : 0.52;
      if (focus) dir.copy(eye.position).sub(orbit.target).normalize();
    } else if (mode === 'solar') {
      dir.set(0, 13, 17);
      radius = 6.95;
      if (focus) {
        center.copy(focus.mesh.position);
        radius = focus.radius * (focus.id === 'saturn' ? 3.4 : 1.85);
        if (isGroup()) {
          radius = focus.radius * 7.6;
          dir.set(0,1.6,1).applyAxisAngle(new T.Vector3(0,0,1), focus.id==='earth' ? 0 : focus.tilt*Math.PI/180);
        } else if (focus.id !== 'sun' && focus.id !== 'host') {
          dir.copy(center).normalize().negate();
          dir.applyAxisAngle(new T.Vector3(0, 1, 0), 0.77);
          dir.y += 0.42;
        }
      }
    } else if (model) {
      dir.set(4, 3, 9);
      const f = fraction;
      radius = {
        reactor: 2.44 + 1.72 * f,
        satellite: 3.75 + 1.75 * f,
        atom: 2.45 + 0.7 * f,
        'earth-core': 1.95 + 1.75*f,
        'sun-core': 1.95 + 1.75*f,
        telescope: 2.62 + 1.22*f,
        rover: 2.3 + 1.24*f,
        local: 2.35 + 1.3 * f,
        deep: 2.6,
      }[mode];
    }
    const distance =
      mode === 'overview' ? overviewDistance(eye.aspect) : fitDistance(radius, eye.aspect);
    return { center, position: dir.setLength(distance).add(center), distance };
  }
  function resetMomentum() {
    orbit.autoRotate = false;
    orbit.enableDamping = false;
    orbit.update();
    orbit.enableDamping = true;
  }
  function limits() {
    orbit.minDistance =
      mode === 'catalog'
        ? 0.0025
        : focus
          ? focus.radius * 1.24
          : mode === 'overview'
            ? standard / MAX_ZOOM
            : mode === 'solar'
              ? 0.65
              : 1.1;
    orbit.maxDistance =
      mode === 'overview' ? standard : Math.max(standard * 2.8, mode === 'catalog' ? 3 : 45);
    eye.near = mode === 'overview' ? 0.000005 : mode === 'catalog' ? 0.00005 : 0.003;
    eye.far = Math.max(150, orbit.maxDistance + 30);
    eye.updateProjectionMatrix();
  }
  function moveTo(pose, smooth = false, after) {
    resetArc = null;
    // Keep the previous distance through transitions across several orders
    // of magnitude, even if the new map has different interaction limits.
    const before = eye.position.clone();
    const previousCenter = orbit.target.clone();
    resetMomentum();
    flight = null;
    orbit.enabled = true;
    if (smooth && !reduce.matches) {
      const direction = before.sub(previousCenter);
      const endDirection = pose.position.clone().sub(pose.center);
      const fromDistance = direction.length(),
        toDistance = endDirection.length();
      const arc = new T.Quaternion().setFromUnitVectors(direction.normalize(), endDirection.normalize());
      flight = {
        direction,
        arc,
        fromDistance,
        toDistance,
        at: previousCenter,
        target: pose.center,
        start: performance.now(),
        after,
      };
      orbit.maxDistance = Math.max(orbit.maxDistance, fromDistance);
      orbit.minDistance = Math.min(orbit.minDistance, fromDistance);
      orbit.enabled = false;
    } else {
      eye.position.copy(pose.position);
      orbit.target.copy(pose.center);
      orbit.update();
      after?.();
    }
    invalidate();
  }
  function frame(smooth = false) {
    const p = pose();
    standard = p.distance;
    limits();
    moveTo(p, smooth);
  }
  // Defer the second camera and its star field until the first visit. Keep
  // the current scene interactive if either the local JS or JSON is missing.
  async function openSky() {
    skyPending = true;
    if (skyRequest) return;
    try {
      skyRequest = import('./sky.js').then(({ loadSky }) =>
        loadSky({ canvas, renderer, texture: skyMap, cancelAim, invalidate, activate, report, onSkyChange: recordSky, remember }),
      );
      sky = await skyRequest;
      if (destroyed) return sky.dispose();
      if (starBuffer) sky.load(starBuffer);
      if (atlas) sky.link(atlas.all);
      if (skyPending) setView('sky');
    } catch (error) {
      sky?.dispose();
      sky = null;
      if (skyPending && !destroyed) notify('星座数据读取失败，请重新选择星座');
      skyPending = false;
      console.warn(error);
    } finally {
      skyRequest = null;
    }
  }
  function mapSnapshot() {
    return {
      mode,
      position: eye.position.clone(),
      target: orbit.target.clone(),
      focus,
      standard,
      anchorId: field.anchorId,
    };
  }
  function snapshot(includeCamera = true) {
    if (mode === 'local' || passage || (includeCamera && (flight || sky?.flying))) return null;
    if (mode === 'sky') {
      const view = sky.snapshot();
      return { mode, display:readDisplay($), name: sky.name, id: view.id, depth: view.depth, hip: view.hip, sky: view };
    }
    const entry = { mode, name: itemTitle(), focus: focus?.planet?.name || focus?.id || null };
    if (mode === 'deep') entry.id = deepTarget.id;
    if (mode === 'solar') {
      entry.system = system?.id || null;
      entry.scale=solar.scale;
      entry.habitable=solar.habitable;
      if (!system) entry.date = solar.getDate()?.toISOString() ?? null;
      if (!entry.date && solar.getDays()) entry.days = solar.getDays();
      if (showMoons) entry.moons = true;
    }
    if (model && fraction > 0) entry.explode = fraction;
    if (includeCamera) {
      entry.display = {...readDisplay($),gaia:instruments.gaiaOn()};
      if (mode==='overview' && region.anchor) entry.lock = {point:region.anchor.point.toArray(),id:region.anchor.id};
      const zoom = standard / Math.max(1e-8, eye.position.distanceTo(orbit.target));
      entry.camera = { eye: eye.position.toArray(), target: orbit.target.toArray(), zoom };
      if (solar && focus) entry.camera.origin = focus.mesh.position.toArray();
      if (mode === 'overview' && zoom > 1.01)
        entry.name = $('sceneTitle').textContent + ' · ' + zoom.toFixed(1) + '×';
    }
    return entry;
  }
  function recordSky(event) {
    if (mode === 'sky' && event?.id) logbook.visit({ ...event, mode: 'sky' });
  }
  function travel(entry) {
    if (passage) return notify('请待当前飞行结束');
    $('autoRotate').checked = false;
    $('labels').checked = true;
    explorer.close();
    const { mode: next, id, camera, focus: requested } = entry;
    if (next === 'sky') {
      skyTrip = entry;
      return setView('sky');
    }
    if (next === 'solar' || next === 'deep') {
      if (next === 'deep') {
        const object = deepObjects.find(o => o.id === id);
        if (!object) return notify('本地星表没有这个目标');
        deepTarget = object;
      }
      const destination = next === 'solar' && entry.system ? atlas?.hosts.get(entry.system) : null;
      if (next === 'solar' && entry.system && !destination) return notify('请确认行星星表已加载');
      const options={scale:!requested && scales.includes(entry.scale)?entry.scale:'display',
        habitable:!requested && !!entry.habitable,onChange:invalidate};
      const asset = next === 'deep' ? createDeepModel(deepTarget) : destination ?
        createExoSystem(destination,options) : createSolarSystem(options);
      const detail = requested ? bodyById(asset,requested) : null;
      if (requested && !detail) { asset.dispose(); return notify('没有找到该天体'); }
      returnTo = isMap() || mode === 'sky' ? mode : 'overview';
      previousMap = isMap() ? { ...mapSnapshot(), direct:true } : null;
      setView(next, detail, false, destination, next === 'deep' ? asset : null, next === 'solar' ? asset : null, entry);
    } else if (['catalog','overview','satellite','reactor','atom','earth-core','sun-core','telescope','rover'].includes(next)) {
      setView(next, next === 'catalog' ? stars.find(s => s.id === requested) : null);
      if (model && Number.isFinite(entry.explode) && entry.explode > 0 && entry.explode <= 1) {
        $('explode').value = String(Math.round(entry.explode*100));
        $('explode').dispatchEvent(new Event('input'));
      }
    } else return notify('该位置已不可用');
    if (entry.display) {
      restoreDisplay($,entry.display);
      if(typeof entry.display.gaia==='boolean' && instruments.gaiaOn()!==entry.display.gaia)$('gaiaToggle').click();
      refresh();
      timeline.refresh();
    }
    if (camera) {
      const valid = v => Array.isArray(v) && v.length === 3 && v.every(n => Number.isFinite(n) && Math.abs(n)<1e6);
      if (!valid(camera.eye) || !valid(camera.target) || !(camera.zoom > 0 && Number.isFinite(camera.zoom))) return;
      const center = new T.Vector3().fromArray(camera.target);
      const position = new T.Vector3().fromArray(camera.eye).sub(center);
      if (solar && focus && valid(camera.origin))
        center.add(focus.mesh.position).sub(new T.Vector3().fromArray(camera.origin));
      if (position.lengthSq() === 0) return;
      position.setLength(T.MathUtils.clamp(standard/camera.zoom, orbit.minDistance, orbit.maxDistance)).add(center);
      moveTo({ position, center });
      if (next === 'overview') {
        motion.stop(standard / position.distanceTo(center));
        if (valid(entry.lock?.point)) {
          region.aim(new T.Vector3().fromArray(entry.lock.point),entry.lock.id,performance.now(),true);
          lockRegion();
        }
      }
    }
  }
  function setView(
    next,
    detail = null,
    smooth = false,
    destination = null,
    imported = null,
    prepared = null,
    entry = {},
  ) {
    if (next === 'sky' && !sky) return openSky();
    skyPending = false;
    if (next !== 'sky') skyTrip = null;
    deep.hide();
    endPassage();
    if (next === 'sky' && isMap()) skyOrigin = mapSnapshot();
    if (mode === 'sky') sky.leave();
    clearRegion();
    motion.stop(1);
    const oldMode = mode;
    coreReturn = next.endsWith('-core') ? entry.coreReturn || null : null;
    showMoons = false;
    const changed = oldMode !== next;
    if (changed) $('wireframe').checked = false;
    focus = detail;
    mode = next;
    eye.roll = mode === 'overview' ? discRoll : 0;
    system = destination;
    date = null;
    priorStar = null;
    bodyPin=null;
    selected = null;
    locked = false;
    assembly = null;
    fraction = 0;
    disposeMode((isMap() || mode === 'solar' || mode === 'sky' || mode === 'deep') && catalogState !== 'error');
    if (isMap() && !galaxy) {
      galaxy = createGalaxy({
        invalidate, onCatalog: catalogChange, starBuffer,
        onStars(buffer) {
          if (buffer !== starBuffer) sky?.load(buffer);
          starBuffer = buffer;
        },
      });
      scene.add(galaxy.group);
      galaxy.gaia.enable(instruments.gaiaOn());
      // Let Chrome compile the disk and hidden detail shaders while the shell
      // paints. A later scene change must not wait on an old galaxy.
      const pending = warming = galaxy;
      renderer.compileAsync(galaxy.group, eye, scene).catch(error => {
        console.warn('预编译不可用，改为绘制时编译', error);
      }).finally(() => {
        if (warming === pending) {
          warming = null;
          invalidate();
          // Submit the initial drawing as soon as the program is ready,
          // before queued catalogue processing can occupy another frame.
          if (!destroyed && !lastDraw && galaxy === pending && isMap()) render(performance.now());
        }
      });
    }
    if (galaxy) galaxy.group.visible = isMap();
    if (next === 'solar') {
      solar =
        prepared || (system ? createExoSystem(system) : createSolarSystem({ onChange: invalidate }));
      instruments.apply(solar);
      if (!system) {
        const epoch = entry.date === null ? null : new Date(entry.date ?? Date.now());
        date = epoch && epoch.getUTCFullYear() >= 1800 && epoch.getUTCFullYear() <= 2050 ? epoch : null;
        solar.setDate(date);
        showMoons = !!detail?.parentId || !!(entry.moons && solar.satellites(detail?.id).length);
      }
      if (!date && Number.isFinite(entry.days) && Math.abs(entry.days) < 1e9)
        solar.update({playing:true,delta:1,rate:entry.days});
      scene.add(solar.group);
    } else if (!isMap() && mode !== 'sky') {
      model = imported || createModel(next, invalidate);
      scene.add(model.group);
      model.wireframe($('wireframe').checked);
    }
    if (changed || model) $('explode').value = '0';
    if (model) model.explode(0);
    host.dataset.view = mode;
    syncVisits();
    bg.visible = mode !== 'catalog' && (!model || mode === 'deep');
    present();
    if (mode === 'sky') {
      flight = resetArc = null;
      resetMomentum();
      orbit.enabled = false;
      sky.enter(w, h, oldMode === 'catalog' ? skyOrigin?.focus : null);
      if (skyTrip?.sky) sky.restore(skyTrip.sky);
      else if (skyTrip) sky.goTo(skyTrip.id, !!skyTrip.depth, skyTrip.hip);
      restoreDisplay($,skyTrip?.display);
      skyTrip = null;
      return;
    }
    frame(smooth);
  }
  function present() {
    if (!solar || !focus) showMoons = false;
    solar?.focusMoons?.(showMoons ? focus : null);
    const companions = solar?.satellites?.(focus?.id) || [];
    $('openMoons').hidden = !companions.length || showMoons;
    $('openMoons').textContent = '卫星轨道 · ' + companions.length;
    $('openCore').hidden = !solar || !!system || showMoons || !['earth','sun'].includes(focus?.id);
    const [code] = headings[mode];
    $('sceneTitle').textContent = itemTitle();
    const skyName = mode === 'solar' && returnTo === 'sky' ? sky.name : null;
    const fromDirectory = mode === 'solar' && !!previousMap?.directory;
    const view = {
      mode,
      focus,
      returnTo,
      system,
      systemName: system ? shortName(system) : '太阳系',
      skyName,
      fromDirectory,
      moonGroup: isGroup(),
      moonParent: parentOf(focus),
      isModel: !!model && mode !== 'deep',
      canExplode: !!model && model.canExplode !== false,
    };
    onView(view);
    timeline.present(solar,focus);
    instruments.present(view);
    observe.present(view,deepTarget);
    lab.update(mode === 'solar' ? snapshot(false) : null);
    explorer.update(view);
    $('dateButton').hidden = mode !== 'solar' || !!system || !!focus;
    if (starLayer) starLayer.points.visible = isMap() && !focus;
    if (starLayer && mode === 'catalog' && !focus)
      starLayer.setRange(1000, renderer.getPixelRatio(), true);
    $('eyebrow').textContent = focus ? (focus.id || code).toUpperCase() : code;
    $('subtitle').textContent = focus ? focus.kind || 'HYG 4.1 · J2000' : reading();
    const info = $('infoCard');
    info.hidden = !focus && !system;
    if (system) {
      $('eyebrow').textContent = focus?.planet ? 'EXOPLANET' : focus ? 'HOST STAR' : 'PLANETARY SYSTEM';
      const identifier = view.systemName === system.name ? '' : system.name + ' · ';
      $('subtitle').textContent = focus?.planet
        ? view.systemName + ' · ' + (focus.appearance?.label || '行星外观示意')
        : identifier + (focus ? '宿主恒星 · 外观示意' : '轨距与大小经过缩放');
      describeWorld(system, focus);
    } else if (mode === 'overview') {
      explorer.scale(motion.value, orbit.target);
    } else if (mode === 'deep') {
      const { type, code, ly, ngc, constellationCN } = deepTarget;
      $('eyebrow').textContent = 'DEEP SKY  /  ' + code;
      $('subtitle').textContent = [type, constellationCN, ngc].filter(Boolean).join(' · ');
      info.hidden = false;
      const title = document.createElement('b'), sub = document.createElement('p');
      title.textContent = '距太阳约 ' + ly.toLocaleString('zh-CN') + ' 光年';
      sub.textContent = '距离为估计值 · 结构与色彩为三维示意';
      info.replaceChildren(title,sub);
    } else if (mode === 'local') {
      $('subtitle').textContent = model.partCount + ' 个部件 · 本机加载';
    } else if (mode === 'solar' && !focus && date) {
      $('subtitle').textContent = 'UTC 近似位置 · 轨距与半径经过缩放';
    } else if (isGroup()) {
      $('subtitle').textContent = companions.length + ' 颗主要卫星 · 轨道与半径经缩放';
      info.hidden = true;
    } else if (focus?.parentId) {
      $('subtitle').textContent = parentOf(focus).name + '的天然卫星 · 外观示意';
      const title = document.createElement('b'), sub = document.createElement('p');
      title.textContent = '半径 ' + focus.radiusKm.toLocaleString() + ' km · 天然卫星';
      sub.textContent = focus.description;
      info.replaceChildren(title,sub);
    } else if (focus) {
      if (mode === 'solar') {
        const detail = focus.au ? '轨道半长轴 ' + focus.au.toFixed(2) + ' AU' : '太阳系中心';
        info.innerHTML =
          '<b>半径约 ' +
          focus.radiusKm.toLocaleString('zh-CN') +
          ' km　·　' +
          detail +
          '</b><p>' +
          focus.description +
          '</p>';
      } else {
        info.innerHTML =
          '<b>距太阳 ' +
          focus.ly +
          ' 光年　·　光谱型 ' +
          (focus.spect || '未知') +
          '</b><p>赤道坐标 X / Y / Z　' +
          [focus.x, focus.y, focus.z].map((n) => n.toFixed(2)).join(' / ') +
          ' pc</p>';
      }
    }
    if(solar && !focus && solar.scale!=='display'){
      $('subtitle').textContent=(date?'UTC 近似位置':'轨道初相示意')+' · '+
        (solar.scale==='teaching'?'线性轨距，天体放大':'轨距与天体大小等比');
    }
    const back = $('back');
    back.hidden = !coreReturn && !focus && !['solar','catalog','sky','deep'].includes(mode);
    let parent = headings.overview[1];
    if (coreReturn) parent = coreReturn.place.name;
    else if (isGroup()) parent = focus.name;
    else if (focus?.parentId) parent = parentOf(focus).name + '卫星轨道';
    else if (mode === 'deep') parent = headings[returnTo][1];
    else if (mode === 'sky') parent = skyOrigin?.mode === 'catalog' ? '近邻星表' : '星图';
    else if (focus) parent = system ? '系统全景' : headings[mode][1];
    else if (fromDirectory) parent = '系统目录';
    else if (mode === 'solar') parent = skyName || (returnTo === 'overview' ? '星图' : headings[returnTo][1]);
    back.querySelector('span').textContent = '返回' + parent;
    const objects = [];
    if (isMap() && !focus) {
      objects.push({
        id: 'solar',
        name: '太阳系',
        aria: '进入太阳系',
        kind: 'beacon',
        position: sunPosition,
      });
      if (mode === 'overview' && atlas) {
        // Nearby hosts project onto the Sun at this scale. Two distant systems
        // have room for leaders at their actual Galactic coordinates.
        for (const [name, side] of [
          ['MOA-2011-BLG-293L', -1],
          ['Kepler-747', 1],
        ]) {
          const h = atlas.hosts.get('exo:' + name);
          if (h?.position)
            objects.push({
              id: h.id,
              name: h.name,
              kind: 'deep-host',
              host: h,
              position: h.position,
              side,
              aria: '进入' + h.name,
            });
        }
      }
      if (mode === 'catalog') {
        for (const star of [...stars].reverse()) {
          const h = atlas?.aliasesByStar.get(star.id);
          objects.push({
            ...star,
            kind: h ? 'catalog-star system-star' : 'catalog-star',
            host: h,
            aria: h ? '进入' + star.name : '查看' + star.name,
          });
        }
        if (starLayer) objects.push(...starLayer.labels.slice(0, 9));
      }
    } else if (solar && (!focus || isGroup())) {
      for (const body of isGroup() ? companions : solar.bodies.filter(b=>!b.missing))
        objects.push({
          id: body.id,
          name: system && body.id === 'host' ? view.systemName : body.name,
          kind: 'planet',
          label: system ? body.planet?.letter || '恒星' : body.name,
          position: body.mesh.position,
          radius: body.radius,
        });
    } else if (mode === 'catalog' && focus) {
      objects.push({
        id: focus.id,
        kind: 'pin',
        position: focus.position,
        name: focus.name,
        aria: '返回近邻星表',
      });
    }
    if (solar) for (const body of solar.bodies) body.mesh.visible = !focus ? !body.missing && body.radius>0 : body === focus;
    targets.set(objects);
    if (mode === 'solar' || mode === 'deep' || (mode === 'catalog' && focus) || view.isModel) {
      const entry = snapshot(false);
      if (entry) logbook.visit(entry);
    }
    report();
    invalidate();
  }
  function activate(id, hand = false) {
    if (passage) return;
    if(id==='observe')return $('observe').click();
    if (id==='handQuick') return deck.toggle.click();
    if (id.startsWith('cluster:')) return deck.cluster(neighbors);
    if (['tourNext','tourPrev','tourPause','tourExit'].includes(id)) return $(id).click();
    tours.pause();
    if (['solar','openMoons','openCore','systemView','sky:enter'].includes(id) ||
        id.startsWith('deep:') && id!=='deep:toggle' || atlas?.hosts.has(id) ||
        solar && bodyById(solar,id) || mode==='catalog' && stars.some(s=>s.id===id) ||
        mode==='sky' && /^(sky:(near|depth|earth|left|right|go)|hip:)/.test(id)) remember();
    if (id === 'openMoons' && !$('openMoons').hidden) {
      showMoons = true;
      present();
      frame(true);
      return;
    }
    if (id === 'openCore' && !$('openCore').hidden) {
      const place = snapshot();
      if (!place) return notify('请等待镜头停稳');
      const core=focus.id+'-core';
      const transition=()=>setView(core,null,false,null,null,null,{coreReturn:{place,previousMap,returnTo}});
      if(reduce.matches)transition();
      else {
        const direction=eye.position.clone().sub(orbit.target).normalize();
        const center=focus.mesh.position.clone();
        const position=direction.multiplyScalar(focus.radius*1.28).add(center);
        moveTo({center,position},true,transition);
      }
      return;
    }
    if (id === 'systemView' && solar) {
      focus = null;
      present();
      frame(true);
      return;
    }
    if (id === 'local-group')return $('groupEntry').click();
    if (id === 'deep:toggle') return deep.action(id);
    if (id?.startsWith('deep:')) {
      const object = deepObjects.find(o => o.id === id);
      if (!object || mode !== 'overview' || reduce.matches) return travel({mode:'deep', id});
      const screen = projected.copy(object.position).project(eye);
      if (Math.max(Math.abs(screen.x), Math.abs(screen.y), Math.abs(screen.z)) > 1)
        return travel({mode:'deep', id});
      deepTarget = object;
      previousMap = mapSnapshot();
      returnTo = mode;
      beginPassage(createDeepModel(object), object.position.clone(), object, false);
      return;
    }
    if (id === 'coverage') return $('coverageToggle').click();
    if (id === 'unlock') return clearRegion();
    // A direct choice supersedes the current flight. Hand input stays
    // suspended while flying so the moving target cannot select itself.
    if (id === 'back') {
      back();
      return;
    }
    if (id === 'sky:enter') {
      $('autoRotate').checked = false;
      $('labels').checked = true;
      setView('sky');
      return;
    }
    if (mode === 'sky' && (id.startsWith('sky:') || id.startsWith('hip:'))) {
      sky.action(id, hand);
      return;
    }
    if (explorer.action(id, hand)) return;
    const choice = explorer.selection(id);
    if (choice && !atlas?.hosts.has(id)) remember();
    const destination =
      choice?.host || atlas?.hosts.get(id) || (mode === 'catalog' && atlas?.aliasesByStar.get(id)) || null;
    if (mode === 'sky' && (destination || id === 'solar')) {
      returnTo = 'sky';
      previousMap = null;
      setView('solar', null, false, destination);
      return;
    }
    if ((isMap() || solar) && (id === 'solar' || destination)) {
      explorer.close();
      const origin = destination ? destination.position : sunPosition;
      if (!solar) {
        returnTo = mode;
        // A shortcut may select a system far outside this small field.
        // Don't stage a fly-through from an unrelated part of the disk.
        const screen = origin && projected.copy(origin).project(eye);
        previousMap = {
          ...mapSnapshot(),
          directory: choice ? { hand } : null,
          direct:
            !!choice?.planet ||
            (mode === 'overview' &&
              (!screen || Math.max(Math.abs(screen.x), Math.abs(screen.y), Math.abs(screen.z)) > 1)),
        };
      }
      if (choice?.planet) {
        // Build once and hand setView the very same mesh it will frame.
        const asset = createExoSystem(destination);
        const detail = asset.bodies.find((body) => body.planet === choice.planet);
        setView('solar', detail, false, destination, null, asset);
        return;
      }
      if (solar || !origin || previousMap.direct || reduce.matches) {
        setView('solar', null, false, destination);
        return;
      }
      const start = origin.clone();
      if (mode === 'overview') {
        const asset = destination
          ? createExoSystem(destination)
          : createSolarSystem({ onChange: invalidate });
        beginPassage(asset, start, destination, false);
        return;
      }
      const end = eye.position.clone().sub(orbit.target).setLength(0.025).add(start);
      targets.set([]);
      mark(null);
      report('正在进入' + (destination ? shortName(destination) : '太阳系') + '…');
      moveTo({ position: end, center: start }, true, () => setView('solar', null, false, destination));
      return;
    }
    if (mode === 'catalog' && focus?.id === id) {
      back();
      return;
    }
    const item = solar ? bodyById(solar,id) : stars.find((o) => o.id === id);
    if (!item || model || mode === 'overview') return;
    if(solar && solar.scale!=='display') {
      const entry=snapshot(false);
      if(entry) replaceSystem({...entry,focus:id,scale:'display',habitable:false,display:readDisplay($)});
      return;
    }
    showMoons = !!item.parentId;
    focus = item;
    present();
    frame(true);
  }
  function back() {
    if (passage) return;
    if (!explorer.isOpen() && !(mode==='sky' && sky.isOpen())) remember();
    tours.pause();
    if (coreReturn) {
      const home = coreReturn;
      travel(home.place);
      previousMap = home.previousMap;
      returnTo = home.returnTo;
      present();
      return;
    }
    if (mode === 'deep') {
      if (previousMap?.mode === 'overview' && !previousMap.direct && !reduce.matches) {
        const home = pose();
        const depart = () => beginPassage(model, deepTarget.position.clone(), deepTarget, true);
        if (eye.position.distanceTo(home.position) > .15 || orbit.target.length() > .1) {
          standard = home.distance;
          limits();
          moveTo(home,true,depart);
        } else depart();
      } else restoreMap();
      return;
    }
    if (mode === 'sky') {
      if (sky.isOpen()) return sky.close();
      const origin = skyOrigin;
      skyOrigin = null;
      restoreMap(origin, origin?.mode || 'overview');
      return;
    }
    if (explorer.isOpen()) return explorer.close();
    if (focus?.parentId || isGroup()) {
      showMoons = !!focus.parentId;
      if (showMoons) focus = parentOf(focus);
      present();
      frame(true);
    } else if (focus) {
      focus = null;
      present();
      frame(true);
    } else if (mode === 'solar') backToMap(true);
    else if (mode === 'catalog') setView('overview', null, true);
    else if (mode === 'overview' && motion.value > 1.001) seekZoom(1);
  }
  function backToMap(reopenDirectory = false) {
    if (mode !== 'solar' || passage) return;
    if (previousMap?.directory) previousMap.directory.reopen = reopenDirectory;
    if (focus) {
      focus = null;
      present();
    }
    if (
      previousMap?.mode === 'overview' &&
      !previousMap.direct &&
      (!system || system.position) &&
      !reduce.matches
    ) {
      const depart = () => beginPassage(solar, system?.position || sunPosition, system, true);
      const home = pose();
      if (eye.position.distanceTo(home.position) > 0.15 || orbit.target.length() > 0.1) {
        standard = home.distance;
        limits();
        moveTo(home, true, depart);
      } else depart();
      return;
    }
    restoreMap();
  }
  function restoreMap(saved = previousMap, destination = returnTo) {
    setView(destination, saved?.focus);
    if (saved?.mode === destination) {
      const position = saved.position
        .clone()
        .sub(saved.target)
        .multiplyScalar(standard / saved.standard)
        .add(saved.target);
      moveTo({ position, center: saved.target });
      if (mode === 'overview') {
        motion.stop(standard / position.distanceTo(saved.target));
        field.anchorId = saved.anchorId;
      }
      if (saved.directory?.reopen) explorer.open(saved.directory.hand);
    }
    previousMap = null;
  }
  function reset() {
    if (mode === 'sky') return sky.reset();
    clearRegion();
    if (passage) {
      endPassage();
      present();
      frame();
      motion.stop(1);
      return;
    }
    if (mode === 'overview' && !flight) {
      explorer.close();
      resetMomentum();
      seekZoom(1);
      const p = pose();
      if (!reduce.matches) {
        const from = eye.position.clone().sub(orbit.target).normalize();
        resetArc = {
          from,
          arc: new T.Quaternion().setFromUnitVectors(from, p.position.normalize()),
          elapsed: 0,
        };
      } else frame();
      return;
    }
    if (model) {
      $('explode').value = 0;
      assembly = null;
      fraction = 0;
      model.explode(0);
      model.select(null);
      selected = null;
    }
    present();
    frame();
  }
  function resize() {
    const tw = host.clientWidth,
      th = host.clientHeight;
    if (!tw || !th) return;
    const keep = standard > 0 ? eye.position.distanceTo(orbit.target) / standard : 1;
    w = tw;
    h = th;
    renderer.setSize(w, h, false);
    eye.aspect = w / h;
    eye.updateProjectionMatrix();
    if (mode === 'sky') return sky.resize(w, h);
    if (!flight && !passage && (galaxy || solar || model)) {
      standard = pose().distance;
      limits();
      eye.position
        .sub(orbit.target)
        .setLength(keep * standard)
        .add(orbit.target);
      orbit.update();
    }
    invalidate();
  }
  function clearMapAim() {
    cancelAim();
    canvas.style.cursor = 'grab';
  }
  function clearRegion(handOnly = false) {
    bodyPin=null;
    if (handOnly === true && region.anchor?.manual) {
      region.cancelPreview();
      return;
    }
    region.clear();
    if (field.anchorId !== null) invalidate();
    field.anchorId = null;
    wheelOrigin = null;
    releaseTarget.hidden = true;
    reticle.hidden = true;
  }
  function pointRegion(x, y, hit, manual = false) {
    if(solar && !focus){
      bodyPin=hit && bodyById(solar,hit.id)?{id:hit.id,time:performance.now()}:null;
      return false;
    }
    if (mode !== 'overview' || flight || passage) return false;
    // Moving across the disk to reach a control must not select the
    // patch immediately above the scale or underneath the directory.
    if (explorer.isOpen() || hit?.button || hit?.id === 'back') {
      region.cancelPreview();
      return false;
    }
    if (!manual && motion.active) return false;
    const id = hit?.host?.id || (hit?.id === 'solar' ? 'solar' : null);
    const point = id ? hit.position : mapPoint(eye, orbit.target, x, y);
    region.aim(point, id, performance.now(), manual);
    wheelOrigin = null;
    if (manual) lockRegion();
    return true;
  }
  function lockRegion() {
    const now = performance.now();
    if (!region.preview(now)) return;
    const anchor = region.commit(motion.value, now);
    field.anchorId = anchor.id;
    releaseTarget.hidden = false;
    releaseTarget.querySelector('span').textContent = anchor.id === 'solar' ? '锁定太阳系'
      : anchor.id && atlas?.hosts.has(anchor.id) ? '锁定 ' + shortName(atlas.hosts.get(anchor.id)) : '选区已锁定';
    invalidate();
  }
  const preview=document.createElement('small');
  reticle.append(preview);
  let previewTime=0;
  function displayRegion(pending,now) {
    const pin = pending || region.anchor;
    const visible = pin && (!pending || !pin.id);
    if (!visible || explorer.isOpen()) {
      if (!reticle.hidden) reticle.hidden = true;
      return;
    }
    preview.hidden=!pending || !atlas;
    if(!preview.hidden && now>=previewTime){
      const radius=Math.round(Math.max(5,Math.min(1000,field.pc/4)));
      const regionInfo=sampleRegion(atlas.placed,pin.point,radius);
      preview.textContent=radius+' pc 内收录 '+regionInfo.count+' 个系统';
      previewTime=now+100;
    }
    const p = projected.copy(pin.point).project(eye);
    reticle.hidden = Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1;
    reticle.style.transform =
      'translate3d(' + ((1 + p.x) * w) / 2 + 'px,' + ((1 - p.y) * h) / 2 + 'px,0)';
    reticle.classList.toggle('fixed', !pending);
  }
  function seekZoom(value, preset = true) {
    if (mode !== 'overview' || flight || passage) return;
    if (value === 1) clearRegion();
    else lockRegion();
    clearMapAim();
    resetArc = null;
    motion.seek(value, preset);
    invalidate();
  }
  // Wheel and trackpad events over labels should work exactly as on the canvas.
  function wheel(e) {
    tours.pause();
    if (mode === 'sky') {
      if (sky.isOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      sky.zoom(Math.exp(T.MathUtils.clamp(e.deltaY * unit * 0.0018, -0.75, 0.75)));
      return;
    }
    if(solar && e.deltaY && (e.target===canvas || e.target.closest('.target'))){
      if(!focus){
        const box=canvas.getBoundingClientRect();
        const x=(e.clientX-box.left)/box.width,y=(e.clientY-box.top)/box.height;
        pointRegion(x,y,pick(x,y));
      }
      e.preventDefault();e.stopPropagation();
      return zoom(Math.exp(T.MathUtils.clamp(e.deltaY*(e.deltaMode? .04:.0016),-.7,.7)));
    }
    if (mode !== 'overview' || explorer.isOpen() || e.target.closest('#navigator')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.deltaY < 0 && !flight && !passage) {
      // Reusing the same world point during a trackpad stroke keeps the
      // moving image from dragging the focus past the requested region.
      const box = canvas.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width,
        y = (e.clientY - box.top) / box.height;
      if (!wheelOrigin || Math.hypot(e.clientX - wheelOrigin.x, e.clientY - wheelOrigin.y) > 8) {
        const hit = pick(x, y);
        const direct =
          e.target.closest('.target') || (hit && Math.hypot(hit.x - x * w, hit.y - y * h) <= 6);
        pointRegion(x, y, direct ? hit : null, true);
        wheelOrigin = { x: e.clientX, y: e.clientY };
      }
    }
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
    zoom(Math.exp(T.MathUtils.clamp(e.deltaY * unit * (e.ctrlKey ? 0.009 : 0.0032), -1.75, 1.75)));
  }
  host.addEventListener('wheel', wheel, { capture: true, passive: false });
  orbit.addEventListener('start', () => {
    tours.pause();
    if (mode === 'overview') {
      resetArc = null;
      clearRegion();
      clearMapAim();
    }
  });
  function stepZoom(delta) {
    // OrbitControls owns touch pinches and middle-button dolly. Fold those
    // changes into the same damped response as wheel and single-hand gestures.
    const current = motion.value;
    const raw = standard / eye.position.distanceTo(orbit.target);
    if (Math.abs(raw / current - 1) > 0.000001) motion.by(current / raw);
    if (!motion.active && !resetArc && Math.abs(raw / current - 1) <= 0.000001) return;
    const { zoom, centerRatio } = motion.step(delta, reduce.matches);
    offset
      .copy(eye.position)
      .sub(orbit.target)
      .setLength(standard / current);
    eye.position.copy(orbit.target).add(offset);
    rescaleMap(eye.position, orbit.target, current, zoom, region.anchor);
    if (zoom === 1 && current > 1) clearRegion();
    // Resetting an already full-width but panned map has no dolly motion.
    if (centerRatio !== 1 && zoom === 1 && current === 1) {
      offset.copy(eye.position).sub(orbit.target);
      orbit.target.multiplyScalar(centerRatio);
      eye.position.copy(orbit.target).add(offset);
    }
    if (resetArc) {
      resetArc.elapsed += delta;
      const t = T.MathUtils.smoothstep(resetArc.elapsed, 0, 0.5);
      const rotation = new T.Quaternion().slerp(resetArc.arc, t);
      eye.position
        .copy(resetArc.from)
        .applyQuaternion(rotation)
        .setLength(standard / zoom)
        .add(orbit.target);
      if (t === 1) resetArc = null;
    }
    invalidate();
  }
  // During entry both 3D spaces are drawn by the same camera. The selected
  // host stays at its catalog XYZ until the orbits fill the viewport, then
  // we change units to the much larger, locally centered planetary scene.
  function beginPassage(asset, origin, destination, outbound) {
    if (!outbound && asset.setDate) {
      const now = new Date();
      if (now.getUTCFullYear() >= 1800 && now.getUTCFullYear() <= 2050) asset.setDate(now);
    }
    deep.hide();
    clearRegion();
    resetMomentum();
    resetArc = flight = null;
    clearMapAim();
    const map = previousMap;
    const scale = overviewDistance(eye.aspect) / map.standard;
    const position = map.position.clone().sub(map.target).multiplyScalar(scale).add(map.target);
    passage = {
      asset,
      origin,
      destination,
      outbound,
      position,
      target: map.target,
      elapsed: 0,
      zoom: map.standard / map.position.distanceTo(map.target),
    };
    if (galaxy) galaxy.group.visible = true;
    if (starLayer) starLayer.points.visible = true;
    if (!asset.group.parent) scene.add(asset.group);
    asset.group.position.copy(origin);
    asset.group.visible = false;
    orbit.enabled = false;
    // Start linking the sphere shaders while the orbits are still too
    // small to draw. Compiling on first visible frame would interrupt motion.
    if (!outbound) renderer.compile(asset.group, eye, scene);
    eye.near = 0.000001;
    eye.updateProjectionMatrix();
    host.classList.add('approaching');
    targets.set([]);
    report(outbound ? '正在返回星图…' : '正在进入' + (destination?.name || '太阳系') + '…');
    invalidate();
  }
  function endPassage(keep = false) {
    if (!passage) return;
    const { asset } = passage;
    passage = null;
    streaks.points.visible = false;
    eye.roll = mode === 'overview' ? discRoll : 0;
    asset.group.position.setScalar(0);
    asset.group.scale.setScalar(1);
    asset.group.visible = true;
    if (asset !== solar && asset !== model && !keep) asset.dispose();
    if (galaxy) galaxy.group.visible = isMap();
    if (starLayer) starLayer.points.visible = isMap() && !focus;
    orbit.enabled = true;
    host.classList.remove('approaching');
    starLayer?.setOpacity(1);
  }
  function stepPassage(delta) {
    const p = passage;
    p.elapsed += delta;
    const progress = reduce.matches ? 1 : Math.min(1, p.elapsed / 0.93);
    const fraction = p.outbound ? 1 - progress : progress;
    const { opacity, size, distance } = approachPose(p, p.origin, fraction, orbit.target, eye.position);
    eye.near = distance * 0.002;
    eye.updateProjectionMatrix();
    eye.roll = discRoll * opacity;
    eye.lookAt(orbit.target);
    setSky(T.MathUtils.lerp(0.36, skyOpacity(p.zoom), opacity));
    eye.updateMatrixWorld();
    const group = p.asset.group;
    if (!reduce.matches) streaks.update(fraction,projected.copy(p.origin).project(eye),eye.aspect);
    group.visible = size > 0.001;
    const nebula = p.destination?.id?.startsWith('deep:');
    group.scale.setScalar((Math.max(0.001, size) * distance) / fitDistance(nebula ? 2.6 : 6.95, eye.aspect));
    if (!nebula) p.asset.update({ playing: false, orbitsVisible: $('orbits').checked, wireframe: false });
    galaxy?.update({ time: elapsed, distance, zoom: p.zoom, opacity, center: orbit.target });
    starLayer?.setOpacity(opacity);
    bg.material.opacity = T.MathUtils.lerp(1, skyOpacity(p.zoom), opacity);
    bg.position.copy(eye.position);
    renderer.render(scene, eye);
    if (progress === 1) {
      endPassage(true);
      if (p.outbound) restoreMap();
      else if (nebula) setView('deep', null, false, null, p.asset);
      else setView('solar', null, false, p.destination, null, p.asset);
    }
  }
  function skyOpacity(zoom) {
    return 1 - 0.84 * T.MathUtils.smoothstep(Math.log2(zoom), 1, 5);
  }
  function zoom(factor) {
    tours.pause();
    if (mode === 'sky') return sky.zoom(factor);
    if (flight || passage) return;
    if (mode==='overview' && factor<1)lockRegion();
    if(solar && !focus && bodyPin && factor<1 && performance.now()-bodyPin.time<1700){
      const target=bodyPin.id;
      bodyPin=null;
      return activate(target);
    }
    const next=crossScale({mode,zoom:motion.value,anchor:field.anchorId,valid:atlas?.hosts.has(field.anchorId),
      focus:focus?.id,group:isGroup(),system,factor,distance:eye.position.distanceTo(orbit.target),minimum:orbit.minDistance});
    if(next && (mode!=='overview'||region.anchor))return activate(next);
    if(factor>1)bodyPin=null;
    if (mode === 'overview') {
      if (!motion.active) clearMapAim();
      resetArc = null;
      motion.by(factor);
      invalidate();
      return;
    }
    const v = eye.position.sub(orbit.target);
    v.setLength(T.MathUtils.clamp(v.length() * factor, orbit.minDistance, orbit.maxDistance)).add(
      orbit.target,
    );
    orbit.update();
    invalidate();
  }
  function transform(type, dx, dy) {
    if (dx || dy) tours.pause();
    if (mode === 'sky') return sky.transform(type, dx, dy);
    if (flight || passage) return;
    if (!dx && !dy) return;
    if(type!=='zoom')bodyPin=null;
    if (mode === 'overview' && type === 'zoom' && dy<0) lockRegion();
    if (type === 'zoom') return zoom(Math.exp(dy * (mode === 'overview' ? 7.5 : 3.2)));
    if (mode === 'overview') clearRegion();
    if (type === 'open') {
      const spherical = new T.Spherical().setFromVector3(offset.copy(eye.position).sub(orbit.target));
      spherical.theta -= dx * 4.1;
      spherical.phi = T.MathUtils.clamp(spherical.phi - dy * 3.6, 0.035, Math.PI - 0.035);
      eye.position.copy(orbit.target).add(offset.setFromSpherical(spherical));
    } else if (type === 'fist') {
      const scale = eye.position.distanceTo(orbit.target) * 0.94;
      offset.setFromMatrixColumn(eye.matrixWorld, 0).multiplyScalar(-dx * scale * eye.aspect);
      offset.addScaledVector(new T.Vector3().setFromMatrixColumn(eye.matrixWorld, 1), dy * scale);
      eye.position.add(offset);
      orbit.target.add(offset);
    }
    orbit.update();
    invalidate();
  }
  function pick(x, y, hand = false) {
    if (flight || passage) return null;
    if (mode === 'sky' && sky.isOpen()) return sky.pick(x * w, y * h, hand);
    if (hand) {
      if (!deck.toggle.hidden && deck.toggle.offsetWidth) {
        const rect=deck.toggle.getBoundingClientRect(),box=host.getBoundingClientRect();
        if (Math.abs(box.left+x*w-rect.left-rect.width/2)<rect.width/2+4 &&
            Math.abs(box.top+y*h-rect.top-rect.height/2)<rect.height/2+4)
          return {id:'handQuick',name:'快捷操作',button:deck.toggle};
      }
      const control = explorer.pick(x * w, y * h);
      if (control || explorer.isOpen()) return control;
      if (!$('observe').hidden || !$('tourBar').hidden || !$('openCore').hidden || !$('openMoons').hidden || coreReturn) {
        const box = host.getBoundingClientRect();
        const node = document.elementFromPoint(box.left+x*w,box.top+y*h)?.closest('button');
        if (node?.matches('#bodyActions button, #tourBar button, #back, #observe') && !node.disabled)
          return {id:node.id, name:node.textContent, button:node};
      }
      if (mode === 'overview' && motion.active) return null;
      if (mode === 'overview') {
        for (const [el, id] of [[$('coverageToggle'),'coverage'],[releaseTarget,'unlock']]) {
          if (el.offsetWidth && Math.abs(x*w-el.offsetLeft-el.offsetWidth/2)<el.offsetWidth/2+4 &&
            Math.abs(y*h-el.offsetTop-el.offsetHeight/2)<el.offsetHeight/2+5)
            return { id, name: id === 'unlock' ? '解除选区' : '星表覆盖', button: el };
        }
      }
      const el = model && mode !== 'deep' ? $('separate') : $('back');
      if (
        !el.hidden &&
        x * w >= el.offsetLeft - 14 &&
        x * w <= el.offsetLeft + el.offsetWidth + 14 &&
        y * h >= el.offsetTop - 14 &&
        y * h <= el.offsetTop + el.offsetHeight + 14
      ) {
        return { id: el.id, name: el.textContent };
      }
    }
    if (mode === 'sky') return sky.pick(x * w, y * h, hand);
    if (mode === 'overview') {
      const object = deep.pick(x*w,y*h,hand);
      if (object) return object;
    }
    if (mode === 'deep') return null;
    if (model) {
      ray.setFromCamera(cursor.set(2 * x - 1, 1 - 2 * y), eye);
      return ray.intersectObjects(model.parts, false)[0]?.object || null;
    }
    const label = targets.closest(x * w, y * h, hand);
    if (starLayer?.points.visible) {
      // A deliberate fingertip on a labeled star must win over survey
      // points packed into the same few pixels.
      if (
        hand &&
        label &&
        (label.host || label.kind === 'beacon') &&
        Math.hypot(label.x - x * w, label.y - y * h) <
          (label.kind === 'beacon' ? 11 : priorStar?.id === label.id ? 20 : 14)
      )
        return label;
      const dot = starLayer.closest(x * w, y * h, hand, priorStar);
      if (
        label?.box &&
        Math.abs(label.box.x - x * w) < label.box.width / 2 &&
        Math.abs(label.box.y - y * h) < 15
      )
        return label;
      if (
        dot &&
        (!label ||
          Math.hypot(dot.x - x * w, dot.y - y * h) <
            Math.min(11, Math.hypot(label.x - x * w, label.y - y * h)))
      ) {
        if (hand && (!dot.el || dot.el.hidden) && (!dot.host || field.anchorId!==dot.id)) {
          neighbors = cluster(starLayer.ranked,dot);
          if (neighbors.length>1) return {id:'cluster:'+dot.id,name:'局部放大 · '+neighbors.length+' 个系统',button:true};
        }
        return dot;
      }
    }
    return label;
  }
  function mark(item, progress = 0) {
    if (mode === 'overview') deep.mark(item, progress);
    locked = !!item && !item.isMesh;
    explorer.mark(item?.button === true ? null : item, progress);
    if (mode === 'sky') sky.mark(item);
    priorStar = item?.host ? item : null;
    const reticle = $('hostReticle');
    reticle.hidden = !priorStar || !!priorStar.el;
    if (!reticle.hidden) {
      reticle.style.transform = 'translate3d(' + item.x + 'px,' + item.y + 'px,0)';
    }
    const tip = $('systemHover');
    tip.hidden = !priorStar || item.kind === 'deep-host';
    if (!tip.hidden) {
      const hst = priorStar.host;
      tip.textContent =
        shortName(hst) + '  ·  ' + lightYears(hst) + '  ·  ' + hst.planets.length + ' 颗行星';
      tip.style.left = Math.max(124, Math.min(w - 124, item.x)) + 'px';
      tip.style.top = (item.y < 60 ? item.y + 41 : item.y - 42) + 'px';
    }
    $('back').classList.toggle('aimed', item?.id === 'back');
    $('separate').classList.toggle('aimed', item?.id === 'separate');
    if (model) {
      const part = item?.isMesh ? item : null;
      if (selected !== part) {
        model.select(part);
        selected = part;
        invalidate();
        const info = $('infoCard');
        info.hidden = !part;
        if (part) {
          const title = document.createElement('b'),
            explanation = document.createElement('p');
          title.textContent = part.name;
          explanation.textContent = model.description?.(part) ?? describePart(part.name);
          info.replaceChildren(title, explanation);
        }
      }
    } else targets.mark(item?.el ? item : null, progress);
  }
  function applyExplosion(amount) {
    const old = standard;
    fraction = amount;
    model.explode(fraction);
    standard = pose().distance;
    zoom(standard / old);
    invalidate();
  }
  function explode(animate = false) {
    if (!model) return;
    const amount = Number($('explode').value) / 100;
    assembly = null;
    if (animate && !reduce.matches) assembly = { start: performance.now(), from: fraction, to: amount };
    else applyExplosion(amount);
  }
  function resetTiming() {
    clock.reset();
    quality.reset();
    invalidate();
  }
  function render(now) {
    if (halted || document.hidden || free?.active() || theater?.active()) return;
    if (warming && warming === galaxy && isMap()) return;
    if (!$('preparing').hidden) $('preparing').hidden = true;
    const before = !!flight;
    const covered = explorer.isOpen() || !!document.querySelector('dialog[open]');
    const aiming = locked || targets.hovered() || covered;
    const moving = solar && $('playing').checked && !aiming && (!focus || isGroup()) && !flight && !passage;
    const delta = clock.tick(now, moving);
    const auto = $('autoRotate').checked && !aiming;
    const active =
      dirty || moving || auto || before || passage || assembly || motion.active || resetArc ||
      (mode === 'sky' && sky.flying);
    const ratio = quality.sample(now, active);
    const resized = ratio !== field.pixelRatio;
    if (resized) {
      renderer.setPixelRatio(ratio);
      field.pixelRatio = ratio;
      if (mode === 'catalog' && !focus) starLayer?.setRange(1000, ratio, true);
      invalidate();
    }
    if (passage) {
      stepPassage(delta);
      lastDraw = now;
      return;
    }
    if (assembly) {
      const { start, from, to } = assembly;
      const t = T.MathUtils.clamp((now - start) / 500, 0, 1);
      applyExplosion(T.MathUtils.lerp(from, to, t * t * (3 - 2 * t)));
      if (t >= 1) assembly = null;
    }
    if (mode === 'sky') {
      if(sky.render(delta,dirty,auto))lastDraw=now;
      // A zero-delta sky draw is also used for exports and skips label layout.
      // Redraw once the clock has restarted after a view or visibility change.
      dirty = delta === 0;
      return;
    }
    if (flight) {
      const f = flight,
        t = Math.min(1, (now - f.start) / 700),
        a = t * t * (3 - 2 * t);
      orbit.target.lerpVectors(f.at, f.target, a);
      const d = f.fromDistance * (f.toDistance / f.fromDistance) ** a;
      const q = new T.Quaternion().slerp(f.arc, a);
      eye.position.copy(f.direction).applyQuaternion(q).multiplyScalar(d).add(orbit.target);
      if (t >= 1) {
        flight = null;
        orbit.enabled = true;
        limits();
        f.after?.();
      }
      dirty = true;
    }
    if (passage) return;
    const overview = mode === 'overview';
    if (overview && !before) stepZoom(delta);
    const pointing = overview && region.preview(now);
    orbit.autoRotate = auto && !pointing && !before && !motion.active && !resetArc;
    orbit.update(delta);
    if (overview) {
      eye.updateMatrixWorld();
      displayRegion(pointing, now);
    }
    // Leave a still frame behind dialogs. Changes to the view and captures
    // still invalidate it, even with the background effects paused.
    const ambient = !reduce.matches && !covered;
    const twinkle = overview && motion.value < 12 && ambient;
    elapsed += delta;
    const surface = solar && ambient && !$('wireframe').checked;
    if (surface && !dirty && !moving && now-lastDraw >= 50) {
      lastDraw = now;
      solar.animate?.(elapsed);
      renderer.render(scene, eye);
      return;
    }
    const kind = frameKind(
      now - lastDraw,
      dirty || moving,
      twinkle,
      resized || motion.active || flight || resetArc,
    );
    if (kind === 'skip') return;
    lastDraw = now;
    if (kind === 'twinkle') {
      // The camera, selection and viewport have not changed. Keep the same
      // projections for the point shader, labels and fingertip picking.
      galaxy.animate(elapsed);
      renderer.render(scene, eye);
      return;
    }
    dirty = false;
    const distance = eye.position.distanceTo(orbit.target);
    const magnification = standard / distance;
    if (galaxy?.group.visible)
      galaxy.update({
        time: elapsed,
        distance,
        zoom: overview ? magnification : 1,
        center: orbit.target,
        catalogOnly: mode === 'catalog',
      });
    if (solar)
      solar.update({
        delta: clock.consume(),
        time: elapsed,
        playing: moving,
        rate:timeline.rate,
        orbitsVisible: (!focus || isGroup()) && $('orbits').checked,
        wireframe: $('wireframe').checked,
      });
    if (solar) {
      date = solar.getDate?.() || null;
      timeline.refresh();
    }
    if (surface) solar.animate?.(elapsed);
    bg.position.copy(eye.position);
    bg.material.opacity = overview ? skyOpacity(magnification) : 1;
    setSky(overview ? skyOpacity(magnification) : solar ? 0.36 : mode === 'deep' ? .08 : 0);
    if (overview) {
      field.zoom = Math.max(1, magnification);
      field.pc = FIELD_PC / field.zoom;
      field.sunStrength = galaxy.sunStrength;
    }
    if (!overview) eye.updateMatrixWorld();
    if (starLayer?.points.visible) starLayer.project(eye, w, h, overview ? field : null);
    if (overview) {
      explorer.scale(field.zoom, orbit.target, starLayer?.visibleCount);
      coverage.project(field, starLayer?.visibleCount, atlasState);
      deep.project(eye,w,h,field);
    }
    renderer.render(scene, eye);
    targets.place(eye, w, h, !flight && ($('labels').checked || (!!focus && !showMoons)), overview ? field : null);
    const value = magnification.toFixed(1) + '×';
    if ($('magnification').textContent !== value) $('magnification').textContent = value;
  }
  const poster = createPoster({
    notify,
    record:recording.start,
    capture(width,height) {
      try {
        return captureScene(renderer,scene,eye,(aspect)=>{
          if (mode === 'sky') sky.capture(aspect);
          else renderer.render(scene, eye);
        },width,height);
      } finally { invalidate(); }
    },
    describe() {
      const info = $('infoCard');
      const source = {
        deep: 'OpenNGC · NASA / 三维结构示意',
        overview: 'HYG 4.1 · NASA Exoplanet Archive / 银盘结构示意',
        catalog: 'HYG 4.1 · NASA Exoplanet Archive',
        sky: 'HYG 4.1 · Stellarium · Astronomy Engine',
        solar: system ? 'NASA Exoplanet Archive / 轨道与外观示意' : 'NASA/JPL · Solar System Scope / 比例示意',
        local: '本地 GLB',
      }[mode] || 'Universe / 教学示意';
      return {
        name: $('sceneTitle').textContent, mode, source, eyebrow: $('eyebrow').textContent,
        subtitle: mode === 'sky' ? (sky.snapshot().depth ? '三维纵深 · 以太阳为原点' : '地球视角 · J2000') :
          mode === 'overview' ? $('subtitle').textContent.split(' · ')[0] : $('subtitle').textContent,
        scale: $('magnification').textContent,
        summary: mode === 'overview' ? $('regionCoords').textContent :
          mode === 'sky' ? $('skyRegionList').textContent :
          info.hidden ? '' : info.querySelector('b')?.textContent || '',
        details: mode === 'sky' && !$('skyStar').hidden ? [...$('skyStar').querySelectorAll('b,span')].map(e=>e.textContent).join(' · ') :
          info.hidden ? '' : info.querySelector('p')?.textContent || '',
        date: date ? date.toISOString().slice(0,16).replace('T',' ') + ' UTC' :
          (system || mode === 'overview' || mode === 'sky') && atlas ? '星表 ' + atlas.date : '',
      };
    },
  });
  function save() {
    if (flight || passage || sky?.flying || motion.active || assembly) return notify('请在镜头停稳后导出');
    poster.open();
  }
  function refresh() {
    model?.wireframe($('wireframe').checked);
    invalidate();
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    halted = true;
    $('renderError').hidden = false;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    halted = false;
    $('renderError').hidden = true;
    resetTiming();
  });
  document.addEventListener('visibilitychange', resetTiming);
  const observer = new ResizeObserver(resize);
  async function requestAtlas() {
    $('systemsLink').disabled = true;
    $('systemsLink').querySelector('span').textContent = '加载行星系统…';
    try {
      const data = await loadExoplanets();
      await globalThis.scheduler?.yield?.();
      if (destroyed) return;
      atlas = buildAtlas(data);
      atlasState = 'ready';
      coverage.load(atlas);
      instruments.load(atlas);
      observe.load(atlas);
      logbook.setAtlas(atlas);
      lab.setAtlas(atlas);
      catalogs.setAtlas(atlas);
      sky?.link(atlas.all);
      starLayer = createHostLayer(atlas);
      field.ranked = starLayer.ranked;
      starLayer.points.visible = false;
      scene.add(starLayer.points);
      for (const option of $('findStar').options) {
        const host = atlas.aliasesByStar.get(option.value);
        if (host) option.text += ' · ' + host.planets.length + ' 颗行星';
      }
      explorer.load(atlas);
      if (isMap() && !passage) present();
    } catch (error) {
      if (destroyed) return;
      console.warn('无法读取系外行星目录', error);
      atlasState = 'error';
      invalidate();
      $('systemsLink').disabled = false;
      $('systemsLink').querySelector('span').textContent = '重试加载行星系统';
      $('systemsLink').onclick = requestAtlas;
    }
  }
  // Start the archive request before building the disk. Submit the shader
  // work before the first layout read so the GPU can prepare in parallel.
  requestAtlas();
  setView('overview');
  resize();
  observer.observe(host);
  renderer.setAnimationLoop(now=>{
    render(now);
    if(!halted && !document.hidden && lastDraw===now)recording.frame(now);
  });
  return {
    flightInput:(modal,event)=>free?.hand(modal,event)||theater?.hand(modal,event),
    dialogPoint:deck.point,
    setView(...args) {
      if (args[0] === 'catalog' && catalogState === 'error' && galaxy) {
        galaxy.retryCatalog();
        return;
      }
      remember();
      $('wireframe').checked = $('autoRotate').checked = false;
      $('labels').checked = true;
      tours.end();
      setView(...args);
    },
    setLocal(asset, name) {
      tours.end();
      localName = name;
      setView('local', null, false, null, asset);
    },
    setDate(value) {
      if (!solar?.setDate || focus) return;
      $('playing').checked = false;
      solar.setDate(value);
      date = value;
      present();
      frame();
    },
    getDate: () => date,
    activate,
    back,
    backToMap,
    reset,
    zoom,
    transform,
    pointRegion,
    clearRegion,
    pick,
    mark,
    explode,
    refresh,
    save,
    canvas,
    isFlying: () => !!flight || !!passage || (mode === 'sky' && sky.flying),
    bodies: () => solar ? [...solar.bodies,...(solar.satellites?.(focus?.parentId || focus?.id) || [])] : [],
    dispose() {
      destroyed = true;
      document.removeEventListener('visibilitychange', resetTiming);
      toolSize.disconnect();theater?.dispose();free?.dispose();deck.dispose();
      quality.dispose();
      logbook.dispose();
      timeline.dispose();
      instruments.dispose();
      lab.dispose();
      tours.dispose();
      catalogs.dispose();
      actions.remove();
      poster.dispose();
      recording.dispose();observe.dispose();
      streaks.dispose();
      deep.dispose();
      host.removeEventListener('wheel', wheel, true);
      endPassage();
      explorer.dispose();
      sky?.dispose();
      starLayer?.dispose();
      observer.disconnect();
      renderer.setAnimationLoop(null);
      orbit.dispose();
      disposeMode();
      bg.geometry.dispose();
      bg.material.dispose();
      skyMap.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
