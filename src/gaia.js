import {Vector3,Group} from 'three';
import {SUN_X,WORLD_PER_PC} from './stellar-data.js';
import {decodeTile,tileDistance} from './gaia-tile.js';
export {decodeTile,tileDistance};

const base='/catalog/gaia/';
const key=c=>c.key.join('_');

// Keep an existing sector on near ties. Without hysteresis at the origin,
// even 0.01 pc of movement can replace four complete buffers.
export function selectCells(cells,local,pc,held) {
  if(pc>1100)return [];
  return cells.map(cell=>{
    const d=tileDistance(cell.key,local);
    const margin=held.has(key(cell))?Math.min(10,pc*.08):0;
    return {cell,d:d-margin};
  }).filter(a=>a.d<=pc*1.5).sort((a,b)=>a.d-b.d).slice(0,12).map(a=>a.cell);
}

export async function fetchVerified(url,signal,sha) {
  const res=await fetch(url,{signal,cache:'no-cache'});
  if(!res.ok)throw Error('HTTP '+res.status);
  if(!sha)return res.json();
  const bytes=await res.arrayBuffer();
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==sha)
    throw Error('校验失败');
  return bytes;
}

function decoder(){
  const queue=new Map();
  let seq=0,worker,offline=false;
  function stop(){
    worker?.terminate();
    worker=null;
    for(const task of queue.values())task.reject(Error('解码已中止'));
    queue.clear();
  }
  function decode(buffer,cell) {
    if(!worker && !offline && typeof Worker!=='undefined'){
      try {
        worker=new Worker(new URL('./gaia-worker.js',import.meta.url),{type:'module'});
        worker.onmessage=({data:{id,tile,error}})=>{
          const task=queue.get(id);
          queue.delete(id);
          if(task)error?task.reject(Error(error)):task.resolve(tile);
        };
        worker.onerror=()=>{offline=true;stop();};
      } catch {offline=true;}
    }
    if(!worker)return decodeTile(buffer,cell);
    return new Promise((resolve,reject)=>{
      const id=++seq;
      queue.set(id,{resolve,reject});
      worker.postMessage({id,buffer,cell},[buffer]);
    });
  }
  return {decode,stop};
}

export function gaiaLayer(create,invalidate) {
  const group=new Group(),jobs=new Map(),local=new Vector3(),pool=decoder();
  const retry=globalThis.document?.getElementById('retryGaia'),label=globalThis.document?.getElementById('gaiaCount');
  let cells,indexJob,enabled=false,last='',lastTime=0;
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  function note(value,failed=false){
    if(retry)retry.hidden=!failed;
    if(label && last!==value){label.textContent=value;last=value;}
  }
  function release(job){
    clearTimeout(job.timer);
    job.controller.abort();
    if(job.mesh){
      group.remove(job.mesh);
      job.mesh.geometry.dispose();
      job.mesh.material.dispose();
    }
  }
  function run(task){
    const job={controller:new AbortController(),count:0,attempts:0};
    async function attempt(){
      const {signal}=job.controller;
      if(signal.aborted)return;
      ++job.attempts;
      try {await task(signal,job);}
      catch {
        if(signal.aborted)return;
        if(job.attempts<3)job.timer=setTimeout(attempt,300*job.attempts);
        else job.failed=true;
      }
      if(!signal.aborted)invalidate();
    }
    attempt();
    return job;
  }
  function retryFailed(){
    if(indexJob?.failed){release(indexJob);indexJob=null;}
    for(const [id,job] of jobs)if(job.failed){release(job);jobs.delete(id);}
    invalidate();
  }
  retry?.addEventListener('click',retryFailed);
  function update(center,pc) {
    if(!enabled)return;
    if(!cells){
      indexJob??=run(async signal=>{
        const index=await fetchVerified(base+'index.json',signal);
        if(!Array.isArray(index.cells)||!index.cells.length||index.cells.some(c=>
          !Array.isArray(c.key)||c.key.length!==3||!c.key.every(Number.isInteger)||
          !Number.isSafeInteger(c.count)||c.count<=0||!/^([a-f0-9]{64})$/.test(c.sha256)
        ))throw Error('索引异常');
        if(!signal.aborted)cells=index.cells;
      });
      note(indexJob.failed?'星表读取失败':'读取星表 · 第 '+indexJob.attempts+' 次',!!indexJob.failed);
      return;
    }
    local.copy(center);local.x-=SUN_X;local.divideScalar(WORLD_PER_PC);
    const held=new Set([...jobs].filter(([,j])=>!j.leaving).map(([k])=>k));
    const nearby=selectCells(cells,local,pc,held);
    const wanted=new Set(nearby.map(key));
    const now=performance.now(), step=reduced?.matches?1:Math.min(1,Math.max(0.02,(now-lastTime)/240));
    lastTime=now;
    for(const [id,job] of jobs){
      job.leaving=!wanted.has(id);
      if(job.leaving && (!job.mesh || job.fade<=step || jobs.size>16)){
        release(job);jobs.delete(id);
      }
    }
    for(const cell of nearby){
      const id=key(cell);
      if(jobs.has(id))continue;
      const job=run(async signal=>{
        const buf=await fetchVerified(base+id+'.bin',signal,cell.sha256);
        if(signal.aborted)return;
        const tile=await pool.decode(buf,cell);
        if(signal.aborted)return;
        job.mesh=create(tile);
        job.fade=0;
        job.count=cell.count;
        group.add(job.mesh);
      });
      jobs.set(id,job);
    }
    let total=0,ready=0,bad=0;
    for(const job of jobs.values()){
      if(job.mesh){
        job.fade=Math.min(1,job.fade+(job.leaving?-step:step));
        job.mesh.material.uniforms.tileOpacity.value=job.fade;
        if(job.leaving || job.fade<1)invalidate();
      }
      if(!job.leaving){
        total+=job.count;
        if(job.count)ready++;
        if(job.failed)bad++;
      }
    }
    note(pc>1100?'放大至 1,000 pc':!wanted.size?'此区无样本':
      '已加载 '+total.toLocaleString('zh-CN')+' 条 · '+ready+'/'+wanted.size+' 区'+(bad?' · '+bad+' 失败':''),!!bad);
  }
  function enable(value){
    enabled=group.visible=value;
    if(!value){
      if(indexJob)release(indexJob);
      indexJob=null;
      for(const job of jobs.values())release(job);
      jobs.clear();pool.stop();note('');
    }
    invalidate();
  }
  group.visible=false;
  return {group,update,enable,dispose(){
    retry?.removeEventListener('click',retryFailed);
    enable(false);
  }};
}
