import {version} from '../package.json';
import {available,checkFile} from './distribution.js';
import {newer} from './expedition.js';
import { checkUpdate } from './catalog-store.js';
import { archiveURL, catalogSlot, maxDownload, readLimited } from './catalog-store.js';
import { decodeExoplanets } from './exo-data.js';

export function createCatalogDialog(logbook) {
  const trigger = document.createElement('button');
  trigger.textContent = '版本与星表';
  trigger.id = 'openCatalogUpdate';
  logbook.querySelector('#logbookClose').before(trigger);
  const dialog = document.createElement('dialog');
  dialog.id = 'catalogDialog';
  dialog.setAttribute('aria-label','版本与星表');
  dialog.innerHTML = `
    <div><small>PSCompPars ／ NASA Exoplanet Archive</small><button id="updateClose">关闭</button></div>
    <h2>Universe ${version}</h2>
    <div><button id="checkProgram">检查程序版本</button><a href="https://github.com/zhanghao95hc/Universe/releases/latest" target="_blank" rel="noopener">前往正式版下载页 ↗</a></div>
    <p id="programReport" role="status">点击后读取 GitHub 正式版和安装包清单。下载由你发起，文件在本机校验。</p>
    <section id="installers" hidden></section>
    <h2>系外行星星表</h2>
    <p id="archiveVersion"></p>
    <p>仅在点击检查时向 Universe 的 GitHub 仓库请求星表。也可导入本机的 exoplanets.json.gz 文件。更新只保存在这台设备。</p>
    <div><button id="checkArchive">检查更新</button>
    <button id="selectArchive">导入文件</button><button id="revertArchive">恢复内置星表</button></div>
    <input type="file" id="archiveFile" accept=".gz,.json" hidden>
    <output id="archiveReport" role="status"></output>
    <button id="applyArchive" hidden>安装并重新加载</button>`;
  const $ = id => dialog.querySelector('#'+id);
  const status = $('archiveReport'), apply = $('applyArchive'), revert = $('revertArchive');
  const downloads=$('installers');
  function presentBuilds(release){
    const links=available(release,window.universeTarget);
    if(!links.length)return;
    const select=document.createElement('select');
    select.setAttribute('aria-label','选择安装包');
    for(const a of links)select.add(new Option((a.match?'当前平台 · ':'')+a.label));
    const link=document.createElement('a'),hash=document.createElement('output');
    link.rel='noopener noreferrer';link.target='_blank';
    const choose=document.createElement('button'),file=document.createElement('input');
    const result=document.createElement('output');
    choose.textContent='校验已下载文件';
    file.type='file';file.hidden=true;
    downloads.replaceChildren(select,link,hash,choose,file,result);
    let epoch=0;
    select.onchange=()=>{
      epoch++;
      const a=links[select.selectedIndex];
      link.href=a.url;
      link.textContent='下载 '+(a.size/1048576).toFixed(1)+' MiB ↗';
      hash.textContent=a.hash?'SHA-256　'+a.hash:'请从正式版下载页核对 SHA256SUMS.txt。';
      choose.hidden=!a.hash||a.size>512*1024*1024;
      choose.disabled=false;file.value='';result.textContent='';
    };
    choose.onclick=()=>file.click();
    file.onchange=async()=>{
      const item=file.files?.[0];
      if(!item)return;
      const id=++epoch;
      choose.disabled=true;
      result.textContent='正在本机计算 SHA-256…';
      try{
        const ok=await checkFile(item,links[select.selectedIndex]);
        if(id===epoch)result.textContent=ok?'文件与正式版摘要一致。':'文件与所选安装包不一致，请勿运行。';
      }catch{
        if(id===epoch)result.textContent='读取失败，请使用系统工具核对文件。';
      }finally{if(id===epoch){choose.disabled=false;file.value='';}}
    };
    select.onchange();
    downloads.hidden=false;
  }
  $('checkProgram').onclick=async()=>{
    const check=$('checkProgram'),out=$('programReport');
    check.disabled=true;downloads.hidden=true;downloads.replaceChildren();
    out.textContent='正在检查版本…';
    try{
      const res=await fetch('https://api.github.com/repos/zhanghao95hc/Universe/releases/latest',{signal:AbortSignal.timeout(12000),credentials:'omit',redirect:'error'});
      if(!res.ok)throw Error();
      const release=await res.json();
      const upgrade=newer(release.tag_name,version);
      if(release.draft||release.prerelease)throw Error();
      out.textContent=(upgrade?'可下载新版本 ':'当前程序已达到或高于正式版 ')+release.tag_name;
      if(upgrade)presentBuilds(release);
    }catch{out.textContent='暂时无法检查，可打开下载页手动查看。';}
    finally{check.disabled=false;}
  };
  let atlas, controller, pending, saving = false;
  const reset = () => {
    controller?.abort();
    controller = null;
    pending = null;
    apply.hidden = true;
    status.textContent = '';
  };
  function opened() {
    reset();
    $('archiveVersion').textContent = atlas ?
      (atlas.installed ? '本机更新' : '内置星表') + ' · ' + atlas.date + '　' +
      atlas.all.length.toLocaleString() + ' 个系统　' + atlas.count.toLocaleString() + ' 颗行星' : '未加载星表';
    revert.hidden = !atlas?.stored || !atlas.bundledDate;
    (document.fullscreenElement || document.body).append(dialog);
    dialog.showModal();
  }
  async function preview(file) {
    reset();
    controller = new AbortController();
    const request = controller;
    const timer = setTimeout(()=>request.abort(), 25000);
    status.textContent = file ? '正在校验文件…' : '正在读取 GitHub 上的星表…';
    try {
      if (file && file.size > maxDownload) throw Error();
      const response = file || await fetch(archiveURL, {
        mode:'cors', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
        cache:'no-store', signal:request.signal,
      });
      if (!file && !response.ok) throw Error();
      const bytes = await readLimited(file ? file.stream() : response.body, maxDownload);
      const data = await decodeExoplanets(bytes);
      if (controller !== request) return;
      if (atlas && data.date <= atlas.date) {
        status.textContent = '可用版本 ' + data.date + '，当前星表已是同日或更新版本。';
        return;
      }
      checkUpdate(data,atlas);
      const hash = await crypto.subtle.digest('SHA-256',bytes);
      if (controller !== request) return;
      const signature = [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
      status.textContent = data.date + '　' + data.systems.length.toLocaleString() +
        ' 个系统　' + data.count.toLocaleString() + ' 颗行星\nSHA-256  ' + signature +
        '\n请核对文件来源。安装将重新加载应用，当前镜头和本地模型会关闭，收藏保留。';
      pending = bytes;
      apply.textContent = '安装并重新加载';
      apply.hidden = false;
    } catch (error) {
      if (controller === request) status.textContent = error.message === 'future' ? '星表日期异常，请核对文件和系统时间。' : file ?
        '导入失败，请检查文件格式、完整性、大小和文献来源。原星表保持不变。' :
        '请求或校验失败，请稍后重试，也可导入本机文件。原星表保持不变。';
    } finally { clearTimeout(timer); }
  }
  trigger.onclick = opened;
  $('updateClose').onclick = () => dialog.close();
  dialog.onclose = reset;
  $('checkArchive').onclick = () => preview();
  $('selectArchive').onclick = () => $('archiveFile').click();
  $('archiveFile').onchange = e => {
    if (e.target.files[0]) preview(e.target.files[0]);
    e.target.value = '';
  };
  revert.onclick = () => {
    reset();
    pending = 'revert';
    status.textContent = '将移除本机更新并恢复至 ' + atlas.bundledDate + '。重新加载后收藏保留，当前镜头和本地模型会关闭。';
    apply.textContent = '确认恢复并重新加载';
    apply.hidden = false;
  };
  dialog.oncancel = event => { if (saving) event.preventDefault(); };
  apply.onclick = async () => {
    if (!pending || saving) return;
    saving = true;
    const busy = value => dialog.querySelectorAll('button').forEach(b => b.disabled=value);
    busy(true);
    try {
      await catalogSlot(pending === 'revert' ? 'revert' : 'install',pending);
      window.location.reload();
    } catch {
      saving = false;
      busy(false);
      status.textContent = '本机存储不可用，无法更改星表。请检查存储权限或可用空间。';
    }
  };
  return {
    setAtlas(data) { atlas = data; },
    dispose() { reset(); dialog.remove(); trigger.remove(); },
  };
}
