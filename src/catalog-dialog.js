import {version} from '../package.json';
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
  dialog.setAttribute('aria-label','系外行星星表更新');
  dialog.innerHTML = `
    <div><small>PSCompPars ／ NASA Exoplanet Archive</small><button id="updateClose">关闭</button></div>
    <h2>Universe ${version}</h2>
    <div><button id="checkProgram">检查程序版本</button><a href="https://github.com/zhanghao95hc/Universe/releases/latest" target="_blank" rel="noopener">前往正式版下载页 ↗</a></div>
    <p id="programReport" role="status">点击后只读取 GitHub 正式版编号，不自动安装。</p>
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
  $('checkProgram').onclick=async()=>{
    const check=$('checkProgram'),out=$('programReport');
    check.disabled=true;
    out.textContent='正在检查版本…';
    try{
      const res=await fetch('https://api.github.com/repos/zhanghao95hc/Universe/releases/latest',{signal:AbortSignal.timeout(12000),credentials:'omit',redirect:'error'});
      if(!res.ok)throw Error();
      const release=await res.json();
      out.textContent=(newer(release.tag_name,version)?'可下载新版本 ':'当前程序已达到或高于正式版 ')+release.tag_name;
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
