// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Only the compressed core template is used for exports. Browser extensions,
// previous imports and sample buildings must not be copied from the live DOM.
const $ = (id) => document.getElementById(id);
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const levelName = (v) => (v.level == null ? '独立图' : v.level + ' 级');
const delay = () => new Promise((resolve) => setTimeout(resolve, 0));
function el(tag, cls = '', text = '') {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
}
const paths = {
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 2.83q-1 .4-1 2M12 17h.01',
  link: 'M5 19 19 5M7 5h12v12',
  back: 'M21 12H3l7-7M3 12l7 7',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  heart: 'M12 21 3.7 13C-2 6 7 0 12 6.7 17 0 26 6 20.3 13Z',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  layers: 'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  reset: 'M3 10a9 9 0 1 1 1 7M3 4v6h6',
  camera: 'M2 20V7h5l2-3h6l2 3h5v13ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  upload: 'M12 16V3l-6 6M12 3l6 6M3 15v6h18v-6',
  save: 'M12 3v13l-6-6M12 16l6-6M3 16v5h18v-5',
};
function icon(key, i = el('i')) {
  i.dataset.icon = key;
  const makeSvg = (tag) => document.createElementNS('http://www.w3.org/2000/svg', tag);
  const svg = makeSvg('svg'),
    p = makeSvg('path');
  p.setAttribute('d', paths[key]);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(p);
  i.append(svg);
  return i;
}
function download(blob, name) {
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = cleanLabel(name).replace(/[<>:"/\\|?*]/g, '-');
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
let timer;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').hidden = true), 3200);
}
const books = [],
  favorites = new Set(),
  perPage = 12;
let selected,
  results = [],
  page = 0,
  generation = 0,
  scroll = 0,
  busy = false;
try {
  const stored = JSON.parse(localStorage.getItem('yanxia-stars-v1') || '[]');
  for (const id of stored) if (typeof id === 'string') favorites.add(id);
} catch {}
function register(book) {
  for (const s of book.series) {
    s.source = book;
    s.dirs = (s.path || '').split('/').slice(0, -1);
    let a = 0x811c9dc5,
      b = 5381;
    for (const ch of [book.name, s.path || s.title, s.views.map((v) => v.d.join(',')).join('/')].join(
      '|',
    )) {
      a = Math.imul(a ^ ch.codePointAt(0), 16777619);
      b = Math.imul(b, 33) ^ ch.codePointAt(0);
    }
    s.key = (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36);
    s.search = [s.title, s.style, s.path, s.job].join(' ').toLowerCase();
  }
  books.push(book);
}
function pressed(btn, on) {
  btn.setAttribute('aria-pressed', String(on));
}
function star(s, button) {
  if (favorites.has(s.key)) favorites.delete(s.key);
  else favorites.add(s.key);
  pressed(button, favorites.has(s.key));
  try {
    localStorage.setItem('yanxia-stars-v1', JSON.stringify([...favorites]));
  } catch {
    toast('此浏览器仅能在当前页面保留收藏');
  }
  if ($('viewer').hidden) list();
}
function openPicker() {
  if (!$('picker').open) $('picker').showModal();
}
function thumbnail(canvas, s) {
  const v = s.views.at(-1),
    width = canvas.clientWidth;
  if (!width) return;
  const ratio = width / Math.max(1, canvas.clientHeight);
  canvas.width = Math.min(600, Math.ceil(width * 1.65));
  canvas.height = Math.round(canvas.width / ratio);
  const frame = fit(
    v,
    v.groups.flatMap((g) => g[1]),
    v.yaw,
    v.pitch,
    ratio,
    1.2,
  );
  drawLite(canvas, v, recipes, { yaw: v.yaw, pitch: v.pitch, frame });
}
function card(s, i, queue) {
  const card = el('article', 'card'),
    btn = el('button', 'open'),
    picture = el('span', 'picture'),
    canvas = el('canvas');
  const label = el('span', 'cardtext'),
    info = el('span', 'identity'),
    fav = el('button', 'fav');
  picture.style.setProperty('--wash', ['#deeae2', '#dce7ea', '#ede2ca', '#e8e8d6', '#e2e5df'][i % 5]);
  const levels =
    s.views.length > 1 ? s.views.map((v) => v.level).join(' / ') + ' 级' : levelName(s.views[0]);
  info.append(el('strong', '', s.title), el('small', '', s.style));
  label.append(info, el('small', 'grade', levels));
  picture.append(canvas);
  btn.title = [s.style, s.title].join(' · ');
  btn.append(picture, label);
  btn.onclick = () => detail(s);
  fav.append(icon('heart'));
  fav.setAttribute('aria-label', '收藏 ' + s.title);
  pressed(fav, favorites.has(s.key));
  fav.onclick = () => star(s, fav);
  card.append(btn, fav);
  if (s.source.defaultBook && s.views.length > 1) {
    const watch = el('button', 'watch', '▶ 看建造');
    watch.setAttribute('aria-label', '观看' + s.title + '的建造与升级');
    watch.onclick = () => {
      detail(s);
      startSite();
    };
    card.append(watch);
  }
  queue.push(() => thumbnail(canvas, s));
  return card;
}
function folders(series, book) {
  const visible = book && !book.defaultBook;
  $('folders').hidden = !visible;
  if (!visible) return series;
  const paths = series.map((s) => s.dirs);
  let i = 0;
  while (paths.length && paths[0][i] && paths.every((p) => p[i] === paths[0][i])) i++;
  function menu(id, label, items, depth) {
    const node = $(id),
      old = node.value;
    const opts = [...new Set(items.map((s) => s.dirs[depth]).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'zh-CN'),
    );
    node.replaceChildren(new Option(label, ''));
    for (const v of opts) node.add(new Option(v, v));
    node.value = opts.includes(old) ? old : '';
    node.hidden = !opts.length;
    return node.value ? items.filter((s) => s.dirs[depth] === node.value) : items;
  }
  const subset = menu('style', '全部风格 / 目录', series, i);
  const result = menu('category', '全部分类', subset, i + 1);
  $('folders').hidden = $('style').hidden && $('category').hidden && $('parts').hidden;
  return result;
}
function list() {
  const token = ++generation,
    shelves = $('shelves'),
    cards = $('cards');
  shelves.replaceChildren();
  cards.replaceChildren();
  const stars = books.flatMap((b) => b.series.filter((s) => favorites.has(s.key)));
  function tab(title, id, count) {
    const b = el('button', '', title);
    b.title = title;
    b.append(el('small', '', String(count)));
    pressed(b, selected === id);
    b.onclick = () => chooseBook(id);
    shelves.append(b);
  }
  const book = books.find((b) => b.id === selected);
  for (const b of books) tab(b.name, b.id, b.series.length);
  if (books.length) tab('收藏', 'stars', stars.length);
  const series = book?.series || stars;
  const query = $('query').value.toLowerCase().trim().split(/\s+/);
  $('parts').hidden = !book || !series.some((s) => s.hidden);
  $('promote').hidden = !book?.defaultBook;
  $('credit').textContent = book?.defaultBook
    ? '示例建筑 © Veneto_pupil、Maisha022'
    : '檐下 Yanxia · GPL-3.0-only';
  results = folders(series, book).filter(
    (s) => (!book || !s.hidden || $('showParts').checked) && query.every((word) => s.search.includes(word)),
  );
  const by = {
    name: (a, b) => a.title.localeCompare(b.title, 'zh-CN', { numeric: true }),
    size: (a, b) => b.views.at(-1).count - a.views.at(-1).count,
    height: (a, b) => b.views.at(-1).d[1] - a.views.at(-1).d[1],
  }[$('sort').value];
  if (by) results.sort(by);
  const pages = Math.max(1, Math.ceil(results.length / perPage));
  page = clamp(page, 0, pages - 1);
  $('sectionName').textContent = book?.defaultBook
    ? '大概是风格包'
    : book
      ? '我的建筑'
      : books.length
        ? '我的收藏'
        : '本地图鉴';
  $('counts').textContent =
    results.length + ' 组 · ' + results.reduce((n, s) => n + s.views.length, 0) + ' 张蓝图';
  $('pager').hidden = pages <= 1;
  $('pageLabel').textContent = page + 1 + ' / ' + pages;
  $('earlier').disabled = !page;
  $('later').disabled = page === pages - 1;
  const queue = [];
  results.slice(page * perPage, (page + 1) * perPage).forEach((s, i) => cards.append(card(s, i, queue)));
  if (!results.length && books.length)
    cards.append(
      el(
        'p',
        'empty',
        book
          ? '没有匹配的建筑，试试其他关键词或显示附属构件。'
          : '点卡片上的爱心收藏建筑，重新导入同一份图时可以找回收藏。',
      ),
    );
  if (results.length < perPage) {
    const b = el('button', 'add');
    b.append(icon('plus'), el('strong', '', '导入自己的建筑'), el('small', '', '蓝图、风格包或文件夹'));
    b.onclick = openPicker;
    cards.append(b);
  }
  function next() {
    if (token !== generation || !queue.length) return;
    queue.shift()();
    if (queue.length) requestAnimationFrame(next);
  }
  requestAnimationFrame(next);
  $('manage').hidden = !books.some((b) => !b.defaultBook);
}
function toggleDetail(show) {
  for (const id of ['library', 'manage', 'import', 'repo']) $(id).hidden = show;
  for (const id of ['back', 'viewer', 'photo', 'bookmark']) $(id).hidden = !show;
}
function closeView() {
  if ($('viewer').hidden) return;
  if (sitePlayback) stopSite(false);
  family = null;
  models = [];
  grids = [];
  points = [];
  changed = null;
  toggleDetail(false);
  list();
  landscape($('hills'), false, true);
  window.scrollTo(0, scroll);
}
function chooseBook(id) {
  closeView();
  selected = id;
  page = scroll = 0;
  $('query').value = '';
  $('showParts').checked = false;
  $('style').value = $('category').value = '';
  list();
  window.scrollTo(0, 0);
  const active = $('shelves').querySelector('[aria-pressed=true]');
  if (active) $('shelves').scrollLeft = Math.max(0, active.offsetLeft - $('shelves').offsetLeft - 8);
}
function detail(s) {
  if ($('viewer').hidden) scroll = window.scrollY;
  generation++;
  if (sitePlayback) stopSite(false);
  family = s;
  toggleDetail(true);
  $('title').textContent = s.title;
  $('crumb').textContent = s.style;
  $('position').textContent = results.indexOf(s) + 1 + ' / ' + results.length;
  $('next').disabled = $('prev').disabled = results.length === 1;
  pressed($('bookmark'), favorites.has(s.key));
  if (!panes) initViewer();
  showLevel(s.views.length - 1, true);
  landscape($('mountains'), state.sun === 2);
  window.scrollTo(0, 0);
}
function move(delta) {
  if (family) detail(results[(results.indexOf(family) + delta + results.length) % results.length]);
}
function turn(delta) {
  page += delta;
  list();
  $('shelves').scrollIntoView({ block: 'start' });
}
function refresh() {
  page = 0;
  list();
}
function manage() {
  const imported = books.filter((b) => !b.defaultBook);
  $('packs').replaceChildren();
  $('saveRow').hidden = !imported.length;
  for (const b of imported) {
    const row = el('div', 'bar'),
      open = el('button', 'minimal', b.name + ' · ' + b.series.length + ' 组'),
      remove = el('button', '', '移除');
    open.onclick = () => {
      chooseBook(b.id);
      $('picker').close();
    };
    remove.onclick = () => {
      books.splice(books.indexOf(b), 1);
      if (selected === b.id) chooseBook(books.at(-1)?.id);
      else list();
      manage();
      statusText('已从本页移除，原始文件保持不变。');
    };
    row.append(open, remove);
    $('packs').append(row);
  }
}
function statusText(t) {
  $('status').textContent = t;
}
function lock(on) {
  busy = on;
  for (const id of ['choose', 'dir', 'export', 'files', 'folder']) $(id).disabled = on;
  $('packs').inert = on;
}
async function ingest(files) {
  if (!files.length || busy) return;
  $('guide').close();
  closeView();
  openPicker();
  lock(true);
  $('problems').hidden = true;
  try {
    const { entries, errors } = await readAtlasFiles(files, statusText);
    const sets = new Map();
    let count = 0;
    for (const [i, e] of entries.entries()) {
      if (i % 75 === 0) {
        statusText('正在生成模型 ' + (i + 1) + ' / ' + entries.length);
        await delay();
      }
      try {
        e.model = modelFor(e);
        const label = /\.blueprint$/i.test(e.source)
          ? files.length === 1
            ? e.source
            : '本地蓝图'
          : e.source;
        if (!sets.has(label)) sets.set(label, []);
        sets.get(label).push(e);
        count++;
      } catch (err) {
        if (errors.length < 110) errors.push(e.path + ' · ' + err.message);
      } finally {
        delete e.nbt;
      }
    }
    const first = books.length;
    for (const [name, items] of sets) register(assemble(name, items));
    manage();
    if (count) chooseBook(books[first].id);
    const text = count ? '已导入 ' + count + ' 张蓝图' : '未找到可用蓝图';
    statusText(text);
    if (errors.length) {
      $('issues').textContent = errors.join('\n');
      $('problems').hidden = false;
      $('problems').open = !count;
      if (!$('picker').open) openPicker();
    } else if (count) {
      $('picker').close();
      toast(text);
    }
  } catch (err) {
    statusText(err.message);
    openPicker();
  } finally {
    lock(false);
  }
}
// A shared copy contains display data only. Replacing the payload (rather than
// appending) means a subsequently removed book cannot survive the next export.
function encode64(data) {
  let s = '';
  for (let i = 0; i < data.length; i += 24576)
    s += btoa(String.fromCharCode(...data.subarray(i, i + 24576)));
  return s;
}
async function exportPage() {
  if (busy) return;
  lock(true);
  statusText('正在打包本地图鉴…');
  await delay();
  try {
    const data = new Blob([JSON.stringify(books.filter((b) => !b.defaultBook).map(serializeBook))]);
    const zip = data.stream().pipeThrough(new CompressionStream('gzip'));
    const payload = encode64(new Uint8Array(await new Response(zip).arrayBuffer()));
    const template = $('template').textContent.trim();
    const bytes = Uint8Array.from(atob(template), (c) => c.charCodeAt(0));
    const raw = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const cleanPage = (await new Response(raw).text()).replace('<!--' + '@template-->', template);
    const html = cleanPage.replace(
      /(<script id="shared" type="application\/octet-stream">)[^<]*/,
      (_, prefix) => prefix + payload,
    );
    if (html === cleanPage) throw Error('无法保存此页面，请使用原版离线文件');
    download(new Blob([html], { type: 'text/html;charset=utf-8' }), '檐下-本地图鉴.html');
    statusText('已生成离线图鉴。请仅与有权查看这些作品的人分享。');
  } catch (err) {
    statusText('无法另存图鉴 · ' + err.message);
  } finally {
    lock(false);
  }
}
async function start() {
  document.querySelectorAll('i[data-icon]').forEach((i) => icon(i.dataset.icon, i));
  const samples = JSON.parse($('samples').textContent);
  if (samples.length) register(fromSerialized({ name: '精选示例', series: samples }, true));
  else $('sampleNote').remove();
  $('about').onclick = () => {
    if (sitePlayback) setPlaying(false);
    $('guide').showModal();
  };
  $('manage').onclick = $('import').onclick = openPicker;
  $('bookmark').onclick = () => star(family, $('bookmark'));
  for (const b of document.querySelectorAll('[data-dismiss]'))
    b.onclick = () => b.closest('dialog').close();
  for (const [id, button] of [
    ['files', 'choose'],
    ['folder', 'dir'],
  ]) {
    $(button).onclick = () => $(id).click();
    $(id).onchange = () => {
      const files = Array.from($(id).files);
      $(id).value = '';
      ingest(files);
    };
  }
  document.ondragover = (e) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      $('drag').hidden = busy || $('picker').open;
    }
  };
  document.ondragleave = (e) => {
    if (!e.relatedTarget) $('drag').hidden = true;
  };
  document.ondrop = (e) => {
    e.preventDefault();
    $('drag').hidden = true;
    ingest(Array.from(e.dataTransfer.files));
  };
  $('earlier').onclick = () => turn(-1);
  $('later').onclick = () => turn(1);
  $('back').onclick = closeView;
  $('next').onclick = () => move(1);
  $('prev').onclick = () => move(-1);
  $('style').onchange = () => {
    $('category').value = '';
    refresh();
  };
  $('query').oninput = $('category').onchange = $('sort').onchange = $('showParts').onchange = refresh;
  $('export').onclick = exportPage;
  document.onkeydown = (e) => {
    if (
      document.querySelector('dialog[open]') ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.target.matches('input,select,[role=slider]')
    )
      return;
    if (family) {
      if (e.key === 'Escape') {
        if (sitePlayback) stopSite(true);
        else closeView();
      }
      if (e.code === 'Space' && sitePlayback && !e.target.matches('button')) {
        e.preventDefault();
        togglePlay();
      }
      if (e.key === 'ArrowRight') move(1);
      if (e.key === 'ArrowLeft') move(-1);
    } else if (e.key === '/') {
      e.preventDefault();
      $('query').focus();
    }
  };
  new ResizeObserver(() => {
    if (!$('library').hidden) landscape($('hills'), false, true);
  }).observe($('hills'));
  if ($('shared').textContent.trim()) {
    lock(true);
    try {
      const bytes = Uint8Array.from(atob($('shared').textContent.trim()), (c) => c.charCodeAt(0));
      const raw = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      for (const b of await new Response(raw).json()) register(fromSerialized(b));
    } catch {
      toast('内嵌模型读取失败，请重新导入蓝图');
    } finally {
      lock(false);
    }
  }
  manage();
  chooseBook((books.find((b) => !b.defaultBook) || books[0])?.id);
  if (location.hash === '#build') {
    const demo = results.find((s) => s.source.defaultBook && s.views.length > 1);
    if (demo) {
      detail(demo);
      startSite();
    }
  }
}
start();
