// SPDX-License-Identifier: GPL-3.0-only
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file, encoding = 'utf8') => readFileSync(join(root, file), encoding);
const text = (file) => read(file).replace(/\r\n/g, '\n');
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const replace = (s, marker, value) => {
  if (s.split(marker).length !== 2) throw Error('Markup changed: ' + marker);
  return s.replace(marker, () => value);
};
const rar = 'vendor/rar/';
const js = [
  rar + 'atlas-rar.js',
  ...['nbt', 'ornament', 'models', 'catalog', 'canvas', 'renderer', 'viewer', 'construction', 'app'].map(
    (s) => 'src/' + s + '.js',
  ),
];
const script = js
  .map((path) => {
    const body = text(path);
    if (/<\/script/i.test(body)) throw Error('Unexpected script end in ' + path);
    return '<script>\n' + body + '</script>';
  })
  .join('\n');
const binary = (id, file) =>
  '<script type="application/octet-stream" id="' +
  id +
  '">' +
  (file.endsWith('.js') ? Buffer.from(text(rar + file)).toString('base64') : read(rar + file, 'base64')) +
  '</script>';
const scripts = [binary('rarWasm', 'lib.wasm'), binary('rarHelper', 'worker.js'), script].join('\n');
let template;
function build(withSamples) {
  const filename = withSamples ? 'Yanxia.html' : 'Yanxia-Core.html';
  const samples = withSamples
    ? ['egret-gate', 'tidewatch', 'kiln', 'golden-tent', 'window-house'].map((name) =>
        JSON.parse(text('examples/' + name + '.json')),
      )
    : [];
  const license = [
    'Yanxia · GPL-3.0-only\nhttps://github.com/Chuanye-0v0/Yanxia',
    withSamples ? text('examples/README.md') : '',
    text('LICENSE'),
    text(rar + 'THIRD_PARTY_NOTICES.txt'),
  ].join('\n\n');
  let html = replace(text('src/index.html'), '/*@style*/', text('src/theme.css'));
  html = replace(html, '<!--@legal-->', escape(license));
  html = replace(html, '"@samples"', JSON.stringify(samples).replace(/</g, '\\u003c'));
  html = replace(html, '<!--@scripts-->', scripts);
  // The core page has no user data and no examples. Store it once, with
  // empty slots that the browser fills again for every offline export.
  if (!withSamples) template = gzipSync(html, { level: 9 }).toString('base64');
  html = replace(html, '<!--@template-->', template);
  writeFileSync(join(root, 'dist', filename), html);
  console.log(filename, Buffer.byteLength(html), 'bytes');
}
mkdirSync(join(root, 'dist'), { recursive: true });
build(false);
if (!process.argv.includes('--core')) build(true);

if (!process.argv.includes('--core')) await import('./build-phoenix.mjs');
