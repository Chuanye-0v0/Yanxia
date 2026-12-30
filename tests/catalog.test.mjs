// SPDX-License-Identifier: GPL-3.0-only
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';

// Use the browser scripts together so this also exercises recipe interning.
const read = (url) => readFileSync(url, 'utf8');
function catalog() {
  const context = vm.createContext({ crypto: webcrypto });
  context.window = context;
  for (const module of ['ornament', 'models', 'catalog']) {
    const src = read(new URL('../src/' + module + '.js', import.meta.url));
    vm.runInContext(src, context, { filename: module + '.js' });
  }
  return vm.runInContext(
    `({ modelFor, assemble, fromSerialized, serializeBook,
    compareModels, pointAt, keyAt, gridFor, recipes })`,
    context,
  );
}
const c = catalog();
const json = (value) => JSON.parse(JSON.stringify(value));
const origin = { x: 0, y: 0, z: 0 };
const invisible = [{ tagPos: origin, tagNameList: [{ tagName: 'invisible' }] }];

function house(tags = []) {
  return c.modelFor({
    nbt: {
      size_x: 1,
      size_y: 1,
      size_z: 1,
      palette: [{ Name: 'minecolonies:blockhutcitizen' }],
      blocks: [0],
      optional_data: { structurize: { primary_offset: origin } },
      tile_entities: [
        { ...origin, type: 'minecolonies:residence', blueprintDataProvider: { posTagMap: tags } },
      ],
    },
  });
}

test('only sibling level suffixes form a series, sorted across gaps and separate from duplicates', () => {
  const model = house();
  const paths = ['house5', 'house0', 'house3', 'house', 'house5', '亭2', '楼12'];
  const { series } = c.assemble(
    'test',
    paths.map((stem) => ({
      path: 'assets/blueprints/example/江南/民居/' + stem + '.blueprint',
      model,
    })),
  );
  assert.equal(series.length, 5);
  const group = series.find((s) => s.views.length > 1);
  assert.equal(group.path, '江南/民居/house');
  assert.equal(group.title, '住宅');
  assert.equal(group.style, '江南 / 民居');
  assert.deepEqual(
    Array.from(group.views, (v) => v.level),
    [0, 3, 5],
  );
  assert.deepEqual(
    Array.from(
      series.filter((s) => s !== group),
      (s) => s.path,
    ).sort(),
    ['江南/民居/house', '同名 2/江南/民居/house5', '江南/民居/亭2', '江南/民居/楼12'].sort(),
  );
  assert.ok(series.filter((s) => s !== group).every((s) => s.views[0].level === null));
});

test('identical stems from different blueprint packs cannot fill each other’s missing levels', () => {
  const model = house();
  const entry = (pack, level) => ({ path: `blueprints/${pack}/town/house${level}.blueprint`, model });
  const { series } = c.assemble('mixed', [entry('A', 1), entry('B', 2)]);
  assert.deepEqual(
    Array.from(series, (s) => [s.path, ...Array.from(s.views, (v) => v.level)]),
    [
      ['blueprints/A/town/house1', null],
      ['blueprints/B/town/house2', null],
    ],
  );
  const withSibling = c.assemble('mixed', [entry('A', 3), entry('B', 2), entry('A', 1)]);
  assert.deepEqual(
    Array.from(withSibling.series, (s) => [s.path, ...Array.from(s.views, (v) => v.level)]),
    [
      ['blueprints/A/town/house', 1, 3],
      ['blueprints/B/town/house2', null],
    ],
  );
});

test('visibility uses the anchor tag and mineshaft path, with a fallback for hidden-only books', () => {
  const entries = [
    { path: '院子/偏房.blueprint', model: house(invisible) },
    { path: '院子/mineshafts/shaft.blueprint', model: house() },
    { path: '院子/正房.blueprint', model: house([{ ...invisible[0], tagPos: { ...origin, y: 1 } }]) },
  ];
  assert.deepEqual(
    Array.from(c.assemble('a', entries).series, (s) => s.hidden),
    [true, true, false],
  );
  assert.ok(c.assemble('b', entries.slice(0, 2)).series.every((s) => !s.hidden));
});

test('air-only models are rejected and unused packed halves are ignored', () => {
  assert.throws(
    () =>
      c.modelFor({
        nbt: {
          size_x: 1,
          size_y: 1,
          size_z: 1,
          blocks: [1],
          palette: [{ Name: 'minecraft:air' }, { Name: 'minecraft:stone' }],
        },
      }),
    /没有可显示的方块/,
  );
});

