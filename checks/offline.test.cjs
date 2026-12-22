// No dependencies, network, local user profiles or firmware needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { crc32 } = require('node:zlib');
const EQ = require('../docs/eq.js');
const Pack = require('../docs/pack.js');
const Panel = require('../docs/panel.js');
const template = require('../docs/template.js');
const Tune = require('../docs/tune.js');
const Device = require('../docs/device.js');
const engines = require('../docs/engines.js');
const folder = join(__dirname, '../docs');
const hash = (b) => createHash('sha256').update(b).digest('hex');
const synthetic = 'Preamp: -4.0 dB\nFilter 1: ON PK Fc 2000 Hz Gain +3.0 dB Q 1.1';
const fixture = [
  '- [Example HD 800](./A/over-ear/Example%20HD%20800) by Source',
  '- [Example HD 800 S](./A/over-ear/Example%20HD%20800%20S) by Source',
  '- [Example HD 800 S](./B/over-ear/Example%20HD%20800%20S) by Studio',
  '- [Example HD 800 (sample 1)](./B/over-ear/Sample) by Studio',
  '- [Example HD 800 S (sample 1)](./B/over-ear/Variant) by Studio',
  '- [Sony MDR-7506](./B/over-ear/Alternate) by Studio',
  '- [Example A1](./B/in-ear/Example%20A1) by A',
  '- [Example HD 800 S](./A/over-ear/Example%20HD%20800%20S) by Source',
].join('\r\n');

test('model and variant matching treats a model suffix as significant', () => {
  const extra = EQ.index(fixture);
  assert.equal(extra.length, 7);
  assert.deepEqual(
    EQ.search(extra, 'hd 800 s').map((p) => p.name),
    ['HD 800 S', 'HD 800 S', 'HD 800 S (sample 1)'],
  );
  assert.equal(EQ.search(extra, 'HD800S Studio')[0].variant, 'Studio');
  assert.equal(EQ.search(extra, 'hd 800')[0].name, 'HD 800');
  assert.equal(EQ.search(EQ.studio, 'Beyerdynamic 80 ohm')[0].id, 'dt770-80');
  assert.equal(EQ.search(EQ.studio, 'ndh-30 arGentina')[0].id, 'ndh30-ar');
  assert.deepEqual(EQ.search(EQ.studio, 'missing'), []);
  assert.deepEqual(EQ.search(EQ.studio, '☃'), []);
  assert.ok(extra[1].id.includes('example-hd-800-s-source'));
});

test('source links stay on the pinned results tree', () => {
  assert.equal(
    EQ.resultURL(EQ.index(fixture)[0]),
    EQ.base + 'A/over-ear/Example%20HD%20800/Example%20HD%20800%20ParametricEQ.txt',
  );
  for (const path of ['../../foo', 'a/./b', 'a//a', 'more/than/three/sections', 'a/..\\folder/z', 'a/b/\0']) {
    assert.throws(() => EQ.resultURL({ path }));
  }
  assert.throws(() => EQ.index('- [X](./foo/%2e%2e/bar) by bad'));
  assert.throws(() => EQ.index('<html>temporary upstream error</html>'));
  assert.throws(() => EQ.index('- [X](./a/b/%zzz) by bad'));
});

test('the parser rejects broken files instead of substituting a flat response', () => {
  assert.deepEqual(EQ.parse(synthetic), EQ.parse(synthetic.replace('\n', '\r\n') + '\n'));
  for (const s of [
    '',
    synthetic.slice(16),
    'Preamp: 0 dB',
    synthetic.repeat(256),
    synthetic.replace('PK', 'OFF'),
    synthetic.replace('PK', 'LPF'),
    synthetic.replace('1:', '2:'),
    synthetic.replace('-4.0', '+1'),
    synthetic.replace('-4.0', '-37'),
    synthetic.replace('2000', '24000'),
    synthetic.replace('2000', '0'),
    synthetic.replace('+3.0', '25'),
    synthetic.replace('+3.0', 'NaN'),
    synthetic.replace('Q 1.1', 'Q 0'),
    synthetic + '\n# include code',
    'Preamp: 0 dB\n' +
      Array.from({ length: 11 }, (_, i) => 'Filter ' + (i + 1) + ': ON PK Fc 800 Hz Gain 0 dB Q 1').join(
        '\n',
      ),
  ])
    assert.throws(() => EQ.parse(s));
});

