// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Script } from 'node:vm';
import '../tools/build.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const demo = read('dist/Yanxia.html'),
  core = read('dist/Yanxia-Core.html');
function payload(html, id) {
  const tag = html.match(new RegExp('<script [^>]*id="' + id + '"[^>]*>([^<]*)'));
  assert.ok(tag, id);
  return tag[1].trim();
}
test('offline bundle has inline assets, licenses and executable classic scripts', () => {
  for (const page of [demo, core]) {
    assert.doesNotMatch(page, /<script[^>]*\bsrc=|<link[^>]*\brel="stylesheet"/i);
    assert.match(page, /GNU GENERAL PUBLIC LICENSE/);
    assert.match(page, /RAR import module/);
    assert.match(page, /connect-src 'none'/);
    assert.equal(payload(page, 'shared'), '');
    const files = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    assert.ok(files.length >= 9);
    new Script(files.join('\n'));
    new Script(Buffer.from(payload(page, 'rarHelper'), 'base64').toString('utf8'));
    assert.ok(WebAssembly.validate(Buffer.from(payload(page, 'rarWasm'), 'base64')));
  }
});
test('shared pages start with the sample-free core and never a previous export', () => {
  assert.equal(JSON.parse(payload(demo, 'samples')).length, 5);
  assert.deepEqual(JSON.parse(payload(core, 'samples')), []);
  for (const page of [demo, core]) {
    const zip = payload(page, 'template');
    const template = gunzipSync(Buffer.from(zip, 'base64')).toString('utf8');
    assert.equal(template.replace('<!--@template-->', zip), core);
    assert.doesNotMatch(template, /白鹭水门|望潮楼|金帐居所|一窗小筑|琉璃窑/);
  }
});
