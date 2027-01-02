// SPDX-License-Identifier: GPL-3.0-only
// Each seed grows a river profile, then selects landings and packs parcels into its banks.
function rng(text) {
  let x = 2166136261;
  for (const ch of text) x = Math.imul(x ^ ch.codePointAt(0), 16777619);
  return () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function village(seed, opt) {
  const random = rng(seed),
    int = (a, b) => a + Math.floor(random() * (b - a + 1)),
    pick = (a) => a[int(0, a.length - 1)];
  const W = 213,
    D = 183,
    A = W * D,
    H = 54,
    idx = (x, y, z) => x + W * z + A * y;
  const { sin, cos, round, min, max, abs, floor } = Math;
  const lots = [],
    occupied = new Uint8Array(A),
    heights = new Int16Array(A),
    lanes = new Set(),
    mask = new Set();
  const uid = () => random() * 6.283;
  const phase = uid(),
    second = uid(),
    basin = uid(),
    woods = uid(),
    period = int(21, 38),
    bend = opt.terrain === 'gorge' ? 18 : opt.terrain === 'lake' ? 8 : int(10, 18);
  const center = (x) => 91 + bend * sin(x / period + phase) + 5 * cos(x / 13 + second);
  const breadth = (x) =>
    (opt.terrain === 'lake' ? 68 : opt.terrain === 'gorge' ? 47 : 55) +
    8 * cos(x / 22 + basin) +
    3 * sin(x / 12 + woods);
  const mainX = int(84, 128),
    mid = round(center(mainX));
  const crossings = [
    ['烟雨廊桥', int(35, mainX - 36), 0, 3],
    ['虹桥', mainX, mid, 1],
    ['青石渡', int(mainX + 35, 179), 0, 2],
  ];
  const bridges = Number(opt.bridges) || int(3, 5);
  for (let i = 3; i < bridges; i++) {
    const gaps = [0, ...crossings.map((b) => b[1]).sort((a, b) => a - b), W - 1];
    const spans = gaps
      .slice(1)
      .map((b, j) => [gaps[j], b])
      .sort((a, b) => b[1] - b[0] - a[1] + a[0]);
    const [u, v] = spans[0],
      x = round((u + v) / 2) + int(-2, 2);
    crossings.push([i === 3 ? '渡月木桥' : '听水桥', x, 0, i === 3 ? 4 : 2]);
  }
  const banks = Array.from({ length: W }, (_, x) =>
    [0, 1].map((side) => round(center(x) + ((side ? 1 : -1) * breadth(x)) / 2)),
  );
  const bridgeWidths = [5, 6, 3, 3, 3];
  // Work outwards from the long, fixed-span Hongqiao. Neighbouring bridge
  // plateaux must leave enough horizontal run for BOTH banks to join.
  for (const [i, b] of [...crossings.entries()].sort(
    (a, b) => abs(a[1][1] - mainX) - abs(b[1][1] - mainX),
  )) {
    const x = b[1],
      old = round(center(x));
    let z = old,
      span = i === 1 ? 70 : i === 0 ? max(49, round(breadth(x)) | 1) : max(40, round(breadth(x)));
    if (mask.size) {
      const prev = [...mask].sort((a, b) => abs(x - a) - abs(x - b))[0],
        run = abs(x - prev) - bridgeWidths[i];
      const [south, north] = banks[prev];
      span = min(north - south + 2 * run, max(north - south - 2 * run, span));
      const low = max(south - run + floor(span / 2), north - run - Math.ceil(span / 2));
      const high = min(south + run + floor(span / 2), north + run - Math.ceil(span / 2));
      z = max(low, min(high, old));
    }
    b[2] = z;
    for (let u = x - bridgeWidths[i]; u <= x + bridgeWidths[i]; u++) {
      banks[u] = [z - floor(span / 2), z + Math.ceil(span / 2)];
      mask.add(u);
    }
  }
  // Blend a bridge plateau back into the channel without vertical jumps along the towpath.
  for (let side = 0; side < 2; side++)
    for (let x = 0; x < W; x++) {
      if (mask.has(x)) continue;
      for (const t of mask)
        banks[x][side] = max(
          banks[t][side] - abs(t - x),
          min(banks[t][side] + abs(t - x), banks[x][side]),
        );
    }
  for (let side = 0; side < 2; side++)
    for (let x = 1; x < W; x++)
      if (!mask.has(x))
        banks[x][side] = max(banks[x - 1][side] - 1, min(banks[x - 1][side] + 1, banks[x][side]));
  function dims(name, t) {
    const [w, h, d] = library[name][0].d;
    return t % 2 ? [d, h, w] : [w, h, d];
  }
  function reserve(p) {
    const [x, y, z] = p.pos,
      [w, h, d] = p.d;
    if (x < 0 || z < 0 || x + w > W || z + d > D || y < 0 || h + y > H)
      throw Error('地块超界 ' + p.name);
    for (let a = x; a < x + w; a++)
      for (let b = z; b < z + d; b++) {
        const c = b * W + a;
        if (occupied[c]) throw Error('地块重叠 ' + p.name);
        occupied[c] = 1;
      }
    lots.push(p);
    return p;
  }
  const bridge = reserve({
    name: '虹桥 · 雾桥兵营',
    model: '雾桥兵营',
    job: '兵营',
    pos: [mainX - 5, 2, mid - 35],
    turn: 0,
    d: dims('雾桥兵营', 0),
    wet: true,
  });
  const rich = opt.density === 'busy',
    quiet = opt.density === 'quiet';
  const housePool = [
    '住宅A',
    '住宅B',
    '住宅C',
    '望潮楼',
    '系舟小筑',
    '住宅A',
    '望潮楼',
    '系舟小筑',
    '渔场',
    '水宅卫兵塔',
  ];
  let count = 0;
  for (let side = 0; side < 2; side++) {
    const closed = new Set(mask);
    for (let x = 3 + int(0, 6); x < W - 11; ) {
      const range = Array.from({ length: 9 }, (_, i) => x + i);
      if (range.some((u) => closed.has(u))) {
        x++;
        continue;
      }

      // A straight nine-block quay below each house, with terracing between adjacent frontages.
      const target = side
        ? max(...range.map((u) => banks[u][side]))
        : min(...range.map((u) => banks[u][side]));
      // A new bay must still be reachable from every fixed bridge and existing quay.
      let low = 0,
        high = D - 1;
      for (const u of closed) {
        const dist = max(x - u, u - x - 8);
        low = max(low, banks[u][side] - dist);
        high = min(high, banks[u][side] + dist);
      }
      if (low > high || abs(banks[x][side] - banks[x + 8][side]) > 6) {
        x += 2;
        continue;
      }
      const q = max(low, min(high, target));
      const name = pick(housePool),
        d = dims(name, 0);
      const turn = (library[name][0].door[0][2] > d[2] / 2 ? 2 : 0) ^ (side * 2);
      reserve({
        name,
        model: name,
        job: name === '渔场' ? '渔夫' : name === '水宅卫兵塔' ? '卫兵塔' : '住宅',
        pos: [x, 3, side ? q - d[2] : q + 1],
        turn,
        d,
        bank: side,
        quay: q,
        wet: true,
      });
      for (const u of range) {
        banks[u][side] = q;
        closed.add(u);
      }
      for (let k = 1; k < W; k++)
        for (const u of [x - k, x + 8 + k]) {
          if (u < 0 || u >= W || closed.has(u)) continue;
          const near = u < x ? u + 1 : u - 1;
          banks[u][side] = max(banks[near][side] - 1, min(banks[near][side] + 1, banks[u][side]));
        }
      count++;
      x += 9 + int(1, rich ? 3 : quiet ? 12 : 6);
    }
  }
  // Span any abrupt ends of the quays with solid quayside paving on the next column.
  for (let x = 0; x < W; x++)
    for (let side = 0; side < 2; side++) {
      const b = banks[x][side],
        sign = side ? 1 : -1;
      let t = 5;
      for (const u of [x - 1, x + 1]) if (banks[u]) t = max(t, 3 + sign * (banks[u][side] - b));
      for (let j = 0; j <= t; j++) lanes.add(x + (b + j * sign) * W);
    }
  const rows = [[], []],
    pads = new Map(),
    links = new Map(),
    rises = new Map();
  function plot(name, job, facing) {
    // The inn has three empty front rows, the restaurant has none. Reserve
    // the remaining rise INSIDE the plot so the waterfront stays clear.
    const apron = name === '酒馆' ? 2 : name === '餐厅二型' ? 6 : 0;
    const options = [];
    for (let side = 0; side < 2; side++) {
      const turn = facing ^ (side * 2),
        d = dims(name, turn).slice();
      d[2] += apron;
      const [width, h, depth] = d;
      for (let x = 4; x + width < W - 4; x++) {
        if (
          rows[side].some(
            (p) => x < p.pos[0] + p.d[0] + (rich ? 1 : 3) && x + width + (rich ? 1 : 3) > p.pos[0],
          )
        )
          continue;
        const xs = banks.slice(x, x + width).map((v) => v[side]),
          dir = side ? 1 : -1;
        const q = side ? max(...xs) : min(...xs),
          gap = int(9, quiet ? 16 : 12);
        const z = q + dir * gap - (side ? 0 : depth - 1);
        if (z < 3 || z + depth > D - 3) continue;
        const slope = max(...xs) - min(...xs),
          cx = x + floor(width / 2),
          distance = abs(mainX - cx);
        let score = random() * 14 - slope * 0.64;
        if (job === '市政厅') score -= distance * 0.26;
        else if (job === '商铺' || job === '酒馆')
          score -= min(...crossings.map((v) => abs(v[1] - cx))) * 0.22;
        else if (job === '农田') score -= slope * 0.9;
        else if (job === '护林人') score += distance * 0.08;
        options.push({ turn, d, x, side, z, cx, score, dir });
      }
    }
    if (!options.length) return;
    const { turn, d, x, side, z, cx, dir } = options.sort((a, b) => b.score - a.score)[0];
    // Local X of the original entry after the final rotation.
    const entry = {
      酒馆: 9,
      餐厅二型: 9,
      农场: 10,
      护林人: 4,
      临水学堂: 8,
      岸边药楼: 6,
      绫羽织坊: 7,
      淘金沙阁: 14,
      琉璃花窗坊: 13,
      青篱堆肥院: 6,
      铁匠: 11,
      拾级人家: 9,
    }[name];
    const gate = entry === undefined ? cx : x + (turn === 2 ? d[0] - entry - 1 : entry);
    const high =
      9 +
      min(
        int(1, opt.terrain === 'gorge' ? 5 : 3),
        min(
          ...banks.slice(gate - 1, gate + 2).map((q) => abs((side ? z : z + d[2] - 1) - q[side])),
        ) - 7,
      );
    const p = reserve({
      name,
      model: name,
      job,
      turn,
      pos: [x, high + 1, z],
      d,
      apron,
      land: side,
      gate,
    });
    rows[side].push(p);
    const front = z + (side ? 0 : d[2] - 1);
    for (let a = x - 1; a <= x + d[0]; a++)
      for (let u = z - 1; u <= z + d[2]; u++) pads.set(a + u * W, high);
    // The edge street runs past the whole facade, with a three-wide sloping approach.
    for (let a = x; a < x + d[0]; a++) links.set(a + (front - dir) * W, high);

    for (let a = gate - 1; a <= gate + 1; a++)
      for (let u = banks[a][side] + dir * 5; dir * (front - u) > 0; u += dir) {
        let c = a + u * W;
        if (lanes.has(c)) continue;
        const rise = max(0, high - 9 + 2 - abs(front - u));
        links.set(c, 9 + min(high - 9, rise));
        if (rise > 0 && rise <= high - 9) rises.set(c, side ? 0 : 2);
      }
    return p;
  }
  const hall = plot('大市政厅', '市政厅', 3),
    inn = plot('酒馆', '酒馆', 2),
    eat = plot('餐厅二型', '餐厅', 2),
    farm = plot('农场', '农田', 0);
  if (!hall || !inn || !eat || !farm) throw Error('主街无地块');
  plot('听雨小居', '小居', 2);
  const deck = [
    '花店',
    '冶炼厂',
    '医院',
    '染坊',
    '拾级人家',
    '临水学堂',
    '青篱堆肥院',
    '绫羽织坊',
    '岸边药楼',
    '护林人',
    '铁匠',
    '琉璃花窗坊',
    '淘金沙阁',
  ];
  const shuffled = (a) => {
    for (let j = a.length - 1; j > 0; j--) {
      const i = int(0, j);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  for (const name of shuffled([...deck])) {
    if (rows.flat().length >= (quiet ? 9 : rich ? 19 : 15)) break;
    plot(
      name,
      deck.indexOf(name) < 4 ? '商铺' : name === '拾级人家' ? '住宅' : name,
      deck.indexOf(name) < 4 || name === '护林人' ? 2 : 0,
    );
  }
  const colorCache = new Map();
  function mat(type, col, role = 'land') {
    const key = type + col + role;
    if (!colorCache.has(key)) {
      colorCache.set(key, recipes.length);
      recipes.push([
        'view:' + type,
        {},
        {},
        [[-1, [col]]],
        'model',
        true,
        +(role === 'road'),
        role,
      ]);
    }
    return colorCache.get(key);
  }
  const grass = ['729550', '678947', '82a355', '76964d'].map((c) => mat('grass', c)),
    rock = ['858077', '746e65', '898679'].map((c) => mat('stone_brick', c));
  const earth = mat('earth', '845e40'),
    jade = mat('water', pick(['408e88', '488d87', '428887'])),
    bed = mat('ground', '385e59');
  const wood = mat('spruce_log', '67412e'),
    lamp = mat('lantern', 'ffc460'),
    rail = mat('spruce_planks', '925c32');
  const pave = mat('paving', 'ada697', 'road'),
    rim = mat('stone_brick', '88837a', 'road'),
    plank = mat('spruce_planks', '926241', 'road');
  const dust = mat('ground', 'a07951', 'road'),
    sand = mat('ground', 'b39770', 'road'),
    gravel = mat('paving', '908877', 'road');
  const plain = new Map(),
    live = new Map(),
    ranges = new Map(),
    events = [],
    ops = [],
    routes = [],
    roadSteps = [[], [], [], [], []];

  function add(map, k, v) {
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  }
  const fixed = new Int32Array(A * H).fill(-1);
  function paint(k, id) {
    fixed[k] = id;
  }
  function start(k, id) {
    live.set(k, [id, 0]);
  }
  function end(k) {
    const pair = live.get(k);
    if (!pair) throw Error('空格重复移除');
    const [id, birth] = pair;
    if (!ranges.has(id)) ranges.set(id, [[], [], []]);
    const r = ranges.get(id);
    r[0].push(k);
    r[1].push(birth);
    r[2].push(ops.length);
    live.delete(k);
  }
  function del(k) {
    ops.push(k);
    end(k);
  }
  function put(k, id) {
    if (live.has(k) || fixed[k] !== -1) throw Error('方块冲突 ' + k);
    ops.push(k);
    live.set(k, [id, ops.length]);
  }
  const detailIds = new Map();
  const field = uid(),
    ridge = uid(),
    summit = opt.terrain === 'gorge' ? 32 : opt.terrain === 'lake' ? 13 : 22;
  const summits = Array.from({ length: 12 }, (_, i) => [
    int(0, W - 1),
    i % 2 ? int(D - 19, D) : int(0, 19),
    int(10, 28),
    int(5, summit),
  ]);
  const patch = (x, z) =>
    sin(x * 0.121 + z * 0.073 + field) +
    cos(z * 0.172 - x * 0.07 + phase) +
    0.37 * sin(x * 0.38 + z * 0.31 + second);
  for (let x = 0; x < W; x++)
    for (let z = 0; z < D; z++) {
      const c = x + W * z,
        [north, south] = banks[x],
        side = z >= south,
        t = side ? z - south : north - z;
      if (min(x, W - 1 - x) + min(z, D - 1 - z) < 7 && !occupied[c] && !pads.has(c)) continue;
      if (t < 0) {
        for (let y = 0; y <= 3; y++) paint(c + y * A, y === 3 ? jade : bed);
        heights[c] = 3;
        continue;
      }
      const road = lanes.has(c) || links.has(c);
      let height = 9;
      if (!lanes.has(c)) {
        const hill = max(
          ...summits.map(([u, v, r, h]) => max(0, 1 - Math.hypot(u - x, v - z) / r) * h),
        );
        height =
          links.get(c) ??
          pads.get(c) ??
          round(
            9 +
              min(1, max(0, (t - 5) / 10)) *
                (3 + patch(x, z) * 1.5 + hill + max(0, t - 32) * 0.095),
          );
      }
      height = min(height, 38);
      heights[c] = height;
      for (let y = 0; y < height; y++)
        paint(c + y * A, t < 1 || height - y < 4 ? rock[(x + z + y) % 3] : earth);
      const k = c + height * A;
      if (road && !occupied[c]) {
        const isEdge = t === 0 || t === 5;

        const sequence = [
          pick(grass),
          isEdge ? null : dust,
          isEdge ? sand : gravel,
          side && t < 3 ? plank : gravel,
          isEdge ? rim : pave,
          isEdge ? rim : pave,
        ];
        if (rises.has(c)) {
          const stair = detail('stone_brick_stairs', {
            facing: 'south',
            half: 'bottom',
            shape: 'straight',
          })[rises.get(c)];
          sequence.fill(stair, 2);
        }
        start(k, sequence[0]);
        routes.push([c, height + 1]);
        for (let i = 1; i <= 5; i++)
          if (sequence[i] != null && sequence[i] !== sequence[i - 1])
            roadSteps[i - 1].push([k, sequence[i]]);
      } else paint(k, pick(grass));
    }
  // Use the pack's own rotated meshes and block states for the entrance.

  function detail(name, props = {}) {
    const key = name + JSON.stringify(props);
    if (!detailIds.has(key)) {
      const ids = Object.values(library)
        .flat()
        .flatMap((b) => b.groups)
        .find(([r]) => {
          const [n, state] = recipes[r[0]];
          return (
            n === 'minecraft:' + name && Object.entries(props).every(([k, v]) => state[k] === v)
          );
        })?.[0];
      if (!ids) throw Error('未找到构件 ' + key);
      detailIds.set(key, ids);
    }
    return detailIds.get(key);
  }
  function snapshots(p, level) {
    const b = library[p.model][level - 1],
      [dx, dy, dz] = b.d,
      [x, y, z] = p.pos,
      t = p.turn;
    const originZ = z + (p.land === 1 ? p.apron : 0);
    const pos = (u, v) =>
      t === 0
        ? [x + u, originZ + v]
        : t === 1
          ? [x + dz - 1 - v, z + u]
          : t === 2
            ? [x + dx - 1 - u, z + dz - 1 - v]
            : [x + v, z + dx - 1 - u];
    const cells = new Map();
    for (const [ids, keys] of b.groups)
      for (const j of keys) {
        const [X, Z] = pos(j % dx, floor(j / dx) % dz);
        const k = idx(X, y + floor(j / (dx * dz)), Z);
        cells.set(k, ids[t]);
      }
    if (p.land != null) {
      // Restore solid terrain markers only, never fill ordinary terrain
      // substitutions, pier clearances or the space under river houses.
      if (b.soil.length) {
        const stone = detail('stone_bricks')[0],
          base = detail('cobblestone')[0];
        for (const j of b.soil) {
          const [X, Z] = pos(j % dx, floor(j / dx) % dz),
            v = floor(j / (dx * dz));
          cells.set(
            idx(X, y + v, Z),
            v === 0 || (X * 7 + Z * 13 + v * 3) % 19 === 1 ? base : stone,
          );
        }
      }
      if (p.apron) {
        const inn = p.model === '酒馆',
          rise = inn ? 5 : 6;
        const stone = detail('stone_bricks')[t],
          trim = detail('stripped_jungle_log', { axis: 'y' })[t];
        const stair = detail('stone_brick_stairs', {
          facing: 'south',
          half: 'bottom',
          shape: 'straight',
        })[t];
        const light = detail('lantern', { hanging: 'false' })[t];
        // Work in blueprint coordinates; the three centre lanes meet the door at x=9.
        for (let r = 0; r < rise; r++) {
          for (let a = 7; a <= 11; a++) {
            const [X, Z] = pos(a, r - p.apron),
              edge = a === 7 || a === 11;
            for (let h = 0; h < r; h++) cells.set(idx(X, y + h, Z), stone);
            cells.set(idx(X, y + r, Z), edge ? stone : stair);
            if (edge) {
              cells.set(idx(X, y + r + 1, Z), trim);
              if (r === 0 || r === rise - 1) cells.set(idx(X, y + r + 2, Z), light);
            }
          }
        }
        // Add two low planted terraces to break up the exposed retaining wall.
        for (const sign of [-1, 1])
          for (let row = 0; row < 2; row++) {
            for (let q = 3; q <= (inn ? 7 : 5); q++) {
              const [X, Z] = pos(9 + sign * q, rise - p.apron - 2 + row);
              for (let h = 0; h <= row; h++) cells.set(idx(X, y + h, Z), stone);
              if ((q + row) % 4 !== 0)
                cells.set(idx(X, y + row + 1, Z), mat('leaves', row ? '71974c' : '599057', 'tree'));
            }
          }
      }
    }
    if (p.bank != null) {
      const [a, _, c] = b.door.find((q) => q[1] === 7),
        [X, Z] = pos(a, c),
        q = p.quay;
      if (abs(Z - q) > 4) throw Error('水宅门向 ' + p.name);
      p.door = [X, Z, q];
      for (let u = q + (p.bank ? -1 : 1); u !== Z; u += p.bank ? -1 : 1) {
        const k = idx(X, 9, u);
        if (!cells.has(k)) cells.set(k, plank);
        if (cells.has(k + A) || cells.has(k + 2 * A)) throw Error('门廊遮挡 ' + p.name);
      }
    }
    return cells;
  }
  // Extra river crossings have stairs on both banks, built along with the streets.
  const infrastructure = new Set();
  function supply(k, id, tier) {
    const c = k % A;
    if (occupied[c] || infrastructure.has(k) || live.has(k) || k < 0 || k >= fixed.length) return;
    infrastructure.add(k);
    if (fixed[k] !== -1) start(k, fixed[k]);
    fixed[k] = -1;
    roadSteps[tier - 1].push([k, id]);
  }
  for (const [i, [name, x, z, tier]] of crossings.entries()) {
    if (i === 1) continue;
    const [lo, hi] = banks[x];
    const rain = i === 0,
      stone = i === 2;
    const width = stone ? 2 : rain ? 2 : 1;
    let begin = z,
      end = z - 1;
    if (rain || stone) {
      const model = rain ? '雨桥' : '石阶渡河桥';
      const span = rain ? 35 : 8,
        n = rain ? 1 : max(1, floor((hi - lo - 12) / 8));
      begin = z - floor((n * span) / 2);
      end = begin + n * span - 1;
      for (let r = 0; r < n; r++) {
        const p = { model, turn: 1, pos: [x - (rain ? 3 : 1), rain ? 4 : 3, begin + r * span] };
        for (const [k, v] of snapshots(p, 1))
          supply(k, recipes[v][0] === 'minecraft:blue_stained_glass' ? plank : v, tier);
      }
    }
    for (let u = lo + 1; u < hi; u++) {
      if (u >= begin && u <= end) continue;
      const Y =
        rain || stone
          ? max(4, 9 - min(u - lo, hi - u))
          : 9 + min(3, floor(min(u - lo, hi - u) / 4));
      for (let a = x - width; a <= x + width; a++) {
        supply(idx(a, Y, u), stone ? rock[1] : plank, tier);
        if (abs(a - x) === width && (u - lo) % 5 === 1) {
          for (let h = 4; h < Y; h++) supply(idx(a, h, u), wood, tier);
          supply(idx(a, Y + 1, u), wood, tier);
          supply(idx(a, Y + 2, u), lamp, max(4, tier));
        }
      }
    }
  }
  // Sample actual wet rectangles, keeping the navigation channel and bridge approaches free.
  const boats = [];
  for (let i = 0; i < 110 && boats.length < 5; i++) {
    const model = pick(['柳渡乌篷船', '花灯双篷船', '锦行乌篷货船']),
      turn = pick([1, 3]),
      [w, h, d] = dims(model, turn);
    const x = int(4, W - w - 4),
      z = round(center(x + w / 2)) + int(-13, 8);
    if (
      crossings.some((b) => b[1] >= x - 8 && b[1] <= x + w + 7) ||
      boats.some(([a, b]) => abs(x - a) < 22 && abs(z - b) < 11)
    )
      continue;
    let free = true;
    for (let a = x; a < x + w; a++)
      for (let u = z; u < z + d; u++)
        if (occupied[a + W * u] || heights[a + W * u] !== 3) free = false;
    if (!free) continue;
    boats.push([x, z]);
    for (const [k, v] of snapshots({ model, turn, pos: [x, 3, z] }, 1))
      supply(k, v, 3 + (boats.length % 2));
  }
  const blocked = new Set();
  for (let s = 0; s < 2; s++)
    for (let x = int(4, 10); x < W - 4; x += int(10, 17)) {
      const u = banks[x][s] + (s ? 5 : -5),
        c = x + u * W;
      if (mask.has(x) || links.has(c) || !lanes.has(c) || occupied[c]) continue;
      blocked.add(c);
      for (let y = 10; y < 13; y++) supply(idx(x, y, u), wood, 4);
      supply(idx(x, 13, u), lamp, 5);
    }
  const foliage = [
    ['365a41', '537946', '709549'],
    ['2c5644', '387455', '6a9c59'],
    ['557846', '73974b', 'a7b55b'],
    ['a5634c', 'cf855b', 'edb476'],
    ['aa605b', 'dd8774', 'f3b098'],
  ];
  const treeRoots = [];
  function grow(x, y, z, small = false, temporary = false) {
    const tall = small ? int(5, 6) : int(5, 9),
      palette = pick(random() < 0.16 ? foliage.slice(3) : foliage.slice(0, 3));
    const set = new Map(),
      role = temporary ? 'woodlot' : 'tree';
    for (let j = 0; j < tall; j++) set.set(idx(x, y + j, z), mat('spruce_log', '6b462b', role));
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        for (let v = -2; v <= 2; v++) {
          if (i * i + j * j + v * v > int(4, small ? 5 : 8)) continue;
          const k = idx(x + i, y + tall + v, z + j);
          if (!set.has(k) && k < fixed.length)
            set.set(k, mat('leaves', palette[max(0, min(2, v + 1))], role));
        }
    return set;
  }
  for (let i = 0; i < 6400; i++) {
    const x = int(3, W - 4),
      z = int(3, D - 4),
      c = x + z * W,
      y = heights[c];
    if (
      y < 9 ||
      y > 40 ||
      lanes.has(c) ||
      links.has(c) ||
      pads.has(c) ||
      treeRoots.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 19)
    )
      continue;
    let ok = true;
    for (let a = x - 2; a <= x + 2 && ok; a++)
      for (let b = z - 2; b <= z + 2; b++) {
        const u = a + b * W;
        if (occupied[u] || lanes.has(u) || links.has(u) || heights[u] < 4 || heights[u] > y + 3)
          ok = false;
      }
    if (!ok) continue;
    treeRoots.push([x, z]);
    for (const [k, id] of grow(x, y + 1, z)) if (fixed[k] === -1) paint(k, id);
  }
  // Low rocky reed beds between houses, never across bridge corridors.
  for (let x = 2; x < W - 2; x++)
    for (let side = 0; side < 2; side++) {
      if (mask.has(x)) continue;
      const depth = round(3 + 2 * cos(x * 0.24 + phase) + sin(x * 0.6 + side));
      for (let u = 1; u <= depth; u++) {
        const c = x + W * (banks[x][side] + (side ? -u : u));
        if (occupied[c] || heights[c] !== 3 || infrastructure.has(c + 4 * A)) continue;
        paint(c + 4 * A, pick(rock));
        if (random() < 0.57)
          paint(c + 5 * A, mat('leaves', pick(['86a142', '627f37', '9ead62']), 'tree'));
      }
    }
  const residential =
    lots
      .filter((p) => p.bank === hall.land && p.job === '住宅')
      .sort((a, b) => abs(a.pos[0] - hall.pos[0]) - abs(b.pos[0] - hall.pos[0]))[0] ||
    lots.find((p) => p.job === '住宅');
  if (!residential) throw Error('无水宅');
  const ordered = [hall, inn, residential, farm, eat, bridge];
  const remaining = lots.filter((p) => !ordered.includes(p));
  for (const p of remaining)
    p.priority =
      abs(p.pos[0] + p.d[0] / 2 - mainX) * 0.6 + random() * 43 + (p.job === '小居' ? -50 : 0);
  ordered.push(...remaining.sort((a, b) => a.priority - b.priority));
  for (const [i, p] of ordered.entries()) {
    p.id = i;
    p.born = i < 6 ? 1 : min(5, 2 + floor(((i - 6) * 3.36) / remaining.length));
    p.lvl = 0;
    p.tree = [];
    p.clear = [];
    p.cut = [];
    p.fill = [];
    p.current = new Map();
    if (p.wet) continue;
    const [x, y, z] = p.pos,
      [w, h, d] = p.d;
    // Local hummocks and pits become a level building platform in the first work order.
    for (let a = x; a < x + w; a++)
      for (let u = z; u < z + d; u++) {
        const v = sin((a - x) * 0.55 + phase) + cos((u - z) * 0.42 + woods);
        if (v > 1.1) {
          for (let j = 0; j < (v > 1.7 ? 2 : 1); j++) {
            const k = idx(a, y + j, u);
            start(k, pick(grass));
            p.cut.push(k);
          }
        } else if (v < -0.85) {
          const k = idx(a, y - 1, u);
          fixed[k] = -1;
          p.fill.push(k);
        } else if (random() < 0.055) {
          const k = idx(a, y, u);
          start(k, mat('leaves', '849c47', 'woodlot'));
          p.clear.push(k);
        }
      }
    const roots = [];
    for (let j = 0; j < 45 && roots.length < max(1, round((w * d) / 105)); j++) {
      const a = int(x + 3, x + w - 4),
        u = int(z + 3, z + d - 4),
        k = idx(a, y, u);
      if (
        roots.some(([X, Z]) => (a - X) ** 2 + (u - Z) ** 2 < 26) ||
        live.has(k) ||
        fixed[k - A] < 0 ||
        live.has(k + 1) ||
        fixed[k + 1 - A] < 0
      )
        continue;
      const cells = grow(a, y, u, true, true);
      if ([...cells.keys()].some((c) => live.has(c))) continue;
      roots.push([a, u]);
      p.tree.push([k, k + 1, [...cells.keys()]]);
      for (const [cell, id] of cells) start(cell, id);
    }
    p.cut.sort((a, b) => b - a);
  }
  function step(p, tier) {
    if (p.lvl === library[p.model].length) return;
    const next = snapshots(p, p.lvl + 1),
      first = ops.length,
      forest = [];
    let dig = first;
    if (!p.lvl) {
      for (const [root, stand, keys] of p.tree) {
        forest.push([root, stand, ops.length, keys.length]);
        keys.forEach(del);
      }
      p.clear.forEach(del);
      dig = ops.length;
      p.cut.forEach(del);
    } else {
      const changed = [];
      for (const [k, v] of p.current) if (next.get(k) !== v) changed.push(k);
      changed.sort((a, b) => b - a).forEach(del);
    }
    const remove = ops.length - first;
    if (!p.lvl) for (const k of p.fill) put(k, earth);
    const build = ops.length;
    for (const k of [...next.keys()].sort((a, b) => a - b)) {
      if (p.current.get(k) === next.get(k)) continue;
      if (fixed[k] !== -1) {
        if (!p.wet || floor(k / A) > (p === bridge ? 9 : 3)) throw Error('地基冲突 ' + p.name);
        const id = fixed[k];
        fixed[k] = -1;
        if (id !== next.get(k)) {
          start(k, id);
          del(k);
        }
      }
      put(k, next.get(k));
    }
    p.current = next;
    p.lvl++;
    if (ops.length > first)
      events.push({
        id: p.id,
        tier,
        level: p.lvl,
        first,
        last: ops.length,
        remove,
        forest,
        dig,
        build,
        wet: !!p.wet,
      });
  }
  for (let tier = 1; tier <= 5; tier++) {
    step(hall, tier);
    for (const p of ordered.slice(1)) if (p.born === tier) step(p, tier);
    const first = ops.length,
      edges = [];
    roadSteps[tier - 1].sort(([k], [j]) => (k % W) - (j % W) || k - j);
    for (const [k, id] of roadSteps[tier - 1]) {
      if (live.has(k)) del(k);
      put(k, id);
      edges.push(ops.length);
    }
    events.push({
      road: true,
      id: -1,
      tier,
      level: tier,
      first,
      last: ops.length,
      edges,
      remove: 0,
    });
    for (let run = 0; run < 2; run++)
      for (const p of ordered.slice(1)) if (p.born < tier && p.lvl < tier) step(p, tier);
  }
  const groups = [];
  for (const [k, [id, birth]] of live) {
    if (!ranges.has(id)) ranges.set(id, [[], [], []]);
    const r = ranges.get(id);
    r[0].push(k);
    r[1].push(birth);
    r[2].push(9999999);
  }
  for (let i = 0; i < fixed.length; i++) if (fixed[i] >= 0) add(plain, fixed[i], i);
  for (const [id, keys] of plain) groups.push([id, keys]);
  for (const [id, r] of ranges) groups.push([id, ...r]);
  const places = ordered.map(
    ({ id, name, pos, turn, job, bank, door, d, born, apron, land, gate }) => ({
      id,
      name,
      pos,
      turn,
      job,
      bank,
      door,
      d,
      born,
      apron,
      land,
      gate,
    }),
  );
  return {
    id: 'feng',
    title:
      pick(['沱江', '石溪', '青岚', '云渡', '落霞', '翠微', '烟溪', '枫溪', '长汀', '锦江']) +
      pick(['古渡', '灯市', '水寨', '溪口', '桥市', '小镇', '南埠', '石湾']),
    d: [W, H, D],
    water: 3,
    yaw: 0.52,
    pitch: 0.69,
    places,
    events,
    ops,
    groups,
    routes,
    banks,
    crossings,
    boats,
    count,
    seed,
    trees: treeRoots.length,
    center: [mainX, mid],
  };
}
