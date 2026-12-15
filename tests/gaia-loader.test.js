import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {readFileSync} from 'node:fs';
import {selectCells,gaiaLayer} from '../src/gaia.js';
const index=JSON.parse(readFileSync(new URL('../public/catalog/gaia/index.json',import.meta.url)));
test('small movements across a 22-way sector tie keep the loaded stars',()=>{
  const here=selectCells(index.cells,new Vector3(),1000,new Set());
  const held=new Set(here.map(c=>c.key.join('_')));
  for(const delta of [-.01,.01]){
    assert.deepEqual(new Set(selectCells(index.cells,new Vector3(delta,0,0),1000,held).map(c=>c.key.join('_'))),held);
  }
  assert.equal(selectCells(index.cells,new Vector3(),2000,held).length,0);
});
test('failed Gaia index can be reopened, and stale loads cannot overwrite it',async t=>{
  const label={};
  const prev=globalThis.document;
  globalThis.document={getElementById:id=>id==='gaiaCount'?label:null};
  t.after(()=>{globalThis.document=prev;});
  let attempts=0;
  t.mock.method(globalThis,'fetch',async()=>{
    if(++attempts===1)throw Error('offline');
    return {ok:true,json:async()=>index};
  });
  const layer=gaiaLayer(()=>assert.fail(),()=>{});
  const tick=async()=>{layer.update(new Vector3(),2000);await new Promise(r=>setImmediate(r));};
  layer.enable(true);await tick();
  layer.enable(false);layer.enable(true);
  await tick();await tick();
  assert.equal(attempts,2);assert.match(label.textContent,/放大/);
  layer.dispose();
});