test('portable export preserves per-cell materials and terrain without raw entities or inventories', () => {
  const slot = 'minecraft:block/oak_planks';
  const model = c.modelFor({
    nbt: {
      size_x: 2,
      size_y: 2,
      size_z: 2,
      palette: [
        'minecraft:air',
        'domum_ornamentum:panel',
        'structurize:blocksubstitution',
        'structurize:blocksolidsubstitution',
        'structurize:blockfluidsubstitution',
        'example:custom_fixture',
        'minecraft:chest',
      ].map((Name) => ({ Name })),
      // High half first. Voxel indices follow (y * depth + z) * width + x.
      blocks: [0x00010002, 0x00030004, 0x00050001, 0x00060000],
      tile_entities: [
        { ...origin, textureData: { [slot]: 'minecraft:oak_planks' } },
        { x: 1, y: 1, z: 0, textureData: { [slot]: 'minecraft:spruce_planks' } },
        { x: 0, y: 1, z: 1, Items: [{ id: 'minecraft:diamond' }], CustomName: 'private' },
      ],
      entities: [{ id: 'minecraft:item_frame', UUID: [1, 2, 3, 4] }],
    },
  });
  const src = c.assemble('fixture', [{ path: '楼.blueprint', model }]);
  const exported = c.serializeBook(src);
  const text = JSON.stringify(exported);
  assert.doesNotMatch(text, /tile_entities|entities|UUID|Items|diamond|private|item_frame|CustomName/);
  const other = catalog(); // Resolve recipes anew, without sharing the source recipe table.
  const loaded = other.fromSerialized(JSON.parse(text));
  const v = loaded.series[0].views[0];
  assert.equal(v.count, 4);
  assert.equal(v.proxy, 1);
  const grid = other.gridFor(v);
  assert.deepEqual([grid[1], grid[2], grid[3], grid[7]], [-3, -1, -2, -3]);
  assert.equal(other.recipes[grid[0]][2][slot], 'minecraft:oak_planks');
  assert.equal(other.recipes[grid[5]][2][slot], 'minecraft:spruce_planks');
  assert.deepEqual(json(other.serializeBook(loaded)), json(exported));
});

test('a material-only change on one panel is visible even when block and orientation are identical', () => {
  const model = (wood) =>
    c.modelFor({
      nbt: {
        size_x: 1,
        size_y: 1,
        size_z: 1,
        blocks: [0],
        palette: [{ Name: 'domum_ornamentum:panel', Properties: { facing: 'east', open: 'true' } }],
        tile_entities: [{ ...origin, textureData: { 'minecraft:block/oak_planks': wood } }],
      },
    });
  const a = model('minecraft:oak_planks'),
    b = model('minecraft:birch_planks');
  const result = c.compareModels(a, b, c.gridFor(a), c.gridFor(b));
  assert.deepEqual([result.count, result.ma[0], result.mb[0]], [1, 1, 1]);
});

test('a negative coordinate cannot alias a voxel on another row or layer', () => {
  const v = { d: [3, 2, 4] };
  for (const xyz of [
    [-1, 1, 0],
    [2, -1, 3],
    [0, 1, -1],
    [3, 0, 0],
    [0, 2, 0],
    [0, 0, 4],
  ]) {
    assert.equal(c.keyAt(v, xyz), -1, String(xyz));
  }
  assert.equal(c.keyAt(v, [0, 0, 0]), 0);
  assert.equal(c.keyAt(v, [2, 1, 3]), 23);
});

test('diff aligns XYZ across unequal dimensions and counts each replacement exactly once', () => {
  const a = {
    d: [2, 2, 3],
    groups: [
      [1, [0, 4, 9]],
      [2, [1]],
    ],
  };
  const b = {
    d: [3, 2, 2],
    groups: [
      [1, [0, 10]],
      [3, [1, 2]],
    ],
  };
  // (1,1,1) moved from packed index 9 to 10 but did not change material.
  assert.equal(c.keyAt(b, c.pointAt(a, 9)), 10);
  const diff = (x, y) => c.compareModels(x, y, c.gridFor(x), c.gridFor(y));
  const { count, ma, mb } = diff(a, b);
  const marked = (mask) => Array.from(mask.keys()).filter((i) => mask[i]);
  assert.equal(count, 3);
  assert.deepEqual(marked(ma), [1, 4]);
  assert.deepEqual(marked(mb), [1, 2]);
  assert.equal(diff(b, a).count, count);
  assert.equal(diff(a, a).count, 0);
});

test('bundled examples load with valid unique voxels, camera poses and a multi-level comparison', () => {
  const dir = new URL('../examples/', import.meta.url);
  const files = readdirSync(dir)
    .filter((s) => s.endsWith('.json'))
    .sort();
  const series = files.map((file) => JSON.parse(read(new URL(file, dir))));
  const samples = c.fromSerialized({ name: 'Samples', series }, true);
  assert.equal(samples.id, 'samples');
  assert.equal(samples.defaultBook, true);
  assert.ok(samples.series.some((s) => s.views.length > 1));
  for (const [i, s] of samples.series.entries()) {
    assert.ok(s.title && s.style && s.views.length, files[i]);
    for (const [j, v] of s.views.entries()) {
      assert.deepEqual([v.yaw, v.pitch], series[i].angle);
      const ids = series[i].views[j].cells.flatMap((row) => row[3]);
      const grid = c.gridFor(v);
      assert.ok(
        v.count > 0 && ids.every((k) => Number.isInteger(k) && k >= 0 && k < grid.length),
        files[i],
      );
      assert.equal(new Set(ids).size, ids.length, files[i]);
      if (j) {
        const prev = s.views[j - 1];
        assert.ok(prev.level < v.level);
        assert.ok(c.compareModels(prev, v, c.gridFor(prev), grid).count > 0);
      }
    }
  }
});
