import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm,mkdir,copyFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import policy from '../desktop/policy.cjs';
import {available,installers,checkFile,releaseText} from '../src/distribution.js';

const tag_name='v4.0.0';
const items=installers(tag_name);
const assets=items.map(a=>({name:a.name,browser_download_url:a.url,size:6,state:'uploaded',
  digest:'sha256:'+createHash('sha256').update('sample').digest('hex')}));
test('desktop recommends the exact release target and only allows version-matched official binaries',()=>{
  const list=available({tag_name,assets},'darwin-x64');
  assert.equal(list.length,4);
  assert.equal(list[0].target,'darwin-x64');
  for(const item of list){
    assert.equal(policy.sourceLink(item.url),item.url);
    assert.ok(releaseText(tag_name).includes(item.url));
    for(const invalid of [item.url+'?next=bad',item.url+'#x',item.url.replace('v4','v5'),item.url.replace('Universe/','Other/'),item.url+'.zip']){
      assert.equal(policy.sourceLink(invalid),null);
      assert.deepEqual(available({tag_name,assets:[{...assets[0],browser_download_url:invalid}]}),[]);
    }
  }
  assert.equal(available({tag_name,assets,prerelease:true}).length,0);
  assert.equal(available({tag_name,assets,draft:true}).length,0);
  assert.throws(()=>installers('../latest'));
});
test('offline installer check rejects wrong sizes, equal-size corruption and missing digests',async()=>{
  const [entry]=available({tag_name,assets});
  assert.ok(await checkFile(new Blob(['sample']),entry));
  for(const data of ['','samplE'])assert.equal(await checkFile(new Blob([data]),entry),false);
  assert.equal(await checkFile(new Blob(['sample']),{...entry,hash:null}),false);
});
test('release manifest and links are created in an isolated mock release',async()=>{
  const root=await mkdtemp(join(tmpdir(),'universe-manifest-'));
  try{
    const out=join(root,'release',tag_name);
    for(const d of [out,join(root,'scripts'),join(root,'desktop'),join(root,'src')])await mkdir(d,{recursive:true});
    for(const name of ['src/distribution.js','scripts/release-manifest.mjs','desktop/使用说明.txt'])
      await copyFile(new URL('../'+name,import.meta.url),join(root,name));
    await writeFile(join(root,'package.json'),JSON.stringify({type:'module',version:tag_name.slice(1)}));
    for(const {name} of items)await writeFile(join(out,name),'sample');
    execFileSync(process.execPath,['scripts/release-manifest.mjs'],{cwd:root});
    assert.equal(await readFile(join(out,'Release.md'),'utf8'),releaseText(tag_name));
    assert.equal(await readFile(join(out,'SHA256SUMS.txt'),'utf8'),
      assets.map(a=>a.digest.slice(7)+'  '+a.name+'\n').join(''));
  }finally{await rm(root,{recursive:true,force:true});}
});
