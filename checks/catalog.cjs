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
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'error' });
  assert.equal(response.status, 200, url);
  return response.text();
}
async function main() {
  const index = EQ.index(await get(EQ.base + 'INDEX.md'));
  const all = [...EQ.studio, ...index];
  assert.equal(all.length, 8851); // includes the local Flat slot
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  assert.equal(new Set(all.map((p) => p.path)).size, all.length);
  for (const p of index) {
    assert.match(p.id, /^extra-[a-z0-9-]+$/);
    assert.ok(EQ.resultURL(p).startsWith(EQ.base));
    for (const original of [EQ.studio, EQ.starter]) {
      const bank = [...original];
      bank[1] = p;
      Pack.names(bank);
      assert.equal(new Set(bank.map((v) => v.menu)).size, 8, p.id);
      assert.equal(new Set(bank.map((v) => v.label.join(''))).size, 8, p.id);
    }
  }
  console.log('Catalog display and link checks passed for', index.length, 'additional profiles.');
  const tested = new Set();
  for (const query of sample) {
    const p = EQ.search(index, query)[0];
    assert.ok(p, query);
    assert.ok(!tested.has(p.id));
    tested.add(p.id);
    const profile = EQ.parse(await get(EQ.resultURL(p)));
    const bank = [...EQ.starter];
    bank[1] = { ...p, ...profile };
    const result = await Pack.build(template, bank, 1);
    assert.ok(result.size > 50000);
    console.log('Built', p.id);
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
