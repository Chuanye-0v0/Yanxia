// SPDX-License-Identifier: GPL-3.0-only
const $ = (id) => document.getElementById(id),
  stage = $('stage'),
  tray = $('tray');
const family = {},
  state = {
    sun: 1,
    mark: false,
    yaw: 0,
    pitch: 0.6,
    dx: 0,
    dy: 0,
    cut: 120,
    busy: true,
    t: 0,
    night: 0,
    step: 0,
  };
const settings = {
  quality: 1920,
  fps: 12,
  zoom: 1,
  minutes: 1440,
  exhibit: true,
  camera: 'wide',
  light: 'day',
  label: true,
  town: 'tour',
};
const poems = [
  '沱江穿城，灯火照两岸',
  '桃花开处有人家',
  '山随水转，灯临长街',
  '黄土层台，炊烟入暮',
  '长风过野，落日归鞍',
  '牧马长坡，星河入帐',
];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  ease = (t) => {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
const embedded = false;
const clockKey = 'yanxia-grow-feng-1';
let geo,
  recipes,
  towns,
  viewer,
  current = 0,
  bb,
  paused = false,
  progress = 0.946,
  demo = null,
  ready = false,
  systemPause = false;
let panX = 0,
  panY = 0,
  manualYaw = 0,
  manualPitch = 0,
  manualZoom = 1,
  drag = null,
  loadedAt = 0,
  dirty = true,
  field = 0,
  lastNow = 0,
  lastSave = 0,
  locked = false;
const town = () => towns[current];
window.art = { arc: 0.85, light: 0.92 };
try {
  const prev = JSON.parse(localStorage.getItem(clockKey));
  if (prev && Number.isFinite(prev.progress)) {
    progress = clamp(prev.progress, 0, 0.9999999);
    current = prev.current || 0;
    Object.assign(settings, prev.settings);
    state.t = prev.t || 0;
    paused = !!prev.paused;
  }
} catch {}
const validMinutes = (m) => (Number.isFinite(m) ? clamp(m, 1, 43200) : 1440);
settings.minutes = validMinutes(settings.minutes);
function save() {
  if (!ready || demo) return;
  try {
    localStorage.setItem(
      clockKey,
      JSON.stringify({ progress, current, settings, t: state.t, paused }),
    );
  } catch {}
}
function updateControls() {
  syncZoom();
  const n = settings.minutes,
    u = n % 1440 === 0 ? 1440 : n % 60 === 0 ? 60 : 1;
  $('period').value = +(n / u).toFixed(5);
  $('unit').value = u;
  $('camera').value = settings.camera;
  $('light').value = settings.light;
  $('choose').value = settings.town;
  $('pause').textContent = paused ? '继续' : '暂停';
  $('clean').textContent = settings.label ? '藏题字' : '显题字';
  $('signature').hidden = !settings.label;
  $('reel').textContent = demo && !demo.focus ? '退出试映' : '全镇试映';
  $('pioneer').textContent = demo?.focus ? '返回原进度' : '看开荒';
  $('pioneer').disabled = !!demo && !demo.focus;
  $('tour').textContent = demo ? '退出试映' : '全镇试映';
  $('reel').disabled = !!demo?.focus;
  $('orders').disabled = $('bar').disabled = !!demo?.focus;
  $('camera').disabled = $('light').disabled = !!demo?.focus;
  for (const b of $('eras').querySelectorAll('button')) b.disabled = !!demo?.focus;
  for (const k of ['period', 'unit', 'choose', 'zero', 'vista']) $(k).disabled = !!demo;
  dirty = true;
}

// Subphases share the same reversible cell clock as upgrades. Surface replacements
// are atomic so a scrubbed frame cannot expose a hole between two pavements.
function roadNames(m) {
  const high = m.id === 'feng',
    dry = m.id === 'yao',
    plain = ['meng', 'pasture'].includes(m.id);
  return [
    '踩出土径',
    '拓宽夯道',
    high ? '修木栈道' : plain ? '压实车辙' : dry ? '铺砾石坡道' : '铺碎石路',
    high ? '补栏架棚' : plain ? '整修驿道' : dry ? '砌石铺阶' : '青石铺街',
    '补路点灯',
  ];
}
function planPhases(m, j) {
  const phases = [];
  function add(kind, title, first, last, weight) {
    if (last > first) phases.push({ kind, title, first, last, weight });
  }
  if (j.road) add('road', j.name, j.first, j.last, 1);
  else if (j.level === 1) {
    const trees = j.forest || [],
      end = trees.length ? trees.at(-1)[2] + trees.at(-1)[3] : j.first;
    add('fell', '伐木', j.first, end, 0.19);
    add('clear', '清灌', end, j.dig, 0.028);
    add('cut', '挖高', j.dig, j.first + j.remove, 0.135);
    add('fill', '填低', j.first + j.remove, j.build, 0.077);
    add('build', j.wet ? '架桩' : '初建', j.build, j.last, 0.57);
  } else {
    const rel = j.remove / Math.max(j.last - j.first, 1);
    add('remove', '拆旧', j.first, j.first + j.remove, rel);
    add('build', '升级', j.first + j.remove, j.last, 1 - rel);
  }
  let start = j.from;
  const sum = phases.reduce((a, b) => a + b.weight, 0);
  for (const ph of phases) {
    ph.from = start;
    start += ((j.to - j.from) * ph.weight) / sum;
    ph.to = start;
  }
  if (phases.length) phases.at(-1).to = j.to;
  j.phases = phases;
}
function activeWork(m, job, p) {
  if (!job) {
    m.phase = null;
    return m.sequence.length;
  }
  const ph = job.phases.find((f) => p < f.to) || job.phases.at(-1);
  if (!ph) {
    m.phase = null;
    return job.last;
  }
  const duration =
    (demo?.focus ? demo.secs / (demo.end - demo.start) : demo ? 60 : settings.minutes * 60) *
    (ph.to - ph.from);
  const u = clamp((p - ph.from) / (ph.to - ph.from), 0, 0.999999999);
  const act = (m.phase = { ...ph, u, duration });
  if (ph.kind === 'road') {
    const n = Math.floor(job.edges.length * u);
    act.key = m.sequence[job.edges[n] - 1];
    return n === 0 ? ph.first : job.edges[n - 1];
  }
  if (ph.kind === 'fell') {
    const n = job.forest.length,
      part = n * u,
      i = Math.floor(part),
      tree = job.forest[i];
    act.tree = tree;
    act.index = i;
    act.key = tree[0];
    act.previous = i ? job.forest[i - 1] : null;
    const secs = demo?.focus && i === 0 ? demo.opening : duration / n;
    // A long build still has a short actual fall and a walk between trunks.
    const walking = i
      ? Math.min(
          secs * 0.25,
          Math.max(
            1.4,
            Math.hypot(
              (tree[1] % m.d[0]) - (act.previous[1] % m.d[0]),
              (Math.floor(tree[1] / m.d[0]) % m.d[2]) -
                (Math.floor(act.previous[1] / m.d[0]) % m.d[2]),
            ) / 2.5,
          ),
        )
      : 0;
    const fallLength = Math.min(1.32, secs * 0.36);
    act.walk = walking ? ease(((part - i) * secs) / walking) : 1;
    act.fall = clamp(1 - ((1 - part + i) * secs) / fallLength, 0, 1);
    return tree[2] + (act.fall > 0 ? tree[3] : 0);
  }
  const step = ph.first + Math.floor(u * (ph.last - ph.first));
  act.key = m.sequence[step];
  return step;
}
function setupWorks(m) {
  const [w, h, d] = m.d,
    A = w * d;
  const colors = (m.treeColors = new Map()),
    terrain = (m.altitude = new Int16Array(A));
  const dynamic = (m.columns = new Map());
  for (const [id, ks, birth, death] of m.groups) {
    const rec = recipes[id],
      role = rec[7];
    for (let j = 0; j < ks.length; j++) {
      const k = ks[j],
        c = k % A,
        y = Math.floor(k / A) + 1;
      if (!birth) {
        terrain[c] = Math.max(terrain[c], y);
        continue;
      }
      if (role === 'woodlot') colors.set(k, rec[3][0][1][0]);
      if (!dynamic.has(c)) dynamic.set(c, []);
      dynamic.get(c).push([y, birth[j], death[j], role === 'woodlot']);
    }
  }
  m.heightAt = (c, step, walking = false) => {
    let y = terrain[c] || 0;
    for (const [v, from, to, tree] of dynamic.get(c) || [])
      if (from <= step && step < to && v > y && (!tree || !walking)) y = v;
    return y;
  };
  m.treeViews = new Map();
  m.xyz = (k) => [(k % w) + 0.5, Math.floor(k / A), (Math.floor(k / w) % d) + 0.5];
  for (const j of m.jobs) planPhases(m, j);
}
function labor(m, time, block, worker) {
  const a = m.phase,
    [w, h, d] = m.d,
    A = w * d;
  const [X, Y, Z] = m.xyz(a.key);
  const theta = time * 6,
    hit = Math.max(0, -Math.sin(theta));
  let x, y, z, angle;
  if (a.kind === 'fell') {
    const [root, foot, start, count] = a.tree;
    [x, y, z] = m.xyz(foot);
    angle = Math.atan2(X - x, Z - z);
    if (a.walk < 1) {
      const [sx, , sz] = m.xyz(a.previous[1]);
      x = sx + (x - sx) * a.walk;
      z = sz + (z - sz) * a.walk;
      const c = Math.floor(x) + Math.floor(z) * w;
      y = m.heightAt(c, state.step, true);
      angle = Math.atan2(x - sx, z - sz);
      worker(x, y, z, angle, false, 1, '356d56', 'f5b950');
      return;
    }
    worker(x, y, z, angle, false, 0, '356d56', 'f5b950', 'axe');
    if (a.fall > 0) {
      const u = a.fall,
        turn = Math.min(1, u * 1.23) ** 2 * Math.PI * 0.49,
        co = Math.cos(turn),
        si = Math.sin(turn);
      const dirX = Math.sin(angle),
        dirZ = Math.cos(angle);
      const rotate = (b, v, e) => {
        const dx = b - X,
          dz = e - Z,
          dy = v - Y,
          r = dx * dirX + dz * dirZ;
        const s = dy * si + r * (co - 1);
        return [b + s * dirX, Y + dy * co - r * si, e + s * dirZ];
      };
      for (let n = 0; n < count; n++) {
        const k = m.sequence[start + n],
          [bx, by, bz] = m.xyz(k);
        const fade = ease((u - 0.67 - 0.12 * Math.sin(k)) / 0.21);
        if (fade >= 1) continue;
        block(
          m.treeColors.get(k),
          bx - 0.5 + fade * 0.5,
          by + fade * 0.5,
          bz - 0.5 + fade * 0.5,
          1 - fade,
          1 - fade,
          1 - fade,
          rotate,
        );
      }
    }
    if (a.fall > 0.05 || hit < 0.25) return;
    for (let i = 0; i < 7; i++) {
      const s = (time * 1.1 + i * 0.124) % 1;
      block(
        i % 2 ? 'dfb365' : 'b58247',
        X + (x - X) * (0.47 + s * 0.51) + Math.cos(i) * s,
        Y + 0.64 + 1.4 * s - 2 * s * s,
        Z + (z - Z) * (0.47 + s * 0.51) + Math.sin(i) * s,
        0.095,
        0.09,
        0.1,
      );
    }
    return;
  }
  const col = a.key % A;
  let best = -Infinity;
  for (const [dx, dz] of [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1],
  ]) {
    const i = col + dx + dz * w;
    if (X + dx < 0 || X + dx > w || Z + dz < 0 || Z + dz > d) continue;
    const surface = m.heightAt(i, state.step);
    if (!surface) continue;
    const score = -Math.abs(surface - Y) + 0.2 * dz;
    if (score > best) {
      best = score;
      x = X + dx;
      y = surface;
      z = Z + dz;
      angle = Math.atan2(-dx, -dz);
    }
  }
  if (best === -Infinity) return;
  worker(
    x,
    y,
    z,
    angle,
    false,
    0,
    a.kind === 'road' ? 'ac583b' : '277c73',
    'fcce66',
    a.kind === 'cut' || a.kind === 'clear' ? 'spade' : 'maul',
  );
  for (let i = 0; i < 4; i++) {
    const s = (time * 1.28 + i * 0.25) % 1;
    block(
      i % 2 ? 'b27f4c' : 'eed29b',
      X + Math.cos(i * 4) * s * 0.72,
      Y + 0.64 + 1.8 * s - 1.65 * s * s,
      Z + Math.sin(i * 4) * s * 0.72,
      0.14,
      0.11,
      0.15,
    );
  }
}

