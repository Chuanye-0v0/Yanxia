// SPDX-License-Identifier: GPL-3.0-only
let library,
  initialRecipes,
  previous = null,
  pending = false;
const options = { seed: '凤凰初晴', terrain: 'valley', density: 'normal', bridges: '0' };
let params = { ...options, ...settings.plan };
function fillPlan() {
  for (const k in options) $(k).value = params[k];
  $('seedname').textContent = '种子 · ' + params.seed;
  $('back').disabled = !previous;
  const m = town();
  $('figures').textContent =
    m.title +
    '　' +
    m.count +
    ' 栋水宅 · ' +
    (m.places.length - m.count - 1) +
    ' 处山居和商铺 · ' +
    m.crossings.length +
    ' 座桥';
}
function form(visible) {
  $('seedform').hidden = !visible;
  $('plan').setAttribute('aria-expanded', visible);
  if (visible) {
    off();
    fillPlan();
  }
}
function setCrossings(m) {
  $('camera')
    .querySelectorAll('[value^="bridge"]')
    .forEach((o) => o.remove());
  $('pins').replaceChildren();
  m.crossings.forEach(([name], i) => {
    $('camera').add(new Option('看桥 · ' + name, 'bridge' + i));
    const b = document.createElement('button');
    b.textContent = ['雨桥', '虹桥', '青石渡', '渡月桥', '听水桥'][i];
    b.title = '近看' + name;
    b.onclick = () => view('bridge' + i);
    $('pins').append(b);
  });
  if (![...$('camera').options].some((o) => o.value === settings.camera)) settings.camera = 'wide';
}
function renderTown(input, restore = false) {
  recipes.length = initialRecipes;
  const m = village(input.seed, input);
  if (!restore) {
    if (demo) review();
    previous = { ...params };
    settings.exhibit = true;
    paused = false;
    progress = 0.946;
    settings.camera = 'wide';
    manual();
    state.t = 0;
  }
  params = { ...input };
  settings.plan = params;
  towns = [m];
  current = 0;
  setCrossings(m);
  fillPlan();
  updateControls();
  select(0);
  frame();
  viewer.validate();
  lastNow = 0;
  dirty = true;
}
function change(input) {
  if (pending || !ready) return;
  form(false);
  off();
  pending = true;
  systemPause = true;
  $('loading').textContent = '正在落桥、铺街、安置人家…';
  $('loading').style.opacity = 1;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      try {
        renderTown(input);
        save();
      } catch (e) {
        console.error(e);
        try {
          renderTown(params, true);
        } catch (b) {
          fallback(b);
          return;
        }
        $('toast').textContent = '这处地形无法落位，请换个种子。';
        $('toast').hidden = false;
        setTimeout(() => ($('toast').hidden = true), 3500);
      } finally {
        pending = false;
        systemPause = false;
      }
      $('loading').style.opacity = 0;
    }),
  );
}
$('plan').onclick = () => {
  if (ready) form($('seedform').hidden);
};
$('shuffle').onclick = () =>
  change({ ...params, seed: String(100000 + Math.floor(Math.random() * 900000)) });
$('seedform').onsubmit = (e) => {
  e.preventDefault();
  const input = Object.fromEntries(Object.keys(options).map((k) => [k, $(k).value.trim()]));
  if (input.seed) change(input);
  else $('seed').focus();
};
$('back').onclick = () => {
  if (previous) change(previous);
};
$('tour').onclick = () => {
  off();
  review(false);
};
document.addEventListener('pointerdown', (e) => {
  if (!$('seeds').contains(e.target)) form(false);
});
async function init() {
  const z = Uint8Array.from(atob($('data').textContent), (s) => s.charCodeAt(0));
  const stream = new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'));
  ({ geo, recipes, library } = await new Response(stream).json());
  $('data').remove();
  initialRecipes = recipes.length;
  $('choose').hidden = true;
  viewer = scene(stage, [1, 0.7, 0.4]);
  renderTown(params, true);
  $('loading').style.opacity = 0;
  ready = true;
  off();
  setInterval(() => loop(performance.now()), 1000 / 30);
}
init().catch(fallback);
