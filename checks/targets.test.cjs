// SPDX-License-Identifier: AGPL-3.0-or-later
// Synthetic measurements only. No upstream target or headphone data is distributed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const EQ = require('../docs/eq.js');
const Tune = require('../docs/tune.js');
const T = require('../docs/targets.js');
const freq = Array.from({ length: 121 }, (_, i) => 20 * 1000 ** (i / 120));
const curve = (fn) => ({ frequency: freq, raw: freq.map(fn) });
const flat = curve(() => 0);
const reference = { id: 'reference', label: 'Example', url: 'example', curve: flat };
const peak = EQ.biquad('PK', 1000, 5, 1.1);
const raised = { ...reference, id: 'raised', curve: curve((f) => Tune.db([peak], f)) };
const source = {
  ...EQ.studio[0],
  ...EQ.parse('Preamp: 0 dB\nFilter 1: ON PK Fc 1000 Hz Gain 0 dB Q 1'),
};
test('target and tone parameters survive links and reject ambiguous or invalid fields', () => {
  const values = { bass: 0.5, mids: -4.5, treble: 0, strength: 86 };
  const hash = Tune.fragment(source, values, 'optimum-hifi');
  assert.equal(hash, source.id + '@optimum-hifi~0.5,-4.5,0,86');
  assert.deepEqual(Tune.decode('#' + hash), { id: source.id, target: 'optimum-hifi', values });
  assert.equal(Tune.fragment(source, Tune.defaults), source.id);
  for (const bad of ['@', '@@x', '@a@b', '@../abc', '@a?b', '@x~0,0,0,101', '@x~0,0,0,100~2'])
    assert.throws(() => Tune.decode('#' + source.id + bad));
});
test('measurement reader validates full coverage, finite data and strictly increasing frequencies', () => {
  const csv = '\uFEFFfrequency,smoothed,raw\r\n' + freq.map((f) => [f, 4, -2].join(',')).join('\r\n');
  const parsed = T.csv(csv);
  assert.deepEqual(
    parsed.raw,
    freq.map(() => -2),
  );
  assert.equal(T.at(parsed, 1000), -2);
  assert.ok(Math.abs(T.at({ frequency: [100, 400], raw: [2, 10] }, 200) - 6) < 1e-12);
  for (const bad of [
    csv.replace('raw', 'other'),
    csv.replace('20,4', '0,4'),
    csv.replace('20,4', '50,4'),
    csv.replace('-2', 'NaN'),
    csv.replace('-2', ''),
    csv.replace('-2', 'Infinity'),
    csv.replace('-2', '155'),
    csv.slice(0, 100),
    csv + '\r\n20000,2,-2',
    csv + '\r\n22000,2',
  ]) {
    assert.throws(() => T.csv(bad));
  }
  assert.throws(() => T.parse('[]'));
  assert.throws(() => T.parse('{}'));
  assert.match(T.measurementURL(source), /Neumann%20NDH30\.csv$/);
});
test('recommendations use the source, form and rig, including spaces in rig names', () => {
  const item = { ...reference, recommended: [{ source: 'crinacle', rig: 'GRAS 43AG-7', form: 'over-ear' }] };
  const forRig = (path) => T.choices([item], { path })[0];
  assert.equal(forRig('crinacle/GRAS 43AG-7 over-ear/Model').group, 'Recommended for this measurement');
  for (const path of [
    'crinacle/GRAS 43AG-7 in-ear/Model',
    'other/GRAS 43AG-7 over-ear/Model',
    'crinacle/5128 over-ear/Model',
  ])
    assert.equal(forRig(path).mismatch, true);
});
test('a level offset alone produces a unity response and zero fit error', () => {
  const p = T.fit(
    source,
    curve(() => 97),
    reference,
  );
  assert.equal(p.filters.length, 10);
  assert.equal(p.target.fitRmsDb, 0);
  assert.equal(Tune.db(p.bands, 1000), 0);
  assert.equal(Tune.peak(p.bands), 0);
});
test('the fit follows a broad target boost and corrects an equivalent measurement peak in reverse', () => {
  const plus = T.fit(source, flat, raised);
  const minus = T.fit(source, raised.curve, reference);
  assert.equal(plus.target.measurement, T.measurementURL(source));
  assert.equal(plus.target.relativeTo, undefined);
  assert(plus.target.fitRmsDb < 0.05);
  assert(minus.target.fitRmsDb < 0.05);
  const delta = (p) => Tune.db(p.bands, 1000) - Tune.db(p.bands, 100);
  assert(delta(plus) > 4.6 && delta(plus) < 5.1);
  assert(Math.abs(delta(plus) + delta(minus)) < 0.05);
  const tuned = Tune.apply({ ...source, ...plus });
  assert(tuned.boost + tuned.preamp <= -0.999);
  assert.deepEqual(T.fit(source, flat, raised), plus);
});
test('missing measurement requires a reference and records the approximation', () => {
  assert.throws(() => T.fit(source, null, raised), /reference/);
  assert.throws(() => T.fit(source, flat, {}), /target data/);
  const p = T.fit(source, null, raised, reference);
  assert.equal(p.target.relativeTo, reference.label);
  assert.equal(p.target.measurement, undefined);
  assert(Tune.db(p.bands, 1000) - Tune.db(p.bands, 100) > 4.6);
});
test('the desired correction limits narrow boosts and flattens the highest octave', () => {
  const dip = curve((f) => (f > 950 && f < 1050 ? -40 : 0));
  const wanted = T.desired(dip, flat);
  assert(Math.max(...wanted) <= 6 && Math.min(...wanted) >= -18);
  for (let i = 1; i < wanted.length; i++)
    if (wanted[i] > 0 && wanted[i - 1] > 0) assert(Math.abs(wanted[i] - wanted[i - 1]) <= 0.750001);
  assert.equal(new Set(wanted.slice(-23)).size, 1);
});
