// SPDX-License-Identifier: GPL-3.0-only
// Each model is built once from block state. No resource pack is required.
const geo = [],
  recipes = [];
recipes.geo = geo;
const variants = new Map(),
  shapes = new Map();
const dyes = {
  light_gray: 'a29c99',
  light_blue: '65b2cc',
  white: 'efede1',
  gray: '484b50',
  black: '252733',
  red: 'b83023',
  orange: 'dc742b',
  yellow: 'e9bb32',
  lime: '89af48',
  green: '596b33',
  cyan: '207e85',
  blue: '354b95',
  purple: '733b9d',
  brown: '764432',
  magenta: 'ad407d',
  pink: 'eb929a',
};
const woods = {
  dark_oak: '573d2a',
  oak: 'b28b55',
  spruce: '795235',
  birch: 'd7bc86',
  jungle: 'ab7250',
  cherry: 'e8b4ac',
  acacia: 'b65b39',
  mangrove: '853d38',
  bamboo: 'cea63d',
  warped: '2c7370',
  crimson: '793750',
  pale_oak: 'd7cdbb',
};
const named = {
  cyan_brick_extra: '3c5768',
  gray_brick_extra: '474b56',
  cobblestone_extra: '626572',
  blue_brick_extra: '335a73',
  paper_extra: 'e6dbc6',
  white_paper_extra: 'f7f2e4',
  cream_bricks: 'e7c89a',
  beige_bricks: 'ddbd92',
  roan_bricks: 'a95943',
  brown_bricks: '925743',
  red_terracotta: '9e4633',
  orange_terracotta: 'b76139',
  white_terracotta: 'dac0ae',
  terracotta: 'ae6951',
  red_sandstone: 'bf7035',
  sandstone: 'd9bf82',
  sand: 'e1d194',
  clay: '9fabb8',
  grass_block: '81a24f',
  stone: '8b8986',
  stone_bricks: '85857f',
  stone_brick: '85857f',
  light: 'f4be66',
  torch: 'ffce56',
  gold_block: 'f5be34',
  melon: '8fa339',
  pumpkin: 'd3761b',
  hay_block: 'c9a03f',
  smooth_stone: 'aba8a1',
  coarse_dirt: '835c3c',
  packed_mud: '916f57',
  soul_sand: '654132',
  granite: 'a57162',
  red_nether_bricks: '712324',
  nether_bricks: '432932',
  bricks: 'a56b55',
  glass: 'a9d5d6',
  snow: 'f2f8fc',
  sea_lantern: 'dbfff1',
  glowstone: 'ffc267',
  bookshelf: '8f6542',
  marker: '875537',
};
const shortId = (id) =>
  String(id ?? '')
    .split(':')
    .at(-1);
