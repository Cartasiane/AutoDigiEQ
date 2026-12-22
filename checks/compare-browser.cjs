// Compare the actual per-device bytes generated in both browser engines with
// independent native and Workbench builds of the matching source downloads.
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const [web, builds] = process.argv.slice(2);
assert(web && builds, 'Expected a browser output directory and a compiler output directory');
const packages = readdirSync(web).filter((name) => name.startsWith('chromium-') && name.endsWith('.dkmod'));
assert(packages.length >= 13, 'Missing headset, set, catalog or tuning downloads');
for (const name of ['set', 'full', 'reference-set']) assert(packages.includes('chromium-' + name + '.dkmod'));
let count = 0;
for (const file of packages) {
  const base = file.slice('chromium-'.length, -'.dkmod'.length);
  assert(
    readFileSync(join(web, file)).equals(readFileSync(join(web, 'webkit-' + base + '.dkmod'))),
    'Source mismatch for ' + base,
  );
  for (const runtime of ['17', '20'])
    for (const device of ['dn2', 'dt2']) {
      const compiled = readFileSync(join(builds, runtime, 'chromium-' + base + '-' + device + '.dkm'));
      for (const browser of ['chromium', 'webkit']) {
        const name = [browser, base, device, runtime].join('-') + '.dkm';
        assert(compiled.equals(readFileSync(join(web, name))), 'Module mismatch for ' + name);
      }
      count++;
    }
}
console.log('Verified', count, 'SDK builds against both browsers.');
