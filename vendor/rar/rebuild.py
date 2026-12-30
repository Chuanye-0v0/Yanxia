#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Build the isolated RAR reader. Requires Python 3.12+ and Zig 0.13.0."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request

HERE = Path(__file__).resolve().parent
VERSION = "3.8.12"
URL = f"https://www.libarchive.org/downloads/libarchive-{VERSION}.tar.gz"
SHA256 = "6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454"
UNITS = """
acl blake2sp_ref blake2s_ref check_magic crc32 entry entry_copy_stat entry_sparse
entry_stat entry_xattr ppmd7 read read_open_memory read_support_format_rar
read_support_format_rar5 string string_sprintf time util virtual
""".split()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", type=Path, help="local libarchive-3.8.12.tar.gz (offline)")
    ap.add_argument("--zig", default=os.environ.get("ZIG", "zig"))
    ap.add_argument("--check", action="store_true", help="compare with the bundled WASM without replacing it")
    opt = ap.parse_args()
    zig = shutil.which(opt.zig)
    if not zig or subprocess.check_output([zig, "version"], text=True).strip() != "0.13.0":
        raise SystemExit("Zig 0.13.0 is required. Pass --zig /path/to/zig.")
    zig = str(Path(zig).resolve())
    if opt.source:
        src = opt.source.read_bytes()
    else:
        print("Downloading", URL)
        with urllib.request.urlopen(URL, timeout=90) as response:
            src = response.read(16 * 1024 * 1024)
    if hashlib.sha256(src).hexdigest() != SHA256:
        raise SystemExit("libarchive source SHA-256 mismatch")
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        archive = work / "source.tar.gz"
        archive.write_bytes(src)
        with tarfile.open(archive, "r:gz") as tar:
            tar.extractall(work / "local", filter="data")
        for name in ("config.h", "reader.c"):
            shutil.copyfile(HERE / name, work / name)
        lib = f"local/libarchive-{VERSION}/libarchive"
        # Zig 0.13.0 with -Oz rejects some valid legacy extended timestamps.
        # Preserve upstream bounds checks. Disable optimization only in this function.
        rar = work / lib / "archive_read_support_format_rar.c"
        code = rar.read_text(encoding="utf-8")
        for symbol, toggle in (("read_exttime", "off"), ("read_symlink_stored", "on")):
            key = "static int\n" + symbol + "("
            if code.count(key) != 1:
                raise SystemExit("Unexpected libarchive source layout")
            code = code.replace(key, "#pragma clang optimize " + toggle + "\n" + key)
        rar.write_text(code, encoding="utf-8", newline="\n")
        cmd = [zig, "cc", "-target", "wasm32-wasi", "-mexec-model=reactor",
               "-DHAVE_CONFIG_H", "-I.", "-I" + lib, "-Oz", "-fvisibility=hidden",
               "-Wl,--strip-all", "-Wl,--import-memory", "-o", "lib.wasm", "reader.c"]
        cmd.extend(f"{lib}/archive_{name}.c" for name in UNITS)
        subprocess.run(cmd, cwd=work, check=True)
        wasm = (work / "lib.wasm").read_bytes()
    dest = HERE / "lib.wasm"
    if opt.check:
        if wasm != dest.read_bytes():
            raise SystemExit("WASM differs. Rebuilt SHA-256: " + hashlib.sha256(wasm).hexdigest())
    else:
        dest.write_bytes(wasm)
    print(hashlib.sha256(wasm).hexdigest(), "lib.wasm")


if __name__ == "__main__":
    main()
