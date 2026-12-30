// SPDX-License-Identifier: GPL-3.0-only
(function () {
  'use strict';
  // The same local quads as the GL viewer. Pixel-depth tests keep thin rails,
  // glass panes and stepped roof edges independent of group order.
  const models = new WeakMap();
  const groundBlocks = [
    ['solid', {}, {}, [[-1, ['97856b']]]],
    ['water', {}, {}, [[-1, ['488697']]]],
  ];
  function box(x, y, z, X, Y, Z) {
    return [
      [0, x, y, z, X, y, z, x, y, Z],
      [0, x, Y, z, x, Y, Z, X, Y, z],
      [0, x, y, z, x, Y, z, X, y, z],
      [0, x, y, Z, X, y, Z, x, Y, Z],
      [0, x, y, z, x, y, Z, x, Y, z],
      [0, X, y, z, X, Y, z, X, y, Z],
    ];
  }
  const unit = box(0, 0, 0, 1, 1, 1);
  function fallback(n, p) {
    if (/shingle_flat/.test(n)) {
      const shift = n.endsWith('lower') ? 0 : 0.5;
      return box(0, 0, 0, 1, 0.16, 1).map(([i, ...v]) => {
        for (let j = 0; j < 9; j += 3) {
          const x = v[j],
            z = v[j + 2];
          v[j + 1] += shift + 0.48 * ({ north: 1 - z, south: z, east: x, west: 1 - x }[p.facing] || 0);
        }
        return [1, ...v];
      });
    }
    if (/slab/.test(n) && p.type !== 'double')
      return box(0, p.type === 'top' ? 0.5 : 0, 0, 1, p.type === 'top' ? 1 : 0.5, 1);
    if (/pane|paperwall|panel/.test(n))
      return p.north === 'true' ? box(0.42, 0, 0, 0.58, 1, 1) : box(0, 0, 0.42, 1, 1, 0.58);
    if (/lantern|torch/.test(n)) return box(0.33, 0.1, 0.33, 0.67, 0.85, 0.67);
    if (n.endsWith('fence')) return box(0.36, 0, 0.36, 0.64, 1, 0.64);
    return unit;
  }
  function shape(r, geo) {
    const prior = models.get(r);
    if (prior && prior.geo === geo) return prior.faces;
    const [name, p, mats, parts] = r,
      faces = [];
    const lamp = /lantern|torch|glowstone|shroomlight|end_rod/.test(name);
    const tile =
      name.includes('shingle') || Object.values(mats).some((v) => v.endsWith('gray_brick_extra'));
    for (const [gid, colors] of parts) {
      const quads = r.quads || (gid < 0 ? unit : geo?.[gid] || fallback(name, p));
      for (const [slot, x, y, z, bx, by, bz, cx, cy, cz, tri] of quads) {
        // Grass has a second, coplanar tint pass in the block model.
        if (name === 'minecraft:grass_block' && slot === 3) continue;
        const u = bx - x,
          v = by - y,
          w = bz - z,
          i = cx - x,
          j = cy - y,
          k = cz - z;
        let a = v * k - w * j,
          b = w * i - u * k,
          c = u * j - v * i;
        const len = Math.hypot(a, b, c);
        if (len < 1e-7) continue;
        a /= len;
        b /= len;
        c /= len;
        let color = parseInt(colors[slot] || colors[0] || '887a60', 16);
        let red = color >> 16,
          green = (color >> 8) & 255,
          blue = color & 255;
        if (color === 0xcfd5d6) {
          red = 235;
          green = 236;
          blue = 233;
        }
        if (
          tile &&
          Math.max(red, green, blue) < 110 &&
          Math.max(red, green, blue) - Math.min(red, green, blue) < 22
        ) {
          red = 65;
          green = 66;
          blue = 72;
        }
        if (lamp && y < 0.7) {
          red = 255;
          green = 191;
          blue = 85;
        }
        const light =
          lamp || (name.startsWith('domum_ornamentum:') && name.endsWith('_light') && slot === 0);
        const amt = light ? 1 : 0.73 + 0.18 * b + 0.26 * Math.max(0, -0.48 * a + 0.78 * b + 0.47 * c);
        let edge = 0;
        if (tile && red < 110 && name.includes('shingle') && b > 0.6) edge = Math.abs(v) < 0.01 ? 1 : 2;
        else if (name.endsWith('_planks')) edge = Math.abs(v) > 0.5 ? 1 : 2;
        else if (name === 'minecraft:grass_block' && slot === 2) edge = 3;
        faces.push({
          tri,
          x,
          y,
          z,
          u,
          v,
          w,
          i,
          j,
          k,
          a,
          b,
          c,
          r: red * amt,
          g: green * amt,
          bv: blue * amt + (light ? 0 : Math.max(0, 1 - amt) * 14),
          edge,
          light,
        });
      }
    }
    faces.solid =
      faces.length === 6 &&
      faces.every(
        (f) =>
          Math.abs(f.a) + Math.abs(f.b) + Math.abs(f.c) === 1 &&
          Math.hypot(f.u, f.v, f.w) === 1 &&
          Math.hypot(f.i, f.j, f.k) === 1 &&
          f.a * (f.x - 0.5) + f.b * (f.y - 0.5) + f.c * (f.z - 0.5) === 0.5,
      );
    faces.roof = tile || name.endsWith('_slab');
    models.set(r, { geo, faces });
    return faces;
  }
  function rgba(r, g, b) {
    return Math.min(255, r) | 0 | (Math.min(255, g) << 8) | (Math.min(255, b) << 16) | 0xff000000;
  }
  function picker(ids, width, height, ss) {
    const stride = width * ss;
    return {
      pick(px, py) {
        if (!(px >= 0 && py >= 0 && px < width && py < height)) return -1;
        const i = Math.floor(py * ss) * stride + Math.floor(px * ss);
        if (ss === 1 || ids[i] >= 0) return ids[i];
        const j = Math.floor(py) * ss * stride + Math.floor(px) * ss;
        return Math.max(ids[j], ids[j + 1], ids[j + stride], ids[j + stride + 1]);
      },
    };
  }
  function drawLite(canvas, building, recipes, opts = {}) {
    const {
      yaw = 0.64,
      pitch = 0.46,
      scale = 1,
      panX = 0,
      panY = 0,
      cut = Infinity,
      ground = true,
      focus = -1,
    } = opts;
    const ctx = canvas.getContext('2d'),
      width = canvas.width,
      height = canvas.height;
    if (!width || !height || !ctx) return { pick: () => -1 };
    const ss = width * height <= 150000 ? 2 : 1,
      W = ss * width,
      H = ss * height;
    const [w, h, d] = building.d,
      layer = w * d,
      groups = [];
    const solid = new Uint8Array(layer * h);
    let x0 = w,
      y0 = h,
      z0 = d,
      x1 = 0,
      y1 = 0,
      z1 = 0;
    for (const [id, keys] of building.groups) {
      if (id < 0 && !ground) continue;
      const r = id < 0 ? groundBlocks[-id - 1] : recipes[id];
      if (!r) continue;
      const fs = shape(r, recipes.geo);
      if (!fs.length) continue;
      groups.push([fs, keys]);
      for (const key of keys) {
        const x = key % w,
          y = (key / layer) | 0,
          z = ((key / w) | 0) % d;
        if (y < cut) solid[key] = fs.solid ? 2 : fs.roof ? 1 : 0;
        x0 = Math.min(x, x0);
        x1 = Math.max(x + 1, x1);
        y0 = Math.min(y, y0);
        y1 = Math.max(y + 1, y1);
        z0 = Math.min(z, z0);
        z1 = Math.max(z + 1, z1);
      }
    }
    if (building.props) groups.push([shape(building.props, recipes.geo), [0]]);
    const sy = Math.sin(yaw),
      cy = Math.cos(yaw),
      sp = Math.sin(pitch),
      cp = Math.cos(pitch);
    const lx = cp * sy,
      ly = sp,
      lz = cp * cy;
    const dx = (x1 - x0) / 2 + 0.25,
      dy = (y1 - y0) / 2 + 0.25,
      dz = (z1 - z0) / 2 + 0.25;
    const radius = opts.frame
      ? opts.frame.radius
      : (Math.max(
          0.05,
          ((Math.abs(cy) * dx + Math.abs(sy) * dz) * H) / W,
          Math.abs(sy * sp) * dx + Math.abs(cp) * dy + Math.abs(cy * sp) * dz,
        ) *
          1.095) /
        scale;
    const size = (H * 0.5) / radius,
      X = cy * size,
      Z = -sy * size,
      U = sy * sp * size,
      V = -cp * size,
      T = cy * sp * size;
    if (opts.frame) {
      [x0, y0, z0] = opts.frame.center;
      [x1, y1, z1] = opts.frame.center;
    }
    const ox = (W * (1 + panX) - X * (x0 + x1) - Z * (z0 + z1)) * 0.5;
    const oy = (H * (1 - panY) - U * (x0 + x1) - V * (y0 + y1) - T * (z0 + z1)) * 0.5;
    const frame = ctx.createImageData(width, height);
    const out = new Uint32Array(frame.data.buffer);
    const pixels = ss === 1 ? out : new Uint32Array(W * H);
    const zbuffer = new Float32Array(W * H).fill(-Infinity);
    const ids = new Int32Array(W * H).fill(-1);
    // Each projected face is an affine parallelogram. Intersect a horizontal
    // scanline with 0 <= u,v <= 1, then increment depth along that span.
    function face(f, x, y, z, key, factor, shadow) {
      const ax = x + f.x,
        ay = y + f.y,
        az = z + f.z;
      const lo = Math.max(0, Math.ceil(ay + f.minY - 0.5)),
        hi = Math.min(H, Math.ceil(ay + f.maxY - 0.5));
      if (hi <= lo || ax + f.maxX < 0 || ax + f.minX > W) return;
      const shade = f.light ? 1 : factor;
      const selected = key === focus || !!opts.mark;
      let color = selected ? rgba(255, 169, 54) : rgba(f.r * shade, f.g * shade, f.b * shade);
      if (opts.mark) {
        const g = 0.26 * f.r + 0.58 * f.g + 0.16 * f.b;
        color = opts.mark[key]
          ? rgba(...opts.accent.map((v) => v * (168 + 0.54 * g)))
          : rgba(g * 0.76 + 42, g * 0.76 + 42, g * 0.76 + 42);
      }
      const accent =
        f.edge && !selected && size > 8
          ? f.edge === 3
            ? rgba(105 * shade, 134 * shade, 68 * shade)
            : rgba(f.r * shade * 0.76, f.g * shade * 0.76, f.b * shade * 0.76)
          : color;
      const dark =
        shadow && !selected ? rgba(f.r * shade * 0.8, f.g * shade * 0.81, f.b * shade * 0.86) : color;
      const mid =
        shadow && !selected ? rgba(f.r * shade * 0.9, f.g * shade * 0.91, f.b * shade * 0.93) : color;
      for (let row = lo; row < hi; row++) {
        const yy = row + 0.5 - ay,
          ua = yy * f.uy,
          va = yy * f.vy;
        let left = f.minX,
          right = f.maxX;
        if (f.ux !== 0) {
          const l = -ua * f.iu;
          left = Math.max(left, l + f.il);
          right = Math.min(right, l + f.ih);
        } else if (ua < 0 || ua > 1) continue;
        if (f.vx !== 0) {
          const l = -va * f.iv;
          left = Math.max(left, l + f.jl);
          right = Math.min(right, l + f.jh);
        } else if (va < 0 || va > 1) continue;
        const start = Math.max(0, Math.ceil(left + ax - 0.50001)),
          end = Math.min(W, Math.floor(right + ax - 0.49999) + 1);
        const xx = start + 0.5 - ax;
        let depth = az + yy * f.zy + xx * f.zx,
          u = ua + xx * f.ux,
          v = va + xx * f.vx;
        for (
          let q = row * W + start, last = row * W + end;
          q < last;
          q++, depth += f.zx, u += f.ux, v += f.vx
        ) {
          if ((f.tri && u + v > 1.00001) || depth < zbuffer[q] + 0.00001) continue;
          zbuffer[q] = depth;
          ids[q] = key;
          const t = f.upright ? u : v;
          pixels[q] =
            accent !== color &&
            ((f.edge === 1 && (u * 4) % 1 < 0.09) ||
              (f.edge === 2 && (v * 4) % 1 < 0.09) ||
              (f.edge === 3 && t > 0.82))
              ? accent
              : shadow
                ? t > 0.66
                  ? dark
                  : t > 0.28
                    ? mid
                    : color
                : color;
        }
      }
    }
    for (const [fs, keys] of groups) {
      const faces = [];
      for (const f of fs) {
        if (lx * f.a + ly * f.b + lz * f.c < 1e-6) continue;
        const ax = X * f.u + Z * f.w,
          ay = U * f.u + V * f.v + T * f.w,
          az = lx * f.u + ly * f.v + lz * f.w;
        const bx = X * f.i + Z * f.k,
          by = U * f.i + V * f.j + T * f.k,
          bz = lx * f.i + ly * f.j + lz * f.k;
        const det = ax * by - ay * bx;
        if (Math.abs(det) < 1e-6) continue;
        const ux = by / det,
          uy = -bx / det,
          vx = -ay / det,
          vy = ax / det;
        const iu = ux ? 1 / ux : 0,
          iv = vx ? 1 / vx : 0;
        faces.push({
          tri: f.tri,
          x: f.x * X + f.z * Z,
          y: f.x * U + f.y * V + f.z * T,
          z: f.x * lx + f.y * ly + f.z * lz,
          minX: Math.min(0, ax) + Math.min(0, bx),
          maxX: Math.max(0, ax) + Math.max(0, bx),
          minY: Math.min(0, ay) + Math.min(0, by),
          maxY: Math.max(0, ay) + Math.max(0, by),
          ux,
          uy,
          vx,
          vy,
          iu,
          iv,
          il: Math.min(0, iu),
          ih: Math.max(0, iu),
          jl: Math.min(0, iv),
          jh: Math.max(0, iv),
          zx: az * ux + bz * vx,
          zy: az * uy + bz * vy,
          r: f.r,
          g: f.g,
          b: f.bv,
          light: f.light,
          edge: f.edge,
          upright: f.v > 0.5,
          nx: f.a,
          ny: f.b,
          nz: f.c,
          step: f.a + f.b * layer + f.c * w,
        });
      }
      for (const key of keys) {
        const y = (key / layer) | 0;
        if (y >= cut) continue;
        const x = key % w,
          z = ((key / w) | 0) % d;
        const sx = ox + X * x + Z * z,
          sy = oy + U * x + V * y + T * z,
          sz = lx * x + ly * y + lz * z;
        const shade = 0.991 + (Math.imul(key, 0x9e3779b1) >>> 25) / 7000;
        for (const f of faces) {
          let shadow = false;
          if (fs.solid && x + f.nx >= 0 && x + f.nx < w && z + f.nz >= 0 && z + f.nz < d) {
            const next = key + f.step;
            if (solid[next] === 2) continue;
            shadow = f.ny === 0 && solid[next + layer] > 0;
          }
          face(f, sx, sy, sz, key, shade, shadow);
        }
      }
    }
    if (ss === 2) {
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const i = 2 * (y * W + x),
            a = pixels[i],
            b = pixels[i + 1],
            c = pixels[i + W],
            d = pixels[i + W + 1];
          const n = (a >>> 31) + (b >>> 31) + (c >>> 31) + (d >>> 31);
          if (!n) continue;
          out[y * width + x] =
            (((a & 255) + (b & 255) + (c & 255) + (d & 255)) / n) |
            (((((a >> 8) & 255) + ((b >> 8) & 255) + ((c >> 8) & 255) + ((d >> 8) & 255)) / n) << 8) |
            (((((a >> 16) & 255) + ((b >> 16) & 255) + ((c >> 16) & 255) + ((d >> 16) & 255)) / n) << 16) |
            (((255 * n) / 4) << 24);
        }
    }
    ctx.putImageData(frame, 0, 0);
    return picker(ids, width, height, ss);
  }
  window.drawLite = drawLite;
})();
