// SPDX-License-Identifier: AGPL-3.0-or-later
// Rebuild from the upstream sources named in NOTICE. No fork of the MIDI protocol.
const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const sdk = require('node:fs').realpathSync(process.argv[2]);
const pin = '9c33cc93492d88b2f04f631b97a154506078e78a';
const git = (...args) => execFileSync('git', args, { cwd: sdk, encoding: 'utf8' }).trim();
assert.equal(git('rev-parse', 'HEAD'), pin);
assert.equal(git('status', '--porcelain'), '');
assert.equal(esbuild.version, '0.28.2');
assert.deepEqual(readFileSync(path.join(sdk, 'NOTICE')), readFileSync(path.join(__dirname, '../NOTICE.digikit')));
const source = 'https://github.com/ElekLabs/digikit/tree/' + pin;
const built = esbuild.buildSync({
  absWorkingDir: sdk,
  tsconfigRaw: { compilerOptions: { target: 'es2022' } },
  stdin: {
    contents: `export {DkSession,hasCap,fileHashHex,runtimeAccepts,fmtVersion} from '@digi/dk-session';
export {requestAccess,listPorts,WebMidiTransport} from './apps/web/src/modules/webmidi.ts';`,
    sourcefile: path.join(sdk, 'autodigieq-midi.ts'),
    resolveDir: sdk,
    loader: 'ts',
  },
  alias: {
    '@digi/dk-session': './packages/dk-session/src/index.ts',
    '@digi/error-text': './packages/error-text/src/index.ts',
  },
  bundle: true,
  format: 'iife',
  globalName: 'Digikit',
  platform: 'browser',
  target: 'es2022',
  write: false,
  minify: true,
  sourcemap: 'external',
  outfile: 'digikit.js',
  banner: {
    js:
      '/*! AGPL-3.0-or-later | AutoDigiEQ browser bundle derived from digikit by Em D - https://github.com/ElekLabs/digikit | ' +
      source +
      ' | See NOTICE.digikit */',
  },
  footer: { js: 'if(typeof module!=="undefined")module.exports=Digikit;\n//# sourceMappingURL=digikit.js.map' },
});
for (const file of built.outputFiles) {
  const rel = path.basename(file.path);
  assert(!file.text.includes('/Users/'));
  if (rel.endsWith('.map')) {
    const map = JSON.parse(file.text);
    assert.equal(map.sources.length, map.sourcesContent.length);
    assert(
      map.sources.every((s) => /^(packages\/|apps\/web\/|autodigieq-midi)/.test(s)),
      map.sources.join(','),
    );
  }
  writeFileSync(path.join(__dirname, '../docs', rel), file.contents);
  console.log(rel, file.contents.length);
}
