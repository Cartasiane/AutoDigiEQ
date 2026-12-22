// No dependencies, network, local user profiles or firmware needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { crc32 } = require('node:zlib');
const EQ = require('../docs/eq.js');
const Pack = require('../docs/pack.js');
const template = require('../docs/template.js');
const folder = join(__dirname, '../docs/downloads');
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
      Array.from({ length: 11 }, (_, i) => 'Filter ' + (i + 1) + ': ON PK Fc 800 Hz Gain 0 dB Q 1').join('\n'),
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

test('menu rows, display names and glyph frames are distinct within a bank', () => {
  for (const p of EQ.index(fixture))
    for (const original of [EQ.studio, EQ.starter]) {
      const bank = [...original];
      bank[1] = p;
      assert.equal(new Set(bank.map((x) => x.menu)).size, 8);
      assert.equal(new Set(bank.map((x) => Pack.frame(x.label).join(','))).size, 8);
      assert.ok(bank.every((x) => x.menu.length <= 21 && Pack.frame(x.label).length === 25));
      assert.doesNotThrow(() => Pack.names(bank));
    }
  for (const lines of [[], ['a'], ['LONGER'], ['A', 'B', 'C'], ['*']]) assert.throws(() => Pack.frame(lines));
  assert.throws(() => Pack.names([{ menu: 'A"', label: ['A'] }]));
});

test('the eight-slot table reserves Flat and pads all unused filters with identity', () => {
  const words = [...Pack.table(EQ.starter).matchAll(/= 0x([0-9a-f]{8});/g)].map((m) =>
    Buffer.from(m[1], 'hex').readFloatBE(),
  );
  assert.equal(words.length, 408);
  assert.deepEqual(words.slice(102, 153), [1, ...Array(10).fill(EQ.identity).flat()]);
  assert.throws(() => Pack.table(EQ.starter.slice(1)));
  assert.throws(() => Pack.table(EQ.starter.toReversed()));
  assert.throws(() => Pack.table([{ ...EQ.starter[0], bands: [[1, 2, 3, 4, Infinity]] }, ...EQ.starter.slice(1)]));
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
test('all default variants are deterministic packages with a validated manifest', async () => {
  for (let slot = 0; slot < 8; slot++) {
    const make = async () => Buffer.from(await (await Pack.build(template, EQ.starter, slot)).arrayBuffer());
    const zip = await make();
    assert.deepEqual(zip, await make());
    const files = unzip(zip);
    assert.match(files.get('src/module.c').toString(), new RegExp('#define AUTOEQ_DEFAULT ' + slot + '\\n'));
    if (slot === 2) assert.deepEqual(zip, readFileSync(join(folder, 'autoeq-starter.dkmod')));
  }
  for (const slot of [-1, 2.5, 8, NaN]) await assert.rejects(Pack.build(template, EQ.starter, slot));
});

test('release contains only the original tones, notices, source and two checked starter builds', () => {
  const names = ['autoeq-starter-dn2.dkm', 'autoeq-starter-dt2.dkm', 'autoeq-starter.dkmod'];
  assert.deepEqual(readdirSync(folder).sort(), ['SHA256SUMS', ...names]);
  const files = unzip(readFileSync(join(folder, names[2])));
  assert.deepEqual([...files.keys()].sort(), [
    'LICENSE',
    'NOTICE',
    'NOTICE.digikit',
    'README.md',
    'bank.json',
    'module.toml',
    'package.toml',
    'src/autoeq.h',
    'src/dsp/autoeq.s',
    'src/dsp/profiles_gen.inc',
    'src/module.c',
    'src/preset_names.h',
  ]);
  const bank = JSON.parse(files.get('bank.json').toString());
  assert.equal(bank.length, 8);
  assert.ok(bank.every((p) => p.source === 'Original tone'));
  assert.equal(files.get('src/dsp/profiles_gen.inc').toString(), Pack.table(EQ.starter));
  const sums = readFileSync(join(folder, 'SHA256SUMS'), 'utf8');
  for (const name of names) {
    const bytes = readFileSync(join(folder, name));
    assert.ok(sums.includes(hash(bytes) + '  ' + name + '\n'));
    if (name.endsWith('.dkm')) {
      assert.equal(bytes.toString('ascii', 0, 4), 'DKMF');
      assert.equal(bytes.toString('ascii', 64, 74), 'tak/autoeq');
      assert.equal(bytes.readUInt32BE(8), bytes.length);
      assert.equal(hash(Buffer.from(bytes).fill(0, 16, 48)), bytes.subarray(16, 48).toString('hex'));
      for (const p of EQ.starter) assert.ok(bytes.includes('* ' + p.menu + '\0'));
    }
  }
});
