import {decodeTile} from './gaia-tile.js';

self.onmessage=({data:{id,buffer,cell}})=>{
  try {
    const tile=decodeTile(buffer,cell);
    self.postMessage({id,tile},Object.values(tile).map(a=>a.buffer));
  } catch(error) {
    self.postMessage({id,error:error.message});
  }
};
