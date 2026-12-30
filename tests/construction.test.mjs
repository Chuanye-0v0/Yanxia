// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const context = vm.createContext({});
for (const name of ['ornament', 'models', 'catalog', 'construction']) {
  vm.runInContext(readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8'), context);
}
const { planConstruction, siteFrame, siteGroups, siteProps, pointAt } = context;
const model = (d, groups) => ({ d, groups });
function contents(v) {
  const out = new Map();
  for (const [id, ks] of v.groups)
    for (const k of ks) {
      const point = pointAt(v, k).join(',');
      assert(!out.has(point), 'No duplicate voxels at ' + point);
      out.set(point, id);
    }
  return out;
}
function at(plan, t) {
  const frame = siteFrame(plan, t);
  return contents({ d: plan.d, groups: siteGroups(frame) });
}
test('Upgrades align by XYZ across widths and depths and clear a replaced cell before placement', () => {
  const a = model(
    [2, 2, 2],
    [
      [5, [0, 7]],
      [2, [2]],
    ],
  );
  const b = model(
    [3, 2, 3],
    [
      [5, [0, 13]],
      [8, [3]],
      [6, [16]],
    ],
  );
  const plan = planConstruction([a, b]);
  const c = plan.chapters[1];
  assert.deepEqual([c.keep, c.remove, c.place], [2, 1, 2]);
  assert.deepEqual(at(plan, c.start), contents(a));
  const gap = at(plan, c.start + c.work * 0.4);
  assert.equal(gap.size, 2);
  assert(!gap.has('0,0,1'));
  assert.deepEqual(at(plan, c.end), contents(b));
  assert.deepEqual(at(plan, c.start), contents(a));
});
test('Every sample chapter ends at the exact target and preserves the previous chapter on rewind', () => {
  for (const name of ['egret-gate', 'kiln', 'tidewatch', 'golden-tent', 'window-house']) {
    const sample = JSON.parse(readFileSync(new URL('../examples/' + name + '.json', import.meta.url)));
    const views = context.fromSerialized({ name, series: [sample] }, true).series[0].views;
    const copy = JSON.stringify(views);
    const plan = planConstruction(views);
    for (const c of plan.chapters) {
      const expected = contents(c.target);
      const base = c.index ? contents(views[c.index - 1]) : new Map();
      assert.deepEqual(at(plan, c.end - 0.01), expected);
      assert.deepEqual(at(plan, c.start), base);
      assert.deepEqual(at(plan, c.end), expected);
      const frame = siteFrame(plan, c.start + c.work * 0.37);
      const props = siteProps(frame, c.start + c.work * 0.37);
      assert(props.quads.length > 100 && props.quads.every((q) => q.every(Number.isFinite)));
      assert(props.focus.every(Number.isFinite));
      let y = Infinity;
      for (const [k] of c.ordered.slice(0, c.remove)) {
        const h = pointAt(c, k)[1];
        assert(h <= y);
        y = h;
      }
      y = -1;
      for (const [k] of c.ordered.slice(c.keep + c.remove)) {
        const h = pointAt(c, k)[1];
        assert(h >= y);
        y = h;
      }
    }
    assert.equal(JSON.stringify(views), copy);
  }
});
test('Identical, tiny and placeholder-only models have stable end frames', () => {
  const a = model([1, 1, 1], [[-1, [0]]]),
    b = model([1, 1, 1], [[-2, [0]]]);
  const plan = planConstruction([a, a, b]);
  assert.equal(plan.chapters[1].steps, 0);
  assert.deepEqual(at(plan, plan.chapters[1].start), contents(a));
  assert.deepEqual(at(plan, plan.duration), contents(b));
  assert.deepEqual(at(plan, 0), new Map());
  assert.throws(() => planConstruction([model([4096, 4096, 1], [])]), /太大/);
});
