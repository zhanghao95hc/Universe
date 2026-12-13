import {Vector3} from 'three';
import {MAX_ZOOM} from './galactic-zoom.js';

// A blank pin must never silently become the Sun. Require a fresh inward
// movement at the limit, not just a slider preset or the end of inertia.
export function crossScale({mode,zoom,anchor,valid,focus,system,group,factor,distance,minimum}) {
  if(!(factor>0 && factor<1))return null;
  if(mode==='overview')return zoom>=MAX_ZOOM*.994 && anchor && (anchor==='solar'||valid)?anchor:null;
  if(mode==='solar' && !group && !system && ['sun','earth'].includes(focus) && distance<=minimum*1.04)return 'openCore';
  return null;
}
export function originPc(host) {
  if(!host || !Number.isFinite(host.ra) || !Number.isFinite(host.dec) || !(host.dist>0))return null;
  const a=host.ra*Math.PI/180,b=host.dec*Math.PI/180;
  return new Vector3(Math.cos(b)*Math.cos(a),Math.sin(b),-Math.cos(b)*Math.sin(a)).multiplyScalar(host.dist);
}
export function sightline(star,observer) {
  if(!star?.dist || !observer)return null;
  const vector=star.position.clone().sub(observer),distance=vector.length();
  if(distance<.001)return null;
  return {direction:vector.normalize(),distance,mag:star.mag+5*Math.log10(distance/star.dist)};
}
export function newer(remote,local) {
  const numbers=s=>/^v?\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(s)?s.replace(/^v/,'').split('.').map(Number):null;
  const a=numbers(remote),b=numbers(local);
  if(!a||!b)throw Error('版本格式未知');
  for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];
  return false;
}
