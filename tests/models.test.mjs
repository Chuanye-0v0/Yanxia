// SPDX-License-Identifier: GPL-3.0-only
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Load the public classic scripts in their browser order without a DOM dependency.
const context = vm.createContext({ innerWidth: 900, devicePixelRatio: 1 });
context.window = context;
for (const script of ['ornament', 'models', 'canvas', 'renderer']) {
  const source = readFileSync(new URL('../src/' + script + '.js', import.meta.url), 'utf8');
  vm.runInContext(source, context, { filename: script + '.js' });
}
const { geo, recipes, recipeFor, materialColor, scene } = vm.runInContext(
  '({geo, recipes, recipeFor, materialColor, scene})',
  context,
);

test('light dyes retain their pigment, and glowing materials retain a separate paint slot', () => {
  assert.equal(materialColor('minecraft:light_blue_wool'), '65b2cc');
  assert.equal(materialColor('minecraft:light_gray_concrete'), 'a29c99');
  const i = recipeFor(
    { Name: 'domum_ornamentum:center_light' },
    {
      'minecraft:block/wood': 'minecraft:spruce_planks',
      'minecraft:block/glowstone': 'minecraft:shroomlight',
    },
  );
  const [[, colors]] = recipes[i][3];
  assert.equal(colors[0], materialColor('minecraft:shroomlight'));
  assert.notEqual(colors[0], colors[1]);
});

test('empty rack cells disappear, unsupported names fall back to a visible cube', () => {
  assert.equal(
    recipeFor({
      Name: 'minecolonies:blockminecoloniesrack',
      Properties: { variant: 'blockrackair' },
    }),
    -3,
  );
  assert.equal(recipes[recipeFor({ Name: 'domum_ornamentum' })][4], 'proxy');
});

test('end rods span exactly their facing axis', () => {
  for (const [axis, dirs] of [
    ['east', 'west'],
    ['up', 'down'],
    ['north', 'south'],
  ].entries()) {
    for (const facing of dirs) {
      const i = recipeFor({ Name: 'minecraft:end_rod', Properties: { facing } });
      const points = geo[recipes[i][3][0][0]].flatMap((face) => face.slice(1, 10));
      for (let k = 0; k < 3; k++) {
        const coords = points.filter((_, j) => j % 3 === k);
        assert.equal(Math.max(...coords) - Math.min(...coords), k === axis ? 1 : 2 / 16);
      }
    }
  }
});

test('software rasterizer picks occupied cells, clears clipped cells, and rejects off-canvas picks', () => {
  const i = recipeFor({ Name: 'minecraft:stone' });
  const model = { d: [1, 2, 1], groups: [[i, [1]]] };
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
    putImageData() {},
  };
  const canvas = { width: 80, height: 80, getContext: () => ctx };
  const full = context.drawLite(canvas, model, recipes);
  assert.equal(full.pick(40, 40), 1);
  assert.equal(full.pick(-1, 40), -1);
  assert.equal(context.drawLite(canvas, model, recipes, { cut: 1 }).pick(40, 40), -1);
});

// Exercise the renderer state machine only. Real WebGL rasterization is a browser test.
test('GPU picking uses its own framebuffer, ignores empty IDs and recovers after a large model', () => {
  const empty = () => {};
  const active = new Set(['DITHER']);
  const outputs = [];
  let frame = null;
  let code = 2;
  const gl = new Proxy(
    {
      createFramebuffer: () => ({}),
      createRenderbuffer: () => ({}),
      getShaderParameter: () => true,
      getProgramParameter: () => true,
      checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
      getParameter: (key) => (key === 'MAX_3D_TEXTURE_SIZE' ? 2048 : frame),
      isEnabled: (key) => active.has(key),
      enable: (key) => active.add(key),
      disable: (key) => active.delete(key),
      bindFramebuffer(_, f) {
        frame = f;
      },
      readPixels(x, y, w, h, f, type, data) {
        assert.ok(frame);
        assert.equal(active.has('DITHER'), false);
        assert.equal(active.has('BLEND'), false);
        outputs.push([x, y]);
        data[0] = code;
      },
    },
    {
      get(target, name) {
        if (name in target) return target[name];
        return name === name.toUpperCase() ? name : empty;
      },
    },
  );
  const canvas = { width: 100, height: 100, clientWidth: 100, clientHeight: 100, getContext: () => gl };
  const el = { clientWidth: 100, querySelectorAll: () => [canvas, {}] };
  const view = scene(el, [1, 0, 0], {
    state: { yaw: 0, pitch: 0, dx: 0, dy: 0, sun: 0 },
    geo,
    recipes,
    cutoff: () => 2,
    schedule: empty,
  });
  const i = recipeFor({ Name: 'minecraft:stone' });
  view.load({ d: [1, 256, 1], groups: [[i, [0]]] });
  assert.equal(view.software(), true);
  view.load({ d: [1, 2, 1], groups: [[i, [1]]] });
  assert.equal(view.software(), false);
  view.draw({ center: [0.5, 1, 0.5], radius: 1.3 });
  active.add('BLEND');
  assert.equal(view.pick(0.5, 0.5), 1);
  assert.equal(frame, null);
  assert.ok(active.has('DITHER') && active.has('BLEND'));
  code = 1;
  assert.equal(view.pick(0.5, 0.5), -1);
  assert.equal(view.pick(1, 0), -1);
  assert.equal(outputs.length, 2);
});
