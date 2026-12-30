// SPDX-License-Identifier: GPL-3.0-only
function landscape(canvas, night = false, mini = false) {
  const w = (canvas.width = Math.max(1, canvas.clientWidth * 1.5)),
    h = (canvas.height = Math.max(1, canvas.clientHeight * 1.5)),
    g = canvas.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, night ? '#142739' : '#fcfaf1');
  bg.addColorStop(1, night ? '#294952' : '#e3eee5');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  const x = w * (mini ? 0.826 : 0.872),
    y = h * (mini ? 0.335 : 0.16),
    r = Math.min(w, h) * (mini ? 0.188 : 0.047);
  let seed = 5239;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (night) {
    g.fillStyle = '#fbf8c98c';
    for (let i = 0; i < 110; i++) g.fillRect(rnd() * w, rnd() * 0.71 * h, 2, 2);
  }
  const sun = g.createRadialGradient(x, y, r, x, y, r * 3);
  sun.addColorStop(0, night ? '#fff8bc21' : '#ffbf6533');
  sun.addColorStop(1, '#fff0a000');
  g.fillStyle = sun;
  g.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
  g.fillStyle = night ? '#ffe3adce' : '#e38c61a8';
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
  g.fill();
  for (let i = 0; i < 4; i++) {
    let vals = Array.from({ length: 15 }, (_, j) =>
      mini
        ? 0.39 + 0.098 * i + 0.2 * Math.sin(j * 0.67 - 1.85) + 0.22 * rnd()
        : 0.85 + 0.06 * i - (0.16 * Math.abs(j - 7)) / 7 - 0.087 * rnd(),
    );
    for (let k = 0; k < 7; k++) {
      const v = [];
      for (let j = 0; j < vals.length - 1; j++)
        v.push(vals[j], (vals[j] + vals[j + 1]) / 2 + (rnd() - 0.5) * (0.083 * Math.pow(0.69, k)));
      vals = [...v, vals.at(-1)];
    }
    g.beginPath();
    g.moveTo(0, h);
    vals.forEach((y, j) => g.lineTo((w * j) / (vals.length - 1), h * y));
    g.lineTo(w, h);
    g.closePath();
    g.fillStyle = night ? '#091d32a0' : mini ? '#497c6b42' : '#37615220';
    g.fill();
  }
  if (mini) {
    const veil = g.createLinearGradient(0, 0, w, 0);
    veil.addColorStop(0, '#f6f3e8');
    veil.addColorStop(w < 980 ? 0.56 : 0.33, '#f6f4e6ed');
    veil.addColorStop(0.82, '#f3eed900');
    g.fillStyle = veil;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#36534a99';
    g.lineWidth = Math.max(1.5, r * 0.035);
    for (let i = 0; i < 5; i++) {
      const X = x - r * (1.6 + i * 0.89),
        Y = y + r * (0.55 * rnd() - 0.13),
        b = r * (0.14 + 0.11 * rnd());
      g.beginPath();
      g.moveTo(X - b, Y - b * 0.15);
      g.quadraticCurveTo(X - b * 0.42, Y - b * 0.19, X, Y + b * 0.36);
      g.quadraticCurveTo(X + 0.36 * b, Y - 0.12 * b, X + 0.88 * b, Y - 0.33 * b);
      g.stroke();
    }
  }
}
const state = { mode: 'single', mark: false, sun: 1, dx: 0, dy: 0, zoom: 1, yaw: 0, pitch: 0, cut: -1 };
let family,
  idx,
  panes,
  frameRequest,
  changed,
  models = [],
  grids = [],
  points = [];
