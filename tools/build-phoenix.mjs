// SPDX-License-Identifier: GPL-3.0-only
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
const read = (name) => readFileSync(new URL(name, root), 'utf8').replaceAll('\r\n', '\n');
const src = (name) => read('src/phoenix/' + name);
const example = (name) => read('examples/phoenix/' + name);
const data = Object.fromEntries(
  ['geo', 'recipes', 'library'].map((name) => [name, JSON.parse(example(name + '.json'))]),
);
const code = ['scene', 'playback', 'generate', 'app'].map((n) => src(n + '.js')).join('\n');
if (/<\/script/i.test(code)) throw Error('Unexpected closing tag in Phoenix source');
const license = [
  'Yanxia · GPL-3.0-only',
  'https://github.com/Chuanye-0v0/Yanxia',
  example('README.md'),
  read('LICENSE'),
].join('\n\n');
let html = src('index.html');
for (const [slot, value] of [
  ['/*@style*/', src('theme.css')],
  [
    '<!--@license-->',
    license.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
  ],
  ['<!--@data-->', gzipSync(JSON.stringify(data), { level: 9 }).toString('base64')],
  ['/*@scripts*/', code],
]) {
  if (html.split(slot).length !== 2) throw Error('Missing or repeated slot ' + slot);
  html = html.replace(slot, () => value);
}
mkdirSync(new URL('dist/phoenix/', root), { recursive: true });
writeFileSync(new URL('dist/phoenix/index.html', root), html);
console.log('phoenix/index.html', Buffer.byteLength(html), 'bytes');
