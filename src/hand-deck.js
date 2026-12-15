import { createPointDwell } from './navigation.js';
import { dwellMs } from './hand-settings.js';
import { lightYears, shortName } from './exo-atlas.js';
import './hand-deck.css';

// Only opt in non-destructive controls. Never dwell on downloads, external links,
// data installation, camera permissions or actions which erase user data.
const allowed = '#theater button,#observation button,#vantageClose,#measureClose,#lab button,#tourMenu button,#logbookClose,#logbookFavorites,#logbookExplore,#logbookHistory,#logbookSave,.lb-go,.ef-close,#exoFacts button,#posterClose,#posterArt,#posterClean,#posterScience,#handDeck button';
export function createDeck(host, activate) {
  const get = id=>document.getElementById(id);
  const toggle=document.createElement('button');
  toggle.id='handQuick';
  toggle.hidden=true;
  toggle.textContent='快捷操作';
  const deck=document.createElement('dialog');
  deck.id='handDeck';
  deck.setAttribute('aria-label','单手快捷操作');
  host.append(toggle,deck);
  const dot=document.createElement('i');
  dot.id='dialogPoint';
  let dwell=createPointDwell(dwellMs()),last,active;
  const reset=()=>{ last?.classList.remove('pointed'); last=null; dot.remove(); dwell.cancel(); };
  const refresh=()=>{dwell=createPointDwell(dwellMs());};
  window.addEventListener('handsettings',refresh);
  function button(label,run,disabled=false) {
    const b=document.createElement('button');
    b.textContent=label;
    b.disabled=disabled;
    b.onclick=run;
    deck.append(b);
  }
  function open(title) {
    deck.replaceChildren();
    const heading=document.createElement('strong');
    heading.textContent=title;
    deck.append(heading);
    button('关闭',()=>deck.close());
    if (!deck.open) deck.showModal();
  }
  function list(items,heading,page=0) {
    open(heading);
    for(const [label,action,disabled] of items.slice(page*6,page*6+6))
      button(label,()=>{deck.close();action();},disabled);
    if(items.length>6) {
      button('上一页',()=>list(items,heading,page-1),!page);
      button('下一页',()=>list(items,heading,page+1),(page+1)*6>=items.length);
    }
  }
  toggle.onclick=()=>{
    const items=[['launchFlight','自由飞行'],['launchTheater','天象剧场'],['groupEntry','本星系群'],['goPrev','上一位置'],['goNext','下一位置'],['openLogbook','搜索与收藏'],
      ['openLab','行星对比'],['openTour','科普导览'],['screenshot','海报预览'],
      ['overview','银河系'],['constellations','星座'],['solarLink','太阳系'],['timePause',get('timePause').textContent+'公转'],
      ['facts','天体数据'],['reset','视角复位']].map(([id,title])=>[title,()=>get(id).click(),
        get(id).disabled || id==='solarLink' && !['overview','catalog','sky','solar'].includes(host.dataset.view) || id==='facts' && get(id).hidden || id==='timePause' && get('timeline').hidden]);
    for(const id of ['measureOpen','gaiaToggle','zoneToggle']){
      const b=get(id);
      if(b && !b.parentElement.hidden) items.push([b.textContent,()=>b.click(),b.disabled]);
    }
    if(!get('orbitScience').hidden)for(const opt of get('scaleMode').options)
      items.push([opt.textContent,()=>{get('scaleMode').value=opt.value;get('scaleMode').dispatchEvent(new Event('change'));}]);
    for (const b of document.querySelectorAll('.library [data-model]:not([data-model="galaxy"])'))
      items.push([b.querySelector('b')?.textContent||b.innerText.split('\n')[0]||b.dataset.model,()=>b.click()]);
    list(items,'快捷操作 · 食指停留选择');
  };
  return {
    toggle,
    cluster(items) {
      list(items.map(({host:h})=>[shortName(h)+' · '+lightYears(h),()=>activate(h.id,true)]),
        '局部放大 · '+items.length+' 个相邻系统');
    },
    point(dialog,event) {
      if(active!==dialog){ reset(); active=dialog; }
      if (dialog && (!event || event.type==='unknown') && dwell.pause(event?.now ?? performance.now())) return;
      if (!dialog || event?.type!=='point') {reset(); return;}
      const rect=dialog.getBoundingClientRect();
      const x=rect.left+event.x*rect.width,y=rect.top+event.y*rect.height;
      const button=document.elementFromPoint(x,y)?.closest('button:enabled');
      const b=button && dialog.contains(button) && button.matches(allowed) ? button : null;
      if(last!==b) {last?.classList.remove('pointed');last=b; b?.classList.add('pointed');}
      if(dot.parentNode!==dialog) dialog.append(dot);
      dot.style.left=(x-rect.left+dialog.scrollLeft)+'px';
      dot.style.top=(y-rect.top+dialog.scrollTop)+'px';
      const {progress,fire}=dwell.tick(b,event.now,{...event,width:rect.width,height:rect.height,control:true});
      dot.style.setProperty('--part',progress*360+'deg');
      if(fire){reset();b.click();}
    },
    dispose(){reset();window.removeEventListener('handsettings',refresh);toggle.remove();deck.remove();},
  };
}