// Pack both models into one virtual bounding box so that a change in the
// exported footprint never shifts the comparison camera or clips a wing.
function sharedFrame(a, b) {
  const d = b.d.map((size, i) => Math.max(size, a?.d[i] || 0)),
    [w, , depth] = d;
  const indices = [];
  for (const v of [a, b])
    if (v)
      for (const [, cells] of v.groups)
        for (const k of cells) {
          if (v.d[0] === w && v.d[2] === depth) indices.push(k);
          else {
            const [x, y, z] = pointAt(v, k);
            indices.push((y * depth + z) * w + x);
          }
        }
  return { d, indices };
}
function draw() {
  frameRequest = 0;
  if (!family || $('viewer').hidden || !panes) return;
  const rect = $('after').getBoundingClientRect(),
    ratio = rect.width / Math.max(1, rect.height);
  // A construction chapter changes the visible range, not the camera bounds.
  const pose = [state.yaw, state.pitch, ratio].join('/');
  if (points.pose !== pose) {
    points.pose = pose;
    points.frame = fit(points, points.indices, state.yaw, state.pitch, ratio, 1.14);
  }
  const frame = { ...points.frame };
  if (sitePlayback) {
    frame.center = frame.center.map((v, i) => v - points.shift[i]);
    const focus = sitePlayback.model.props.focus;
    if (sitePlayback.follow && focus) {
      frame.center = focus;
      frame.radius = Math.max(3.6, 4 / ratio);
    }
  }
  frame.radius /= state.zoom;
  for (let i = 0; i < 2; i++) if (models[i]) panes[i].draw(frame);
  state.cut = +$('cut').value;
}
function schedule() {
  if (!frameRequest) frameRequest = requestAnimationFrame(draw);
}
function reset() {
  Object.assign(state, {
    zoom: 1,
    dx: 0,
    dy: 0,
    yaw: family.views[idx].yaw,
    pitch: family.views[idx].pitch,
  });
  $('readout').hidden = true;
  schedule();
}
function split(n) {
  n = clamp(n, 0, 100);
  $('stage').style.setProperty('--split', n + '%');
  $('handle').setAttribute('aria-valuenow', Math.round(n));
}
function zoom(f) {
  state.zoom = clamp(state.zoom * f, 0.27, 12);
  schedule();
}
function setCut(n) {
  $('cut').value = clamp(n, 1, +$('cut').max);
  $('layer').textContent = $('cut').value + ' / ' + $('cut').max;
  $('readout').hidden = true;
  schedule();
}
function bindModels() {
  const ref = $('against').value,
    now = family.views[idx],
    prior = ref === '' ? null : family.views[+ref];
  models = [prior, now];
  grids = models.map((v) => v && gridFor(v));
  points = sharedFrame(prior, now);
  state.mode = prior ? $('mode').value : 'single';
  $('stage').dataset.mode = state.mode;
  $('before').hidden = $('mark').hidden = $('mode').hidden = !prior;
  $('divider').hidden = state.mode !== 'swipe';
  $('before').querySelector('.tag').textContent = prior ? levelName(prior) : '';
  $('after').querySelector('.tag').textContent = levelName(now);
  if (!prior) {
    state.mark = false;
    changed = null;
  } else changed = compareModels(prior, now, ...grids);
  $('mark').setAttribute('aria-pressed', state.mark);
  $('diff').textContent = prior
    ? changed.count.toLocaleString() +
      ' 格变化' +
      (prior.d.join() != now.d.join() ? ' · 按蓝图原点对齐' : '')
    : '';
  if (prior) panes[0].load(prior, changed.ma);
  panes[1].load(now, changed?.mb || new Uint8Array(grids[1].length));
  $('cut').max = Math.max(prior?.d[1] || 1, now.d[1]);
  $('light').disabled = panes[1].software() || (!!prior && panes[0].software());
  $('tip').textContent = $('light').disabled
    ? '简化绘制 · 拖动旋转，点方块查看材质'
    : '拖动旋转 · 滚轮缩放 · 右键平移 · 点方块看材质';
  setCut(+$('cut').max);
  split(50);
  schedule();
}
function showLevel(i, resetView = false) {
  if (sitePlayback) stopSite(false);
  idx = i;
  const v = family.views[i],
    old = $('against').value;
  $('levels').replaceChildren();
  $('against').replaceChildren(new Option('单图', ''));
  family.views.forEach((m, j) => {
    const b = el('button', '', m.level == null ? '独立图' : String(m.level) + ' 级');
    b.onclick = () => showLevel(j);
    b.setAttribute('aria-pressed', i === j);
    $('levels').append(b);
    if (j !== i) $('against').add(new Option('对照 ' + levelName(m), j));
  });
  if (!resetView && old !== '') $('against').value = String(Number(old) === i ? (i ? i - 1 : 1) : old);
  $('comparison').hidden = family.views.length < 2;
  $('metrics').textContent =
    v.d.join(' × ') +
    ' 格　·　' +
    v.count.toLocaleString() +
    ' 方块' +
    (v.proxy ? '　·　' + v.proxy + ' 格简化显示' : '');
  bindModels();
  if (resetView) reset();
}
function pick(x, y) {
  if (sitePlayback) return;
  const stage = $('stage').getBoundingClientRect();
  const i =
    state.mode === 'duo'
      ? +(x > stage.left + stage.width / 2)
      : state.mode === 'swipe'
        ? +(x > stage.left + (stage.width * Number($('handle').getAttribute('aria-valuenow'))) / 100)
        : 1;
  const pane = panes[i],
    rect = pane.shot().getBoundingClientRect(),
    k = pane.pick((x - rect.left) / rect.width, (y - rect.top) / rect.height);
  const id = grids[i][k];
  $('readout').hidden = k < 0 || id == null || id === SKIP;
  if ($('readout').hidden) return;
  const [name, p, m] = id < 0 ? [id === -1 ? '地形占位' : '水体占位', {}, {}] : recipes[id];
  const format = (o) => Object.entries(o).map(([k, v]) => shortId(k).replace(/^block\//, '') + ' = ' + v);
  $('info').textContent = [
    levelName(models[i]) + '　(' + pointAt(models[i], k).join(', ') + ')',
    name,
    format(p).join(' · '),
    ...format(m),
  ]
    .filter(Boolean)
    .join('\n');
}
function gestures() {
  const stage = $('stage'),
    touches = new Map();
  let base,
    handle,
    dragged = false;
  function origin() {
    if (!touches.size) return;
    const [a, b] = touches.values();
    base = { ...state, x: a.clientX, y: a.clientY, pan: a.button !== 0 || a.shiftKey };
    if (b) {
      base.x = (a.clientX + b.clientX) / 2;
      base.y = (a.clientY + b.clientY) / 2;
      base.size = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
    }
  }
  stage.oncontextmenu = (e) => e.preventDefault();
  stage.onpointerdown = (e) => {
    if (e.target.closest('#readout')) return;
    if (e.target.closest('#divider') && state.mode === 'swipe') {
      handle = e.pointerId;
      stage.setPointerCapture(e.pointerId);
      return;
    }
    if (handle !== undefined) return;
    dragged = touches.size > 0 || e.button !== 0;
    touches.set(e.pointerId, e);
    stage.setPointerCapture(e.pointerId);
    origin();
  };
  stage.onpointermove = (e) => {
    if (handle === e.pointerId) {
      const r = stage.getBoundingClientRect();
      split((100 * (e.clientX - r.left)) / r.width);
      return;
    }
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, e);
    const [a, b] = touches.values();
    let x = a.clientX,
      y = a.clientY;
    if (b) {
      x = (x + b.clientX) / 2;
      y = (y + b.clientY) / 2;
      state.zoom = clamp(
        (base.zoom * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) / base.size,
        0.27,
        12,
      );
    }
    const dx = x - base.x,
      dy = y - base.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) dragged = true;
    if (!dragged) return;
    if (b || base.pan) {
      const c = panes[1].shot();
      state.dx = base.dx + (2 * dx) / c.clientWidth;
      state.dy = base.dy - (2 * dy) / c.clientHeight;
    } else {
      state.yaw = base.yaw - 0.009 * dx;
      state.pitch = clamp(base.pitch + 0.008 * dy, -0.25, Math.PI / 2);
    }
    schedule();
  };
  stage.onpointerup =
    stage.onpointercancel =
    stage.onlostpointercapture =
      (e) => {
        if (handle === e.pointerId) handle = undefined;
        if (touches.delete(e.pointerId)) {
          if (!dragged && e.type === 'pointerup') pick(e.clientX, e.clientY);
          origin();
        }
      };
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0014));
    },
    { passive: false },
  );
  $('handle').onkeydown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.stopPropagation();
      e.preventDefault();
      split(+$('handle').getAttribute('aria-valuenow') + (e.key === 'ArrowRight' ? 4 : -4));
    }
  };
  $('handle').ondblclick = () => split(50);
}
function photo() {
  draw();
  const a = panes[1].shot(),
    b = panes[0].shot(),
    w = a.width * (state.mode === 'duo' ? 2 : 1),
    h = a.height;
  const canvas = el('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  c.drawImage($('mountains'), 0, 0, w, h);
  if (state.mode !== 'single') c.drawImage(b, 0, 0, a.width, h);
  if (state.mode === 'swipe') {
    c.beginPath();
    c.rect((+$('handle').getAttribute('aria-valuenow') * w) / 100, 0, w, h);
    c.clip();
  }
  c.drawImage(a, w - a.width, 0, a.width, h);
  canvas.toBlob((blob) => {
    if (blob)
      download(
        blob,
        family.title +
          '-' +
          (sitePlayback
            ? '施工-' + levelName(sitePlayback.model.site.c.target)
            : levelName(family.views[idx])) +
          '.png',
      );
  });
}
function initViewer() {
  const options = { state, geo, recipes, cutoff: () => +$('cut').value, schedule };
  panes = [scene($('before'), [1, 0.37, 0.17], options), scene($('after'), [0.09, 0.82, 0.65], options)];
  gestures();
  initConstruction();
  $('minus').onclick = () => zoom(0.8);
  $('plus').onclick = () => zoom(1.25);
  $('reset').onclick = () => {
    reset();
    if (sitePlayback) {
      sitePlayback.follow = false;
      pressed($('follow'), false);
    }
    setCut(+$('cut').max);
  };
  $('top').onclick = () => {
    reset();
    if (sitePlayback) {
      sitePlayback.follow = false;
      pressed($('follow'), false);
    }
    state.yaw = 0;
    state.pitch = Math.PI / 2;
    schedule();
  };
  $('photo').onclick = photo;
  $('against').onchange = bindModels;
  $('mode').onchange = () => {
    state.mode = $('mode').value;
    $('stage').dataset.mode = state.mode;
    $('divider').hidden = state.mode !== 'swipe';
    schedule();
  };
  $('mark').onclick = () => {
    state.mark = !state.mark;
    $('mark').setAttribute('aria-pressed', state.mark);
    schedule();
  };
  $('cut').oninput = () => setCut(+$('cut').value);
  $('unpick').onclick = () => ($('readout').hidden = true);
  $('light').onchange = () => {
    state.sun = +$('light').value;
    landscape($('mountains'), state.sun === 2);
    schedule();
  };
  new ResizeObserver(() => {
    if ($('viewer').hidden) return;
    landscape($('mountains'), state.sun === 2);
    schedule();
  }).observe($('stage'));
}
