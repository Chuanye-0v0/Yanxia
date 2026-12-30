// SPDX-License-Identifier: GPL-3.0-only
// All test inputs are generated in memory. This test never opens user archives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { gzipSync, deflateRawSync } from 'node:zlib';

const local = new URL('./nbt.js', import.meta.url);
await import(existsSync(local) ? local : new URL('../src/nbt.js', import.meta.url));
const read = globalThis.readAtlasFiles;

const bytes = (...parts) =>
  Buffer.concat(parts.map((part) => (typeof part === 'number' ? Buffer.from([part]) : Buffer.from(part))));
function num(value, width, little = false) {
  const b = Buffer.alloc(width);
  if (little) b.writeUIntLE(value, 0, width);
  else b.writeUIntBE(value, 0, width);
  return b;
}
const int = (n) => num(n >>> 0, 4);
const str = (s) => bytes(num(Buffer.byteLength(s), 2), s);
const field = (kind, key, data) => bytes(kind, str(key), data);
const text = (key, s) => field(8, key, str(s));
const object = (...children) => bytes(...children, 0);
const position = object(...['x', 'y', 'z'].map((k) => field(3, k, int(0))));

function blueprint({ w = 3, packed = [1, 0x1ffff], tail = [], title = '图' } = {}) {
  const props = object(text('axis', 'x'), text('__proto__', 'omitted'), text('constructor', 'omitted'));
  const block = object(text('Name', 'example:beam'), field(10, 'Properties', props));
  const info = object(
    text('pack', 'example'),
    text('path', 'a.blueprint'),
    field(
      9,
      'posTagMap',
      bytes(
        10,
        int(1),
        object(
          field(10, 'tagPos', position),
          field(9, 'tagNameList', bytes(10, int(1), object(text('tagName', 'invisible')))),
        ),
      ),
    ),
  );
  const tile = object(
    position.subarray(0, -1),
    text('type', 'example:demo'),
    field(10, 'textureData', object(text('sample:grain', 'example:bark'))),
    field(10, 'blueprintDataProvider', info),
    text('Ignored', 'private'),
  );
  return bytes(
    10,
    str(''),
    object(
      text('name', title),
      field(1, 'version', 1),
      field(3, 'size_x', int(w)),
      field(2, 'size_y', num(1, 2)),
      field(2, 'size_z', num(1, 2)),
      field(9, 'palette', bytes(10, int(2), object(text('Name', 'example:void')), block)),
      field(11, 'blocks', bytes(int(packed.length), ...packed.map(int))),
      field(9, 'tile_entities', bytes(10, int(1), tile)),
      field(
        10,
        'optional_data',
        object(field(10, 'structurize', object(field(10, 'primary_offset', position)))),
      ),
      ...tail,
    ),
  );
}