function materialColor(id) {
  const n = shortId(id);
  if (Object.hasOwn(named, n)) return named[n];
  if (/flowering_azalea|cherry_leaves|pink_petals/.test(n)) return 'ea9e9d';
  if (/leaves|grass|fern|lily_pad|vine|moss|cactus/.test(n)) return '598542';
  if (/deepslate|blackstone|coal|basalt|obsidian/.test(n)) return '393942';
  if (/mud_brick|rooted_dirt|farmland|dirt|soul_soil/.test(n)) return '8d6347';
  if (/sandstone|sand_|end_stone|cream|beige/.test(n)) return 'dec58e';
  if (/quartz|diorite|calcite|snow|paper/.test(n)) return 'e7e3da';
  if (/water|ice|prismarine/.test(n)) return '50969b';
  if (/copper/.test(n)) return /oxidized|weathered/.test(n) ? '559a82' : 'b56d50';
  if (/torch|lantern|lamp|(?:^|_)light$|shroomlight|lava|fire/.test(n)) return 'ffbc52';
  if (/iron|metal|anvil|chain|rail|hopper|cauldron/.test(n)) return '72777c';
  if (/chest|barrel|crafting_table|composter/.test(n)) return 'a27343';
  for (const [k, c] of Object.entries(woods))
    if (n.startsWith(k + '_') || n.startsWith('stripped_' + k + '_')) return c;
  for (const [k, c] of Object.entries(dyes)) if (n.startsWith(k + '_')) return c;
  if (/_brick|brick_/.test(n)) return /stone/.test(n) ? '817f7c' : '9b6252';
  if (/stone|andesite|gravel|furnace|cobble|tuff/.test(n)) return '858788';
  return '96836d';
}
const dirs = ['north', 'east', 'south', 'west'];
function vanilla(name, p, c, box) {
  const n = shortId(name),
    face = p.facing,
    upper = p.half === 'top',
    on = (v) => v === 'true' || v === 'tall' || v === 'low';
  const rot =
    (dir, turn = 0) =>
    (x, y, z, X, Y, Z, paint = c) => {
      let k = (dirs.indexOf(dir) + turn + 4) % 4;
      for (; k > 0; k--) [x, z, X, Z] = [16 - Z, x, 16 - z, X];
      box(x, y, z, X, Y, Z, paint);
    };
  const ob = rot(face || 'north');
  if (n === 'hopper') {
    box(0, 10, 0, 16, 16, 16, '494948');
    box(3, 4, 3, 13, 10, 13, '464648');
    if (!face || face === 'down') box(6, 0, 6, 10, 4, 10, '37373a');
    else ob(6, 4, 0, 10, 8, 4, '37373a');
  } else if (n === 'brewing_stand') {
    for (const [x, z] of [
      [1, 8],
      [9, 8],
      [5, 1],
    ])
      box(x, 0, z, x + 6, 2, z + 6, '5b5a53');
    box(7, 0, 7, 9, 14, 9, 'cc8b28');
    box(4, 5, 7, 12, 7, 9, '7a5642');
  } else if (n === 'lightning_rod' && (face === 'up' || face === 'down')) {
    const cap = face === 'up' ? 12 : 0;
    box(7, 0, 7, 9, 16, 9, 'ac5a37');
    box(6, cap, 6, 10, cap + 4, 10, 'cf7751');
  } else if (n.endsWith('_slab')) {
    box(0, p.type === 'top' ? 8 : 0, 0, 16, p.type === 'bottom' ? 8 : 16, 16, c);
  } else if (n.endsWith('_stairs')) {
    const y = upper ? 0 : 8;
    ob(0, 8 - y, 0, 16, 16 - y, 16);
    const left = p.shape?.endsWith('left'),
      x = left ? 0 : 8;
    if (p.shape?.startsWith('outer')) ob(x, y, 0, x + 8, y + 8, 8);
    else {
      ob(0, y, 0, 16, y + 8, 8);
      if (p.shape?.startsWith('inner')) ob(x, y, 8, x + 8, y + 8, 16);
    }
  } else if (n.endsWith('_fence_gate')) {
    for (let x of [0, 13]) ob(x, 3, 6.5, x + 3, 16, 9.5);
    for (let y of [5, 12])
      if (on(p.open)) {
        for (let x of [0, 13]) ob(x, y, 8, x + 3, y + 3, 16);
      } else ob(3, y, 7, 13, y + 3, 9);
  } else if (n.endsWith('_fence') || n.endsWith('_wall') || n.endsWith('pane') || n === 'iron_bars') {
    const f = n.endsWith('_fence'),
      wall = n.endsWith('_wall'),
      r = f ? 2 : wall ? 4 : 1;
    if (!wall || p.up !== 'false') box(8 - r, 0, 8 - r, 8 + r, 16, 8 + r, c);
    for (const d of dirs)
      if (on(p[d])) {
        if (f) for (const y of [6, 12]) rot(d)(7, y, 0, 9, y + 3, 8);
        else rot(d)(wall ? 5 : 7, 0, 0, wall ? 11 : 9, wall && p[d] === 'low' ? 13 : 16, 8);
      }
  } else if (n.endsWith('_trapdoor')) {
    if (on(p.open)) ob(0, 0, 13, 16, 16, 16);
    else ob(0, upper ? 13 : 0, 0, 16, upper ? 16 : 3, 16);
  } else if (n.endsWith('_door')) {
    if (!on(p.open)) ob(0, 0, 13, 16, 16, 16);
    else {
      const x = p.hinge === 'right' ? 13 : 0;
      ob(x, 0, 0, x + 3, 16, 16);
    }
  } else if (n.endsWith('_button') || n === 'lever') {
    if (p.face === 'floor') ob(5, 0, 6, 11, 2, 10);
    else if (p.face === 'ceiling') ob(5, 14, 6, 11, 16, 10);
    else ob(5, 6, 14, 11, 10, 16);
  } else if (n.endsWith('_bed')) {
    ob(0, 3, 0, 16, 9, 16);
    if (p.part === 'head') ob(1, 9, 1, 15, 10, 7, 'f3e9dd');
    const z = p.part === 'head' ? 0 : 13;
    for (const x of [0, 13]) ob(x, 0, z, x + 3, 3, z + 3, '7a502e');
  } else if (n === 'lantern' || n === 'soul_lantern') {
    const y = on(p.hanging) ? 3 : 0;
    box(4, y, 4, 12, y + 10, 12, c);
    box(5, y + 10, 5, 11, y + 12, 11, '4a4038');
    box(7, y + 12, 7, 9, y + 13, 9, '58432d');
  } else if (n === 'ladder') {
    for (const x of [1, 13]) ob(x, 0, 14, x + 2, 16, 16, '986432');
    for (let y = 1; y < 16; y += 4) ob(3, y, 14, 13, y + 1.5, 16, 'b28b55');
  } else if (n === 'chain' || n === 'end_rod' || n === 'bamboo') {
    const axis =
      n === 'end_rod' ? { east: 'x', west: 'x', north: 'z', south: 'z' }[face] || 'y' : p.axis || 'y';
    const [x, y, z] = ['x', 'y', 'z'].map((a) => (axis === a ? 0 : 7));
    box(x, y, z, 16 - x, 16 - y, 16 - z, n === 'bamboo' ? '8da641' : c);
  } else if (n.includes('chest') || n === 'barrel') {
    box(0.5, 0, 0.5, 15.5, 14, 15.5, c);
    ob(7, 6, 0, 9, 10, 1, 'd8b46b');
  } else if (n === 'chiseled_bookshelf') {
    ob(0, 0, 1, 16, 16, 16, '875c38');
    for (let i = 0; i < 6; i++)
      if (on(p['slot_' + i + '_occupied'])) {
        const x = 1 + 5 * (i % 3),
          y = i < 3 ? 9 : 1;
        ob(x, y, 0, x + 4, y + 6, 1, ['884f34', '487578', 'da9545'][i % 3]);
      }
  } else if (
    n.endsWith('_carpet') ||
    n.includes('pressure_plate') ||
    n === 'lily_pad' ||
    n.endsWith('rail') ||
    n === 'snow'
  ) {
    ob(0, 0, 0, 16, n === 'snow' ? Math.min(16, Number(p.layers || 1) * 2) : 1, 16);
  } else if (n.endsWith('_sign') || n.endsWith('_banner')) {
    if (n.includes('wall')) ob(0, 3, 14, 16, 13, 16);
    else {
      box(0, 5, 7, 16, 14, 9, c);
      box(7, 0, 7, 9, 5, 9, c);
    }
  } else if (n.endsWith('torch')) {
    if (face) ob(7, 3, 10, 9, 12, 13, 'fdbb46');
    else box(7, 0, 7, 9, 11, 9, 'e4ad55');
  } else if (n === 'flower_pot' || n.startsWith('potted_')) {
    box(5, 0, 5, 11, 6, 11, 'a25c3d');
    if (n !== 'flower_pot') {
      box(7, 6, 7, 9, 11, 9, '547344');
      box(5, 10, 5, 11, 15, 11, /rose|poppy|tulip/.test(n) ? 'c54e3a' : '819448');
    }
  } else if (
    /grass$|fern$|flower$|sapling$|tulip|poppy|dandelion|wheat$|bush$/.test(n) &&
    n !== 'seagrass'
  ) {
    box(7, 0, 7, 9, 9, 9, '639047');
    box(3, 6, 4, 13, 14, 12, /dandelion|wheat/.test(n) ? 'deaf35' : /tulip|poppy/.test(n) ? 'da5848' : c);
  } else if (n === 'water' || n === 'lava') box(0, 0, 0, 16, 15, 16, c);
  else if (n === 'scaffolding') {
    box(0, 13, 0, 16, 16, 16, 'b59457');
    for (const x of [0, 14]) for (const z of [0, 14]) box(x, 0, z, x + 2, 13, z + 2, '917034');
  } else return false;
  return true;
}
function geometryFor(name, p, m) {
  const colors = [],
    faces = [];
  function surface(a, b, c, hex, tri = false) {
    let k = colors.indexOf(hex);
    if (k === -1) {
      k = colors.length;
      colors.push(hex);
    }
    const points = [...a, ...b, ...c].map((x) => x / 16);
    if (points.every(Number.isFinite)) faces.push([k, ...points, ...(tri ? [1] : [])]);
  }
  const box = (x, y, z, X, Y, Z, c) => {
    if (!(X > x && Y > y && Z > z)) return;
    surface([x, y, z], [X, y, z], [x, y, Z], c);
    surface([x, Y, z], [x, Y, Z], [X, Y, z], c);
    surface([x, y, z], [x, y, Z], [x, Y, z], c);
    surface([X, y, z], [X, Y, z], [X, y, Z], c);
    surface([x, y, z], [x, Y, z], [X, y, z], c);
    surface([x, y, Z], [X, y, Z], [x, Y, Z], c);
  };
  const api = {
    box,
    color: materialColor,
    quad: (a, b, c, h) => surface(a, b, c, h),
    tri: (a, b, c, h) => surface(a, b, c, h, true),
    vanilla: (n, s, c) => {
      if (!vanilla(n, s, c, box)) box(0, 0, 0, 16, 16, 16, c);
    },
  };
  let matched = name.startsWith('minecraft:')
    ? vanilla(name, p, materialColor(name), box)
    : globalThis.buildOrnament(name, p, m, api);
  if (!matched || !faces.length)
    return [
      [[-1, [materialColor(Object.values(m)[0] || name)]]],
      !matched && !name.startsWith('minecraft:') ? 'proxy' : 'cube',
    ];
  const k = JSON.stringify(faces);
  if (!shapes.has(k)) {
    shapes.set(k, geo.length);
    geo.push(faces);
  }
  return [[[shapes.get(k), colors]], 'shape'];
}
function stateKey(b) {
  return JSON.stringify(Object.entries(b).sort(([x], [y]) => x.localeCompare(y)));
}
function recipeFor(st, materials) {
  const name = String(st.Name),
    p = st.Properties || {},
    m = materials || {};
  if (
    /:(?:air|structure_void|void_air|cave_air|light|barrier|blocksubstitution|blockairsubstitution|blocktagsubstitution)$/.test(
      name,
    )
  )
    return -3;
  if (name === 'minecolonies:blockminecoloniesrack' && p.variant === 'blockrackair') return -3;
  if (name === 'structurize:blocksolidsubstitution') return -1;
  if (name === 'structurize:blockfluidsubstitution') return -2;
  const key = name + '|' + stateKey(p) + '|' + stateKey(m);
  if (variants.has(key)) return variants.get(key);
  if (recipes.length >= 60000) throw new Error('方块种类过多，请重新分批导入');
  const id = recipes.length,
    [parts, mode] = geometryFor(name, p, m);
  recipes.push([name, p, m, parts, mode]);
  variants.set(key, id);
  return id;
}
