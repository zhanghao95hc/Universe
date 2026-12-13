import {Vector3,Group} from 'three';
import {SUN_X} from './stellar-data.js';
import {parsecsToScene} from './exo-atlas.js';
const unit=parsecsToScene(1), side=250;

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
    colors.set([165+90*Math.min(1,2*warm),218-70*warm,255-149*warm],i*3);
    const r=Math.sqrt(r2);
    metrics[i*2]=Math.max(.02,Math.min(1,(13-g+5*Math.log10(r/10))/14));
    metrics[i*2+1]=r;
  }
  return {positions,colors,metrics};
}
export function tileDistance(key,p) {
  return Math.hypot(...key.map((k,i)=>Math.max(0,Math.abs((k+.5)*side-p.getComponent(i))-side/2)));
}
export function gaiaLayer(create,invalidate) {
  const group=new Group(), jobs=new Map(),controller=new AbortController(), local=new Vector3();
  const base='/catalog/gaia/';
  let cells, pending=false,last='',enabled=false;
  function drop(mesh) {
    group.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  function update(center,pc) {
    group.visible=enabled;
    if (!enabled) return;
    const label=document.getElementById('gaiaCount');
    if (!cells) {
      if (pending) return;
      pending=true;
      fetch(base+'index.json',{signal:controller.signal}).then(r=>r.json()).then(index=>{
        cells=index.cells;invalidate();
      }).catch(()=>{if(label) label.textContent='星表读取失败';});
      return;
    }
    local.copy(center);local.x-=SUN_X;local.divideScalar(unit);
    const nearby=pc<=1100?cells.map(c=>[tileDistance(c.key,local),c])
      .filter(([d])=>d<=pc*1.5).sort(([a],[b])=>a-b).slice(0,12):[];
    const wanted=new Set(nearby.map(([,c])=>c.key.join('_')));
    for(const [id,job] of jobs) if(!wanted.has(id)){
      job.abort.abort();
      if(job.mesh) drop(job.mesh);
      jobs.delete(id);
    }
    for(const [,cell] of nearby){
      const id=cell.key.join('_');
      if(jobs.has(id)) continue;
      const job={abort:new AbortController(),count:0};
      jobs.set(id,job);
      fetch(base+id+'.bin',{signal:job.abort.signal}).then(r=>r.arrayBuffer()).then(async buf=>{
        const hash=await crypto.subtle.digest('SHA-256',buf);
        if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==cell.sha256) throw Error('校验失败');
        if(jobs.get(id)!==job) return;
        job.mesh=create(decodeTile(buf,cell));job.count=cell.count;
        group.add(job.mesh);invalidate();
      }).catch(()=>{if(!job.abort.signal.aborted){job.failed=true;invalidate();}});
    }
    const list=[...jobs.values()];
    const note=pc>1100?'放大至 1,000 pc':list.some(j=>j.failed)?'部分分区读取失败':
      !list.length?'此区无样本':'已加载 '+list.reduce((n,j)=>n+j.count,0).toLocaleString('zh-CN')+' 条';
    if(label && last!==note) {label.textContent=note;last=note;}
  }
  return {group,update,enable(value){enabled=value;group.visible=value;if(!value){
    for(const job of jobs.values()){job.abort.abort();if(job.mesh)drop(job.mesh);}jobs.clear();last='';
  }invalidate();},dispose(){controller.abort();for(const job of jobs.values())job.abort.abort();jobs.clear();}};
}