function dbAt([b0, b1, b2, a1, a2], hz) {
  const w = (2 * Math.PI * hz) / EQ.rate;
  const mag = (x, y, z) =>
    Math.hypot(x + y * Math.cos(w) + z * Math.cos(2 * w), y * Math.sin(w) + z * Math.sin(2 * w));
  return 20 * Math.log10(mag(b0, b1, b2) / mag(1, a1, a2));
}
test('peak and both shelf directions produce the requested gain at 48 kHz', () => {
  for (const gain of [-9, 0, 6]) {
    for (const kind of ['PK', 'LSC', 'HSC']) {
      const b = EQ.biquad(kind, 1000, gain, 0.707);
      for (const [hz, expected] of [
        [0, kind === 'LSC' ? gain : 0],
        [1000, kind === 'PK' ? gain : gain / 2],
        [24000, kind === 'HSC' ? gain : 0],
      ])
        assert.ok(Math.abs(dbAt(b, hz) - expected) < 0.001, kind + ' at ' + hz);
    }
  }
});
test('float32 sections remain stable over the supported frequency, gain and Q range', () => {
  let tested = 0;
  for (const kind of ['PK', 'LSC', 'HSC'])
    for (const gain of [-24, -8, 0, 8, 24])
      for (const q of [0.05, 0.1, 0.707, 1, 10, 20])
        for (let i = 0; i <= 80; i++) {
          const hz = Math.min(22000, 10 * 2200 ** (i / 80));
          const b = EQ.biquad(kind, hz, gain, q);
          assert.ok(b.every((x) => Number.isFinite(x) && Math.fround(x) === x));
          const [, , , a, c] = b;
          const r = Math.sqrt(Math.max(0, a * a - 4 * c));
          assert.ok(Math.max(Math.abs((-a + r) / 2), Math.abs((-a - r) / 2), Math.sqrt(Math.max(0, c))) < 1);
          tested++;
        }
  assert.equal(tested, 7290);
});

function unzip(buf) {
  let offset = 0;
  const files = new Map();
  while (buf.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(buf.readUInt16LE(offset + 8), 0);
    const length = buf.readUInt32LE(offset + 18);
    const end = offset + 30 + buf.readUInt16LE(offset + 26);
    const name = buf.toString('utf8', offset + 30, end);
    const body = buf.subarray(end, end + length);
    assert.equal(crc32(body), buf.readUInt32LE(offset + 14));
    assert.ok(!files.has(name));
    files.set(name, body);
    offset = end + length;
  }
  assert.equal(buf.readUInt32LE(offset), 0x02014b50);
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50);
  assert.equal(buf.readUInt32LE(buf.length - 6), offset);
  assert.equal(buf.readUInt16LE(buf.length - 12), files.size);
  const manifest = files.get('package.toml').toString();
  const entries = [...manifest.matchAll(/^"([^"]+)" = "([0-9a-f]{64})"$/gm)];
  assert.equal(entries.length, files.size - 1);
  for (const [, name, digest] of entries) assert.equal(hash(files.get(name)), digest);
  return files;
}

