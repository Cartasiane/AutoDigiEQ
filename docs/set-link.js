// SPDX-License-Identifier: AGPL-3.0-or-later
// Only catalog IDs and the user's settings enter the URL. Measurements stay local.
const SetLink = ((eq, tune, panel) => {
  'use strict';
  const { check } = eq;
  const bad = 'Invalid headphone set link';
  function item(p) {
    const settings = tune.fragment(p, p.tuning || tune.defaults, p.target?.id);
    return settings + (p.alias ? '!' + p.alias.replaceAll(' ', '+') : '');
  }
  function encode(bank, current) {
    if (!bank.length) return item(current);
    check(bank.length <= panel.capacity, bad);
    const i = bank.findIndex((p) => p.id === current.id);
    // 'p' keeps an unadded preview separate from the actual install.
    const active = i >= 0 ? i + 1 : 'p' + item(current);
    return ['set', active, ...bank.map(item)].join('/');
  }
  function read(text) {
    const [preset, alias, ...rest] = text.split('!');
    check(!rest.length, bad);
    const decoded = tune.decode(preset);
    check(/^[a-z0-9-]{1,512}$/.test(decoded.id), bad);
    if (alias !== undefined) {
      decoded.alias = alias.replaceAll('+', ' ');
      panel.label(decoded);
    }
    return decoded;
  }
  function decode(hash) {
    const str = hash.replace(/^#/, '');
    check(str.length <= 8192, bad);
    if (!str) return { bank: [], current: { id: '', values: tune.defaults } };
    if (!str.startsWith('set/')) return { bank: [], current: read(str) };
    const [, active, ...items] = str.split('/');
    check(items.length && items.length <= panel.capacity, bad);
    const bank = items.map(read);
    const ids = new Set(bank.map((p) => p.id));
    check(ids.size === bank.length, bad);
    const aliases = bank.map((p) => p.alias).filter(Boolean);
    check(new Set(aliases).size === aliases.length, bad);
    if (active.startsWith('p')) {
      const current = read(active.slice(1));
      check(!ids.has(current.id), bad);
      return { bank, current };
    }
    check(/^[1-7]$/.test(active) && Number(active) <= bank.length, bad);
    return { bank, current: bank[Number(active) - 1] };
  }
  return { encode, decode };
})(
  ...(typeof module === 'undefined'
    ? [EQ, Tune, Panel]
    : [require('./eq.js'), require('./tune.js'), require('./panel.js')]),
);
if (typeof module !== 'undefined') module.exports = SetLink;
