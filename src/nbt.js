/* SPDX-License-Identifier: GPL-3.0-only */
/* Offline Structurize reader. Only geometry, materials and catalogue metadata leave the parser. */
(() => {
  'use strict';

  const host = typeof window === 'object' ? window : globalThis;
  const MiB = 1024 * 1024;
  // Size ceilings apply both to individual inputs and to the whole selection.
  // Keep the original property names for optional archive readers.
  const MAX = Object.freeze({
    file: 192 * MiB,
    transfer: 384 * MiB,
    document: 16 * MiB,
    inflated: 448 * MiB,
    entries: 10000,
    zipItems: 65534,
    errors: 100,
    nodes: 800000,
    allNodes: 42000000,
    volume: 4194304,
    allBlocks: 56000000,
    entities: 65536,
    allEntities: 1800000,
    depth: 48,
    palette: 65536,
    name: 2048,
    archiveNameBytes: 8192,
  });
  const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const bpSuffix = /\.blueprint$/i;
  const archiveSuffix = /\.(?:zip|jar|rar)$/i;
  const ignore = /(?:^|\/)(?:__MACOSX\/|\._)/;
  const unsafeChars = /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ufeff]/;
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const failText = (error) => (error instanceof Error ? error.message : '无法读取');

  function check(condition, message) {
    if (!condition) throw new Error(message);
  }

  function safePath(name) {
    check(typeof name === 'string' && name.length <= MAX.name, '路径无效或过长');
    const path = name.replace(/\\/g, '/');
    check(!path.startsWith('/') && !unsafeChars.test(path), '路径含非法字符');
    const parts = path.split('/').filter((part) => part && part !== '.');
    check(
      parts.length && parts.every((part) => !part.includes(':') && !/^[. ]+$/.test(part)),
      '路径不安全',
    );
    return parts.join('/');
  }

  const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n;
  });
  function crc32(bytes) {
    let crc = -1;
    for (let i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    return ~crc >>> 0;
  }

  // ZIP names may use Unicode Path (Info-ZIP 0x7075) or a legacy Chinese encoding.
  function decodeName(raw, flags, extra) {
    if (flags & 0x800) return utf8.decode(raw);
    const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);
    for (let pos = 0; pos + 4 <= extra.length; ) {
      const id = view.getUint16(pos, true);
      const size = view.getUint16(pos + 2, true);
      pos += 4;
      check(pos + size <= extra.length, 'ZIP 扩展字段越界');
      if (id === 0x7075 && size >= 5 && extra[pos] === 1 && view.getUint32(pos + 1, true) === crc32(raw)) {
        return utf8.decode(extra.subarray(pos + 5, pos + size));
      }
      pos += size;
    }
    try {
      return utf8.decode(raw);
    } catch {
      return new TextDecoder('gb18030', { fatal: true }).decode(raw);
    }
  }

  function zipItems(bytes, problem) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (i) => view.getUint16(i, true);
    const u32 = (i) => view.getUint32(i, true);

    // End of central directory. Allow up to the full 16-bit ZIP comment length.
    const end = bytes.length - 22;
    const min = Math.max(0, end - 65535);
    let eocd = end;
    for (; eocd >= min; eocd--) {
      if (u32(eocd) === 0x06054b50 && eocd + 22 + u16(eocd + 20) === bytes.length) break;
    }
    check(eocd >= min, '找不到 ZIP 目录');
    check(!u16(eocd + 4) && !u16(eocd + 6) && u16(eocd + 8) === u16(eocd + 10), '不支持分卷 ZIP');
    const count = u16(eocd + 10);
    const size = u32(eocd + 12);
    const start = u32(eocd + 16);
    const limit = start + size;
    check(count <= MAX.zipItems && limit <= eocd && count * 46 <= size, 'ZIP 目录超出范围或使用了 ZIP64');

    const results = [];
    const seen = new Set();
    let at = start;
    for (let i = 0; i < count; i++) {
      check(at + 46 <= limit && u32(at) === 0x02014b50, 'ZIP 目录损坏');
      const flags = u16(at + 8),
        method = u16(at + 10),
        crc = u32(at + 16);
      const packed = u32(at + 20),
        plain = u32(at + 24),
        local = u32(at + 42);
      const nameSize = u16(at + 28),
        extraSize = u16(at + 30),
        commentSize = u16(at + 32);
      const disk = u16(at + 34),
        unixMode = u16(at + 40),
        first = at + 46;
      at = first + nameSize + extraSize + commentSize;
      check(at <= limit, 'ZIP 文件名越界');
      if (!nameSize || bytes[first + nameSize - 1] === 47) continue;
      let name;
      try {
        check(nameSize <= MAX.archiveNameBytes, 'ZIP 文件名过长');
        const raw = bytes.subarray(first, first + nameSize);
        name = decodeName(raw, flags, bytes.subarray(first + nameSize, first + nameSize + extraSize));
        if (!bpSuffix.test(name)) continue; // No recursive archives, no extraction to disk.
        const path = safePath(name);
        if (ignore.test(path)) continue;
        check(!seen.has(path), 'ZIP 内路径重复');
        check(disk === 0 && (unixMode & 0xf000) !== 0xa000, '不支持分卷或符号链接');
        check(!(flags & 0x2041), '不支持加密 ZIP');
        check(method === 0 || method === 8, '仅支持 ZIP 存储和 Deflate 压缩');
        check(
          plain > 0 && plain <= MAX.document && packed > 0 && packed <= MAX.document,
          '蓝图文件过大或为空',
        );
        check(method !== 0 || packed === plain, '存储条目长度不符');
        check(local + 30 <= start && u32(local) === 0x04034b50, 'ZIP 本地文件头有误');
        check(u16(local + 6) === flags && u16(local + 8) === method, 'ZIP 压缩标记不符');
        const off = local + 30 + u16(local + 26) + u16(local + 28);
        const next = off + packed;
        check(
          next <= start &&
            nameSize === u16(local + 26) &&
            raw.every((byte, j) => byte === bytes[local + 30 + j]),
          'ZIP 索引与文件头不符',
        );
        // Streamed entries (bit 3) put the authoritative sizes in a data descriptor.
        if (!(flags & 8)) {
          check(
            u32(local + 14) === crc && u32(local + 18) === packed && u32(local + 22) === plain,
            'ZIP 本地文件长度或校验值不符',
          );
        } else {
          const matches = (p) =>
            p + 12 <= start && u32(p) === crc && u32(p + 4) === packed && u32(p + 8) === plain;
          check(
            matches(next) || (next + 16 <= start && u32(next) === 0x08074b50 && matches(next + 4)),
            'ZIP 数据描述符与目录不符',
          );
        }
        seen.add(path);
        results.push({ path, method, crc, plain, local, next, bytes: bytes.subarray(off, next) });
      } catch (error) {
        problem((name || 'ZIP 项 ' + (i + 1)) + ' · ' + failText(error));
      }
      // Bound metadata retention even if an archive contains numerous small entries.
      if (results.length === MAX.entries && i + 1 < count) {
        problem('已达到蓝图数量上限，剩余条目请分批打开');
        break;
      }
    }
    const ordered = results.slice().sort((a, b) => a.local - b.local);
    for (let i = 1; i < ordered.length; i++) {
      check(ordered[i].local >= ordered[i - 1].next, 'ZIP 条目范围重叠');
    }
    return results;
  }

  // Only fields consumed by the viewer are retained. Other payloads (including
  // player inventories, nested entities and custom text) are traversed or skipped.
  const POS = { x: 'n', y: 'n', z: 'n' };
  const PROVIDER = {
    pack: 's',
    path: 's',
    schematicName: 's',
    corner1: POS,
    corner2: POS,
    posTagMap: [{ tagPos: POS, tagNameList: [{ tagName: 's' }] }],
  };
  const TILE = { ...POS, id: 's', type: 's', textureData: 'dict', blueprintDataProvider: PROVIDER };
  const ROOT = {
    name: 's',
    version: 'n',
    mcversion: 'n',
    size_x: 'n',
    size_y: 'n',
    size_z: 'n',
    blocks: 'blocks',
    palette: [{ Name: 's', Properties: 'dict' }],
    tile_entities: [TILE],
    required_mods: ['s'],
    optional_data: { structurize: { primary_offset: POS } },
  };
  const width = [0, 1, 2, 4, 8, 4, 8];
  const minTag = [0, 1, 2, 4, 8, 4, 8, 4, 2, 5, 1, 4, 4];

  // Java writeUTF encodes NUL as C0 80 and supplementary characters as two
  // three-byte UTF-16 code units. Prefer strict UTF-8 for ordinary names.
  function readUTF(bytes) {
    try {
      return utf8.decode(bytes);
    } catch {
      let result = '';
      const invalid = 'NBT 字符编码错误';
      for (let i = 0; i < bytes.length; ) {
        const a = bytes[i++];
        if (a < 128) {
          result += String.fromCharCode(a);
          continue;
        }
        check((a & 224) === 192 || (a & 240) === 224, invalid);
        const b = bytes[i++];
        check((b & 192) === 128, invalid);
        if (a < 224) {
          const value = ((a & 31) << 6) | (b & 63);
          check(value === 0 || value >= 128, invalid);
          result += String.fromCharCode(value);
        } else {
          const c = bytes[i++];
          check((c & 192) === 128, invalid);
          const value = ((a & 15) << 12) | ((b & 63) << 6) | (c & 63);
          check(value >= 2048, invalid);
          result += String.fromCharCode(value);
        }
      }
      return result;
    }
  }

  function parseNBT(bytes, budget) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 0,
      nodes = 0;
    function take(n) {
      const start = offset;
      check(n >= 0 && start + n <= bytes.length, 'NBT 长度越界');
      offset += n;
      return start;
    }
    const byte = () => bytes[take(1)];
    const int = () => view.getInt32(take(4));
    function string(keep) {
      const n = view.getUint16(take(2));
      const p = take(n);
      if (!keep) return;
      const value = readUTF(bytes.subarray(p, p + n));
      if (n > 192) return value;
      const pooled = budget.strings.get(value);
      if (pooled !== undefined) return pooled;
      if (budget.strings.size < 24000) budget.strings.set(value, value);
      return value;
    }
    function list(spec, depth) {
      const kind = byte(),
        count = int();
      check(
        count >= 0 && kind <= 12 && (!count || kind !== 0) && count * minTag[kind] <= bytes.length - offset,
        'NBT 列表长度异常',
      );
      const member = Array.isArray(spec) ? spec[0] : null;
      if (!member && width[kind]) {
        take(count * width[kind]);
        return;
      }
      check(count <= MAX.nodes - nodes, 'NBT 列表过长');
      if (member === TILE) {
        budget.entities += count;
        check(count <= MAX.entities && budget.entities <= MAX.allEntities, '方块实体过多');
      }
      if (member) {
        check(count <= MAX.palette, 'NBT 字段过长');
        check(!count || kind === (member === 's' ? 8 : 10), 'NBT 列表元素类型不符');
      }
      const result = member ? [] : undefined;
      for (let i = 0; i < count; i++) {
        const value = tag(kind, member, depth + 1);
        if (result) result.push(value);
      }
      return result;
    }
    function compound(spec, depth) {
      const dict = spec === 'dict';
      const keep = dict || !!spec;
      const result = keep ? {} : undefined;
      let fields = 0;
      for (let type = byte(); type; type = byte()) {
        const key = string(keep);
        let field = null;
        if (keep && key !== '__proto__' && key !== 'prototype' && key !== 'constructor') {
          if (dict) {
            check(++fields <= 256 && key.length <= 1024, 'NBT 属性过多或过长');
            field = 's';
          } else if (has(spec, key)) {
            field = spec[key];
          }
        }
        if (field) check(!has(result, key), 'NBT 中存在重复字段');
        const value = tag(type, field, depth + 1);
        if (field && value !== undefined) result[key] = value;
      }
      if (dict) {
        // Intern small material maps repeated by roof and panel block entities.
        const fingerprint = JSON.stringify(result);
        if (fingerprint.length < 2048) {
          const cached = budget.dicts.get(fingerprint);
          if (cached) return cached;
          if (budget.dicts.size < 16000) budget.dicts.set(fingerprint, Object.freeze(result));
        }
      }
      return result;
    }
    function tag(kind, spec, depth) {
      check(
        ++nodes <= MAX.nodes && ++budget.nodes <= MAX.allNodes && depth <= MAX.depth,
        'NBT 结构过大或嵌套过深',
      );
      if (kind >= 1 && kind <= 6) {
        const p = take(width[kind]);
        if (spec !== 'n') return;
        if (kind === 1) return view.getInt8(p);
        if (kind === 2) return view.getInt16(p);
        if (kind === 3) return view.getInt32(p);
        if (kind === 4) return Number(view.getBigInt64(p));
        return kind === 5 ? view.getFloat32(p) : view.getFloat64(p);
      }
      if (kind === 8) return string(spec === 's');
      if (kind === 7 || kind === 11 || kind === 12) {
        const count = int();
        const p = take(count * (kind === 7 ? 1 : kind === 11 ? 4 : 8));
        if (kind !== 11 || spec !== 'blocks') return;
        check(count > 0 && count <= MAX.volume / 2, 'NBT 方块数组过大或为空');
        const words = new Int32Array(count);
        for (let i = 0; i < count; i++) words[i] = view.getInt32(p + 4 * i);
        return words;
      }
      if (kind === 9) return list(spec, depth);
      check(kind === 10, 'NBT 数据类型未知');
      return compound(
        spec === 'dict' || (spec && typeof spec === 'object' && !Array.isArray(spec)) ? spec : null,
        depth,
      );
    }

    check(byte() === 10, '文件不是大端 NBT 蓝图');
    string(false);
    const doc = tag(10, ROOT, 0);
    check(offset === bytes.length, 'NBT 文件末尾存在多余内容');
    const dims = [doc.size_x, doc.size_y, doc.size_z];
    const volume = dims[0] * dims[1] * dims[2];
    check(
      dims.every((n) => Number.isInteger(n) && n > 0 && n <= 4096) && volume <= MAX.volume,
      '蓝图尺寸无效或过大',
    );
    check(
      doc.palette?.length &&
        doc.palette.every((p) => typeof p.Name === 'string' && p.Name.length > 0 && p.Name.length <= 1024),
      '蓝图调色板无效',
    );
    check(doc.blocks?.length === Math.ceil(volume / 2), '蓝图体积与方块数不一致');
    for (let i = 0; i < doc.blocks.length; i++) {
      const word = doc.blocks[i];
      // The low half of the final word is padding for odd volumes.
      check(
        word >>> 16 < doc.palette.length && (2 * i + 1 === volume || (word & 65535) < doc.palette.length),
        '蓝图调色板索引越界',
      );
    }
    budget.volume += volume;
    check(budget.volume <= MAX.allBlocks, '本次导入的方块体积过大');
    doc.tile_entities ??= [];
    doc.required_mods ??= [];
    return doc;
  }

  async function unpack(bytes, format, budget, expected) {
    check(typeof DecompressionStream === 'function', '请用支持解压的新版浏览器打开');
    check(expected > 0 && expected <= MAX.document, '解压后文件为空或过大');
    check(budget.inflated + expected <= MAX.inflated, '解压数据超过大小限制');
    let stream;
    try {
      stream = new DecompressionStream(format);
    } catch {
      throw Error('浏览器不支持此压缩格式，请更新浏览器或先解压后导入');
    }
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const chunks = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        budget.inflated += value.byteLength;
        check(total <= expected && budget.inflated <= MAX.inflated, '解压数据超过大小限制');
        chunks.push(value);
      }
      check(total === expected, '解压后长度不符');
      if (chunks.length === 1) return chunks[0];
      const result = new Uint8Array(total);
      let pos = 0;
      for (const chunk of chunks) {
        result.set(chunk, pos);
        pos += chunk.length;
      }
      return result;
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  async function decode(item, budget) {
    let bytes = item.bytes;
    check(
      bytes instanceof Uint8Array && bytes.length > 0 && bytes.length <= MAX.document,
      '蓝图文件过大或为空',
    );
    if (item.method === 8) bytes = await unpack(bytes, 'deflate-raw', budget, item.plain);
    if (item.crc !== undefined) {
      check(bytes.length === item.plain && crc32(bytes) === item.crc, 'ZIP 文件校验失败');
    }
    if (bytes[0] === 31 && bytes[1] === 139) {
      check(bytes.length >= 18, 'GZIP 蓝图已截断');
      const footer = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 8, 8);
      bytes = await unpack(bytes, 'gzip', budget, footer.getUint32(4, true));
      check(crc32(bytes) === footer.getUint32(0, true), 'GZIP 蓝图校验失败');
    }
    return parseNBT(bytes, budget);
  }

  // Optional decoder contract: return an array of { path, bytes: Uint8Array }.
  // No decoder, worker or network dependency is bundled here.
  async function rarItems(bytes, budget, problem) {
    const read = typeof readAtlasRar === 'function' ? readAtlasRar : host.readAtlasRar;
    check(typeof read === 'function', '未提供 RAR 解码器，请先解压后导入文件夹');
    const items = await read(bytes, MAX, problem);
    check(Array.isArray(items) && items.length <= MAX.entries, 'RAR 条目过多或格式异常');
    const seen = new Set(),
      results = [];
    for (const item of items) {
      try {
        const path = safePath(item.path);
        if (!bpSuffix.test(path) || ignore.test(path)) continue;
        check(!seen.has(path), 'RAR 内路径重复');
        check(
          item.bytes instanceof Uint8Array && item.bytes.length <= MAX.document,
          'RAR 蓝图过大或格式异常',
        );
        budget.inflated += item.bytes.length;
        check(budget.inflated <= MAX.inflated, '解压数据超过大小限制');
        seen.add(path);
        results.push({ path, bytes: item.bytes });
      } catch (error) {
        problem(failText(error));
      }
    }
    return results;
  }

  /** Read local File objects, preserving partial successes and reporting bounded diagnostics. */
  host.readAtlasFiles = async function readAtlasFiles(files, onProgress) {
    const entries = [],
      errors = [];
    const budget = {
      strings: new Map(),
      dicts: new Map(),
      volume: 0,
      entities: 0,
      nodes: 0,
      inflated: 0,
    };
    let transferred = 0,
      attempts = 0,
      matched = 0,
      omitted = 0,
      last = -1000;
    function problem(text) {
      if (errors.length < MAX.errors) {
        errors.push(
          String(text)
            .slice(0, 320)
            .replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' '),
        );
      } else omitted++;
    }
    function progress(text) {
      if (typeof onProgress === 'function') onProgress(text);
    }
    function exhausted() {
      return (
        attempts >= MAX.entries ||
        budget.inflated >= MAX.inflated ||
        budget.nodes >= MAX.allNodes ||
        budget.volume >= MAX.allBlocks ||
        budget.entities >= MAX.allEntities
      );
    }
    progress('正在检查本地文件…');
    outer: for (const file of files) {
      const name = file.name || '';
      if (!archiveSuffix.test(name) && !bpSuffix.test(name)) continue;
      matched++;
      if (transferred + file.size > MAX.transfer || exhausted()) {
        problem('本次导入达到容量上限，剩余文件请分批打开');
        break;
      }
      try {
        const path = safePath(file.webkitRelativePath || name);
        if (ignore.test(path)) continue;
        const archiveFile = archiveSuffix.test(name);
        check(
          Number.isSafeInteger(file.size) &&
            file.size > 0 &&
            file.size <= (archiveFile ? MAX.file : MAX.document),
          '文件为空或超过单文件大小限制',
        );
        transferred += file.size;
        const bytes = new Uint8Array(await file.arrayBuffer());
        check(bytes.byteLength === file.size, '文件长度发生变化');
        const source = archiveFile ? name : path.split('/')[0];
        let items;
        const note = (message) => problem(name + ' · ' + message);
        if (!archiveFile) {
          items = [{ path, bytes }];
        } else if (/\.rar$/i.test(name) && bytes[0] !== 80) {
          progress('正在解压 ' + name + ' …');
          items = await rarItems(bytes, budget, note);
        } else {
          items = zipItems(bytes, note);
        }
        if (!items.length) {
          note('未找到可读的 .blueprint 文件');
          continue;
        }
        for (let i = 0; i < items.length; i++) {
          if (exhausted()) {
            problem('本次导入达到容量上限，剩余蓝图请分批打开');
            break outer;
          }
          attempts++;
          if (performance.now() - last > 90) {
            last = performance.now();
            progress(
              '已读取 ' +
                entries.length +
                ' 张' +
                (archiveFile ? ' · ' + name + '（' + (i + 1) + ' / ' + items.length + '）' : ''),
            );
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
          const item = items[i];
          try {
            const nbt = await decode(item, budget);
            entries.push({ path: item.path, source, nbt });
          } catch (error) {
            problem((archiveFile ? source + ' / ' : '') + item.path + ' · ' + failText(error));
          }
        }
      } catch (error) {
        problem(name + ' · ' + failText(error));
      }
    }
    if (!matched) problem('请选择 .blueprint、.zip、.rar 或 .jar 文件');
    if (omitted) errors.push('另有 ' + omitted + ' 条错误未列出');
    progress('已读取 ' + entries.length + ' 张蓝图');
    return { entries, errors };
  };
})();
