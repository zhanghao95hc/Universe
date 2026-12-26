import {decodeSector,flightOrder,nearest} from './flight-data.js';
import {fetchVerified} from './gaia-tile.js';

let xyz,ids;
async function load(){
  const [index,meta]=await Promise.all(['gaia/index','gaia-sources'].map(s=>fetchVerified('/catalog/'+s+'.json')));
  if(index.count!==meta.count)throw Error('DR3 索引版本不符');
  const count=index.count;
  xyz=new Float32Array(count*3);
  const mag=new Uint8Array(count*2),color=new Uint8Array(count*3);
  let start=0,done=0;
  const pending=index.cells.map(cell=>{const offset=start;start+=cell.count;return {cell,offset};});
  async function read(){
    while(pending.length){
      const {cell,offset}=pending.shift();
      const b=await fetchVerified('/catalog/gaia/'+cell.key.join('_')+'.bin',undefined,cell.sha256);
      decodeSector(b,cell,offset,xyz,mag,color);
      self.postMessage({progress:++done,total:index.cells.length});
    }
  }
  ids=new BigUint64Array(await fetchVerified('/catalog/gaia-sources.bin',undefined,meta.sha256));
  if(start!==count||ids.length!==count)throw Error('DR3 编号与星点不一致');
  await Promise.all(Array.from({length:5},read));
  // The GPU needs positions but never the 8 MiB table of 64-bit source IDs.
  const order=flightOrder(count);
  self.postMessage({ready:true,xyz,mag,color,order,count,links:meta.links},[mag.buffer,color.buffer,order.buffer]);
}
self.onmessage=({data})=>{
  if(data.start)load().catch(error=>self.postMessage({error:error.message}));
  else if(data.lookup||data.pick){
    const selected=data.lookup?ids.indexOf(BigInt(data.lookup)):nearest(xyz,...data.pick);
    self.postMessage({selected,sourceId:ids[selected]?.toString(),epoch:data.epoch,lookup:data.lookup,go:data.go});
  }
};
