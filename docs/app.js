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
let adjusted, baseCurve;
function fromURL() {
  try {
    return Tune.decode(location.hash);
  } catch {
    return { id: '', values: Tune.defaults };
  }
}
const selectedFromHash = () => {
  const { id } = fromURL();
  return presets.find((p) => p.id === id) || extras.find((p) => p.id === id);
};
const customized = () => adjusted && Tune.key(adjusted.tuning) !== Tune.key(Tune.defaults);
function draw() {
  const svg = $('curve');
  const width = Math.round(svg.clientWidth);
  if (!width || !adjusted?.bands) return;
  const height = svg.clientHeight || 170;
  const left = 32,
    right = width - 17,
    bottom = height - 24;
  const x = (f) => left + (Math.log10(f / 20) * (right - left)) / 3;
  const values = Array.from({ length: 401 }, (_, i) => {
    const hz = 20 * 1000 ** (i / 400);
    return showReference
      ? Targets.at(reference.curve, hz) - Targets.at(reference.curve, 1000)
      : Tune.db(adjusted.bands, hz);
  });
  const original = !showReference && (customized() || reference) ? baseCurve : [];
  const scale = Math.max(3, Math.ceil(Math.max(...values.map(Math.abs), ...original.map(Math.abs)) / 3));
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
  const points = (values) =>
    Array.from({ length: 401 }, (_, i) => {
      const hz = 20 * 1000 ** (i / 400);
      return x(hz).toFixed(2) + ',' + y(values[i]).toFixed(2);
    });
  if (original.length)
    add('path', {
      d: 'M' + points(original).join(' L'),
      fill: 'none',
      stroke: 'var(--muted)',
      'stroke-dasharray': '3 4',
      'stroke-width': 1.5,
    });
  const path = 'M' + points(values).join(' L');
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
  $('welcome').hidden = visible;
  if (!visible) Listen.pause();
  $('prompt').textContent = 'Choose a model to begin';
  if (visible) draw();
}
function showDetail(active) {
  document.body.classList.toggle('picked', active);
  if (active) draw();
  else Listen.pause();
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
  if (!response.ok) throw Object.assign(Error('Source unavailable'), { status: response.status });
  return response.text();
}
const pending = new Map();
async function load(p) {
  if (p.filters) return p;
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
// Target selection stays independent of the published correction. A failed
// reference fetch never silently substitutes a different correction.
const fetched = new Map();
function cached(url, convert) {
  if (!fetched.has(url))
    fetched.set(
      url,
      fetchText(url)
        .then(convert)
        .catch((error) => {
          fetched.delete(url);
          throw error;
        }),
    );
  return fetched.get(url);
}
let choices = [],
  basis,
  reference,
  showReference = false;
function targetInfo(message = '', warning = false) {
  $('targetNote').textContent = message;
  $('targetNote').hidden = !message;
  $('targetNote').classList.toggle('caution', warning);
}
function showGraph() {
  $('viewTarget').hidden = !reference;
  $('viewTarget').textContent = showReference ? 'View correction' : 'View target';
  $('graphLabel').textContent = showReference ? 'Target / dB' : 'Correction / dB';
  $('originalKey').hidden = showReference || (!reference && !customized());
  $('curve').setAttribute(
    'aria-label',
    showReference
      ? 'Reference target relative to 1 kilohertz, ' + reference.label
      : 'EQ correction from 20 hertz to 20 kilohertz before preamp trim',
  );
  draw();
}
$('viewTarget').onclick = () => {
  showReference = !showReference;
  showGraph();
};
function targetOptions() {
  const select = $('target');
  select.replaceChildren(new Option('Published AutoEq correction', ''));
  for (const name of [
    'Recommended by AutoEq',
    'Compatible with this measurement',
    'More AutoEq references',
    'Reference',
    'Other rigs and headphone types',
  ]) {
    const group = document.createElement('optgroup');
    group.label = name;
    for (const item of choices.filter((x) => x.group === name)) group.append(new Option(item.label, item.id));
    if (group.children.length) select.append(group);
  }
}
async function prepareTargets(p, token, link) {
  try {
    const catalog = await cached(Targets.url, Targets.parse);
    if (token !== generation) return;
    choices = Targets.choices(catalog, p);
    targetOptions();
    $('target').disabled = false;
    $('retryTargets').hidden = true;
    targetInfo();
    if (link.target) await changeTarget(link.target, link.values, false);
  } catch {
    if (token !== generation) return;
    $('retryTargets').hidden = false;
    if (link.target) {
      $('loading').textContent = 'The linked target could not load. Retry or choose the published correction.';
      $('target').replaceChildren(
        new Option('Choose target…', 'unavailable'),
        new Option('Published AutoEq correction', ''),
      );
      $('target').disabled = false;
    } else targetInfo('Additional targets are offline. The published correction is ready.');
  }
}
async function changeTarget(id, values, updateURL = true) {
  const token = ++generation;
  const p = selected;
  if (!p?.filters) return;
  Listen.pause();
  basis = adjusted = reference = undefined;
  showReference = false;
  clearStatus();
  enable(false);
  $('plot').hidden = true;
  $('loading').hidden = false;
  $('loading').textContent = 'Fitting the target to your headset…';
  $('retry').hidden = true;
  targetInfo();
  const item = choices.find((x) => x.id === id);
  $('target').value = id;
  if (updateURL) history.replaceState(null, '', '#' + Tune.fragment(p, values, id));
  try {
    if (id) {
      if (!item) throw Error('This target is unavailable. Choose another curve.');
      const [measurement, curve] = await Promise.all([
        cached(Targets.measurementURL(p), Targets.csv).catch((e) => {
          if (e.status === 404) return null;
          throw e;
        }),
        item.curve || cached(item.url, Targets.csv),
      ]);
      if (token !== generation) return;
      reference = { ...item, curve };
      const result = Targets.fit(
        p,
        measurement,
        reference,
        choices.find((x) => x.group === 'Recommended by AutoEq'),
      );
      basis = { ...p, ...result };
      const hint = item.mismatch
        ? 'Different rig or headphone type. Check the match. '
        : item.id === 'flat-target'
          ? 'Flat is a measurement target. It still applies EQ. '
          : '';
      targetInfo(
        hint +
          (measurement ? 'Local 10-band fit' : 'Estimated from the published EQ and target difference') +
          ' · ' +
          result.target.fitRmsDb.toFixed(2) +
          ' dB RMS fit error.',
        item.mismatch,
      );
    } else basis = p;
    baseCurve = Array.from({ length: 401 }, (_, i) => Tune.db(p.bands, 20 * 1000 ** (i / 400)));
    $('loading').hidden = true;
    $('plot').hidden = false;
    setTuning(values, false);
  } catch (error) {
    if (token !== generation) return;
    $('loading').textContent = /^This (target|fit)/.test(error.message)
      ? error.message
      : 'Could not load the target or measurement. Retry or choose another curve.';
    $('retry').hidden = false;
  }
}
$('target').onchange = () => {
  const link = fromURL();
  changeTarget($('target').value, adjusted?.tuning || link.values);
};
$('retryTargets').onclick = () => select(selected, false);

function filename() {
  return (
    'AutoDigiEQ-' +
    template.version +
    '-' +
    selected.id.replace(/^extra-/, '') +
    (adjusted?.target ? '-' + adjusted.target.id : '') +
    (customized() ? '-custom' : '') +
    '.dkmod'
  );
}
function enable(ready) {
  for (const id of ['download', 'install', 'share', 'play']) $(id).disabled = !ready;
  if (!ready) Listen.update(undefined);
}
function clearStatus() {
  $('status').textContent = '';
  $('url').hidden = $('next').hidden = true;
}
function tune(updateURL = true) {
  if (!basis?.bands || $('plot').hidden) return;
  const values = {};
  clearStatus();
  for (const id of Tune.controls) {
    const n = $(id).valueAsNumber;
    values[id] = n;
    const label = id === 'strength' ? n + '%' : (n > 0 ? '+' : '') + n + ' dB';
    $(id + 'Value').textContent = label;
    $(id).setAttribute('aria-valuetext', label);
    $(id).style.setProperty('--amount', (100 * (n - Number($(id).min))) / ($(id).max - $(id).min) + '%');
  }
  try {
    adjusted = Tune.apply(basis, values);
    $('tuningIssue').hidden = true;
    $('gain').textContent = adjusted.preamp.toFixed(1) + ' dB';
    $('trimNote').textContent =
      adjusted.preamp === 0 ? 'Unity gain' : (-adjusted.preamp - adjusted.boost).toFixed(1) + ' dB headroom';
    $('reset').disabled = !customized() && !reference;
    enable(true);
    if (updateURL) history.replaceState(null, '', '#' + Tune.fragment(adjusted, values));
    Listen.update(adjusted);
    showGraph();
  } catch (e) {
    adjusted = undefined;
    enable(false);
    $('tuningIssue').textContent = e.message;
    $('tuningIssue').hidden = false;
    $('curve').replaceChildren();
    $('gain').textContent = '—';
    $('trimNote').textContent = '';
    $('reset').disabled = false;
    Listen.pause();
  }
}
function setTuning(values, updateURL) {
  for (const name of Tune.controls) $(name).value = values[name];
  tune(updateURL);
}
for (const name of Tune.controls) $(name).oninput = () => tune();
$('reset').onclick = () => (reference ? changeTarget('', Tune.defaults) : setTuning(Tune.defaults, true));
async function select(p, navigate = true) {
  clearTimeout(searchTimer);
  const token = ++generation;
  adjusted = undefined;
  Listen.pause();
  selected = p;
  basis = reference = undefined;
  choices = [];
  targetOptions();
  $('targetField').hidden = $('retryTargets').hidden = $('target').disabled = true;
  targetInfo();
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
  $('source').textContent = 'AutoEq · ' + p.variant;
  $('source').href = EQ.resultURL(p);
  $('loading').hidden = false;
  $('loading').textContent = 'Loading correction…';
  $('plot').hidden = true;
  $('retry').hidden = true;
  enable(false);
  clearStatus();
  try {
    await load(p);
    if (token !== generation) return;
    const link = selectedFromHash() === p ? fromURL() : { values: Tune.defaults };
    $('targetField').hidden = false;
    if (!link.target) {
      basis = p;
      showReference = false;
      baseCurve = Array.from({ length: 401 }, (_, i) => Tune.db(p.bands, 20 * 1000 ** (i / 400)));
      $('loading').hidden = true;
      $('plot').hidden = false;
      setTuning(link.values, false);
    } else $('loading').textContent = 'Loading your linked target…';
    await prepareTargets(p, token, link);
  } catch {
    if (token !== generation) return;
    $('loading').textContent =
      'Could not load a compatible 10-band profile. Check your connection or try another source.';
    $('retry').hidden = false;
  }
}

$('install').onclick = () => {
  if (!adjusted || $('selection').hidden) return;
  Listen.pause();
  Installer.show(adjusted);
};
$('download').onclick = async () => {
  const chosen = adjusted;
  if (!chosen || $('selection').hidden) return;
  $('download').disabled = true;
  $('next').hidden = true;
  $('status').textContent = 'Building your headset correction…';
  try {
    const file = await Pack.build(template, chosen);
    if (adjusted !== chosen || $('selection').hidden) return;
    const link = document.createElement('a');
    link.download = filename();
    link.href = URL.createObjectURL(file);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    $('next').hidden = false;
    $('status').textContent = 'Your .dkmod is ready.';
  } catch {
    if (adjusted === chosen)
      $('status').textContent = 'Could not build the file. Retry or choose a different measurement.';
  } finally {
    if (adjusted === chosen) $('download').disabled = false;
  }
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
    $('all').textContent = 'Show popular models';
    $('catalogStatus').textContent = (presets.length + extras.length).toLocaleString() + ' profiles';
    filter();
    return true;
  } catch {
    $('catalogStatus').textContent = 'Index unavailable. Retry or use the popular models.';
    $('emptyHint').textContent = 'Try the popular models or retry when online.';
    return false;
  } finally {
    $('all').disabled = false;
  }
}
$('all').onclick = async () => {
  if (full) {
    full = false;
    $('all').textContent = 'Browse all 8,850 profiles';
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
  filter();
  if (!full && $('search').value.trim().length > 1) {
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
$('change').onclick = () => showDetail(false);
$('next').onclick = $('help').onclick = () => {
  const chosen =
    selected && !$('selection').hidden && (!mobile.matches || document.body.classList.contains('picked'));
  $('file').textContent = chosen ? filename() : 'the .dkmod file';
  $('guideName').textContent = chosen ? selected.label.join(' ') : 'your preset name';
  $('manual').open = Boolean(chosen && !$('next').hidden);
  $('guideDialog').showModal();
};
$('share').onclick = async () => {
  const link = new URL(location.href);
  link.hash = Tune.fragment(adjusted, adjusted.tuning);
  if (link.protocol === 'file:') {
    $('status').textContent = 'Use the public picker to copy a link to this model.';
    return;
  }
  try {
    await navigator.clipboard.writeText(link.href);
    $('status').textContent = 'Headset and tuning link copied.';
  } catch {
    $('url').hidden = false;
    $('url').value = link.href;
    $('url').select();
    $('status').textContent = 'Copy this preset link.';
  }
};
async function route() {
  const hash = location.hash;
  if (
    selected &&
    selectedFromHash() === selected &&
    !$('selection').hidden &&
    adjusted &&
    adjusted.target?.id === fromURL().target &&
    Tune.key(adjusted.tuning) === Tune.key(fromURL().values)
  )
    return;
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
  selected = p;
  filter();
  if (selected) select(selected, false);
  else {
    adjusted = undefined;
    enable(false);
  }
  showDetail(Boolean(p));
}
window.addEventListener('hashchange', route);
$('version').textContent = 'AutoDigiEQ ' + template.version + ' · Experimental';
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
      localStorage.setItem('autodigieq-color', b.dataset.color);
    } catch {}
  };
try {
  theme(localStorage.getItem('autodigieq-color') ?? localStorage.getItem('autoeq-color'));
} catch {
  theme('pink');
}