const example = { ...EQ.index(fixture)[1], ...EQ.parse(synthetic) };
const knobs = { bass: 3, mids: -1, treble: 2, strength: 85 };
test('one model plus Flat still works as a two-item list', () => {
  for (const p of EQ.index(fixture)) {
    const names = Pack.names(p);
    assert.match(names, /\.count = 2,/);
    assert.ok(p.menu.length <= 21);
    assert.notDeepEqual(Panel.frame(Panel.list(p), 0), Panel.frame(Panel.list(p), 1));
    assert.ok(names.includes('"* ' + p.menu + '"'));
  }
  for (const lines of [[], ['a'], ['LONGER'], ['A', 'B', 'C'], ['*']])
    assert.throws(() => Panel.label({ ...example, label: lines }));
  for (const menu of ['FLAT', 'A"', '\\', ' '.repeat(21), 'A'.repeat(22)])
    assert.throws(() => Pack.names({ ...example, menu }));
  assert.throws(() => Pack.table(EQ.flat));
  assert.throws(() => Pack.table({ ...example, bands: [[1, 2, 3, 4, Infinity]] }));
  assert.throws(() => Pack.table({ ...example, bands: [[1, 2, 3, 0, 1.01]] }));
  assert.throws(() => Pack.table({ ...example, bands: Array(14).fill(EQ.identity) }));
});

test('tone settings have fixed frequencies, safe ranges and a shareable round trip', () => {
  const tuned = Tune.apply(example, knobs);
  assert.deepEqual(tuned.filters.slice(-3), [
    ['LSC', 105, 3, Math.SQRT1_2],
    ['PK', 1000, -1, 0.8],
    ['HSC', 8000, 2, Math.SQRT1_2],
  ]);
  assert.equal(tuned.filters[0][2], 3 * 0.85);
  assert.equal(example.filters[0][2], 3);
  assert.deepEqual(Tune.decode('#' + Tune.fragment(example, knobs)), { id: example.id, values: knobs });
  assert.equal(Tune.fragment(example, Tune.defaults), example.id);
  for (const hash of [
    '#a~3,-1,2,85~x',
    '#a~-7,0,0,12',
    '#a~1.1,0,2,15',
    '#a~0,0,0,101',
    '#a~NaN,0,0,1',
    '#a~0,0,0,1.5',
  ])
    assert.throws(() => Tune.decode(hash));
  const off = Tune.apply(example, { ...Tune.defaults, strength: 0 });
  assert.equal(Math.abs(off.preamp), 0);
  assert(off.bands.every((b) => b === EQ.identity));
  // The stored float32 peak exceeds 3 dB by about two millionths.
  // Preserve a full dB of margin by rounding attenuation up to the next tenth.
  const reference = Tune.apply(example);
  const exact = dbAt(reference.bands[0], 2000);
  assert.ok(exact > 3 && exact < 3.00001);
  assert.ok(Math.abs(reference.boost - exact) < 1e-7);
  assert.equal(reference.preamp, -4.1);
  assert.equal(Tune.apply({ ...example, preamp: -5 }).preamp, -5);
  assert.throws(() => Tune.apply({ ...example, filters: Array(10).fill(['PK', 500, 12, 1]) }));
});

