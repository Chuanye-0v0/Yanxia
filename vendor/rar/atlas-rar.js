// SPDX-License-Identifier: GPL-3.0-only
async function readAtlasRar(bytes, limits, problem) {
  if (!globalThis.Worker || !globalThis.WebAssembly)
    throw Error('浏览器不支持 RAR 组件，请先解压再导入文件夹');
  const embedded = id => Uint8Array.from(
    atob(document.getElementById(id).textContent.trim()), c => c.charCodeAt(0)
  );
  const wasm = embedded('rarWasm');
  const url = URL.createObjectURL(new Blob([embedded('rarHelper')],{type:'text/javascript'}));
  let timer, worker;
  try {
    worker = new Worker(url);
    const result = await new Promise((resolve,reject) => {
      timer = setTimeout(() => reject(Error('RAR 解压超时，请分批导入')),90000);
      worker.onerror = e => {
        e.preventDefault();
        reject(Error('RAR 组件无法启动，请先解压后再导入'));
      };
      worker.onmessageerror = () => reject(Error('浏览器无法接收解压结果'));
      worker.onmessage = ({data}) => data.error
        ? reject(Error('RAR 读取失败 · '+data.error)) : resolve(data);
      worker.postMessage({bytes,wasm,limits},[bytes.buffer,wasm.buffer]);
    });
    for (const note of result.errors) problem(note);
    return result.items;
  } finally {
    clearTimeout(timer);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}