const file = (name, data, webkitRelativePath = '') => ({
  name,
  size: data.length,
  webkitRelativePath,
  arrayBuffer: async () => Uint8Array.from(data).buffer,
});
function crc(data) {
  let v = -1;
  for (const b of data) {
    v ^= b;
    for (let i = 0; i < 8; i++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  }
  return ~v >>> 0;
}

// Classic ZIP, with both seekable headers and optional streaming descriptors.
function zip(entries) {
  const u16 = (n) => num(n, 2, true),
    u32 = (n) => num(n, 4, true);
  const data = [],
    directory = [];
  let offset = 0;
  for (const entry of entries) {
    const { name, raw = blueprint(), method = 0, flags = 0x800, local = name } = entry;
    const body = method === 8 ? deflateRawSync(raw) : raw;
    const sizes = bytes(u32(entry.crc ?? crc(raw)), u32(body.length), u32(entry.size ?? raw.length));
    const spec = bytes(u16(20), u16(flags), u16(method), u32(0));
    const payload = bytes(
      u32(0x04034b50),
      spec,
      flags & 8 ? Buffer.alloc(12) : sizes,
      u16(Buffer.byteLength(local)),
      u16(0),
      local,
      body,
      flags & 8 ? bytes(u32(0x08074b50), sizes) : Buffer.alloc(0),
    );
    data.push(payload);
    directory.push(
      bytes(
        u32(0x02014b50),
        u16(20),
        spec,
        sizes,
        u16(Buffer.byteLength(name)),
        Buffer.alloc(12),
        u32(offset),
        name,
      ),
    );
    offset += payload.length;
  }
  const dir = bytes(...directory);
  return bytes(
    ...data,
    dir,
    u32(0x06054b50),
    u32(0),
    u16(entries.length),
    u16(entries.length),
    u32(dir.length),
    u32(offset),
    str(''),
  );
}

test('raw and gzip imports keep only the renderer schema and preserve Java UTF', async () => {
  const modified = bytes('ABC', 0xc0, 0x80, 0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x80);
  const raw = blueprint({ title: modified, tail: [field(12, 'unused', bytes(int(1), Buffer.alloc(8)))] });
  const messages = [];
  const r = await read(
    [file('a.blueprint', raw, 'demo\\dir\\a.blueprint'), file('b.BLUEPRINT', gzipSync(raw))],
    (m) => messages.push(m),
  );
  assert.deepEqual(r.errors, []);
  assert.equal(r.entries.length, 2);
  assert.ok(messages.at(-1).includes('2'));
  assert.equal(r.entries[0].source, 'demo');
  assert.equal(r.entries[0].path, 'demo/dir/a.blueprint');
  const doc = r.entries[0].nbt;
  assert.deepEqual(doc, r.entries[1].nbt);
  assert.equal(doc.name, 'ABC\0😀');
  assert.deepEqual(doc.blocks, new Int32Array([1, 0x1ffff]));
  assert.deepEqual(doc.palette[1].Properties, { axis: 'x' });
  assert.deepEqual(doc.optional_data.structurize.primary_offset, { x: 0, y: 0, z: 0 });
  const t = doc.tile_entities[0];
  assert.equal(t.textureData['sample:grain'], 'example:bark');
  assert.equal(t.blueprintDataProvider.posTagMap[0].tagNameList[0].tagName, 'invisible');
  assert.ok(!('Ignored' in t || 'unused' in doc));
});

test('ZIP, JAR and streaming Deflate members; ignore metadata and nested archives', async () => {
  const jar = zip([
    { name: '目录/一.blueprint' },
    { name: '二.blueprint', flags: 8, method: 8, raw: gzipSync(blueprint()) },
    { name: 'other.zip', raw: zip([{ name: 'nested.blueprint' }]) },
    { name: '__MACOSX/._file.blueprint' },
  ]);
  for (const ext of ['zip', 'Jar', 'rar']) {
    const r = await read([file('folder.' + ext, jar)]);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(
      r.entries.map((e) => e.path),
      ['目录/一.blueprint', '二.blueprint'],
    );
    assert.equal(r.entries[1].source, 'folder.' + ext);
  }
});

test('path, encryption, method, size, checksum and local-header errors stay local', async () => {
  const invalid = [
    { name: '../a.blueprint' },
    { name: 'a\\..\\b.blueprint' },
    { name: '/c.blueprint' },
    { name: './D:/file.blueprint' },
    { name: 'x\u202e.blueprint' },
    { name: 'small.blueprint', raw: Buffer.alloc(0) },
    { name: 'locked.blueprint', flags: 1 },
    { name: 'bad.blueprint', crc: 1 },
    { name: 'drift.blueprint', local: 'other.blueprint' },
    { name: 'unknown.blueprint', method: 9 },
    { name: 'large.blueprint', method: 8, size: 2 ** 25 },
    { name: 'overrun.blueprint', method: 8, size: 2 },
    { name: './ok.blueprint' },
  ];
  const r = await read([file('bad.zip', zip([{ name: 'ok.blueprint' }, ...invalid]))]);
  assert.deepEqual(
    r.entries.map((e) => e.path),
    ['ok.blueprint'],
  );
  assert.equal(r.errors.length, invalid.length);
  assert.ok(!r.errors.some((e) => e.includes('\u202e')));
});

test('malformed NBT, truncation, nesting and ZIP directory bounds', async () => {
  let deep = object();
  for (let i = 0; i < 55; i++) deep = object(field(10, 'child', deep));
  const valid = blueprint();
  const invalid = [
    valid.subarray(0, -1),
    gzipSync(valid).subarray(0, -1),
    bytes(valid, 1),
    blueprint({ packed: [2, 1] }),
    blueprint({ packed: [1] }),
    blueprint({ w: 4097 }),
    blueprint({ tail: [field(3, 'size_x', int(3))] }),
    blueprint({ tail: [field(9, 'bad', bytes(1, int(-1)))] }),
    blueprint({ tail: [field(7, 'bad', int(-1))] }),
    blueprint({ tail: [field(10, 'skip', deep)] }),
  ];
  const malformed = zip([{ name: 'x.blueprint' }]);
  malformed.writeUInt32LE(0xfffffff0, malformed.length - 6);
  const r = await read([
    ...invalid.map((b, i) => file(i + '.blueprint', b)),
    file('broken.jar', malformed),
    file('valid.blueprint', valid),
  ]);
  assert.deepEqual(
    r.entries.map((e) => e.path),
    ['valid.blueprint'],
  );
  assert.equal(r.errors.length, invalid.length + 1);
});

test('reject big inputs before reading; cap the number and size of errors', async () => {
  let reads = 0;
  const bad = {
    name: 'bad.blueprint',
    size: 32 * 1024 * 1024,
    arrayBuffer() {
      reads++;
      return new ArrayBuffer(0);
    },
  };
  const r = await read(Array(120).fill(bad));
  assert.equal(reads, 0);
  assert.equal(r.entries.length, 0);
  assert.equal(r.errors.length, 101);
  assert.ok(r.errors.every((e) => e.length <= 320));
  assert.match(r.errors.at(-1), /20/);
});

test('RAR is optional, and decoder results get the same path and NBT checks', async (t) => {
  const input = file('sample.rar', bytes(82, 97, 114, 33));
  assert.match((await read([input])).errors[0], /RAR/);
  t.after(() => {
    delete globalThis.readAtlasRar;
  });
  globalThis.readAtlasRar = async (data, limits, problem) => {
    assert.equal(data[0], 82);
    assert.ok(limits.entries > 0);
    problem('optional diagnostic');
    return [
      { path: 'outside/../bad.blueprint', bytes: blueprint() },
      { path: 'inside.blueprint', bytes: gzipSync(blueprint()) },
    ];
  };
  const r = await read([input]);
  assert.deepEqual(
    r.entries.map((e) => e.path),
    ['inside.blueprint'],
  );
  assert.equal(r.errors.length, 2);
});

test('legacy GB18030 names and invalid UTF-8 flags are handled per ZIP entry', async () => {
  const raw = bytes(0xd6, 0xd0, 0xce, 0xc4, '.blueprint');
  const r = await read([
    file(
      'legacy.zip',
      zip([
        { name: raw, flags: 0 },
        { name: raw, flags: 0x800 },
      ]),
    ),
  ]);
  assert.deepEqual(
    r.entries.map((e) => e.path),
    ['中文.blueprint'],
  );
  assert.equal(r.errors.length, 1);
});
