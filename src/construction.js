// SPDX-License-Identifier: GPL-3.0-only
// A reversible, visual schedule. Each chapter is a sorted set of removals,
// the untouched core, then additions. The active site is a contiguous slice.
function planConstruction(views) {
  const d = [0, 1, 2].map((axis) => Math.max(...views.map((v) => v.d[axis])));
  const [w, h, depth] = d;
  const area = w * depth;
  // Bound the additional memory used by playback independently from import.
  if (
    w * h * depth > 4200000 ||
    views.reduce((sum, v) => sum + v.groups.reduce((n, g) => n + g[1].length, 0), 0) > 350000
  )
    throw Error('这组建筑太大，请分批导入较少的等级进行施工预览。');
  const mapModel = (v) => {
    const cells = new Map();
    for (const [id, ks] of v.groups)
      for (const k of ks) {
        const [x, y, z] = pointAt(v, k);
        cells.set((y * depth + z) * w + x, id);
      }
    return cells;
  };
  let old = new Map(),
    start = 0;
  const chapters = [];
  const rank = (k) => {
    const y = Math.floor(k / area),
      x = k % w,
      z = Math.floor(k / w) % depth;
    return y * area + (y & 1 ? w - 1 - x : x) * depth + (x & 1 ? depth - 1 - z : z);
  };
  for (const [i, v] of views.entries()) {
    const next = mapModel(v),
      remove = [],
      keep = [],
      place = [];
    for (const [k, id] of old) (next.get(k) === id ? keep : remove).push([k, id]);
    for (const [k, id] of next) if (old.get(k) !== id) place.push([k, id]);
    // Counts include terrain placeholders and reflect cell operations, not items.
    remove.sort((a, b) => rank(b[0]) - rank(a[0]));
    place.sort((a, b) => rank(a[0]) - rank(b[0]));
    const steps = remove.length + place.length;
    const chapter = {
      d,
      index: i,
      start,
      remove: remove.length,
      place: place.length,
      keep: keep.length,
      steps,
      ordered: remove.concat(keep, place),
      target: v,
      work: steps ? Math.min(26, 3 + Math.sqrt(steps) * 0.25) : 0,
      hold: 1.3,
    };
    start += chapter.work + chapter.hold;
    chapter.end = start;
    chapters.push(chapter);
    old = next;
  }
  return { chapters, d, duration: start };
}
function siteFrame(plan, time) {
  const c = plan.chapters.find((c) => time < c.end) || plan.chapters.at(-1);
  const elapsed = Math.max(0, time - c.start);
  const step = time >= c.start + c.work ? c.steps : Math.floor((elapsed * c.steps) / c.work);
  const first = Math.min(step, c.remove),
    last = c.remove + c.keep + (step - first);
  const complete = step === c.steps;
  const removing = step < c.remove;
  const at = removing ? step : last;
  const active = complete ? null : c.ordered[at];

  return { c, step, first, last, active, removing, complete, elapsed };
}
function siteGroups({ c, first, last }) {
  const byId = new Map();
  for (let i = first; i < last; i++) {
    const [k, r] = c.ordered[i];
    if (!byId.has(r)) byId.set(r, []);
    byId.get(r).push(k);
  }
  return Array.from(byId);
}

