// SPDX-License-Identifier: AGPL-3.0-or-later
// Standalone set, panel, URL and live boost regressions. No headset data required.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const EQ = require('../docs/eq.js');
const Panel = require('../docs/panel.js');
const SetLink = require('../docs/set-link.js');
const Tune = require('../docs/tune.js');
const Pack = require('../docs/pack.js');
const Device = require('../docs/device.js');
const engines = require('../docs/engines.js');

function preset(i, filters = [['PK', 85 + i * 120, 2 + i, 2]], tuning = Tune.defaults) {
  return Tune.apply({ ...EQ.studio[i], preamp: -2, filters }, tuning);
}
const bank = EQ.studio.map((_, i) => preset(i));
const identity = (profiles) => Buffer.from(Panel.layout(profiles).data).readUInt32BE(4);

test('one to seven headphones plus Flat produce unique, bounded preset and menu names', () => {
  assert.equal(bank.length, 7);
  for (let size = 1; size <= 7; size++) {
    const items = bank.slice(0, size);
    const rows = Panel.list(items);
    assert.equal(rows.length, size + 1);
    assert.equal(rows[0].p, EQ.flat);
    assert.equal(new Set(rows.map((r) => r.text)).size, rows.length);
    assert.equal(new Set(rows.map((r) => r.menu)).size, rows.length);
    assert.equal(rows[1].text, 'NDH 30');
    if (size >= 2) assert.equal(rows[2].text, 'NDH30AR');
    assert.ok(rows.every((r) => r.menu.length <= 21 && r.text.length <= 7));
  }
  const sameName = bank.map((p) => ({ ...p, name: 'SAME', menu: 'SAME', label: ['SAME'], variant: 'SAME' }));
  sameName[6].alias = 'SAME';
  const rows = Panel.list(sameName);
  assert.equal(rows[7].text, 'SAME');
  assert.equal(new Set(rows.map((r) => r.text)).size, 8);
  assert.equal(new Set(rows.map((r) => r.menu)).size, 8);
  assert.match(Panel.label({ ...bank[0], name: '-' }), /[A-Z0-9]/);
});

test('a malformed, empty, oversized or duplicate set never builds a partial module', async () => {
  for (const items of [
    [],
    [EQ.flat],
    [...bank, bank[0]],
    [bank[0], { ...bank[0], alias: 'ALT' }],
    [
      { ...bank[0], alias: 'MY PAIR' },
      { ...bank[1], alias: 'MY PAIR' },
    ],
    ...['', ' ', 'FLAT', '--', 'ABC!', 'LOUD+3', 'STUDIO A', ' A', 'A ', 'a', '🦻'].map((alias) => [
      { ...bank[0], alias },
    ]),
  ]) {
    assert.throws(() => Panel.list(items));
    await assert.rejects(Device.build('dn2-17', items));
  }
});

test('new-kit preferences follow the ordered measurements through renaming and tuning', () => {
  const renamed = bank.map((p, i) => ({ ...p, alias: 'PAIR ' + i }));
  const tuned = [preset(0, [['LSC', 90, 5, 0.71]]), ...bank.slice(1)];
  assert.equal(identity(renamed), identity(bank));
  assert.equal(identity(tuned), identity(bank));
  const keys = [bank, bank.slice().reverse(), bank.slice(1), bank.slice(0, 6), [bank[0]], [bank[1]]].map(
    identity,
  );
  assert.equal(new Set(keys).size, keys.length);
});

test('each compiled frame shows a single arrow in the correct row and complete names', () => {
  const rows = Panel.list(bank);
  const bytes = Buffer.from(Panel.layout(bank).data);
  assert.equal(bytes.length, 1608);
  assert.equal(bytes.readUInt32BE(0), 8);
  for (let slot = 0; slot < 8; slot++) {
    const first = Math.max(0, Math.min(slot - 1, 5));
    const name = bytes.subarray(8 + slot * 24, 8 + (slot + 1) * 24);
    assert.equal(name[23], 0);
    assert.equal(name.toString('utf8', 0, name.indexOf(0)), '* ' + rows[slot].menu);
    const glyph = Array.from({ length: 44 }, (_, x) => bytes.readUInt32BE(200 + slot * 176 + x * 4));
    assert.equal(glyph[2], (0x3f << (21 - 7 * (slot - first))) >>> 0);
    const expected = Panel.image(44, 32, (print) => {
      for (let i = 0; i < 3; i++) print(rows[first + i].text, 8, 5 + i * 7);
    });
    assert.deepEqual(glyph.slice(8), expected.slice(8));
    assert.ok(
      glyph.every((x) => !(x & 0xf800007f)),
      'host overlays must miss the name rows',
    );
  }
});

test('a set link round-trips order, alias, targets, per-pair controls and a separate preview', () => {
  const items = [
    { ...bank[0], alias: 'REF A', target: { id: 'optimum-hifi' } },
    { ...bank[2], tuning: { bass: 0.5, mids: -1, treble: 6, strength: 42 } },
  ];
  const link = SetLink.encode(items, items[1]);
  assert.equal(link, 'set/2/ndh30-oratory@optimum-hifi!REF+A/hd650~0.5,-1,6,42');
  const result = SetLink.decode('#' + link);
  assert.equal(result.current, result.bank[1]);
  assert.equal(result.bank[0].alias, 'REF A');
  assert.equal(result.bank[0].target, 'optimum-hifi');
  assert.deepEqual(result.current.values, items[1].tuning);
  const preview = SetLink.decode(SetLink.encode(items, bank[3]));
  assert.deepEqual(preview.bank, result.bank);
  assert.equal(preview.current.id, bank[3].id);
  assert.equal(SetLink.decode(SetLink.encode(bank, bank[6])).current.id, bank[6].id);
  assert.equal(SetLink.encode([], items[0]), 'ndh30-oratory@optimum-hifi!REF+A');
});

