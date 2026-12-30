// SPDX-License-Identifier: GPL-3.0-only
// Procedural approximations for blueprint previews. Units are sixteenths of a block.
// No game assets or baked model data. Local +Z is the direction of travel up a roof.
(() => {
  'use strict';

  const active = (v) => v === true || v === 'true';
  const axes = ['south', 'west', 'north', 'east'];
  function rotate([x, y, z], face) {
    switch (face) {
      case 'north':
        return [16 - x, y, 16 - z];
      case 'east':
        return [z, y, 16 - x];
      case 'west':
        return [16 - z, y, x];
      case 'up':
        return [x, z, 16 - y];
      case 'down':
        return [x, 16 - z, y];
      default:
        return [x, y, z];
    }
  }
  function tone(hex, f) {
    const n = parseInt(hex, 16);
    return [16, 8, 0]
      .map((s) =>
        Math.min(255, Math.round(((n >>> s) & 255) * f))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  }
  function cuboid(api, transform) {
    return (x0, y0, z0, x1, y1, z1, paint) => {
      const a = transform([x0, y0, z0]),
        b = transform([x1, y1, z1]);
      const lo = a.map((v, i) => Math.min(v, b[i]));
      const hi = a.map((v, i) => Math.max(v, b[i]));
      if (lo.every((v, i) => v < hi[i])) api.box(...lo, ...hi, paint);
    };
  }
  const oriented = (api, face) => cuboid(api, (a) => rotate(a, face));

  // A roof is a continuous folded skin. The low and high halves share the
  // same 8-unit break. A valley takes the higher of two planes, a hip the lower.
  function slope(api, kind, p, clay, board) {
    const start = kind === 'shingle_flat' ? 8 : 0;
    const rise = kind === 'shingle' ? 16 : 8;
    const shape = p.shape || 'straight';
    const inner = shape.startsWith('inner'),
      outer = shape.startsWith('outer');
    const left = shape.endsWith('left'),
      flip = p.half === 'top';
    const at = (x, z) => {
      const side = left ? x : 16 - x;
      const run = inner ? Math.max(side, z) : outer ? Math.min(side, z) : z;
      return start + (run * rise) / 16;
    };
    const point = (x, z, h) => rotate([x, flip ? 16 - h : h, z], p.facing);
    const tri = (a, b, c, color) => (flip ? api.tri(a, c, b, color) : api.tri(a, b, c, color));
    const quad = (a, b, c, color) => (flip ? api.quad(a, c, b, color) : api.quad(a, b, c, color));
    const corners = [
      [0, 0],
      [0, 16],
      [16, 16],
      [16, 0],
    ];
    const upper = corners.map(([x, z]) => point(x, z, at(x, z)));
    const lower = corners.map(([x, z]) => point(x, z, Math.max(0, at(x, z) - 2.5)));
    if (inner || outer) {
      const i = left ? 0 : 1,
        j = i + 1,
        k = i + 2,
        l = (i + 3) % 4;
      tri(upper[i], upper[j], upper[k], clay);
      tri(upper[i], upper[k], upper[l], clay);
      tri(lower[i], lower[k], lower[j], board);
      tri(lower[i], lower[l], lower[k], board);
    } else {
      quad(upper[0], upper[1], upper[3], clay);
      quad(lower[0], lower[3], lower[1], board);
      // Narrow glazed channels on the exposed plane. End flush with each course.
      for (const x of [2, 6, 10, 14]) {
        const h = (z) => Math.min(16, at(x, z) + 0.055);
        const end = rise + start === 16 ? 15.84 : 16;
        quad(point(x, 0, h(0)), point(x, end, h(end)), point(x + 0.32, 0, h(0)), tone(clay, 0.86));
      }
    }
    // Close all four cut edges, including triangular ends of the tapered eave.
    const side = tone(clay, 0.82);
    for (let i = 0; i < 4; ++i) {
      const j = (i + 1) % 4;
      if (at(...corners[i]) > 0) tri(upper[i], lower[i], upper[j], side);
      if (at(...corners[j]) > 0) tri(upper[j], lower[i], lower[j], side);
    }
  }

  // Each ridge arm has a shallow apron with a raised crown above it.
  function ridge(api, p, clay, wood) {
    const box = oriented(api, p.facing);
    const r = p.shape;
    if (r === 'top') {
      box(0, 0, 0, 16, 2, 16, wood);
      box(0, 2, 0, 16, 6, 16, clay);
      return;
    }
    const two = r === 'two_way' || !r;
    const tee = r === 'three_way',
      cross = r === 'four_way';
    box(0, 0, 0, 16, 1.5, 16, wood);
    const z0 = two || cross ? 0 : 4;
    box(2, 1.5, z0, 14, 3, 16, clay);
    box(5, 3, z0, 11, 6, 16, tone(clay, 1.04));
    if (tee || cross || r === 'curved') {
      const right = r === 'curved' ? 8 : 16;
      box(0, 1.5, 2, 2, 3, 14, clay);
      if (right === 16) box(14, 1.5, 2, 16, 3, 14, clay);
      if (z0 > 0) box(2, 1.5, 2, Math.min(right, 14), z0, clay);
      box(0, 3, 5, 5, 6, 11, clay);
      if (right === 16) box(11, 3, 5, 16, 6, 11, clay);
    }
    if (r === 'one_way') {
      box(2, 1.5, 0, 14, 3, 4, clay);
      box(4, 3, 0, 12, 6.5, 4, clay);
      box(5, 6.5, 0, 11, 8, 2, clay);
    }
  }

  function panel(api, p, wood, trim) {
    // A closed panel lies flat. When opened it rests against the side opposite facing.
    const top = p.half === 'top',
      open = active(p.open);
    const box = cuboid(api, ([x, y, z]) =>
      rotate(open ? [x, y, z] : [x, top ? 16 - z : z, top ? y : 16 - y], p.facing),
    );
    const type = p.type || 'full';
    const bar = (x, y, w, h) => box(x, y, 0, x + w, y + h, 2.5, wood);
    const frame = (t) => {
      bar(0, 0, 16, t);
      bar(0, 16 - t, 16, t);
      bar(0, t, t, 16 - 2 * t);
      bar(16 - t, t, t, 16 - 2 * t);
    };
    if (type === 'vertical_bars' || type === 'horizontal_bars') {
      const horizontal = type === 'horizontal_bars';
      for (const u of [1, 7, 13]) horizontal ? bar(0, u, 16, 2) : bar(u, 0, 2, 16);
    } else if (type === 'slot') {
      bar(0, 0, 16, 9);
      bar(0, 9, 3, 3);
      bar(13, 9, 3, 3);
      bar(0, 12, 16, 4);
    } else if (type === 'roundel' || type === 'porthole') {
      frame(3);
      for (const x of [3, 11]) for (const y of [3, 11]) bar(x, y, 2, 2);
    } else if (type === 'waffle' || type === 'coffer') {
      frame(2);
      bar(7, 2, 2, 12);
      bar(2, 7, 5, 2);
      bar(9, 7, 5, 2);
      if (type === 'coffer') box(1, 1, 0.5, 15, 15, 2, trim);
    } else if (type === 'port_manteau') {
      bar(0, 7, 16, 3);
      for (const x of [2, 7, 12]) box(x, 6, 1, x + 2, 11, 4, trim);
    } else if (type.includes('striped')) {
      const horizontal = type.startsWith('horizont');
      for (let i = 0; i < 4; ++i) {
        const u = i * 4,
          d = i % 2 ? 2 : 2.65;
        if (horizontal) box(0, u, 0, 16, u + 4, d, wood);
        else box(u, 0, 0, u + 4, 16, d, wood);
      }
    } else if (type === 'moulding' || type === 'boss') {
      frame(2);
      box(2, 2, 0.4, 14, 14, 2, trim);
      if (type === 'boss') box(5, 5, 2, 11, 11, 3.5, wood);
    } else bar(0, 0, 16, 16);
  }

  function door(api, p, wood, trim) {
    const right = p.hinge === 'right';
    const box = cuboid(api, ([x, y, z]) =>
      rotate(active(p.open) ? (right ? [z, y, 16 - x] : [16 - z, y, x]) : [x, y, z], p.facing),
    );
    box(0, 0, 0, 2, 16, 3, wood);
    box(14, 0, 0, 16, 16, 3, wood);
    box(2, 0, 0.4, 14, 16, 2.6, trim);
    for (const y of [0, 14]) box(2, y, 0, 14, y + 2, 3, wood);
    if (p.half === 'upper' && p.type !== 'full') {
      for (const x of [5, 10]) box(x, 2, 0, x + 1, 14, 3, wood);
      box(2, 7, 0, 14, 8, 3, wood);
    } else if (p.half === 'lower') {
      const x = right ? 12 : 2;
      box(x, 10, 0, x + 2, 12, 3.6, 'ad8650');
    }
  }

  function paper(api, p, wood, paper, tiled) {
    const e = active(p.east),
      w = active(p.west);
    const n = active(p.north),
      s = active(p.south);
    function plane(box, a, b) {
      box(a, 0, 7, b, 2, 9, wood);
      box(a, 14, 7, b, 16, 9, wood);
      box(a, 2, 7.6, b, 14, 8.4, paper);
      const mid = (a + b) / 2;
      box(mid - 0.7, 2, 7, mid + 0.7, 14, 9, wood);
      if (tiled) box(a, 7.4, 6.9, b, 8.6, 9.1, wood);
      if (a === 0) box(0, 2, 7, 1, 14, 9, wood);
      if (b === 16) box(15, 2, 7, 16, 14, 9, wood);
    }
    if (e || w) plane(oriented(api, 'south'), w ? 0 : 7, e ? 16 : 9);
    if (n || s) plane(oriented(api, 'west'), n ? 0 : 7, s ? 16 : 9);
    if (!(e || w || n || s)) api.box(6.8, 0, 6.8, 9.2, 16, 9.2, wood);
  }

  function timber(api, name, p, wood, fill) {
    const box = oriented(api, p.facing);
    if (name === 'plain') {
      box(0, 0, 0, 16, 16, 16, fill);
      return;
    }
    const side = !['horizontal_plain', 'side_framed_horizontal'].includes(name);
    const cross = name.includes('crossed');
    const top = name !== 'down_gated' && name !== 'side_framed';
    const bottom = name !== 'up_gated' && name !== 'side_framed';
    const x = side ? 2 : 0,
      y0 = bottom ? 2 : 0,
      y1 = top ? 14 : 16;
    // Separate the inlay from the beams. Thin accents on the two broad sides
    // read as diagonal bracing without stacking a column of small cubes.
    if (bottom) box(0, 0, 0, 16, 2, 16, wood);
    if (top) box(0, 14, 0, 16, 16, 16, wood);
    if (side) {
      box(0, y0, 0, 2, y1, 16, wood);
      box(14, y0, 0, 16, y1, 16, wood);
    }
    box(x, y0, cross ? 0.25 : 0, 16 - x, y1, cross ? 15.75 : 16, fill);
    if (!cross) return;
    for (const z of [0, 16]) {
      const pt = (a, b) => rotate([a, b, z], p.facing);
      const brace = (a, b, c) => (z ? api.quad(a, b, c, wood) : api.quad(a, c, b, wood));
      if (name !== 'one_crossed_rl') brace(pt(2, 2), pt(4, 2), pt(12, 14));
      if (name !== 'one_crossed_lr') brace(pt(12, 2), pt(14, 2), pt(2, 14));
    }
  }

  function post(api, p, wood) {
    const type = p.type;
    // Heavy roof finials may carry a horizontal placement face. For timber
    // shafts and ordinary posts the facing determines the actual long axis.
    const finial = type === 'heavy' && active(p.conditional) && axes.includes(p.facing);
    const box = oriented(api, finial ? 'up' : p.facing);
    if (type === 'double' || type === 'quad') {
      for (const x of [3, 10])
        for (const y of type === 'quad' ? [3, 10] : [6.5]) box(x, y, 0, x + 3, y + 3, 16, wood);
    } else {
      const r = type === 'heavy' ? 4 : type === 'pinched' ? 1.5 : 2.25;
      if (finial) {
        box(4, 4, 0, 12, 12, 6, wood);
        box(5.5, 5.5, 6, 10.5, 10.5, 16, wood);
      } else box(8 - r, 8 - r, 0, 8 + r, 8 + r, 16, wood);
      if (type === 'pinched' || type === 'turned') {
        for (const z of [0, 13]) box(4, 4, z, 12, 12, z + 3, wood);
        if (type === 'turned') box(5, 5, 6, 11, 11, 10, wood);
      }
    }
  }

  function pillar(api, name, p, paint) {
    const base = p.column !== 'pillar_column' && p.column !== 'pillar_capital';
    const cap = p.column !== 'pillar_column' && p.column !== 'pillar_base';
    if (base) api.box(0, 0, 0, 16, 3, 16, paint);
    if (cap) api.box(0, 13, 0, 16, 16, 16, paint);
    const a = name === 'squarepillar' ? 2 : 3;
    api.box(a, base ? 3 : 0, a, 16 - a, cap ? 13 : 16, 16 - a, paint);
    if (name === 'blockypillar') api.box(2, 7, 2, 14, 9, 14, paint);
  }

  function light(api, name, frame, glow) {
    const inset = name === 'center_light' ? 2 : 1;
    // Emit the luminous core first so both renderers can identify paint slot 0.
    api.box(inset, 2, inset, 16 - inset, 14, 16 - inset, glow);
    for (const y of [0, 14]) api.box(0, y, 0, 16, y + 2, 16, frame);
    if (name !== 'horizontal_light' && name !== 'center_light') {
      for (const x of [0, 14]) for (const z of [0, 14]) api.box(x, 2, z, x + 2, 14, z + 2, frame);
    }
    if (name === 'horizontal_light' || name === 'fancy_light') api.box(0, 7, 0, 16, 9, 16, frame);
  }

  function barrel(api, face) {
    const box = oriented(api, face);
    box(1, 1, 0, 15, 15, 16, '865730');
    for (const z of [2, 12]) box(0.5, 0.5, z, 15.5, 15.5, z + 2, '4f4540');
  }

  function colony(api, name, p) {
    // Furniture, open timber gates, workstations and civic markers.
    const box = oriented(api, p.facing);
    if (name === 'gate_wood' || name === 'gate_iron') {
      const bars = oriented(
        api,
        active(p.open) ? axes[(axes.indexOf(p.facing) + (p.hinge === 'right' ? 1 : 3)) % 4] : p.facing,
      );
      const paint = name === 'gate_iron' ? '555961' : '5b3d2a';
      for (const x of [1, 7, 13]) bars(x, 0, 7, x + 2, 16, 9, paint);
      for (const y of [2, 12]) bars(0, y, 6.5, 16, y + 2, 9.5, paint);
    } else if (name === 'blockminecoloniesrack') {
      if (p.variant === 'blockrackair') return true;
      for (const x of [0, 14]) box(x, 0, 0, x + 2, 16, 16, '62462e');
      for (const y of [0, 7, 14]) box(2, y, 0, 14, y + 2, 16, '987149');
      if ((p.variant || '').includes('full')) {
        box(2, 2, 1, 14, 7, 15, '866442');
        box(2, 9, 1, 14, 14, 15, 'bf965d');
      }
    } else if (name === 'blockminecoloniesnamedgrave') {
      box(1, 0, 2, 15, 3, 14, '707176');
      box(3, 3, 5, 13, 15, 11, '939191');
      box(5, 7, 11, 11, 12, 11.25, '676668');
    } else if (name === 'colony_wall_banner' || name === 'colony_banner') {
      const wall = name === 'colony_wall_banner';
      const z = wall ? 1 : 8;
      if (!wall) box(7, 0, 7, 9, 16, 9, '764e2b');
      box(0, 14, z - 1, 16, 16, z + 1, '784f31');
      box(1, 1, z, 15, 14, z + 0.7, '90423a');
      box(6, 6, z + 0.7, 10, 11, z + 0.9, 'e0b25b');
    } else if (name === 'barrel_block') {
      barrel(api, 'up');
    } else if (name === 'blockwaypoint') {
      box(6, 0, 6, 10, 11, 10, '785333');
      box(1, 10, 7, 15, 15, 9, 'ab7844');
    } else if (name === 'blockconstructiontape') {
      box(0, 6, 7, 16, 9, 9, 'e9a63f');
      if (active(p.corner)) box(6, 0, 6, 10, 14, 10, '715842');
    } else if (name === 'composted_dirt') {
      box(0, 0, 0, 16, 15, 16, '644633');
    } else if (name === 'blockhutfield' || name === 'blockhutplantationfield') {
      box(7, 0, 7, 9, 16, 9, '714729');
      if (p.half !== 'lower') box(1, 4, 6, 15, 14, 10, 'b18a56');
    } else if (
      /^(blockhut|blockpostbox|blockstash)|quarry$/.test(name) ||
      name === 'decorationcontroller'
    ) {
      const mark = /guard|barrack|combat|archery/.test(name)
        ? '994430'
        : /farm|cowboy|florist|beekeeper|planter|shepherd/.test(name)
          ? '647144'
          : '536675';
      box(0, 0, 0, 16, 16, 14, '795239');
      box(0, 0, 14, 16, 16, 15.5, '9f724a');
      box(2, 2, 15.5, 14, 14, 15.8, mark);
      box(6, 5, 15.8, 10, 11, 16, 'd6b579');
    } else return false;
    return true;
  }

  const variants = {
    vanilla_slab_compat: 'oak_slab',
    vanilla_stairs_compat: 'oak_stairs',
    vanilla_fence_compat: 'oak_fence',
    vanilla_fence_gate_compat: 'oak_fence_gate',
    vanilla_wall_compat: 'stone_brick_wall',
    dark_brick_stair: 'brick_stairs',
    light_brick_stair: 'brick_stairs',
    dark_brick_slab: 'brick_slab',
    light_brick_slab: 'brick_slab',
  };
  const frames = new Set([
    'plain',
    'framed',
    'side_framed',
    'horizontal_plain',
    'side_framed_horizontal',
    'double_crossed',
    'one_crossed_rl',
    'one_crossed_lr',
    'up_gated',
    'down_gated',
  ]);

  globalThis.buildOrnament = function buildOrnament(name, props, mats, api) {
    const [mod, kind] = name.split(':');
    if (!kind) return false;
    const p = props || {};
    if (mod === 'structurize') {
      if (kind === 'blocksolidsubstitution') api.box(0, 0, 0, 16, 16, 16, '97856b');
      else if (kind === 'blockfluidsubstitution') api.box(0, 0, 0, 16, 15, 16, '488697');
      else if (!['blocksubstitution', 'blocktagsubstitution', 'blockairsubstitution'].includes(kind))
        return false;
      return true;
    }
    if (mod === 'minecolonies') return colony(api, kind, p);
    if (mod === 'yanxia') {
      const display = {
        timber_grille: 'gate_wood',
        iron_grille: 'gate_iron',
        shelf: 'blockminecoloniesrack',
      };
      return Object.hasOwn(display, kind) && colony(api, display[kind], p);
    }
    if (mod !== 'domum_ornamentum') return false;

    // Resolve by slot identifier. Tag order varies, especially in hand-edited scans.
    const slot = (key, fallback) => {
      const id = mats?.['minecraft:block/' + key] ?? mats?.['minecraft:' + key] ?? mats?.[key];
      return typeof id === 'string' && id.length ? api.color(id) : fallback;
    };
    const timberColor = slot('oak_planks', '9c734c');
    if (kind === 'shingle_slab') {
      ridge(api, p, slot('oak_planks', '50545d'), slot('dark_oak_planks', '775135'));
    } else if (['shingle', 'shingle_flat', 'shingle_flat_lower'].includes(kind)) {
      slope(api, kind, p, slot('clay', '535761'), timberColor);
    } else if (Object.hasOwn(variants, kind)) {
      api.vanilla('minecraft:' + variants[kind], p, timberColor);
    } else if (kind === 'panel' || kind === 'vanilla_trapdoors_compat' || kind === 'fancy_trapdoors') {
      panel(api, p, timberColor, slot('acacia_planks', tone(timberColor, 0.85)));
    } else if (kind === 'fancy_door' || kind === 'vanilla_doors_compat') {
      door(api, p, timberColor, slot('acacia_planks', tone(timberColor, 0.85)));
    } else if (kind === 'blockpaperwall' || kind === 'blocktiledpaperwall') {
      paper(api, p, timberColor, slot('dark_oak_planks', 'e7dcca'), kind === 'blocktiledpaperwall');
    } else if (frames.has(kind)) {
      timber(api, kind, p, timberColor, slot('dark_oak_planks', 'd6c3a1'));
    } else if (kind === 'post') {
      post(api, p, timberColor);
    } else if (kind.endsWith('pillar')) {
      pillar(api, kind, p, timberColor);
    } else if (kind.endsWith('_light')) {
      light(api, kind, timberColor, slot('glowstone', 'f9c267'));
    } else if (kind.startsWith('blockbarreldeco_')) {
      barrel(api, kind.endsWith('standing') ? 'up' : p.facing);
    } else if (kind.endsWith('_floating_carpet')) {
      api.box(0, 0, 0, 16, 1, 16, api.color('minecraft:' + kind.replace('_floating', '')));
    } else if (kind === 'architectscutter') {
      api.box(0, 0, 0, 16, 13, 16, '806045');
      api.box(0, 13, 0, 16, 15, 16, 'b08455');
      oriented(api, p.facing)(2, 15, 4, 13, 16, 12, 'cfbf9f');
    } else if (kind === 'dark_brick' || kind === 'light_brick') {
      api.box(0, 0, 0, 16, 16, 16, timberColor);
    } else if (kind.endsWith('_bricks') || kind.endsWith('_extra')) {
      api.box(0, 0, 0, 16, 16, 16, slot('oak_planks', api.color(name)));
    } else return false;
    return true;
  };
})();
