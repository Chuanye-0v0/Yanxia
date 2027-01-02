// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Script } from 'node:vm';
import '../tools/build-phoenix.mjs';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const page = read('dist/phoenix/index.html');
const packed = page.match(/<script id="data"[^>]*>([^<]+)</)[1];
const { recipes, library } = JSON.parse(gunzipSync(Buffer.from(packed, 'base64')));
const generate = new Function(
  'recipes',
  'library',
  'seed',
  'options',
  read('src/phoenix/generate.js') + '\nreturn village(seed, options)',
);
function town(seed, options) {
  return generate(recipes.slice(), library, seed, options);
}

test('Phoenix is self-contained and includes separate works and code notices', () => {
  assert.match(page, /GNU GENERAL PUBLIC LICENSE/);
  assert.match(page, /Veneto_pupil、Maisha022/);
  assert.match(page, /connect-src 'none'/);
  assert.doesNotMatch(page, /<script[^>]*\bsrc=|<link[^>]*\brel="stylesheet"/i);
  new Script(page.match(/<script>([\s\S]*?)<\/script>/)[1]);
  for (const levels of Object.values(library))
    for (const model of levels) {
      assert.deepEqual(Object.keys(model).sort(), ['d', 'door', 'groups', 'soil']);
      const size = model.d.reduce((a, b) => a * b, 1);
      for (const [ids, keys] of model.groups) {
        assert.equal(ids.length, 4);
        assert.ok(ids.every((i) => recipes[i]));
        assert.ok(keys.every((k) => Number.isInteger(k) && k >= 0 && k < size));
      }
    }
});

test('seeded river, plots and construction sequence replay deterministically', () => {
  const opts = { terrain: 'valley', density: 'normal', bridges: '0' };
  const a = town('凤凰初晴', opts),
    b = town('凤凰初晴', opts);
  for (const k of ['banks', 'places', 'crossings', 'events', 'ops']) assert.deepEqual(a[k], b[k]);
  const c = town('另一座镇', opts);
  assert.notDeepEqual(a.banks, c.banks);
  assert.notDeepEqual(a.places, c.places);
  assert.equal(a.places[a.events[0].id].job, '市政厅');
  assert.ok(a.events[0].forest.length);
  assert.ok(a.events.every((e) => e.last > e.first));
  assert.equal(a.events.at(-1).last, a.ops.length);
});

test('river houses, civic frontages and bridges connect to each shore', () => {
  for (const [seed, terrain, density, bridges] of [
    ['茶峒', 'gorge', 'busy', 5],
    ['203', 'gorge', 'normal', 4],
    ['雨落沱江', 'lake', 'quiet', 3],
  ]) {
    const m = town(seed, { terrain, density, bridges: String(bridges) });
    const [width] = m.d,
      roads = new Map(m.routes);
    assert.equal(m.crossings.length, bridges);
    for (let side = 0; side < 2; side++) {
      const dir = side ? 1 : -1;
      const seen = new Set([(m.banks[0][side] + dir) * width]);
      for (const c of seen)
        for (const k of [c + 1, c - 1, c - width, c + width]) {
          if (
            roads.has(k) &&
            Math.abs((k % width) - (c % width)) <= 1 &&
            Math.abs(roads.get(k) - roads.get(c)) <= 1
          )
            seen.add(k);
        }
      for (const [, x] of m.crossings) assert.ok(seen.has(x + width * (m.banks[x][side] + dir)));
      for (const p of m.places) {
        if (p.bank === side) assert.ok(seen.has(p.door[0] + width * p.door[2]));
        if (p.land === side) {
          const gate = p.gate + width * (p.pos[2] + (side ? -1 : p.d[2]));
          assert.ok(seen.has(gate));
          assert.equal(roads.get(gate), p.pos[1]);
        }
      }
    }
  }
});
