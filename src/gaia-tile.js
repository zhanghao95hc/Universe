import {SUN_X,WORLD_PER_PC as unit} from './stellar-data.js';
const side=250;

export function decodeTile(buffer,cell) {
  if (buffer.byteLength !== cell.count*8) throw Error('Gaia 分区长度异常');
  const data=new DataView(buffer),n=cell.count;
  const positions=new Float32Array(n*3),colors=new Uint8Array(n*3),metrics=new Float32Array(n*2);
  for(let i=0;i<n;i++) {
    const off=i*8;
    let r2=0;
    for(let j=0;j<3;j++) {
      const pc=(cell.key[j]+data.getUint16(off+j*2,true)/65535)*side;
      r2+=pc*pc;
      positions[3*i+j]=pc*unit+(j?0:SUN_X);
    }
    const c=data.getUint8(off+6), g=data.getUint8(off+7)/10;
    const warm=c===255?.45:Math.min(1,Math.max(0,(c-40)/146));
    colors[i*3]=165+90*Math.min(1,2*warm);
    colors[i*3+1]=218-70*warm;
    colors[i*3+2]=255-149*warm;
    const r=Math.sqrt(r2);
    metrics[i*2]=Math.max(.02,Math.min(1,(13-g+5*Math.log10(r/10))/14));
    metrics[i*2+1]=r;
  }
  return {positions,colors,metrics};
}
export function tileDistance(key,p) {
  return Math.hypot(...key.map((k,i)=>Math.max(0,Math.abs((k+.5)*side-p.getComponent(i))-side/2)));
}
