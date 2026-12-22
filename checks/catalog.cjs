// Optional live smoke test. No downloaded data is written to disk.
const assert = require('node:assert/strict');
const EQ = require('../docs/eq.js');
const Pack = require('../docs/pack.js');
const template = require('../docs/template.js');
const sample = [
  'AKG K702',
  'Bose QuietComfort 45',
  'Sony WH1000XM5',
  'Apple Airpods Pro 2',
  'Sennheiser HD560S',
  'DT770 Pro 250',
  'Audeze LCD2',
  'Hifiman Sundara',
  'Audio Technica ATH M50x',
  'Focal Clear',
  'Shure SE215',
  'Moondrop Aria',
  'Apple EarPods',
  'Samsung Galaxy Buds Pro',
  'Koss Porta Pro',
  'Beyerdynamic DT990 Pro',
  'Philips SHP9500',
  'Etymotic ER2XR',
  'HiFiMan HE400se',
  'Sennheiser HD800S',
];
async function get(url, optional = false) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'error' });
  if (optional && response.status === 404) return null;
  assert.equal(response.status, 200, url);
  return response.text();
}
async function main() {
  const index = EQ.index(await get(EQ.base + 'INDEX.md'));
  const T = require('../docs/targets.js'),
    Tune = require('../docs/tune.js'),
    Device = require('../docs/device.js');
  const targets = T.parse(await get(T.url));
  for (const q of targets) if (!q.curve) q.curve = T.csv(await get(q.url));
  assert.equal(targets.length, 20);
  const all = [...EQ.studio, ...index];
  assert.equal(all.length, 8850);
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  assert.equal(new Set(all.map((p) => p.path)).size, all.length);
  let recommended = 0;
  for (const p of all) {
    assert.ok(EQ.resultURL(p).startsWith(EQ.base));
    assert.ok(T.measurementURL(p).endsWith('.csv'));
    Pack.names(p);
    const choices = T.choices(targets, p);
    if (choices.some((q) => q.group === 'Recommended for this measurement')) recommended++;
  }
  console.log(
    'Catalog verified',
    all.length,
    'measurements,',
    recommended,
    'with rig recommendation,',
    targets.length,
    'targets',
  );
  assert.equal(recommended, all.length);
  const selections = [...EQ.studio, ...sample.map((query) => EQ.search(index, query)[0])];
  assert.equal(new Set(selections.map((p) => p.id)).size, selections.length);
  let n = 0,
    worst = 0,
    refused = 0;
  for (const p of selections) {
    const source = { ...p, ...EQ.parse(await get(EQ.resultURL(p))) };
    const csv = await get(T.measurementURL(p), true);
    const measurement = csv ? T.csv(csv) : null;
    if (!csv) console.log('Relative fit', p.id);
    const recommended = T.choices(targets, p).find((t) => t.group === 'Recommended for this measurement');
    const result = await Pack.build(template, Tune.apply(source));
    assert.ok(result.size > 50000);
    for (const item of T.choices(targets, p)) {
      let fit;
      try {
        fit = T.fit(source, measurement, item, recommended);
      } catch (e) {
        if (!/poor match|too much boost/.test(e.message)) throw e;
        console.log('Refused', p.id, item.id, e.message);
        refused++;
        continue;
      }
      const tuned = Tune.apply({ ...source, ...fit }, { bass: 2, mids: -1, treble: 1, strength: 92 });
      assert.ok(tuned.preamp + tuned.boost <= -0.999);
      assert.ok(await Device.valid(await Device.build(n % 2 ? 'dn2-17' : 'dt2-20', tuned)));
      worst = Math.max(worst, fit.target.fitRmsDb);
      n++;
    }
    console.log('Built', p.id);
  }
  console.log('Fitted', n, 'rejected', refused, 'worst fit RMS', worst);
  assert.equal(refused, 0);
  assert.equal(n, 540);
  assert.ok(worst < 1.1);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
