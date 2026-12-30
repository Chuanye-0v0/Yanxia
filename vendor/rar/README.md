# 离线 RAR 导入

本目录提供图鉴内的 RAR 读取模块。无需安装 npm 包。运行时仅在浏览器内新建一个 Blob Worker、实例化随页附带的 WebAssembly 模块并读取内存，不请求服务端，也不将归档解到磁盘。仅注册 libarchive 的 RAR 和 RAR5 两种读入器。

## 页面集成

构建页面时，将 `worker.js` 和 `lib.wasm` 的原始字节分别编码为 Base64，放入两个 `type="application/octet-stream"` 的 script 元素。对应 id 为 `rarHelper` 与 `rarWasm`。用普通脚本内联 `atlas-rar.js`。请随页面分发 `THIRD_PARTY_NOTICES.txt`，例如将其作为纯文本内联到“第三方声明”。

`await readAtlasRar(bytes, limits, problem)` 返回 `{path, bytes}[]`。输入为独占 ArrayBuffer 的 Uint8Array，调用时缓冲区转移给 Worker，调用后不要复用。limits 接受图鉴的 file、document、transfer、zipItems、entries 和 errors 上限。problem 是非致命问题的回调。此模块只提取普通 .blueprint 文件。外层仍须核验路径、NBT 大小与方块数量。Worker 使用 512 MiB 的 WASM 内存上限，单次最长 90 秒。自解压、加密、分卷及部分固实档案请先在本机解压再导入。旧编码路径可能无法还原。

## 从源码重建

页面构建默认读取已附带的 lib.wasm，无需联网。只有显式运行重建脚本且未指定本地源码包时，脚本才下载上游源码。

所需工具为 Python 3.12 或更新版本及 [Zig 0.13.0](https://ziglang.org/download/0.13.0/)。在本目录运行下列任一命令。Zig 未加入 PATH 时可加 `--zig /path/to/zig`，或设置环境变量 ZIG。

```sh
python rebuild.py --check
python rebuild.py --source /path/to/libarchive-3.8.12.tar.gz --check
```

移除 `--check` 会写入新 WASM。脚本只在临时目录展开已校验的源码并编译。本版用 Zig 0.13.0 的 wasm32-wasi 目标和 -Oz 编译，仅在临时源码中对 archive_read_support_format_rar.c 的 read_exttime 加入一对关闭和恢复优化的 pragma。这个调整避免部分带扩展时间戳的 RAR4 报头被误判。上游长度校验保持完整。已用本地源码包执行字节比对，并在离线 Edge 中对照 RAR4 普通存储、常规压缩和最佳压缩样本，以及六份 RAR5 的文件名与 CRC32。未随源码分发用户样本。

- [libarchive 3.8.12 正式发布](https://github.com/libarchive/libarchive/releases/tag/v3.8.12)和[同一源码包](https://www.libarchive.org/downloads/libarchive-3.8.12.tar.gz)的 SHA-256 为 `6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454`。
- 本目录编译产物的 SHA-256 为 `a4f8514c12d2c0b72bd75d00e0447473c89858d125d8817ca75411f8557a6478`。

## 分发说明

项目的 JS、C 包装和编译脚本按 GPL-3.0-only 授权。libarchive、Unicode、WASI libc、Zig 及其组成部分沿用各自的许可，见 [libarchive.COPYING](libarchive.COPYING) 和 [第三方声明](THIRD_PARTY_NOTICES.txt)。没有使用 RARLAB UnRAR 或基于它的封装。发布带预编译 WASM 的成品时，请一并提供对应的项目源码、编译脚本、声明，以及可取得上述固定版本的 libarchive 源码包的地址或镜像。