test('truncated links, repeated entries, duplicate names and impossible active slots are rejected', () => {
  for (const text of [
    'set/',
    'set/1/',
    'set/0/a',
    'set/2/a',
    'set/01/a/b',
    'set/1/a/a',
    'set/pa/a',
    'set/1/a/b/c/d/e/f/g/h',
    'set/1/a!FLAT',
    'set/1/a!AA/b!AA',
    'set/1/a//b',
    'set/1/a!b!',
    'set/1/a@x@y',
    'set/1/a!%00',
    'set/1/a~7,0,0,100',
    'set/1/a/../b',
    'a'.repeat(8200),
  ])
    assert.throws(() => SetLink.decode('#' + text), text);
});

test('all four builds use the same big-endian preset metadata and little-endian SHARC records', async () => {
  const regions = Pack.regions(bank);
  const filters = Buffer.from(regions.filters);
  assert.equal(filters.length, 3072);
  assert.equal(filters.readFloatLE(0), 1);
  for (let slot = 1; slot < 8; slot++) {
    const p = bank[slot - 1];
    const start = slot * 384;
    assert.equal(filters.readFloatLE(start), Math.fround(10 ** (p.preamp / 20)));
    assert.equal(filters.readFloatLE(start + 4), p.bands[0][0]);
    assert.ok(filters.subarray(start + 368, start + 384).every((b) => b === 0));
  }
  for (const key of ['dn2-17', 'dt2-17', 'dn2-20', 'dt2-20']) {
    const bytes = await Device.build(key, bank);
    assert.ok(await Device.valid(bytes));
    assert.equal(Device.header(bytes).version, 0x300);
    for (const [name, data] of Object.entries(regions)) {
      const offset = engines[key].offsets[name];
      assert.deepEqual(bytes.subarray(offset, offset + data.length), data);
    }
  }
  const single = Pack.regions(bank[0]);
  for (let slot = 2; slot < 8; slot++) {
    assert.deepEqual(single.filters.slice(slot * 384, slot * 384 + 384), single.filters.slice(0, 384));
    assert.ok(single.panel.slice(200 + slot * 176, 200 + (slot + 1) * 176).every((b) => b === 0));
  }
});

test('the stored 105 Hz shelf leaves headroom at every step across bass, treble and narrow peaks', () => {
  const profiles = [
    preset(0, [['PK', 105, 0, 1]], { ...Tune.defaults, strength: 0 }),
    preset(1, [['LSC', 110, 10, 0.71]], { ...Tune.defaults, bass: 6 }),
    preset(2, [['HSC', 8000, 9, 0.71]]),
    preset(3, [
      ['PK', 29, 12, 20],
      ['PK', 15401, 6, 12],
    ]),
    preset(4, [
      ['PK', 86, -10, 3],
      ['PK', 849, 4, 0.75],
    ]),
    preset(5, [['PK', 1240, 10, 16]], { bass: 6, mids: 6, treble: 6, strength: 100 }),
  ];
  const filters = Buffer.from(Pack.regions(profiles).filters);
  for (const bad of [-1, 0.5, 13, NaN]) assert.throws(() => Tune.liveBass(bank[0], bad));
  for (const [slot, p] of [EQ.flat, ...profiles].entries()) {
    let previous = p.preamp;
    const frequencies = [0, 24000, ...(p.filters || []).map((filter) => filter[1])];
    for (let i = 0; i < 8192; i++) frequencies.push(24000 ** (i / 8192));
    const transfer = frequencies.map((hz) => [
      Tune.db(p.bands, hz),
      Math.tan((Math.PI * hz) / 48000) / Math.tan((Math.PI * 105) / 48000),
    ]);
    for (let step = 0; step <= 12; step++) {
      const base = slot * 384;
      const direct = filters.readFloatLE(base + 264 + 8 * step);
      const low = filters.readFloatLE(base + 268 + 8 * step);
      const preamp = 20 * Math.log10(filters.readFloatLE(base) * direct);
      const expected = Tune.liveBass(p, step);
      assert.ok(Math.abs(preamp - expected.preamp) < 0.00001);
      assert.ok(preamp <= previous + 0.00001);
      previous = preamp;
      const shelf = 20 * Math.log10((low + direct) / direct);
      assert.ok(Math.abs(shelf - (slot === 0 ? 0 : step / 2)) < 0.00001);
      if (slot === 0 || step === 0) {
        assert.equal(direct, 1);
        assert.equal(low, 0);
        continue;
      }
      // Evaluate an independent analog prototype after frequency warping,
      // including DC, Nyquist and each filter center, using the packed gains.
      let peak = -Infinity;
      for (const [db, ratio] of transfer) {
        const boost = 10 * Math.log10(((1 + low / direct) ** 2 + ratio ** 2) / (1 + ratio ** 2));
        peak = Math.max(peak, db + preamp + boost);
      }
      assert.ok(peak <= -0.99998, 'slot ' + slot + ', step ' + step + ', peak ' + peak);
    }
  }
});
