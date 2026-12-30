// SPDX-License-Identifier: GPL-3.0-only
// One worker per archive. No filesystem, external imports or network APIs.
'use strict';
function extractBlueprints(bytes, wasm, limits) {
  const MiB = 1024 * 1024;
  function cap(key, hard) {
    const value = limits?.[key];
    return Number.isSafeInteger(value) && value >= 0 ? Math.min(value, hard) : hard;
  }
  const maxFile = cap('file', 192 * MiB);
  const maxEntry = cap('document', 16 * MiB);
  const maxTotal = cap('transfer', 384 * MiB);
  const maxFiles = cap('entries', 10000);
  const maxHeaders = cap('zipItems', 65534);
  const maxErrors = cap('errors', 100);
  if (!bytes.byteLength || bytes.byteLength > maxFile) throw Error('RAR 为空或超过容量上限');
  if (![82,97,114,33,26,7].every((v,i) => v === bytes[i]) ||
      !(bytes[6] === 0 || (bytes[6] === 1 && bytes[7] === 0)))
    throw Error('只接受普通 RAR 或 RAR5 文件');

  // A bounded wasm32 WASI reactor. Give it an empty environment and no descriptors.
  const memory = new WebAssembly.Memory({initial: 512, maximum: 8192});
  const wasi = {
    environ_get() { return 0; },
    environ_sizes_get(a,b) {
      const view = new DataView(memory.buffer);
      view.setUint32(a,0,true); view.setUint32(b,0,true);
      return 0;
    },
    fd_prestat_get: () => 8, fd_prestat_dir_name: () => 8, fd_write: () => 8,
    proc_exit() { throw Error('RAR 解码已停止'); },
    random_get(ptr,n) {
      for (let off = 0; off < n; off += 65536)
        crypto.getRandomValues(new Uint8Array(memory.buffer,ptr+off,Math.min(65536,n-off)));
      return 0;
    }
  };
  const mod = new WebAssembly.Module(wasm);
  const api = new WebAssembly.Instance(mod,{env:{memory}, wasi_snapshot_preview1:wasi}).exports;
  api._initialize();
  const text = new TextDecoder('utf-8',{fatal:true});
  function string(ptr) {
    if (!ptr) return '';
    const view = new Uint8Array(memory.buffer, ptr, Math.min(memory.buffer.byteLength-ptr,8193));
    const end = view.indexOf(0);
    if (end < 0) throw Error('RAR 文件名过长');
    return text.decode(view.subarray(0,end));
  }
  function failure() {
    return Error((string(api.err()) || '文件已损坏、不完整或压缩方式不受支持').slice(0,300));
  }
  const input = api.alloc(bytes.byteLength);
  const chunk = 65536, buf = api.alloc(chunk);
  if (!input || !buf) throw Error('解压内存不足');
  new Uint8Array(memory.buffer,input,bytes.byteLength).set(bytes);
  if (api.open(input,bytes.byteLength) !== 0) throw failure();

  const seen = new Set(), items = [], errors = [];
  function warn(msg) { if (errors.length < maxErrors) errors.push(msg.slice(0,240)); }
  let headers = 0, total = 0;
  for (;;) {
    const rc = api.next();
    if (rc === 1) break; // ARCHIVE_EOF
    if (rc !== 0) throw failure();
    if (++headers > maxHeaders) throw Error('RAR 条目过多，请分批导入');
    if (api.encrypted()) throw Error('不支持加密 RAR，请先解压后再导入');
    if (!api.file()) continue;
    const name = string(api.path()).replace(/\\/g,'/');
    const parts = name.split('/').filter(s => s && s !== '.');
    const path = parts.join('/');
    if (!name) { warn('跳过无法识别文件名的条目'); continue; }
    if (!/\.blueprint$/i.test(path) || /(?:^|\/)(?:__MACOSX\/|\._)/.test(path)) continue;
    if (name.length > 2048 || /^(?:\/|[a-z]:)|[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/i.test(name)
        || /^[a-z]:/i.test(path) || parts.includes('..')) {
      warn('跳过不安全的 RAR 路径'); continue;
    }
    if (seen.has(path)) { warn(path+' · RAR 内路径重复'); continue; }
    const size = api.size();
    if (!Number.isSafeInteger(size) || size <= 0 || size > maxEntry) {
      warn(path+' · 蓝图文件过大或为空'); continue;
    }
    if (items.length >= maxFiles || total + size > maxTotal) {
      warn('达到导入上限，请分批打开'); break;
    }
    const data = new Uint8Array(size);
    let written = 0;
    for (;;) {
      const n = api.read(buf,chunk);
      if (n < 0) throw failure();
      if (!n) break;
      if (n > chunk || written + n > size) throw Error('解压长度超出声明值');
      data.set(new Uint8Array(memory.buffer,buf,n),written);
      written += n;
    }
    if (written !== size) throw Error('解压长度与声明值不一致');
    seen.add(path); total += size;
    items.push({path,bytes:data});
  }
  return {items,errors};
}

self.onmessage = ({data}) => {
  try {
    const result = extractBlueprints(data.bytes,data.wasm,data.limits);
    self.postMessage(result,result.items.map(it => it.bytes.buffer));
  } catch (e) {
    self.postMessage({error:String(e?.message || '解压失败').slice(0,300)});
  }
};
