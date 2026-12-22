'use strict';

const $ = (id) => document.getElementById(id);
const presets = EQ.studio;
const mobile = matchMedia('(max-width: 750px)');
const title = EQ.title;
let catalogRequest, searchTimer;
let extras = [],
  full = false,
  limit = 15;
let selected,
  generation = 0;
const selectedFromHash = () => [...presets, ...extras].find((p) => p.id === location.hash.slice(1));

// Magnitude of each float32 biquad at 48 kHz. Plot the correction separately
// from the profile's constant preamp, which is shown below the graph.
function correction(profile, hz) {
  const w = (2 * Math.PI * hz) / EQ.rate;
  const magnitude = (a, b, c) =>
    Math.hypot(a + b * Math.cos(w) + c * Math.cos(2 * w), b * Math.sin(w) + c * Math.sin(2 * w));
  return profile.bands.reduce(
    (db, [a, b, c, d, e]) => db + 20 * Math.log10(magnitude(a, b, c) / magnitude(1, d, e)),
    0,
  );
}

function draw() {
  const svg = $('curve');
  const width = Math.round(svg.clientWidth);
  if (!width || !selected?.bands) return;
  const height = svg.clientHeight || 170;
  const left = 32,
    right = width - 17,
    bottom = height - 24;
  const x = (f) => left + (Math.log10(f / 20) * (right - left)) / 3;
  const values = Array.from({ length: 401 }, (_, i) => correction(selected, 20 * 1000 ** (i / 400)));
  const scale = Math.max(3, Math.ceil(Math.max(...values.map(Math.abs)) / 3));
  const y = (gain) => 6 + ((scale * 3 - gain) * (bottom - 6)) / (scale * 6);
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.replaceChildren();
  function add(type, attrs, text = '') {
    const el = document.createElementNS('http://www.w3.org/2000/svg', type);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    el.textContent = text;
    svg.append(el);
    return el;
  }
  for (const db of [-2 * scale, -scale, 0, scale, 2 * scale]) {
    add('line', { x1: left, x2: right, y1: y(db), y2: y(db), class: db === 0 ? 'zero' : '' });
    add('text', { x: left - 10, y: y(db) + 4, 'text-anchor': 'end' }, db > 0 ? '+' + db : db);
  }
  for (const f of [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
    add('line', { x1: x(f), x2: x(f), y1: 6, y2: bottom });
    if (width < 415 && [50, 200, 2000, 10000].includes(f)) continue;
    add('text', { x: x(f), y: height - 5, 'text-anchor': 'middle' }, f < 1000 ? f : f / 1000 + 'k');
  }
  const points = Array.from({ length: 401 }, (_, i) => {
    const hz = 20 * 1000 ** (i / 400);
    return x(hz).toFixed(2) + ',' + y(values[i]).toFixed(2);
  });
  const path = 'M' + points.join(' L');
  add('path', { d: path + ' L' + right + ',' + y(0) + ' H' + left + ' Z', fill: 'var(--accent)', opacity: 0.12 });
  add('path', { d: path, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
}

function filter() {
  const matches = EQ.search(full ? [...presets, ...extras] : presets, $('search').value);
  const shown = matches.slice(0, limit);
  $('list').replaceChildren(...shown.map(rowFor));
  $('list').scrollTop = 0;
  $('more').hidden = shown.length === matches.length;
  $('count').textContent = shown.length + ' of ' + matches.length;
  $('empty').hidden = matches.length > 0;
  $('emptyHint').textContent = full
    ? 'Try the brand or a shorter model name.'
    : 'Try fewer words or search the full catalog.';
  displaySelection(shown.includes(selected));
  return matches.length;
}
function displaySelection(visible) {
  $('selection').hidden = !visible;
  $('prompt').hidden = visible;
  $('prompt').textContent = 'Choose a matching preset to see your download.';
  if (visible) draw();
}
function showDetail(active) {
  document.body.classList.toggle('picked', active);
  if (active) draw();
  if (!mobile.matches) return;
  if (active) $('detail').focus({ preventScroll: true });
  else $('search').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

async function fetchText(url) {
  const response = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error('Source unavailable');
  return response.text();
}
const pending = new Map();
async function load(p) {
  if (p.bands) return p;
  if (!pending.has(p))
    pending.set(
      p,
      fetchText(EQ.resultURL(p))
        .then(EQ.parse)
        .then((data) => Object.assign(p, data))
        .finally(() => pending.delete(p)),
    );
  return pending.get(p);
}
function plan() {
  const bank = [...($('studio').checked ? presets : EQ.starter)];
  let slot = presets.indexOf(selected);
  if (slot < 0) slot = 1;
  bank[slot] = selected;
  return { bank, slot };
}
function describe() {
  const { bank, slot } = plan();
  $('bank').replaceChildren(
    ...bank.map((p, i) => {
      const li = document.createElement('li');
      li.textContent = title(p) + (i === slot ? ' · default' : '');
      return li;
    }),
  );
  $('summary').textContent = 'New kit default · ' + title(selected);
}
function filename() {
  return 'autoeq-' + template.version + '-' + selected.id.replace(/^extra-/, '') + '.dkmod';
}
async function select(p, navigate = true) {
  clearTimeout(searchTimer);
  const token = ++generation;
  selected = p;
  if (navigate && selectedFromHash() !== p) history.pushState(null, '', '#' + p.id);
  const radio = $('radio-' + p.id);
  if (radio) {
    radio.checked = true;
    if (!mobile.matches) {
      const row = radio.closest('label');
      const view = $('list').getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      if (bounds.top < view.top || bounds.bottom > view.bottom)
        $('list').scrollTop += bounds.top - view.top - (view.height - bounds.height) / 2;
    }
  }
  displaySelection(true);
  $('maker').textContent = p.brand || 'Headphones';
  $('model').textContent = p.name;
  $('variant').textContent = p.variant;
  $('screen').textContent = p.label.join('\n');
  $('source').textContent = p.path ? 'AutoEq' : 'original starter tones';
  $('source').href = p.path ? EQ.resultURL(p) : 'https://github.com/Cartasiane/autoeq-digikit';
  $('loading').hidden = false;
  $('loading').textContent = 'Loading correction…';
  $('plot').hidden = true;
  $('retry').hidden = true;
  $('download').disabled = true;
  $('studio').disabled = false;
  $('next').hidden = true;
  $('status').textContent = '';
  $('url').hidden = true;
  describe();
  try {
    await load(p);
    if (token !== generation) return;
    $('loading').hidden = true;
    $('plot').hidden = false;
    $('gain').textContent = p.preamp.toFixed(1) + ' dB';
    $('rate').textContent = EQ.rate / 1000 + ' kHz';
    $('download').disabled = false;
    draw();
  } catch {
    if (token !== generation) return;
    $('loading').textContent =
      'Could not load a compatible 10-band profile. Check your connection or try another source.';
    $('retry').hidden = false;
  }
}

$('download').onclick = async () => {
  const token = generation;
  const { bank, slot } = plan();
  $('download').disabled = true;
  $('studio').disabled = true;
  $('next').hidden = true;
  $('status').textContent = 'Preparing your bank…';
  try {
    await Promise.all(bank.map(load));
    const file = await Pack.build(template, bank, slot);
    if (token !== generation || $('selection').hidden) return;
    const link = document.createElement('a');
    link.download = filename();
    link.href = URL.createObjectURL(file);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    $('next').hidden = false;
    $('status').textContent = 'File ready. Open Transfer → Modules in desktop Workbench.';
  } catch {
    if (token === generation)
      $('status').textContent = $('studio').checked
        ? 'Could not build the bank. Try again with other studio headphones unchecked.'
        : 'Could not build this mod. Try a different preset or download the starter.';
  } finally {
    if (token === generation) {
      $('download').disabled = false;
      $('studio').disabled = false;
    }
  }
};
$('studio').onchange = () => {
  describe();
  $('next').hidden = true;
  $('status').textContent = '';
};
$('retry').onclick = () => select(selected);
async function expand() {
  clearTimeout(searchTimer);
  if (catalogRequest) return catalogRequest;
  catalogRequest = loadCatalog();
  try {
    return await catalogRequest;
  } finally {
    catalogRequest = undefined;
  }
}
async function loadCatalog() {
  $('all').disabled = true;
  $('catalogStatus').textContent = 'Fetching index…';
  try {
    if (!extras.length) extras = EQ.index(await fetchText(EQ.base + 'INDEX.md'));
    full = true;
    $('all').textContent = 'Show studio bank only';
    $('catalogStatus').textContent = (presets.length + extras.length - 1).toLocaleString() + ' profiles';
    filter();
    return true;
  } catch {
    $('catalogStatus').textContent = 'Index unavailable. Retry or use the studio list.';
    $('emptyHint').textContent = 'Try the studio list or retry when online.';
    return false;
  } finally {
    $('all').disabled = false;
  }
}
$('all').onclick = async () => {
  if (full) {
    full = false;
    $('all').textContent = 'Search the full AutoEq catalog';
    $('catalogStatus').textContent = '';
    $('search').value = '';
    limit = 15;
    filter();
  } else {
    await expand();
    if (!selected && selectedFromHash()) return route();
  }
  $('search').focus();
};
$('more').onclick = () => {
  const start = $('list').children.length;
  limit += 25;
  filter();
  $('list').children[start]?.querySelector('input').focus();
};
function rowFor(p) {
  const row = document.createElement('label');
  row.className = 'preset';

  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'preset';
  radio.id = 'radio-' + p.id;
  radio.value = p.id;
  const name = document.createElement('strong');
  name.textContent = [p.brand, p.name].filter(Boolean).join(' ');
  if (p.variant) {
    const variant = document.createElement('small');
    variant.textContent = p.variant;
    name.append(variant);
  }
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.setAttribute('aria-hidden', 'true');
  badge.textContent = p.label.join(' ');
  row.append(radio, name, badge);
  radio.addEventListener('click', () => {
    select(p);
    showDetail(true);
  });
  radio.checked = p === selected;
  return row;
}
$('search').oninput = () => {
  clearTimeout(searchTimer);
  limit = 15;
  if (!filter() && !full && $('search').value.trim().length > 1) {
    $('emptyHint').textContent = 'Looking in the full AutoEq catalog…';
    searchTimer = setTimeout(expand, 250);
  }
};
$('search').onkeydown = async (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  const query = $('search').value;
  const token = generation;
  if (!$('list').children.length && !full) await expand();
  if (query === $('search').value && token === generation && document.activeElement === $('search'))
    $('list').querySelector('input')?.click();
};
$('clear').onclick = () => {
  clearTimeout(searchTimer);
  $('search').value = '';
  filter();
  $('search').focus();
};
$('flat').onclick = () => {
  $('search').value = '';
  filter();
  $('radio-flat').click();
};
$('change').onclick = () => showDetail(false);
$('next').onclick = $('help').onclick = () => {
  const chosen =
    selected && !$('selection').hidden && (!mobile.matches || document.body.classList.contains('picked'));
  $('file').textContent = chosen ? filename() : 'the .dkmod file';
  $('guideName').textContent = chosen ? selected.label.join(' ') : 'your preset name';
  document.querySelector('dialog').showModal();
};
$('share').onclick = async () => {
  const link = new URL(location.href);
  link.hash = selected.id;
  if (link.protocol === 'file:') {
    $('status').textContent = 'Use the public picker to copy a link to this model.';
    return;
  }
  try {
    await navigator.clipboard.writeText(link.href);
    $('status').textContent = 'Preset link copied.';
  } catch {
    $('url').hidden = false;
    $('url').value = link.href;
    $('url').select();
    $('status').textContent = 'Copy this preset link.';
  }
};
async function route() {
  const hash = location.hash;
  if (selected && selectedFromHash() === selected && !$('selection').hidden) return;
  ++generation;
  $('search').value = '';
  limit = 15;
  if (hash.startsWith('#extra-') && !full) {
    selected = undefined;
    filter();
    $('prompt').textContent = 'Looking up your linked preset…';
    showDetail(false);
    await expand();
    if (location.hash !== hash) return;
  }
  const p = selectedFromHash();
  if (!p && hash) {
    selected = undefined;
    filter();
    $('prompt').textContent =
      'This preset link could not be opened. Search for your model or try loading the catalog again.';
    $('catalogStatus').textContent = 'Preset unavailable. Try searching again.';
    showDetail(false);
    return;
  }
  if (p && !presets.includes(p)) {
    $('search').value = [p.brand, p.name].join(' ');
    const index = EQ.search([...presets, ...extras], $('search').value).indexOf(p);
    if (index < 0) $('search').value = p.name.split('(')[0];
    limit = Math.max(limit, 1 + EQ.search([...presets, ...extras], $('search').value).indexOf(p));
  }
  selected = p || presets[0];
  filter();
  select(selected, false);
  showDetail(Boolean(p));
}
window.addEventListener('hashchange', route);
$('version').textContent = 'AutoEQ ' + template.version + ' · Experimental';
new ResizeObserver(draw).observe($('curve'));
route();
document.querySelector('.skip').onclick = (e) => {
  e.preventDefault();
  showDetail(false);
  $('search').focus();
};
const themes = [...document.querySelectorAll('[data-color]')];
function theme(color) {
  if (!themes.some((b) => b.dataset.color === color)) color = 'pink';
  document.documentElement.dataset.phosphor = color;
  for (const b of themes) b.setAttribute('aria-pressed', String(b.dataset.color === color));
}
for (const b of themes)
  b.onclick = () => {
    theme(b.dataset.color);
    try {
      localStorage.setItem('autoeq-color', b.dataset.color);
    } catch {}
  };
try {
  theme(localStorage.getItem('autoeq-color'));
} catch {
  theme('pink');
}