test('the automatic preamp leaves 1 dB over sampled boosts, including narrow peaks', () => {
  const source = {
    ...example,
    filters: [
      ['PK', 31, 12, 20],
      ['PK', 10938, 9, 13],
      ['HSC', 17777, 4, 0.5],
    ],
    preamp: -6,
  };
  for (const bass of [-6, 0, 6])
    for (const mids of [-6, 6])
      for (const treble of [-6, 6])
        for (const strength of [0, 33, 100]) {
          const p = Tune.apply(source, { bass, mids, treble, strength });
          let top = -Infinity;
          for (let k = 0; k <= 10000; k++) {
            const hz = k === 0 ? 0 : 24000 ** (k / 10000);
            top = Math.max(
              top,
              p.bands.reduce((v, b) => v + dbAt(b, hz), 0),
            );
          }
          assert.ok(top + p.preamp <= -0.99999, 'peak ' + top + ' preamp ' + p.preamp);
          assert.ok(Math.abs(Math.max(0, top) - p.boost) < 0.02);
        }
});
test('source package is deterministic and includes only the chosen profile, tuning, Flat and source', async () => {
  const p = Tune.apply(example, knobs);
  const build = async () => Buffer.from(await (await Pack.build(template, p)).arrayBuffer());
  const buf = await build();
  assert.deepEqual(await build(), buf);
  const files = unzip(buf);
  assert.deepEqual([...files.keys()].sort(), [
    'LICENSE',
    'NOTICE',
    'NOTICE.digikit',
    'README.md',
    'bank.json',
    'module.toml',
    'package.toml',
    'src/autodigieq.h',
    'src/dsp/autodigieq.s',
    'src/dsp/profiles_gen.inc',
    'src/module.c',
    'src/preset_names.h',
  ]);
  const bank = JSON.parse(files.get('bank.json').toString());
  assert.equal(bank.length, 2);
  assert.equal(bank[0].name, 'FLAT');
  assert.equal(bank[1].source, EQ.resultURL(example));
  assert.deepEqual(bank[1].tuning, knobs);
  assert.equal(bank[1].preampDb, p.preamp);
  assert.match(files.get('src/module.c').toString(), /#define AUTODIGIEQ_DEFAULT 1/);
  assert.match(files.get('module.toml').toString(), /^name = "AutoDigiEQ"$/m);
  assert.match(files.get('module.toml').toString(), /^id = "autodigieq_set"$/m);
  assert.match(files.get('module.toml').toString(), /^id = "tak\/autodigieq"$/m);
  assert.match(files.get('package.toml').toString(), /^id = "tak\/autodigieq"$/m);
  assert.match(files.get('src/module.c').toString(), /"AutoDigiEQ", "ADQ"/);
  assert.match(files.get('README.md').toString(), /cartasiane\.github\.io\/AutoDigiEQ\//);
  const table = files.get('src/dsp/profiles_gen.inc').toString();
  assert.equal(table, Pack.table(p));
  const words = [...table.matchAll(/= 0x([0-9a-f]{8});/g)].map((m) => Buffer.from(m[1], 'hex').readFloatBE());
  assert.equal(words.length, 8 * 96);
  assert.deepEqual(words.slice(0, 66), [1, ...Array(13).fill(EQ.identity).flat()]);
  assert.deepEqual(words.slice(96, 96 + 66), [
    Math.fround(10 ** (p.preamp / 20)),
    ...p.bands.flat(),
    ...Array(9).fill(EQ.identity).flat(),
  ]);
  await assert.rejects(() => Pack.build(template, EQ.flat));
  assert.equal(
    readdirSync(folder, { recursive: true }).filter((p) => /\.(dkm|dkmod|dkport|dks|syx)$/i.test(p)).length,
    0,
  );
});

test('SDK engines are incomplete until the model is chosen and only data and checksum bytes change', async () => {
  const p = Tune.apply(example, knobs);
  for (const [key, engine] of Object.entries(engines)) {
    const base = Buffer.from(engine.bytes, 'base64');
    assert.equal(hash(base), engine.sha256);
    assert.equal(await Device.valid(base), false);
    const data = await Device.build(key, p);
    const h = Device.header(data);
    assert.equal(h.name, 'tak/autodigieq');
    assert.equal(h.version, 0x300);
    assert.ok(Buffer.from(data).includes(Buffer.from('AutoDigiEQ\0')));
    assert.equal(h.runtime >>> 8, Number(key.slice(4)));
    assert.equal(await Device.valid(data), true);
    assert.equal(hash(Buffer.from(data).fill(0, 16, 48)), Device.hex(data.subarray(16, 48)));
    const extra = Buffer.from(data).fill(0, 16, 48);
    for (const [name, field] of Object.entries(Pack.regions(p))) {
      const offset = engine.offsets[name];
      assert.deepEqual(data.slice(offset, offset + field.length), field);
      extra.fill(0, offset, offset + field.length);
    }
    assert.deepEqual(extra, base);
    data[data.length - 1] ^= 1;
    assert.equal(await Device.valid(data), false);
  }
  await assert.rejects(() => Device.build('dn2-17', EQ.flat));
  await assert.rejects(() => Device.build('st-20', p));
  const engine = engines['dn2-17'];
  const prev = engine.sha256;
  try {
    engine.sha256 = '';
    await assert.rejects(() => Device.build('dn2-17', p));
  } finally {
    engine.sha256 = prev;
  }
});
