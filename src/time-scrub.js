import {START_UTC,END_UTC,DAY_MS} from './ephemeris.js';
export const dayAt=value=>Math.min(END_UTC,Math.max(START_UTC,START_UTC+Number(value)*DAY_MS));
export function mountScrub(panel,playing,changed){
  const track=document.createElement('input');
  track.type='range';track.id='yearTrack';track.min='0';track.step='1';
  track.max=String(Math.ceil((END_UTC-START_UTC)/DAY_MS));
  track.setAttribute('aria-label','太阳系时间轴，1800 至 2050 年');
  track.title='拖动按日预览 · 1800 至 2050 年';
  panel.append(track);
  let model,frame;
  track.oninput=()=>{
    const source=model, value=track.value;
    playing.checked=false;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(!source || model!==source || track.hidden)return;
      source.setDate(new Date(dayAt(value)));
      changed();
    });
  };
  return {show(asset,date){
    model=asset;
    track.hidden=!date || !!asset.showingMoons;
    if(!track.hidden){
      track.value=String(Math.floor((date-START_UTC)/DAY_MS));
      track.setAttribute('aria-valuetext',date.toISOString().slice(0,10));
    }
  },dispose(){cancelAnimationFrame(frame);}};
}