// Pick a view from the accessible side of the stump. Test the head, the
// blade and the boots against the canopy before the tree starts falling.
function treeView(m, tree) {
  if (!tree) return [m.yaw, 0.42];
  if (m.treeViews.has(tree[0])) return m.treeViews.get(tree[0]);
  const [x, y, z] = m.xyz(tree[1]),
    [X, Y, Z] = m.xyz(tree[0]),
    [w, h, d] = m.d;
  let best = Infinity,
    chosen;
  const bearing = Math.atan2(x - X, z - Z);
  for (const v of [1.04, -1.04, 0.74, -0.74, 1.35, -1.35, 0.48, -0.48])
    for (const pitch of [0.43, 0.62, 0.32, 0.85]) {
      const a = bearing + v,
        dx = Math.sin(a),
        dz = Math.cos(a);
      let penalty =
        0.78 * Math.abs(pitch - 0.43) +
        0.94 * Math.abs(v + 1.15) +
        0.07 * (1 - Math.cos(a - m.yaw));
      for (const y0 of [0.3, 1.25, 2])
        for (let u = 0.45; u < 19; u += 0.42) {
          const bx = Math.floor(x + dx * u),
            bz = Math.floor(z + dz * u);
          if (bx < 0 || bz < 0 || bx >= w || bz >= d) break;
          if (m.heightAt(bz * w + bx, tree[2]) > y + y0 + u * Math.tan(pitch)) penalty += 1;
        }
      if (penalty < best) {
        best = penalty;
        chosen = [a, pitch];
      }
    }
  m.treeViews.set(tree[0], chosen);
  return chosen;
}

