import { createElement, Search, Star, History, X, Pencil, Trash2, MapPin } from 'lucide';
import { createIndex, createRecords, normalizeQuery, visitCounts } from './logbook-data.js';
import './logbook.css';
import {createProfile} from './profile.js';

const icon = (shape) => createElement(shape, { 'aria-hidden': 'true', 'stroke-width': 1.7 });
const modes = {
  overview: '银河系',
  sky: '星座',
  solar: '行星系统',
  catalog: '近邻星表',
  deep: '深空天体',
  reactor: '聚变核心',
  satellite: '轨道卫星',
  atom: '锂原子',
  'earth-core': '地球内部', 'sun-core':'太阳内部', telescope:'空间望远镜', rover:'火星车',
};
const rowDetail = (row) => {
  if (typeof row.detail === 'function') return row.detail();
  if (row.detail) return row.detail;
  const place = row.address;
  return [
    place.system?.replace(/^exo:/, ''),
    place.hip && 'HIP ' + place.hip,
    place.depth && '三维距离',
    place.camera && '已保存视角',
    place.date?.slice(0, 10),
    new Date(row.time).toLocaleString('zh-CN', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
  ]
    .filter(Boolean)
    .join(' · ');
};

export function createLogbook({ snapshot, restore, navigate, notify }) {
  let storage;
  try {
    storage = window.localStorage;
  } catch {
    /* Private browsing can block storage. */
  }
  const book = createRecords(storage);
  const open = document.createElement('button');
  open.id = 'openLogbook';
  open.title = '搜索、收藏与探索记录';
  open.setAttribute('aria-haspopup', 'dialog');
  open.setAttribute('aria-keyshortcuts', 'Control+k Meta+k');
  open.innerHTML = '<span>搜索与收藏</span><kbd></kbd>';
  open.prepend(icon(Search));
  open.querySelector('kbd').textContent = /Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  document.querySelector('header .product').after(open);
  const dialog = document.createElement('dialog');
  dialog.id = 'logbook';
  dialog.setAttribute('aria-label', '搜索、收藏与探索记录');
  dialog.innerHTML = `
    <div class="lb-head">
      <button id="logbookExplore" data-page="search">搜索星图</button>
      <button id="logbookFavorites" data-page="favorites">收藏</button>
      <button id="logbookHistory" data-page="history">探索记录</button>
      <button id="logbookClose" aria-label="关闭"></button>
    </div>
    <div class="lb-query">
      <input type="search" id="logbookSearch" aria-label="搜索天体、星座和编号" autocomplete="off" maxlength="100" spellcheck="false">
      <button id="logbookSave">收藏当前视图</button>
    </div>
    <div class="lb-tools">
      <span id="logbookSummary" role="status"></span>
      <button id="logbookClear" hidden>清空记录</button>
    </div>
    <div id="logbookRows"></div>
    <div class="lb-foot"><span id="logbookNote" role="status"></span>
    <span>↑ ↓ 选择　Enter 前往　Esc 关闭</span></div>
  `;
  const $ = (id) => dialog.querySelector('#' + id);
  $('logbookExplore').prepend(icon(Search));
  $('logbookFavorites').prepend(icon(Star));
  $('logbookHistory').prepend(icon(History));
  $('logbookClose').append(icon(X));
  $('logbookSave').prepend(icon(MapPin));
  const input = $('logbookSearch');
  const rows = $('logbookRows');
  const clear = $('logbookClear');
  const catalogs = {};
  let search, view, page, results, selected, confirmClear, destroyed, skyFailed;
  const controller = new AbortController();
  const note = (text = '') => {
    $('logbookNote').textContent =
      text || (book.persisted ? '收藏与记录仅保存在本机' : '存储受限，仅在本次使用时保留');
  };
  const profile=createProfile(dialog,book,storage,render,note);
  function update(name, data) {
    catalogs[name] = data;
    search = null;
    if (dialog.open && page === 'search') render();
  }
  async function loadSky() {
    if (catalogs.sky || catalogs.loading) return;
    catalogs.loading = true;
    try {
      const response = await fetch('/catalog/constellations.json', { signal: controller.signal });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (destroyed) return;
      skyFailed = false;
      update('sky', data);
    } catch {
      if (destroyed) return;
      skyFailed = true;
      if (dialog.open && page === 'search') render();
    } finally {
      catalogs.loading = false;
    }
  }
  function unconfirm() {
    clear.textContent = '清空记录';
    confirmClear = false;
  }
  function select(index, scroll = false) {
    rows.children[selected]?.classList.remove('lb-active');
    selected = index;
    const row = rows.children[index];
    row?.classList.add('lb-active');
    if (scroll && row) row.scrollIntoView({ block: 'nearest' });
  }
  function travel(row) {
    if (!row) return;
    dialog.close();
    try {
      if (row.view) restore(structuredClone(row.address));
      else navigate({ ...row.address });
    } catch {
      notify('该位置暂时无法打开');
    }
  }
  function action(shape, label, run) {
    const b = document.createElement('button');
    b.setAttribute('aria-label', label);
    b.title = label;
    b.className = 'lb-action';
    b.append(icon(shape));
    b.onclick = run;
    return b;
  }
  function rename(row, node) {
    const form = document.createElement('form');
    form.innerHTML =
      '<input aria-label="收藏名称" required maxlength="48"><button>保存</button><button type="button">取消</button>';
    node.replaceChildren(form);
    const field = form.querySelector('input');
    field.value = row.name;
    field.focus();
    field.select();
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!field.value.trim()) return;
      book.rename(row, field.value);
      render();
      input.focus();
    };
    const cancel = () => {
      render();
      input.focus();
    };
    form.lastElementChild.onclick = cancel;
    form.onkeydown = (e) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        cancel();
      }
    };
  }
  function append() {
    rows.querySelector('.lb-more')?.remove();
    const offset = rows.children.length;
    const chunk = document.createDocumentFragment();
    for (const [n, row] of results.slice(offset, offset + 30).entries()) {
      const node = document.createElement('div');
      node.className = 'lb-row';
      const link = document.createElement('button');
      link.className = 'lb-go';
      link.innerHTML = '<span></span><b></b><small></small>';
      link.children[0].textContent = row.category || modes[row.address.mode];
      link.children[1].textContent = row.name;
      link.children[2].textContent = rowDetail(row);
      link.title = row.name + ' · ' + link.children[2].textContent;
      link.onclick = () => travel(row);
      link.onfocus = () => select(offset + n);
      node.append(link);
      if(page==='favorites'){
        const add=document.createElement('button');
        add.className='add-stop';add.textContent='加入路线';
        add.onclick=()=>profile.add(row);node.append(add);
      }
      if (page === 'favorites')
        node.append(action(Pencil, '重命名 ' + row.name, () => rename(row, node)));
      if (page === 'history') {
        node.append(
          action(Trash2, '删除记录 ' + row.name, () => {
            book.remove('history', row);
            render();
          }),
        );
      }
      const star = action(Star, '', () => {
        const previous = book.find(row);
        if (previous) book.remove('favorites', previous);
        else if (!book.add(row)) return note('最多收藏 200 项，请先移除部分收藏');
        if (page === 'favorites') render();
        else {
          syncStar();
          note();
        }
      });
      function syncStar() {
        const saved = !!book.find(row);
        star.setAttribute('aria-pressed', String(saved));
        star.title = (saved ? '取消收藏 ' : '收藏 ') + row.name;
        star.setAttribute('aria-label', star.title);
      }
      syncStar();
      node.append(star);
      chunk.append(node);
    }
    rows.append(chunk);
    if (rows.children.length < results.length) {
      const more = document.createElement('button');
      more.className = 'lb-more';
      more.textContent = '显示更多';
      more.onclick = () => {
        const start = rows.children.length - 1;
        append();
        rows.children[start]?.querySelector('.lb-go')?.focus();
      };
      rows.append(more);
    }
  }
  function render() {
    unconfirm();
    note();
    const query = normalizeQuery(input.value);
    const exploring = page === 'search';
    if (exploring) {
      search ??= createIndex(catalogs);
      results = search(input.value);
    } else {
      results = book.records[page].filter(
        (row) =>
          !query ||
          normalizeQuery(
            [
              row.name,
              row.address.name,
              row.address.system,
              row.address.focus,
              row.address.id,
              row.address.hip && 'HIP' + row.address.hip,
              row.category,
              row.detail,
            ].join(' '),
          ).includes(query),
      );
    }
    clear.hidden = page !== 'history' || !book.records.history.length;
    let summary = exploring && !query ? '推荐探索' : results.length + ' 项结果';
    if (page === 'history') {
      const { systems, planets, constellations } = visitCounts(results);
      summary =
        results.length +
        ' 条记录　·　' +
        systems +
        ' 个系统　' +
        planets +
        ' 颗行星　' +
        constellations +
        ' 个星座';
    }
    $('logbookSummary').textContent = summary;
    if (exploring && skyFailed) note('恒星目录加载失败，重新打开可重试');
    rows.replaceChildren();
    rows.scrollTop = 0;
    if (results.length) append();
    else {
      const message = document.createElement('p');
      message.textContent = query
        ? '没有匹配项，试试其他名称或编号。'
        : page === 'favorites'
          ? '点击搜索结果旁的星标，或收藏当前视图。'
          : '访问天体后，可从这里返回。';
      rows.append(message);
    }
    select(0);
  }
  function switchPage(next) {
    page = next;
    for (const tab of dialog.querySelectorAll('[data-page]'))
      tab.setAttribute('aria-pressed', String(tab.dataset.page === page));
    input.value = '';
    input.placeholder =
      page === 'search'
        ? '搜索天体、星座、HIP 或 M 编号'
        : page === 'favorites'
          ? '查找收藏'
          : '搜索最近 80 项探索记录';
    render();
    input.focus();
  }
  function show() {
    if (dialog.open) {
      input.focus();
      input.select();
      return;
    }
    if (document.querySelector('dialog[open]')) return;
    view = snapshot();
    $('logbookSave').disabled = !view;
    $('logbookSave').title = view ? view.name : '飞行中或外部模型暂不能保存';
    (document.fullscreenElement || document.body).append(dialog);
    dialog.showModal();
    switchPage('search');
    loadSky();
  }
  function shortcut(event) {
    if (
      (!event.ctrlKey && !event.metaKey) ||
      event.altKey ||
      event.isComposing ||
      event.key.toLowerCase() !== 'k'
    )
      return;
    event.preventDefault();
    show();
  }
  open.onclick = show;
  window.addEventListener('keydown', shortcut, true);
  $('logbookClose').onclick = () => dialog.close();
  for (const tab of dialog.querySelectorAll('[data-page]'))
    tab.onclick = () => switchPage(tab.dataset.page);
  $('logbookSave').onclick = () => {
    if (!view) return;
    const record = book.add({ name: view.name, view: true, address: view });
    if (!record) return note('最多收藏 200 项，请先移除部分收藏');
    switchPage('favorites');
    const index = results.indexOf(record);
    while (rows.children.length <= index + 1 && rows.querySelector('.lb-more')) append();
    select(index, true);
    if (book.persisted) note('视图已收藏，可点击铅笔改名');
  };
  clear.onclick = () => {
    if (!confirmClear) {
      confirmClear = true;
      clear.textContent = '确认清空全部记录';
      return;
    }
    book.clearHistory();
    switchPage('history');
  };
  input.oninput = render;
  input.onkeydown = (e) => {
    if (e.isComposing || e.keyCode === 229 || !results.length) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      travel(results[selected]);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.max(
        0,
        Math.min(results.length - 1, selected + (e.key === 'ArrowDown' ? 1 : -1)),
      );
      if (rows.children[next]?.classList.contains('lb-more')) append();
      select(next, true);
    }
  };
  return {
    dialog,
    setAtlas: (data) => update('atlas', data),
    setDeep: (data) => update('deep', data),
    visit: book.visit,
    dispose() {
      destroyed = true;
      controller.abort();
      window.removeEventListener('keydown', shortcut, true);
      dialog.remove();
      open.remove();
    },
  };
}
