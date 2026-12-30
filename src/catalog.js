// SPDX-License-Identifier: GPL-3.0-only
// Parsers return compact block indices. Keep only the material slots needed for rendering.
const SKIP = -3;
const cleanLabel = (s) =>
  String(s || '')
    .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
const uid = () =>
  crypto.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const jobs = new Map(
  Object.entries({
    residence: '住宅',
    citizen: '住宅',
    builder: '建筑工',
    townhall: '市政厅',
    warehouse: '仓库',
    hospital: '医院',
    tavern: '酒馆',
    miner: '矿井',
    farmer: '农场',
    bakery: '面包房',
    guardtower: '卫兵塔',
    barracks: '兵营',
    barrackstower: '兵营塔',
    deliveryman: '快递员',
    gatehouse: '门楼',
    school: '学校',
    sawmill: '锯木厂',
    university: '大学',
    cook: '餐厅',
    kitchen: '厨房',
    fisherman: '渔夫',
    blacksmith: '铁匠铺',
  }),
);
function modelFor({ nbt: t }) {
  const w = t.size_x,
    h = t.size_y,
    d = t.size_z,
    volume = w * h * d;
  function pos(o) {
    return o && o.x >= 0 && o.x < w && o.y >= 0 && o.y < h && o.z >= 0 && o.z < d
      ? (o.y * d + o.z) * w + o.x
      : -1;
  }
  const anchor = pos(t.optional_data?.structurize?.primary_offset);
  const groups = new Map(),
    slots = new Map();
  let kind = '',
    hidden = false;
  for (const te of t.tile_entities || []) {
    const k = pos(te);
    if (k < 0) continue;
    if (te.textureData) slots.set(k, te.textureData);
    if (k === anchor) {
      kind = shortId(te.type);
      hidden = !!te.blueprintDataProvider?.posTagMap?.some(
        (v) =>
          v.tagPos?.x === 0 &&
          v.tagPos?.y === 0 &&
          v.tagPos?.z === 0 &&
          v.tagNameList?.some((t) => t.tagName === 'invisible'),
      );
    }
  }
  const lookup = [];
  for (let i = 0; i < volume; i++) {
    const p = (t.blocks[i >> 1] >>> (i & 1 ? 0 : 16)) & 65535;
    const id = slots.has(i)
      ? recipeFor(t.palette[p], slots.get(i))
      : (lookup[p] ??= recipeFor(t.palette[p], {}));
    if (id === SKIP) continue;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(i);
  }
  if (!groups.size) throw Error('没有可显示的方块');
  return { d: [w, h, d], groups: [...groups], kind, hidden, job: jobs.get(kind) || kind };
}
function makeBook(name, defaultBook = false) {
  return {
    id: defaultBook ? 'samples' : uid(),
    name: cleanLabel(name).slice(0, 125) || '本地导入',
    defaultBook,
    series: [],
  };
}
function finishModel(v, angle) {
  v.count = 0;
  v.proxy = 0;
  for (const [id, indices] of v.groups)
    if (id >= 0) {
      v.count += indices.length;
      if (recipes[id][4] === 'proxy') v.proxy += indices.length;
    }
  [v.yaw, v.pitch] = angle || [0.56, 0.43];
  return v;
}
function assemble(name, entries) {
  const src = makeBook(name),
    used = new Set(),
    families = new Map();
  // Only remove the pack prefix when every item shares it. Two mods may
  // provide different levels for similarly named buildings.
  const prefix = entries[0]?.path.match(/^(?:.*?\/)?blueprints\/[^/]+\//i)?.[0];
  const start = prefix && entries.every((e) => e.path.startsWith(prefix)) ? prefix.length : 0;
  for (const e of entries) {
    let path = cleanLabel(e.path.slice(start).replace(/\.blueprint$/i, ''));
    let idx = 2;
    const base = path;
    while (used.has(path)) path = '同名 ' + idx++ + '/' + base;
    used.add(path);
    // Infer a series only when a level suffix is justified by siblings.
    const parts = path.match(/^(.*\D)([0-5])$/u);
    const stem = parts?.[1] || path;
    if (!families.has(stem)) families.set(stem, []);
    families.get(stem).push({ ...e.model, path, suffix: parts?.[2] });
  }
  for (const [stem, list] of families) {
    const levels = list.filter((x) => x.suffix !== undefined),
      single = list.filter((x) => x.suffix === undefined);
    const add = (path, models, asSeries) => {
      const title = path.split('/').at(-1) || '未命名建筑';
      const latest = models.at(-1);
      const fullTitle =
        /^[a-z_]+$/i.test(title) && latest.job && jobs.has(latest.kind) ? latest.job : title;
      const sub = path.split('/').slice(0, -1).join(' / ');
      const views = models.map((m) =>
        finishModel({ d: m.d, groups: m.groups, level: asSeries ? Number(m.suffix) : null }),
      );
      src.series.push({
        title: fullTitle,
        style: sub || latest.job || '独立图',
        path,
        hidden: !!latest.hidden || /(^|\/)mineshafts\//.test(path),
        views,
        job: latest.job || '',
      });
    };
    if (levels.length > 1)
      add(
        stem,
        levels.sort((a, b) => a.suffix - b.suffix),
        true,
      );
    else single.push(...levels);
    for (const m of single) add(m.path, [m], false);
  }
  if (src.series.every((s) => s.hidden)) for (const s of src.series) s.hidden = false;
  return src;
}
function modelFromCells(v, angle) {
  const groups = [];
  for (const [name, props, mats, ps] of v.cells) {
    const id = typeof name === 'number' ? name : recipeFor({ Name: name, Properties: props }, mats);
    if (id !== SKIP) groups.push([id, ps]);
  }
  return finishModel({ level: v.level, d: v.d, groups }, angle);
}
function fromSerialized(book, defaultBook = false) {
  const source = makeBook(book.name, defaultBook);
  source.series = book.series.map(({ views, angle, ...fields }) => ({
    ...fields,
    views: views.map((v) => modelFromCells(v, angle)),
  }));
  return source;
}
function serializeBook(book) {
  return {
    name: book.name,
    series: book.series.map(({ title, style, path, job, hidden, views }) => ({
      title,
      style,
      path,
      job,
      hidden,
      views: views.map(({ d, level, groups }) => ({
        d,
        level,
        cells: groups.map(([r, ps]) => [...(r < 0 ? [r, {}, {}] : recipes[r].slice(0, 3)), ps]),
      })),
    })),
  };
}
function pointAt(v, id) {
  const [w, , d] = v.d;
  return [id % w, Math.floor(id / (w * d)), Math.floor(id / w) % d];
}
function keyAt(v, [x, y, z]) {
  const [w, h, d] = v.d;
  return x >= 0 && y >= 0 && z >= 0 && x < w && y < h && z < d ? (y * d + z) * w + x : -1;
}
function gridFor(v) {
  const cells = new Int32Array(v.d.reduce((a, b) => a * b, 1)).fill(SKIP);
  for (const [id, points] of v.groups) for (const p of points) cells[p] = id;
  return cells;
}
// Compare on a common origin, without assuming equal volume or equal layer strides.
function compareModels(a, b, ia, ib) {
  let count = 0;
  const ma = new Uint8Array(ia.length),
    mb = new Uint8Array(ib.length);
  for (let p = 0; p < ia.length; p++)
    if (ia[p] !== SKIP) {
      let q = keyAt(b, pointAt(a, p));
      if (q < 0 || ia[p] !== ib[q]) {
        ma[p] = 1;
        count++;
        if (q >= 0) mb[q] = 1;
      }
    }
  for (let q = 0; q < ib.length; q++)
    if (ib[q] !== SKIP) {
      const p = keyAt(a, pointAt(b, q));
      if (p < 0 || ia[p] === SKIP) {
        mb[q] = 1;
        count++;
      }
    }
  return { count, ma, mb };
}