function prepare(m) {
  const [w, h, d] = m.d,
    A = w * d,
    heights = new Uint16Array(A),
    road = new Uint16Array(A),
    terrain = new Uint16Array(A);
  for (const [id, ks, birth] of m.groups) {
    const role = recipes[id][7];
    for (const k of ks) {
      const a = k % A,
        y = Math.floor(k / A);
      heights[a] = Math.max(y + 1, heights[a]);
      if (birth) continue;
      if (role === 'land' || role === 'road' || role === 'bridge')
        terrain[a] = Math.max(y + 1, terrain[a]);
      if (role === 'road' || role === 'bridge') road[a] = Math.max(y + 1, road[a]);
    }
  }
  for (const [col, y] of m.routes) {
    road[col] = terrain[col] = y;
  }
  m.sequence = m.ops;
  m.jobs = m.events.map((e) =>
    e.road
      ? {
          ...e,
          name: roadNames(m)[e.tier - 1],
          job: '道路',
          cx: w / 2,
          cz: d / 2,
          pos: [0, 0, 0],
          d: m.d,
        }
      : { ...m.places[e.id], ...e },
  );
  // The civic tier controls the available projects, with less time spent on minor refits.
  let end = 0;
  const perTier = [0.176, 0.182, 0.209, 0.19, 0.183];
  for (let level = 1; level <= 5; level++) {
    const chapter = m.jobs.filter((j) => j.tier === level);
    const weight = (j) =>
      j.road ? Math.min(58, Math.sqrt(j.edges.length) * 0.76) : 2 + Math.sqrt(j.last - j.first);
    const cost = chapter.reduce((n, j) => n + weight(j), 0);
    for (const job of chapter) {
      job.from = end;
      end += (perTier[level - 1] * weight(job)) / cost;
      job.to = end;
    }
  }
  m.ends = 0.94;
  m.jobs.at(-1).to = m.ends;
  for (const p of m.places) {
    p.cx = p.pos[0] + p.d[0] / 2;
    p.cz = p.pos[2] + p.d[2] / 2;
    const sides = [];
    for (const [dx, dz] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
    ]) {
      for (let delta = -4; delta <= 4; delta++) {
        let X = Math.floor(p.cx + dz * delta),
          Z = Math.floor(p.cz + dx * delta);
        if (dx) X = p.pos[0] + (dx > 0 ? p.d[0] : -1);
        if (dz) Z = p.pos[2] + (dz > 0 ? p.d[2] : -1);
        const a = Z * w + X;
        if (X < 0 || X >= w || Z < 0 || Z >= d || !terrain[a] || heights[a] > terrain[a] + 1)
          continue;
        const score =
          dx * Math.sin(m.yaw) +
          dz * Math.cos(m.yaw) -
          Math.abs(delta) * 0.07 -
          Math.abs(terrain[a] - p.pos[1]) * 0.12;
        sides.push({ x: X + 0.5, z: Z + 0.5, y: terrain[a], angle: Math.atan2(-dx, -dz), score });
      }
    }
    p.base = sides.sort((a, b) => b.score - a.score)[0] || {
      x: p.cx,
      z: p.pos[2] + p.d[2] + 0.58,
      y: p.pos[1] + 1,
      angle: Math.PI,
    };
  }
  setupWorks(m);
  for (const j of m.jobs)
    if (!j.road)
      Object.assign(j, { cx: m.places[j.id].cx, cz: m.places[j.id].cz, base: m.places[j.id].base });

  // Long, connected runs of open road. A worker may step up a single block.
  const routes = [];
  for (const axis of [1, w])
    for (let row = 0; row < (axis === 1 ? d : w); row++) {
      let path = [];
      for (let j = 0; j <= (axis === 1 ? w : d); j++) {
        const x = axis === 1 ? j : row,
          z = axis === 1 ? row : j,
          a = x + z * w;
        const ok = x < w && z < d && road[a] && road[a] === heights[a] && road[a] <= m.water + 17;
        if (!ok || (path.length && Math.abs(path.at(-1)[1] - road[a]) > 1)) {
          if (path.length >= 7) routes.push(path);
          path = [];
        }
        if (ok) path.push([x + 0.5, road[a], z + 0.5]);
      }
    }
  routes.sort((a, b) => b.length - a.length);
  m.paths = [];
  for (const line of routes) {
    const mid = line[Math.floor(line.length * 0.5)];
    if (
      m.paths.every((l) => {
        let o = l[Math.floor(l.length * 0.5)];
        return Math.hypot(mid[0] - o[0], mid[2] - o[2]) > 11;
      })
    )
      m.paths.push(line);
    if (m.paths.length >= 10) break;
  }
  m.bb = heights;
}
function actors(m, time) {
  const colors = [],
    quads = [],
    props = ['yanxia:crew', {}, {}, [[-1, colors]]];
  props.quads = quads;
  const boots = '483328',
    skin = 'ecaf78',
    wood = '905930',
    metal = '495361';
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
  function crate(X, Y, Z, turn) {
    block('ad6935', X - 0.43, Y, Z - 0.34, 0.86, 0.65, 0.68, turn);
    for (const i of [-0.35, 0.25])
      block('62412d', X + i, Y - 0.01, Z - 0.36, 0.1, 0.68, 0.72, turn);
    block('ffe1a8', X - 0.12, Y + 0.25, Z + 0.34, 0.24, 0.2, 0.02, turn);
  }
  function worker(x, y, z, angle, carry, walk, shirt, hat, tool = 'hammer') {
    const sin = Math.sin(angle),
      cos = Math.cos(angle),
      stride = 0.58 * Math.sin(time * 7) * walk;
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
        carry
          ? 1.23
          : walk
            ? -s * stride
            : s === 1
              ? (tool === 'axe' ? 1.08 : 0.58) +
                (tool === 'hammer' ? 0.9 : 0.68) * Math.sin(time * 6)
              : 0.33,
      );
      const X = s * 0.46 - 0.109;
      block(shirt, X, 0.95, -0.125, 0.218, 0.5, 0.25, arm);
      block(skin, X, 0.71, -0.12, 0.218, 0.27, 0.24, arm);
      if (!walk && s === 1) {
        block(wood, X + 0.065, 0.77, -0.15, 0.08, 0.09, 0.76, arm);
        if (tool === 'axe') {
          block('677575', X - 0.03, 0.52, 0.45, 0.27, 0.55, 0.19, arm);
          block('c1d2d1', X + 0.013, 0.32, 0.36, 0.18, 0.27, 0.39, arm);
        } else if (tool === 'spade') {
          block(wood, X + 0.06, 0.38, 0.23, 0.11, 0.47, 0.1, arm);
          block('9aa5aa', X - 0.12, 0.03, 0.16, 0.45, 0.44, 0.13, arm);
        } else
          block(tool === 'maul' ? '9b612e' : metal, X - 0.047, 0.54, 0.44, 0.32, 0.52, 0.23, arm);
      }
    }
    if (carry) crate(0, 0.79, 0.63, world);
  }

  const [w, h, d] = m.d,
    A = w * d,
    job = m.job;
  for (const [i, path] of m.paths.entries()) {
    if (i >= m.population) break;
    const n = path.length - 1,
      walk = (time * (1.06 + (i % 3) * 0.21) + i * 17.73) % (2 * n);
    const pos = Math.min(walk, 2 * n - walk),
      j = Math.min(n - 1, Math.floor(pos)),
      mix = (k) => path[j][k] + (path[j + 1][k] - path[j][k]) * (pos - j);
    const angle =
      Math.atan2(path[j + 1][0] - path[j][0], path[j + 1][2] - path[j][2]) +
      (walk > n ? Math.PI : 0);
    worker(
      mix(0),
      mix(1),
      mix(2),
      angle,
      i % 3 !== 1 && walk < n,
      1,
      ['b04033', '1e776a', '34658c', 'ac682e'][i % 4],
      i % 3 ? 'f0bd67' : 'c59655',
    );
  }
  if (m.phase && ['fell', 'cut', 'clear', 'fill', 'road'].includes(m.phase.kind)) {
    labor(m, time, block, worker);
  } else if (job && job.base && job.last > job.first) {
    const { x, y, z, angle } = job.base;
    const k = m.sequence[Math.min(job.last - 1, state.step)],
      rise = Math.max(0, Math.floor(k / A) - y - 1);
    const y0 = y + rise;
    for (const a of [-0.84, 0.77])
      for (const b of [-0.52, 0.43]) block('a86939', x + a, y, z + b, 0.12, rise + 0.19, 0.12);
    for (let a = 0; a < rise; a += 1.35) block('ce935c', x - 0.8, y + a, z + 0.41, 1.6, 0.12, 0.13);
    block('854822', x - 1, y0, z - 0.67, 2, 0.19, 1.34);
    block('e8ae6d', x - 1, y0 + 0.12, z + 0.63, 2, 0.09, 0.09);
    worker(x, y0 + 0.2, z, angle, false, 0, '237571', 'f6be4d');
    // A glint at the active cell makes the current course visible at close range.
    const x0 = (k % w) + 0.5,
      z0 = (Math.floor(k / w) % d) + 0.5,
      sy = Math.floor(k / A);
    for (let j = 0; j < 4; j++) {
      const v = (time * 1.4 + j * 0.25) % 1;
      block(
        j % 2 ? 'ffcb65' : 'f8e9ab',
        x0 + v * 0.75 * Math.cos(j * 5),
        sy + 0.6 + v * (2 - 1.6 * v),
        z0 + v * 0.8 * Math.sin(j * 5),
        0.13,
        0.13,
        0.13,
      );
    }
  }
  if (state.river && state.backdrop > 0) {
    const scale = state.backdrop;
    block('419e98', -358 * scale, 2, 40 - 120 * scale, 358 * scale, 2, 67 + 240 * scale);
    for (const side of [-1, 1])
      for (let i = 0; i < 28; i++) {
        const x = (-i * 10 - 10) * scale,
          meander = Math.sin(i * 0.32) * Math.min(i * 2.4, 18);
        const shore = m.banks[0][side < 0 ? 0 : 1] + meander + side * Math.sin(0.61 * i) * 5;
        for (let j = 0; j < 10; j++) {
          const y =
            4 +
            scale *
              Math.max(
                1,
                Math.round(
                  (j + 0.5) *
                    (0.7 + 0.3 * Math.sin(i * 0.4 + side) + 0.3 * Math.sin(i * 0.84 + j * 0.31)) *
                    6 +
                    Math.sin(i * 2 + j * 3.1) * 1.7,
                ),
              );
          const z = shore + side * 8 * j;
          block(
            j < 2 ? '536755' : j < 5 ? '405e57' : '355866',
            x,
            0,
            side > 0 ? z : z - 8,
            10 * scale,
            y,
            8,
          );
          if (j > 0 && j < 5) {
            const h = 3 + Math.sin(i * 4 + j) * 2;
            block('365650', x + 2 * scale, y, side > 0 ? z + 1 : z - 6, 4 * scale, h * scale, 5);
          }
        }
      }
  }
  return props;
}
function sky() {
  const w = innerWidth,
    h = innerHeight;
  for (const id of ['sky', 'night', 'air']) {
    const cv = $(id);
    cv.width = w;
    cv.height = h;
    if (id !== 'air') mountain(cv.getContext('2d'), w, h, id === 'night', town().id);
  }
}
function air(t, n) {
  const a = $('air'),
    g = a.getContext('2d'),
    w = a.width,
    h = a.height;
  g.clearRect(0, 0, w, h);
  if (settings.light === 'rain' || state.river) return;
  g.globalAlpha = 0.54 * (1 - n);
  g.strokeStyle = '#385b56';
  g.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const u = (t / 115 + 0.23) % 1;
    const x = w * (1.15 - 1.34 * u + 0.024 * i),
      y = h * (0.215 + 0.068 * Math.sin(u * 5) + Math.sin(i * 7.5) * 0.022);
    const span = Math.max(4, w * 0.005) * (1 + (i % 3) * 0.21),
      lift = Math.cos(t * 3.4 + i * 7) * span * 0.49;
    g.lineWidth = span * 0.136;
    g.beginPath();
    g.moveTo(x - span, y - lift);
    g.quadraticCurveTo(x - span * 0.25, y - lift * 0.6, x, y + span * 0.14);
    g.quadraticCurveTo(x + span * 0.25, y - lift * 0.6, x + span, y - lift);
    g.stroke();
  }
  g.fillStyle = '#fff196';
  for (let i = 0; i < 38; i++) {
    const x = w * (0.14 + 0.75 * ((0.618 * i) % 1) + 0.016 * Math.cos(t * 0.4 + i)),
      y = h * (0.63 + 0.28 * ((0.73 * i) % 1) + 0.04 * Math.sin(t * 0.3 + i * 4));
    g.globalAlpha = n * (0.4 + 0.35 * Math.cos(i * 11 + t));
    g.beginPath();
    g.arc(x, y, 1.5, 0, 2 * Math.PI);
    g.fill();
  }
}
function select(i) {
  current = i;
  const m = town();
  m.displayJob = false;
  if (!m.sequence) prepare(m);
  family.yaw = m.yaw;
  bb = m.bb;
  field = -1;
  manualZoom = clamp(settings.zoom || 1, 0.2, 5);
  syncZoom();
  manualYaw = manualPitch = 0;
  state.cut = m.d[1];
  $('cut').value = state.cut;
  $('name').textContent = m.title;
  $('poem').textContent = '凤凰 · 一河两岸';
  $('orders').replaceChildren(
    ...m.jobs.map(
      (j, i) =>
        new Option(
          i + 1 + '　' + (j.road ? '道路 · ' + j.name : j.name + ' · ' + j.level + '级'),
          i,
        ),
    ),
    new Option('全镇落成', m.jobs.length),
  );
  viewer.load(m, null);
  sky();
  dirty = true;
}
function frame() {
  const m = town(),
    t = state.t,
    p = progress;
  m.job = m.jobs.find((x) => p < x.to);
  const job = m.job;
  state.step = activeWork(m, job, p);
  const act = m.phase,
    fraction = act?.u ?? 1;
  if (m.displayJob !== job) {
    m.displayJob = job;
    $('phases').replaceChildren();
    for (const ph of job?.phases || []) {
      const link = document.createElement('button');
      link.textContent = ph.title;
      link.onclick = () => {
        if (!demo) settings.exhibit = false;
        progress = ph.from;
        dirty = true;
        save();
        if (demo?.focus)
          demo.time =
            progress === demo.start
              ? 0
              : demo.opening +
                ((demo.secs - demo.opening) * (progress - demo.cut)) / (demo.end - demo.cut);
      };
      $('phases').append(link);
    }
  }
  for (const [i, b] of Array.from($('phases').children).entries())
    b.setAttribute('aria-pressed', act?.kind === job.phases[i].kind);
  m.population =
    2 +
    m.jobs.filter((j) => j.to <= p && j.job === '住宅').length +
    Math.min(3, (job?.tier || 5) - 1);
  const day =
    settings.light === 'auto' ? ease((p - 0.53) / 0.31) : Number(settings.light === 'night');
  state.night = day;
  $('night').style.opacity = day;
  document.body.style.setProperty(
    '--ink',
    'rgb(' + [39 + day * 187, 74 + day * 165, 62 + day * 172].join(',') + ')',
  );
  const edgeSec = Math.min(2.4, settings.minutes * 1.2);
  $('veil').style.opacity = demo ? 0 : ease(1 - ((1 - p) * settings.minutes * 60) / edgeSec);
  $('signature').style.opacity = manualZoom > 1.2 || settings.camera === 'work' ? 0 : 1;
  const shade =
    Math.floor(p * 210) +
    Math.floor(day * 15) * 250 +
    (job ? m.jobs.indexOf(job) + 1 : 0) * 5000 +
    (act?.kind === 'fell' ? 0.01 * (1 + act.index) + (act.fall > 0 ? 0.003 : 0) : 0);
  if (shade !== field) {
    field = shade;
    viewer.refresh();
    window.art.light = 0.97 - day * 0.52;
    viewer.light(m.yaw);
  }
  const moving = !['wide', 'still'].includes(settings.camera);
  state.yaw = m.yaw + manualYaw + (moving ? 0.13 * Math.sin(t / 83) : 0);
  state.pitch = clamp(m.pitch + manualPitch + (moving ? 0.036 * Math.sin(t / 65) : 0), 0.15, 1.42);
  if (settings.camera === 'work' && act?.kind === 'fell' && !(demo?.focus && act.index > 0)) {
    const [a, b] = treeView(m, act.tree),
      [prior, tilt] = act.previous ? treeView(m, act.previous) : [a, b];
    state.yaw = manualYaw + prior + act.walk * Math.atan2(Math.sin(a - prior), Math.cos(a - prior));
    state.pitch = clamp(tilt + (b - tilt) * act.walk + manualPitch, 0.15, 1.42);
  }
  const river = settings.camera === 'river',
    arch = settings.camera === 'arch';
  const retreat = ease((1 - manualZoom) / 0.64);
  state.river = (river || arch) && retreat < 1;
  state.distance = (arch ? 109 : 144) / (1 - 0.985 * retreat);
  state.backdrop = 1 - ease(retreat / 0.31);
  const poi = m.crossings[Number(settings.camera.replace('bridge', ''))];
  if (river || arch) {
    const range = 0.25 + retreat * 3;
    state.yaw =
      clamp(manualYaw, -range, range) +
      (arch ? 1.562 : 1.487) +
      0.017 * Math.sin(t / 48) -
      0.62 * retreat;
    state.pitch = clamp((arch ? 0.17 : 0.316) + manualPitch + 0.58 * retreat, 0.08, 1.42);
  }
  if (settings.camera === 'wide') {
    state.yaw = manualYaw + 0.39;
    state.pitch = clamp(0.82 + manualPitch, 0.14, 1.46);
  }
  if (poi) {
    state.yaw = manualYaw + [0.87, 1.09, 1.1, 0.37, -0.26][m.crossings.indexOf(poi)];
    state.pitch = clamp(0.78 + manualPitch, 0.08, 1.46);
  }
  const f = fit(state.yaw, state.pitch);
  const wide = innerWidth / innerHeight > 1.38;
  state.dx = wide ? 0.053 : 0;
  state.dy = 0.052;
  f.radius *= wide ? 1.083 : 1.03;
  if (settings.camera === 'work' && job && !job.road) {
    const i = m.jobs.indexOf(job),
      prev = m.jobs[i - 1];
    const k =
        act && ['cut', 'fill', 'clear'].includes(act.kind)
          ? 1
          : ease(((p - job.from) / (job.to - job.from)) * 8),
      v = ease((m.ends - p) / 0.025);
    const aim = (b) => [b.cx, b.pos[1] + b.d[1] * 0.44, b.cz],
      to = aim(job),
      from = prev ? aim(prev) : f.center;
    const blend = prev ? v : k * v;
    f.center = f.center.map((x, j) => x + (from[j] + (to[j] - from[j]) * k - x) * v);
    f.radius +=
      (Math.max(18, Math.max(...job.d) * 0.84, (18 * innerHeight) / innerWidth) - f.radius) * blend;
    if (
      act &&
      ['fell', 'clear', 'fill', 'cut'].includes(act.kind) &&
      !(demo?.focus && act.kind === 'fell' && act.index > 0)
    ) {
      let v = act.kind === 'fell' ? 1 : 0.84;
      const local = m.xyz(act.key);
      if (act.kind === 'fell') {
        if (act.previous && act.walk < 1) {
          const prev = m.xyz(act.previous[0]);
          for (let a = 0; a < 3; a++) local[a] = prev[a] + (local[a] - prev[a]) * act.walk;
        }
        local[1] += 2.3;
      } else {
        local[1] += 1;
        for (let a = 0; a < 3; a++) local[a] = local[a] * 0.3 + to[a] * 0.7;
      }
      const dist = act.kind === 'fell' ? 6.1 : Math.max(10, Math.max(...job.d) * 0.36);
      f.center = f.center.map((x, j) => x + (local[j] - x) * v);
      f.radius += (Math.max(dist, (dist * innerHeight) / innerWidth) - f.radius) * v;
    }
    state.dx = 0;
  }
  if (river || arch) {
    const target = [m.center[0] + 0.5, arch ? 10 : 11.2, m.center[1] + 0.5];
    f.center = f.center.map((c, i) => target[i] + (c - target[i]) * retreat);
    const r0 = Math.max(arch ? 20 : 31, ((arch ? 31 : 45) * innerHeight) / innerWidth);
    f.radius =
      manualZoom < 1
        ? r0 * (1 - 0.65 * (1 - manualZoom)) * (1 - retreat) + f.radius * 0.36 * retreat
        : r0;
    state.dx = 0;
    state.dy = 0.05;
    $('signature').style.opacity = 0;
  }
  if (poi) {
    const [name, x, z, l] = poi,
      idx = m.crossings.indexOf(poi);
    const radius = [22, 35, 24, 15, 14][idx];
    f.center = [x, idx === 1 ? 11 : 7, z];
    f.radius = Math.max(radius, (radius * 1.14 * innerHeight) / innerWidth);
    state.dx = state.dy = 0;
    $('signature').style.opacity = 0;
  }
  f.radius /= manualZoom;
  state.dx += panX;
  state.dy += panY;
  $('shadow').hidden = state.river;
  labels(m, f);
  $('air').style.zIndex = settings.light === 'rain' ? 2 : 'auto';
  $('sky').style.filter = state.river ? 'saturate(.42) brightness(.94)' : 'none';
  viewer.draw(f);
  air(t, day);
  if (settings.light === 'rain') {
    const cv = $('air'),
      ctx = cv.getContext('2d'),
      w = cv.width,
      h = cv.height;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#d2eef84a';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (let j = 0; j < 560; j++) {
      const x = (((j * 437.65 - t * (29 + (j % 41))) % w) + w) % w;
      const y = (j * 792.32 + t * (304 + (j % 161))) % h,
        L = 5 + (j % 9);
      ctx.moveTo(x, y);
      ctx.lineTo(x - 1.3, y + L);
    }
    ctx.stroke();
  }
  $('bar').value = Math.floor(p * 10000);
  const target = job ? (job.name.includes(job.job) ? job.name : job.job + ' · ' + job.name) : '';
  const action = act ? act.title + ' ' : '';
  const busy =
    act?.kind === 'fell' ? '　' + (act.index + 1) + ' / ' + job.forest.length + ' 棵' : '';
  $('read').textContent =
    m.title +
    '　' +
    (job
      ? job.road
        ? '修路 · ' + job.name
        : action +
          target +
          '　' +
          (job.level > 1 ? job.level - 1 + ' → ' : '') +
          job.level +
          ' 级' +
          busy
      : '全镇落成');
  const stageNow = job?.tier || 5;
  const actIndex = job ? m.jobs.indexOf(job) : m.jobs.length;
  if (document.activeElement !== $('orders')) $('orders').value = actIndex;
  const hallLevel = job?.job === '市政厅' ? stageNow - 1 : stageNow;
  $('gate').textContent = hallLevel
    ? '市政厅 · ' + ['', '壹', '贰', '叁', '肆', '伍'][hallLevel] + '级'
    : '开埠立镇';
  $('order').textContent = job
    ? job.road
      ? job.name
      : action + job.name + ' · ' + job.level + '级'
    : m.count + ' 栋水宅 · ' + m.crossings.length + ' 座桥';
  $('line').style.width = fraction * 100 + '%';
  $('note').hidden =
    !!poi || river || arch || !settings.label || settings.camera === 'work' || manualZoom > 1.15;
  const done = m.jobs.filter((j) => !j.road && j.level === 1 && j.to <= p).length;
  for (let l = 1; l <= 5; l++) $('tier' + l).setAttribute('aria-pressed', l === stageNow);
  const left = Math.ceil(
    demo?.focus ? demo.secs - demo.time : (1 - p) * (demo ? 60 : settings.minutes * 60),
  );
  $('stamp').textContent =
    settings.exhibit && !demo
      ? m.crossings.length + ' 座桥 · ' + m.count + ' 栋水宅'
      : done +
        ' / ' +
        m.places.length +
        ' 栋　' +
        (left >= 3600 ? Math.floor(left / 3600) + ' 时 ' : '') +
        String(Math.floor((left % 3600) / 60)).padStart(2, '0') +
        ' 分 ' +
        String(left % 60).padStart(2, '0') +
        ' 秒';
}
function loop(now) {
  if (!ready || document.hidden || systemPause) return;
  const dt = lastNow ? Math.max(0, Math.min(2, (now - lastNow) / 1000)) : 0;
  if (dt < 1 / settings.fps && !dirty && lastNow) return;
  lastNow = now;
  if (!paused) {
    state.t += dt;
    if (demo?.focus) {
      demo.time += dt;
      progress =
        demo.time < demo.opening
          ? demo.start + ((demo.cut - demo.start) * demo.time) / demo.opening
          : demo.cut +
            ((demo.end - demo.cut) * (demo.time - demo.opening)) / (demo.secs - demo.opening);
    } else if (demo || !settings.exhibit) progress += dt / (demo ? 60 : settings.minutes * 60);
    if (progress >= (demo?.focus ? demo.end : 1)) {
      if (demo) review();
      else {
        progress %= 1;
        select(settings.town === 'tour' ? (current + 1) % towns.length : current);
        save();
      }
    }
  }
  if (!paused || dirty) {
    frame();
    dirty = false;
  }
  if (now - lastSave > 10000) {
    lastSave = now;
    save();
  }
}
function review(focus = false) {
  focus = focus === true;
  if (demo) {
    const stored = demo;
    demo = null;
    progress = stored.progress;
    paused = stored.paused;
    state.t = stored.t;
    panX = stored.panX;
    panY = stored.panY;
    manualZoom = stored.zoom;
    manualYaw = stored.yaw;
    manualPitch = stored.pitch;
    field = -1;
    if (stored.camera) {
      settings.camera = stored.camera;
      settings.light = stored.light;
    }
  } else {
    save();
    demo = {
      panX,
      panY,
      progress,
      paused,
      t: state.t,
      zoom: manualZoom,
      yaw: manualYaw,
      pitch: manualPitch,
    };
    progress = 0;
    paused = false;
    if (!focus) {
      Object.assign(demo, { camera: settings.camera, light: settings.light });
      settings.camera = 'glide';
      settings.light = 'auto';
      manual();
    }
    if (focus) {
      const j = town().jobs.find((v) => v.level === 1 && v.forest?.length);
      const cut = j.from + (j.phases[0].to - j.from) / j.forest.length;
      Object.assign(demo, {
        focus: true,
        start: j.from,
        end: j.to,
        cut,
        opening: 7,
        time: 0,
        secs: 60,
        camera: settings.camera,
        light: settings.light,
      });
      settings.camera = 'work';
      settings.light = 'day';
      progress = j.from;
      manual();
    }
  }
  updateControls();
}
function controls() {
  if (locked) return;
  tray.hidden = false;
  tray.classList.add('open');
  $('panel').setAttribute('aria-expanded', 'true');
}
function off() {
  document.activeElement?.blur();
  tray.classList.remove('open');
  tray.hidden = true;
  $('panel').setAttribute('aria-expanded', 'false');
}
$('panel').onclick = () => (tray.hidden ? controls() : off());
function labels(m, f) {
  const box = $('pins');
  box.hidden =
    locked ||
    !settings.label ||
    settings.camera !== 'wide' ||
    manualZoom < 0.67 ||
    manualZoom > 1.6 ||
    !!drag;
  if (box.hidden) return;
  const co = Math.cos(state.yaw),
    si = Math.sin(state.yaw),
    cp = Math.cos(state.pitch),
    sp = Math.sin(state.pitch);
  const W = stage.clientWidth,
    H = stage.clientHeight,
    k = H / (2 * f.radius);
  for (const [i, el] of Array.from(box.children).entries()) {
    const [name, x, z, tier] = m.crossings[i];
    const dx = x + 0.5 - f.center[0],
      dz = z + 0.5 - f.center[2],
      dy = [11, 23, 5, 10, 10][i] - f.center[1];
    const u = (1 + state.dx) * W * 0.5 + (co * dx - si * dz) * k,
      v = (1 - state.dy) * H * 0.5 + (si * sp * dx - cp * dy + co * sp * dz) * k;
    el.hidden = !!m.job || u < 25 || u > W - 25 || v < 39 || v > H - 55;
    el.style.left = u + 'px';
    el.style.top = v + 'px';
  }
}
const touches = new Map();
function syncZoom() {
  $('zoom').value = Math.round(manualZoom * 100);
  $('magnification').textContent = $('zoom').value + '%';
  dirty = true;
}
function zoomTo(v) {
  manualZoom = clamp(v, 0.2, 5);
  if (!demo) {
    settings.zoom = manualZoom;
    save();
  }
  syncZoom();
}
function manual() {
  panX = panY = 0;
  manualYaw = manualPitch = 0;
  zoomTo(1);
}
function view(key) {
  off();
  settings.camera = key;
  manual();
  updateControls();
  save();
}
$('zoom').oninput = (e) => zoomTo(Number(e.target.value) / 100);
$('zoom').onchange = save;
$('zoomOut').onclick = () => {
  zoomTo(manualZoom / 1.22);
  save();
};
$('zoomIn').onclick = () => {
  zoomTo(manualZoom * 1.22);
  save();
};
$('wide').onclick = () => view('wide');
$('home').onclick = () => {
  manual();
  save();
};
$('camera').onchange = (e) => view(e.target.value);
$('light').onchange = (e) => {
  settings.light = e.target.value;
  dirty = true;
  save();
};
function startGesture() {
  const [a, b] = touches.values();
  if (!a) {
    drag = null;
    return;
  }
  drag = {
    x: a.x,
    y: a.y,
    yaw: manualYaw,
    pitch: manualPitch,
    zoom: manualZoom,
    mid: b ? [(a.x + b.x) / 2, (a.y + b.y) / 2] : null,
    scroll: [panX, panY],
    distance: b ? Math.max(2, Math.hypot(b.x - a.x, b.y - a.y)) : 0,
  };
}
stage.onpointerdown = (e) => {
  if (embedded || !ready) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  stage.setPointerCapture(e.pointerId);
  startGesture();
  if (e.button === 2 || e.shiftKey) {
    drag.pan = [panX, panY];
  }
  off();
  dirty = true;
};
stage.onpointermove = (e) => {
  if (!drag || !touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const [a, b] = touches.values();
  if (drag.pan) {
    panX = clamp(drag.pan[0] + (2 * (a.x - drag.x)) / stage.clientWidth, -5, 5);
    panY = clamp(drag.pan[1] - (2 * (a.y - drag.y)) / stage.clientHeight, -5, 5);
    dirty = true;
  } else if (b) {
    panX = clamp(drag.scroll[0] + (a.x + b.x - 2 * drag.mid[0]) / stage.clientWidth, -5, 5);
    panY = clamp(drag.scroll[1] - (a.y + b.y - 2 * drag.mid[1]) / stage.clientHeight, -5, 5);
    zoomTo((drag.zoom * Math.hypot(b.x - a.x, b.y - a.y)) / Math.max(1, drag.distance));
  } else {
    manualYaw = drag.yaw - (a.x - drag.x) * 0.006;
    manualPitch = drag.pitch + (a.y - drag.y) * 0.005;
    dirty = true;
  }
};
stage.onpointerup =
  stage.onpointercancel =
  stage.onlostpointercapture =
    (e) => {
      if (touches.delete(e.pointerId)) {
        startGesture();
        if (!touches.size) {
          dirty = true;
          save();
        }
      }
    };
stage.oncontextmenu = (e) => e.preventDefault();
stage.ondblclick = () => {
  if (!embedded) {
    manual();
    save();
  }
};
stage.onwheel = (e) => {
  if (embedded) return;
  e.preventDefault();
  const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
  zoomTo(manualZoom * Math.exp(-clamp(delta, -300, 300) * 0.00135));
  off();
};

function pause() {
  paused = !paused;
  updateControls();
  save();
}
$('pause').onclick = pause;
$('fs').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen().catch(() => {});
$('clean').onclick = () => {
  settings.label = !settings.label;
  updateControls();
  save();
};
$('reel').onclick = () => {
  off();
  review();
};
$('pioneer').onclick = () => {
  off();
  review(true);
};
for (let l = 1; l <= 5; l++) {
  const b = document.createElement('button');
  b.id = 'tier' + l;
  b.textContent = l + ' 级';
  b.title = '跳至市政厅 ' + l + ' 级开工';
  b.onclick = () => {
    if (!demo) settings.exhibit = false;
    progress = town().jobs.find((j) => j.tier === l).from;
    dirty = true;
    save();
  };
  $('eras').append(b);
}
$('orders').onchange = (e) => {
  if (!demo) settings.exhibit = false;
  progress = town().jobs[+e.target.value]?.from ?? town().ends;
  dirty = true;
  save();
  e.target.blur();
};
$('bar').oninput = (e) => {
  if (!demo) settings.exhibit = false;
  progress = Math.min(0.999999, +e.target.value / 10000);
  dirty = true;
};
$('vista').onclick = () => {
  off();
  settings.exhibit = true;
  progress = 0.95;
  paused = false;
  settings.camera = 'river';
  settings.light = 'day';
  manual();
  updateControls();
  save();
};
$('zero').onclick = () => {
  off();
  settings.exhibit = false;
  settings.camera = 'glide';
  settings.light = 'auto';
  progress = 0;
  manual();
  paused = false;
  updateControls();
  save();
};
$('period').onchange = $('unit').onchange = () => {
  settings.minutes = validMinutes(+$('period').value * +$('unit').value);
  updateControls();
  save();
};
$('choose').onchange = (e) => {
  settings.town = e.target.value;
  if (settings.town !== 'tour') select(+settings.town);
  save();
};
tray.addEventListener('click', (e) => {
  if (e.target.tagName === 'BUTTON') e.target.blur();
});

document.onkeydown = (e) => {
  if (e.key === 'Escape') {
    off();
    form(false);
  }
  if (!ready || e.target.matches('input,select')) return;
  if (e.code === 'KeyH') {
    locked = !locked;
    off();
    $('seeds').hidden = locked;
    $('dock').hidden = locked;
    dirty = true;
    return;
  }
  if (e.key === 'Escape') {
    off();
    return;
  }
  if (e.target.matches('button')) return;
  if (e.code === 'Space') {
    e.preventDefault();
    pause();
  }
  if (e.code === 'KeyV' && !demo?.focus) view('wide');
  if (e.key === '-' || e.key === '+') {
    zoomTo(manualZoom * (e.key === '-' ? 1 / 1.22 : 1.22));
    save();
  }
  if (e.code === 'KeyF') $('fs').click();
  if (e.code === 'KeyR') manual();
  if (e.code === 'KeyT') review();
  if (e.code === 'KeyG') review(true);
};
document.addEventListener('visibilitychange', () => {
  lastNow = 0;
  if (document.hidden) save();
});
addEventListener('pagehide', save);
addEventListener('resize', () => {
  if (ready) {
    sky();
    dirty = true;
  }
});
function fallback(e) {
  console.error(e);
  $('loading').style.opacity = 1;
  $('loading').textContent = '加载遇到问题 · ' + (e?.message || 'WebGL 2 不可用');
}
