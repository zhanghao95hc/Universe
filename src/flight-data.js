import {Vector3} from 'three';
import {SUN_X,WORLD_PER_PC} from './stellar-data.js';

export function galacticPc(position){
  return position.clone().sub(new Vector3(SUN_X,0,0)).divideScalar(WORLD_PER_PC);
}

export function equatorial({x,y,z}) {
  const a=.0548755604*x-.867666149*y+.4941094279*z;
  const b=.8734370902*x-.1980763734*y-.44482963*z;
  const c=.4838350155*x+.4559837762*y+.7469822445*z;
  return {ra:(Math.atan2(b,a)*180/Math.PI+360)%360,dec:Math.atan2(c,Math.hypot(a,b))*180/Math.PI};
}

// 64-bit IDs must never pass through a JS Number.
export function recordAt(data,i) {
  if(!Number.isInteger(i)||i<0||i>=data.ids.length)return null;
  const p=new Vector3().fromArray(data.xyz,i*3);
  const id=data.ids[i].toString(),bp=data.mag[i*2+1];
  return {id,position:p,g:data.mag[i*2]/10,bp:bp===255?null:(bp-40)/44,...equatorial(p),host:data.links[id]};
}

export function distanceText(pc){
  const au=pc*206264.806;
  if(pc>=100)return (pc*3.26156).toFixed(1)+' 光年';
  if(pc>=.01)return pc.toFixed(3)+' pc';
  if(au>=.1)return au.toFixed(2)+' AU';
  return Math.round(au*149597870.7).toLocaleString('zh-CN')+' km';
}

// A single stable projection for picking in the worker. Skip samples behind
// the camera. Follow the same subsampling interval as the 3D renderer.
export function nearest(xyz,m,width,height,u,v,step,radius) {
  let best=-1,dist=radius*radius;
  for(let j=0;j<xyz.length;j+=3*step){
    const x=xyz[j],y=xyz[j+1],z=xyz[j+2];
    const w=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(w<=0)continue;
    const dx=((m[0]*x+m[4]*y+m[8]*z+m[12])/w*.5+.5-u)*width;
    if(Math.abs(dx)>radius)continue;
    const dy=(.5-(m[1]*x+m[5]*y+m[9]*z+m[13])/w*.5-v)*height;
    const d=dx*dx+dy*dy;
    if(d<dist){dist=d;best=j/3;}
  }
  return best;
}

export function decodeSector(buf,cell,start,xyz,mag,color){
  if(buf.byteLength!==cell.count*8)throw Error('DR3 数据长度错误');
  const view=new DataView(buf);
  for(let k=0;k<cell.count;k++){
    const i=start+k,o=k*8;
    for(let axis=0;axis<3;axis++)xyz[3*i+axis]=(cell.key[axis]+view.getUint16(o+2*axis,true)/65535)*250;
    const c=view.getUint8(o+6);
    mag[2*i]=view.getUint8(o+7);
    mag[2*i+1]=c;
    const warm=c===255?.42:Math.max(0,Math.min(1,(c-36)/148));
    color.set([139+116*Math.min(1,2*warm),211-72*warm,255-154*warm],i*3);
  }
}