// The scene props are transient geometry in the same world coordinates as the
// building. They share depth and shadow tests but are never stored as cells.
function siteProps(frame, time) {
  const { c, active, removing, complete, elapsed } = frame;
  const [w, , d] = c.d,
    colors = [],
    quads = [];
  const props = ['yanxia:crew', {}, {}, [[-1, colors]]];
  props.quads = quads;
  const unit = [
    [0, 0, 0, 0, 0, 1, 1, 0, 0],
    [0, 1, 0, 1, 1, 0, 0, 1, 1],
    [0, 0, 0, 1, 0, 0, 0, 1, 0],
    [0, 0, 1, 0, 1, 1, 1, 0, 1],
    [0, 0, 0, 0, 1, 0, 0, 0, 1],
    [1, 0, 0, 1, 0, 1, 1, 1, 0],
  ];
  // The WebGL mesh uses outward normals. Use the same winding as packFaces.
  function block(color, x, y, z, a, b, e, transform = null) {
    const slot = colors.push(color) - 1;
    for (const face of unit) {
      const q = [slot];
      for (const j of [0, 6, 3]) {
        const X = x + a * face[j],
          Y = y + b * face[j + 1],
          Z = z + e * face[j + 2];
        if (transform) q.push(...transform(X, Y, Z));
        else q.push(X, Y, Z);
      }
      quads.push(q);
    }
  }
  // Timber-edged earth platform, distinct from the foundation of the blueprint.
  const left = Math.min(-1, w / 2 - 5),
    right = w - left;
  block('775335', left, -0.72, -1, right - left, 0.49, d + 6.3);
  block('b9af8d', left, -0.23, -1, right - left, 0.23, d + 6.3);
  block('cdbb92', left, 0.002, d + 2.45, right - left, 0.024, 2.35);
  for (const x of [left + 0.22, right - 0.48])
    for (const z of [-0.72, d + 4.75]) {
      block('66442d', x, 0, z, 0.24, 0.68, 0.24);
      block('ffd373', x - 0.04, 0.68, z - 0.04, 0.32, 0.3, 0.32);
    }
  if (complete) return props;
  const [tx, ty, tz] = pointAt(c, active[0]);
  const accent = removing ? 'ff743d' : '32e6bc';
  // Outline the precise cell being worked, including blocks hidden under eaves.
  for (const i of [-0.035, 0.99])
    for (const j of [-0.035, 0.99]) {
      block(accent, tx + i, ty + j, tz - 0.035, 0.045, 0.045, 1.07);
      block(accent, tx + i, ty - 0.035, tz + j, 0.045, 1.07, 0.045);
      block(accent, tx - 0.035, ty + i, tz + j, 1.07, 0.045, 0.045);
    }
  const wood = '875634',
    rail = 'cb9052',
    metal = '4c5552',
    skin = 'edb17e',
    boots = '452f28';
  // Interpolate the position of the work platform between nearby tasks.
  let fx = 0,
    fy = 0;
  const continuous = (elapsed * c.steps) / c.work;
  for (let j = -12; j <= 12; j++) {
    const t = Math.max(0, Math.min(c.steps - 1, continuous + ((j * c.steps) / c.work) * 0.05));
    const read = (n) => pointAt(c, c.ordered[n < c.remove ? n : n + c.keep][0]);
    const a = read(Math.floor(t)),
      b = read(Math.min(Math.floor(t) + 1, c.steps - 1));
    const mix = (i) => (a[i] + (b[i] - a[i]) * (t % 1)) / 25;
    fx += mix(0);
    fy += mix(1);
  }
  fx += 0.5;
  fy = Math.max(0, fy - 0.9);
  const z = d + 1.2;
  props.focus = [fx, fy + 1.45, z - 0.3];
  for (let x of [fx - 1.02, fx + 0.9]) {
    for (let Z of [z - 0.62, z + 0.48]) block(wood, x, 0, Z, 0.13, fy + 0.22, 0.13);
    for (let y = 0.38; y < fy; y += 0.84) block(rail, x, y, z - 0.5, 0.12, 0.12, 1.06);
  }
  block(wood, fx - 1.23, fy, z - 0.78, 2.46, 0.2, 1.56);
  block(rail, fx - 1.23, fy + 0.13, z + 0.7, 2.46, 0.09, 0.11);
  // Material stacks at the unloading bay.
  const bay = left + 1.35;
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 2; i++)
      block(j % 2 ? wood : rail, bay - 1, 0.25 * j, d + 0.4 + 0.33 * i, 1.9, 0.24, 0.3);
  function crate(X, Y, Z, turn) {
    block('ad6935', X - 0.43, Y, Z - 0.34, 0.86, 0.65, 0.68, turn);
    for (const i of [-0.35, 0.25]) block('62412d', X + i, Y - 0.01, Z - 0.36, 0.1, 0.68, 0.72, turn);
    block('ffe1a8', X - 0.12, Y + 0.25, Z + 0.34, 0.24, 0.2, 0.02, turn);
  }
  function worker(x, y, z, angle, carry, walk, shirt, hat) {
    const sin = Math.sin(angle),
      cos = Math.cos(angle),
      stride = 0.58 * Math.sin(time * 10) * walk;
    const world = (u, v, t) => [x + u * cos + t * sin, y + v, z + t * cos - u * sin];
    const pivot = (height, a) => (u, v, t) =>
      world(
        u,
        height + (v - height) * Math.cos(a) + t * Math.sin(a),
        t * Math.cos(a) - (v - height) * Math.sin(a),
      );
    const part = (color, X, Y, Z, A, B, E) => block(color, X, Y, Z, A, B, E, world);
    for (let s of [-1, 1]) {
      const leg = pivot(0.67, s * stride),
        u = s * 0.17 - 0.135;
      block('334855', u, 0.16, -0.14, 0.27, 0.54, 0.29, leg);
      block(boots, u - 0.01, 0.01, -0.16, 0.29, 0.22, 0.39, leg);
    }
    part(shirt, -0.35, 0.65, -0.205, 0.7, 0.83, 0.41);
    part(boots, -0.362, 0.76, -0.215, 0.724, 0.13, 0.43);
    part('e5b555', -0.09, 0.76, 0.22, 0.18, 0.13, 0.025);
    part('eed9aa', -0.32, 1.35, -0.235, 0.64, 0.12, 0.47);
    part(skin, -0.325, 1.47, -0.315, 0.65, 0.6, 0.63);
    part('3e3028', -0.35, 1.56, -0.34, 0.7, 0.5, 0.28);
    for (const side of [-1, 1]) part('382f2c', side * 0.16 - 0.04, 1.68, 0.316, 0.08, 0.115, 0.024);
    part(hat, -0.45, 1.96, -0.45, 0.9, 0.095, 0.9);
    part(hat, -0.335, 2.05, -0.32, 0.67, 0.16, 0.64);
    part(shirt, -0.36, 2.05, -0.345, 0.72, 0.065, 0.69);
    for (const s of [-1, 1]) {
      const arm = pivot(
        1.35,
        carry ? 1.23 : walk ? -s * stride : s === 1 ? 1.47 + 0.88 * Math.sin(time * 11) : 0.33,
      );
      const X = s * 0.46 - 0.109;
      block(shirt, X, 0.95, -0.125, 0.218, 0.5, 0.25, arm);
      block(skin, X, 0.71, -0.12, 0.218, 0.27, 0.24, arm);
      if (!walk && s === 1) {
        block(wood, X + 0.065, 0.77, -0.15, 0.08, 0.09, 0.76, arm);
        block(metal, X - 0.047, 0.54, 0.44, 0.32, 0.52, 0.23, arm);
      }
    }
    if (carry) crate(0, 0.79, 0.63, world);
  }
  worker(
    fx,
    fy + 0.2,
    z,
    Math.PI + (tx < fx ? 0.48 : -0.48),
    false,
    0,
    removing ? 'b8462c' : '1b8078',
    'ebb147',
  );
  const leg = (time % 7) / 7,
    loaded = leg < 0.5;
  const run = (1 + Math.cos(Math.PI * 2 * leg)) * 0.5;
  worker(
    bay + 0.65 + (right - bay - 2) * run,
    0.03,
    d + 3.68,
    loaded ? -Math.PI / 2 : Math.PI / 2,
    loaded,
    1,
    'ab4433',
    'e3bb70',
  );
  crate(bay, 0.03, d + 2.12);
  return props;
}
let sitePlayback = null;
function startSite() {
  let plan;
  try {
    plan = planConstruction(family.views);
  } catch (e) {
    toast(e.message);
    return;
  }
  const [w, h, d] = plan.d;
  const saved = {
    camera: { yaw: state.yaw, pitch: state.pitch, zoom: state.zoom, dx: state.dx, dy: state.dy },
    against: $('against').value,
    mark: state.mark,
    sun: state.sun,
    cut: +$('cut').value,
  };
  $('against').value = '';
  bindModels();
  sitePlayback = { plan, saved, time: 0, playing: true, tick: null, raf: 0, model: null };
  $('viewer').classList.add('playing');
  $('simulate').textContent = '退出施工';
  $('follow').hidden = $('workCard').hidden = $('timeline').hidden = false;
  pressed($('follow'), false);
  $('seek').max = Math.ceil(plan.duration * 1000);
  $('chapters').replaceChildren();
  for (const c of plan.chapters) {
    const b = el(
      'button',
      '',
      c.index
        ? levelName(family.views[c.index - 1]) + ' → ' + levelName(c.target)
        : '新建 · ' + levelName(c.target),
    );
    b.onclick = () => {
      seekSite(c.start);
      setPlaying(true);
    };
    $('chapters').append(b);
  }
  // Frame the entire site, not just the blocks already in place.
  const dims = [Math.max(w + 2, 10), h + 3, d + 7],
    indices = [];
  const xMargin = (dims[0] - w) / 2;
  for (const x of [0, dims[0] - 1]) for (const z of [0, dims[2] - 1]) indices.push(z * dims[0] + x);
  // Keep the common origin fixed when successive levels differ in size.
  for (const v of family.views)
    for (const [, ks] of v.groups)
      for (const k of ks) {
        const [x, y, z] = pointAt(v, k);
        indices.push(((y + 1) * dims[2] + z + 1) * dims[0] + x + Math.floor(xMargin));
      }
  points = { d: dims, indices, shift: [xMargin, 1, 1] };
  reset();
  $('tip').textContent = '工序与人员为示意 · 按蓝图原点对齐，不模拟游戏寻路与耗时';
  $('diff').textContent = '';
  $('cut').max = h;
  $('cut').value = h;
  state.sun = 0;
  landscape($('mountains'));
  seekSite(0);
  setPlaying(true);
}
function seekSite(t) {
  const p = sitePlayback;
  if (!p) return;
  p.time = clamp(t, 0, p.plan.duration);
  const frame = siteFrame(p.plan, p.time),
    { c, first, last, complete, active, removing } = frame;
  if (!p.model || p.model.site.c !== c) {
    const groups = [];
    for (const [k, id] of c.ordered) {
      if (groups.at(-1)?.[0] !== id) groups.push([id, []]);
      groups.at(-1)[1].push(k);
    }
    p.model = { d: c.d, yaw: family.views[idx].yaw, groups, site: frame };
    models = [null, p.model];
    panes[1].load(p.model, null);
    Array.from($('chapters').children).forEach((n, i) => pressed(n, i === c.index));
    $('after').querySelector('.tag').textContent = levelName(c.target);
  }
  p.model.site = frame;
  p.model.props = siteProps(frame, p.time);
  $('seek').value = p.time === p.plan.duration ? $('seek').max : Math.round(p.time * 1000);
  $('percent').textContent =
    (p.time === p.plan.duration ? 100 : Math.floor((100 * p.time) / p.plan.duration)) + '%';
  const y = active ? pointAt(c, active[0])[1] + 1 : null;
  const title = complete
    ? c.index === p.plan.chapters.length - 1
      ? '全部完工'
      : '本级竣工'
    : removing
      ? '拆除旧构件'
      : active[1] < 0
        ? '整理地形'
        : /roof|shingle|tile/.test(recipes[active[1]][0])
          ? '铺瓦收檐'
          : y <= 2
            ? '铺设基础'
            : '砌筑安装';
  $('workTitle').textContent = title + (y ? ' · 第 ' + y + ' 层' : '');
  $('workStats').textContent =
    '保留 ' +
    c.keep +
    '　拆除 ' +
    first +
    '/' +
    c.remove +
    '　放置 ' +
    (last - c.keep - c.remove) +
    '/' +
    c.place;
  $('metrics').textContent =
    (c.index ? '升级至 ' : '从空地建造 · ') + levelName(c.target) + '　·　施工模拟';
  if (p.time >= p.plan.duration) setPlaying(false);
  schedule();
}
function siteTick(now) {
  const p = sitePlayback;
  if (!p || !p.playing) return;
  if (p.tick === null) p.tick = now;
  const elapsed = now - p.tick;
  const fps = panes[1].software() ? 9 : 26;
  if (elapsed >= 1000 / fps) {
    p.tick = now;
    seekSite(p.time + (Math.min(elapsed, 500) / 1000) * Number($('speed').value));
  }
  if (p.playing) p.raf = requestAnimationFrame(siteTick);
}
function setPlaying(play) {
  const p = sitePlayback;
  if (!p) return;
  cancelAnimationFrame(p.raf);
  p.playing = play;
  p.tick = null;
  $('play').textContent = play ? '暂停' : p.time >= p.plan.duration ? '重播' : '继续';
  if (play) p.raf = requestAnimationFrame(siteTick);
}
function togglePlay() {
  if (!sitePlayback) return;
  if (sitePlayback.time >= sitePlayback.plan.duration) seekSite(0);
  setPlaying(!sitePlayback.playing);
}
function stopSite(restore) {
  const p = sitePlayback;
  if (!p) return;
  setPlaying(false);
  sitePlayback = null;
  $('viewer').classList.remove('playing');
  $('follow').hidden = $('workCard').hidden = $('timeline').hidden = true;
  Object.assign(state, p.saved.camera);
  $('chapters').replaceChildren();
  $('simulate').textContent = '▶ 模拟施工';
  state.sun = p.saved.sun;
  state.mark = p.saved.mark;
  $('against').value = p.saved.against;
  landscape($('mountains'), state.sun === 2);
  if (restore) {
    showLevel(idx);
    setCut(p.saved.cut);
  }
}
function initConstruction() {
  $('simulate').onclick = () => (sitePlayback ? stopSite(true) : startSite());
  $('play').onclick = togglePlay;
  $('follow').onclick = () => {
    const p = sitePlayback;
    p.follow = !p.follow;
    pressed($('follow'), p.follow);
    reset();
    if (p.follow) {
      state.pitch = 0.22;
      state.yaw = family.views[idx].yaw < 0 ? -0.72 : 0.72;
    }
  };
  $('rewind').onclick = () => {
    seekSite(0);
    setPlaying(true);
  };
  $('seek').oninput = () => {
    setPlaying(false);
    seekSite(+$('seek').value / 1000);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPlaying(false);
  });
}
