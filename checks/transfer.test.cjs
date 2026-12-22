// Synthetic devices and isolated in-memory cards only. No MIDI or network.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Device = require('../docs/device.js');
const Transfer = require('../docs/transfer.js');
const EQ = require('../docs/eq.js');
const Tune = require('../docs/tune.js');
const DK = require('../docs/digikit.js');
const profile = Tune.apply({
  path: 'Example/over-ear/Test',
  menu: 'TEST HEADSET',
  label: ['TEST'],
  ...EQ.parse('Preamp: -4 dB\nFilter 1: ON PK Fc 800 Hz Gain 3 dB Q 1'),
});
const path = 'modules/fx/autodigieq.dkm';
const oldPath = 'modules/autodigieq-dn2.dkm';
const { info, file, rig } = require('./card-fixture.cjs')(Device, Transfer, DK);
test('pair only unique connected MIDI inputs and outputs for the same instrument', () => {
  const map = (names) => new Map(names.map((name, i) => [i, { id: i, name, state: 'connected' }]));
  const names = ['Elektron Digitone II', 'Digitakt 2', 'Elektron Digitone', 'Other'];
  const access = { inputs: map(names), outputs: map(names) };
  assert.deepEqual(
    Transfer.pairs(access).map((p) => p.device),
    ['dn2', 'dt2'],
  );
  access.inputs.get(0).state = 'disconnected';
  assert.deepEqual(
    Transfer.pairs(access).map((p) => p.device),
    ['dt2'],
  );
  access.outputs = map([...names, 'Digitakt 2']);
  assert.equal(Transfer.pairs(access).length, 0);
  assert.throws(() => Transfer.pairs({ ...access, sysexEnabled: false }), /SysEx/);
});
for (const port of ['dn2', 'dt2'])
  for (const minor of [17, 20]) {
    test('review, install, verify, load, repeat and reload on ' + port + ' 0.' + minor, async () => {
      const r = await rig(port, minor);
      const plan = await Transfer.review(r, port, profile);
      assert.equal(plan.previous, undefined);
      assert.equal(plan.required, plan.bytes.length);
      assert.deepEqual(r.writes, []);
      assert.deepEqual(r.jobs, []);
      const progress = [];
      await Transfer.install(r, plan, (_, n) => progress.push(n));
      assert.deepEqual(
        progress,
        [...progress].sort((a, b) => a - b),
      );
      assert.equal(progress.at(-1), 1);
      assert.deepEqual(r.writes, [path]);
      assert.deepEqual(r.jobs, []);
      assert.deepEqual(r.files.get(path), await Device.build(port + '-' + minor, profile));
      assert.deepEqual(r.files.get('selection'), Uint8Array.of(3, 2, 1));
      await Transfer.load(r, plan);
      const same = await Transfer.review(r, port, profile);
      assert.equal(same.same, true);
      assert.equal(same.required, 0);
      await Transfer.install(r, same);
      assert.deepEqual(r.writes, [path]);
      await Transfer.load(r, same);
      assert.deepEqual(r.jobs, [
        ['load', path],
        ['reload', path],
      ]);
    });
  }
test('an alternate card path is updated in place and the pre-update bytes stay available to download', async () => {
  const r = await rig();
  const backup = await file({ name: 'tak/autodigieq', version: 0x100 });
  r.files.set(oldPath, backup);
  const plan = await Transfer.review(r, 'dn2', profile);
  assert.equal(plan.previous.version, '0.1.0');
  assert.deepEqual(plan.previous.bytes, backup);
  await Transfer.install(r, plan);
  assert.deepEqual(r.writes, [oldPath]);
  assert.deepEqual(plan.previous.bytes, backup);
  assert.equal(r.files.has(path), false);
});
test('changing the tuning on an active module leaves boot selections in place', async () => {
  for (const port of ['dn2', 'dt2'])
    for (const minor of [17, 20])
      for (const where of [path, 'modules/autodigieq-' + port + '.dkm']) {
        const r = await rig(port, minor);
        const old = await Device.build(port + '-' + minor, { ...profile, preamp: -12 });
        r.files.set(where, old);
        await r.loadAndWait(where);
        const plan = await Transfer.review(r, port, profile);
        assert.equal(plan.previous.version, plan.version);
        assert.equal(plan.same, false);
        assert.equal(plan.active, true);
        assert.equal(plan.path, where);
        assert.deepEqual(plan.previous.bytes, old);
        await Transfer.install(r, plan);
        assert.deepEqual(r.writes, [where]);
        assert.deepEqual(r.files.get('selection'), Uint8Array.of(3, 2, 1));
        await Transfer.load(r, plan);
        assert.deepEqual(r.jobs.at(-1), ['reload', where]);
        assert.equal((await Transfer.review(r, port, profile)).same, true);
      }
});
async function upgrade(port = 'dn2', minor = 17) {
  const r = await rig(port, minor);
  const backup = await file({ name: 'tak/autodigieq', version: 0x202, runtime: minor << 8 });
  r.files.set(path, backup);
  await r.loadAndWait(path);
  r.jobs.length = 0;
  const plan = await Transfer.review(r, port, [profile]);
  assert.ok(plan.changeLayout);
  await Transfer.install(r, plan);
  assert.deepEqual(r.jobs, [], 'file transfer must not interrupt the live master');
  assert.deepEqual(plan.previous.bytes, backup);
  return { r, plan };
}

test('an explicit layout upgrade unloads only the old effect, then loads the verified bytes', async () => {
  for (const port of ['dn2', 'dt2'])
    for (const minor of [17, 20]) {
      const { r, plan } = await upgrade(port, minor);
      assert.equal((await Transfer.review(r, port, profile)).changeLayout, true);
      await Transfer.load(r, plan);
      assert.deepEqual(r.jobs, [
        ['unload', path],
        ['load', path],
      ]);
      assert.deepEqual(r.writes, [path]);
      assert.deepEqual(r.files.get('selection'), Uint8Array.of(3, 2, 1));
      const again = await Transfer.review(r, port, profile);
      assert.equal(again.changeLayout, false);
      await Transfer.load(r, again);
      assert.deepEqual(r.jobs.at(-1), ['reload', path]);
    }
});

test('layout replacement stops on missing capabilities, refusal, version change or ambiguous unload', async () => {
  for (const cause of ['playing', 'missing', 'changed', 'ambiguous', 'stillRunning', 'wrongBytes', 'swap']) {
    const { r, plan } = await upgrade();
    const unload = r.unloadAndWait;
    if (cause === 'playing') r.unloadAndWait = async () => ({ result: -83, unloaded: false });
    if (cause === 'missing') r.live.caps &= ~(1 << 19);
    if (cause === 'changed') r.modules = async () => [{ name: 'tak/autodigieq', version: 0x300 }];
    if (cause === 'ambiguous') r.unloadAndWait = async () => ({ result: 0, unloaded: false });
    if (cause === 'stillRunning') r.unloadAndWait = async () => ({ result: 0, unloaded: true });
    if (cause === 'wrongBytes' || cause === 'swap')
      r.unloadAndWait = async (where) => {
        const result = await unload(where);
        if (cause === 'wrongBytes') r.files.get(where)[201] ^= 1;
        else r.live.image_id = 'another';
        return result;
      };
    await assert.rejects(
      () => Transfer.load(r, plan),
      cause === 'playing' ? /sequencer/ : /AutoDigiEQ|changed|verify|Modules/,
    );
    assert.deepEqual(
      r.jobs.map(([job]) => job),
      ['wrongBytes', 'swap'].includes(cause) ? ['unload'] : [],
    );
    assert.deepEqual(r.writes, [path]);
  }
});

test('a busy load after a successful stop can retry without unloading twice', async () => {
  const { r, plan } = await upgrade();
  const load = r.loadAndWait;
  r.loadAndWait = async () => ({ result: -12 });
  await assert.rejects(() => Transfer.load(r, plan), /busy/);
  r.loadAndWait = load;
  await Transfer.load(r, plan);
  assert.deepEqual(r.jobs, [
    ['unload', path],
    ['load', path],
  ]);
  assert.deepEqual(r.writes, [path]);
});

test('decline unsafe, incompatible and unverified devices before writing', async () => {
  for (const bad of [
    { port: 'dt2' },
    { port: 'other' },
    { runtime: 0x1100 },
    { runtime: 0x1300 },
    { fw_id: 'unknown' },
    { svc_abi: 0 },
    { max_chunk: 512 },
    { caps: 0 },
    { card_read_only: true },
    { safe_mode: true },
    { card_state: 0 },
    { card_state: 3 },
    { upload_open: true },
    { free_bytes: 250 },
    { image_id: null },
  ]) {
    const r = await rig();
    Object.assign(r.live, bad);
    await assert.rejects(() => Transfer.review(r, 'dn2', profile));
    assert.deepEqual(r.writes, []);
  }
});
test('protect foreign, duplicate, newer, corrupt and ambiguous AutoDigiEQ files', async () => {
  for (const edit of ['foreign', 'duplicate', 'newer', 'corrupt', 'missing', 'incompatible', 'invalidPort']) {
    const r = await rig();
    const old = await file({ name: 'tak/autodigieq', version: 0x100 });
    r.files.set(oldPath, old);
    if (edit === 'foreign') r.files.set(path, await file({ name: 'other/effect' }));
    if (edit === 'duplicate') r.files.set(path, old);
    if (edit === 'newer') r.files.set(oldPath, await file({ name: 'tak/autodigieq', version: 0x301 }));
    if (edit === 'corrupt') old[190] ^= 3;
    if (edit === 'missing') r.files.delete('services/fx.dks');
    if (edit === 'incompatible') r.files.get('services/fx.dks')[62] ^= 1;
    if (edit === 'invalidPort') r.files.get('ports/dn2-1.12.dkport')[193] ^= 1;
    await assert.rejects(() => Transfer.review(r, 'dn2', profile));
    assert.deepEqual(r.writes, []);
  }
});
test('reject a device swap, stale review or concurrent transfer', async () => {
  for (const cause of ['device', 'files', 'busy', 'active']) {
    const r = await rig();
    const plan = await Transfer.review(r, 'dn2', profile);
    if (cause === 'device') r.live.image_id = 'other';
    if (cause === 'files') r.files.set(path, new Uint8Array(300));
    if (cause === 'active') r.modules = async () => [{ name: 'tak/autodigieq', version: 0x100 }];
    if (cause === 'busy') r.live.upload_open = true;
    await assert.rejects(() => Transfer.install(r, plan));
    assert.deepEqual(r.writes, []);
  }
});
test('detect failed writes, mismatched verification and partial readback before any live action', async () => {
  for (const error of ['write', 'verify', 'read', 'empty']) {
    const r = await rig();
    const plan = await Transfer.review(r, 'dn2', profile);
    if (error === 'write')
      r.put = async () => {
        throw Error('USB disconnected');
      };
    if (error === 'verify') r.verify = async () => 'bad';
    if (error === 'read' || error === 'empty')
      r.read = async () => ({ size: plan.bytes.length, bytes: new Uint8Array(error === 'read' ? 500 : 0) });
    await assert.rejects(() => Transfer.install(r, plan));
    assert.deepEqual(r.jobs, []);
  }
});
test('live loading requires verified card bytes and a running master effect', async () => {
  const r = await rig(),
    plan = await Transfer.review(r, 'dn2', profile);
  await Transfer.install(r, plan);
  const b = r.files.get(plan.path);
  b[64] ^= 1;
  await assert.rejects(() => Transfer.load(r, plan), /verify/);
  assert.deepEqual(r.jobs, []);
  b[64] ^= 1;
  r.loadAndWait = async () => ({ result: -12 });
  await assert.rejects(() => Transfer.load(r, plan), /busy/);
  r.loadAndWait = async () => ({ result: 0 });
  await assert.rejects(() => Transfer.load(r, plan), /master effect/);
  assert.deepEqual(r.writes, [path]);
});
test('official system files are fetched only after confirmation and must match pinned bytes', async (t) => {
  const r = await rig('dt2', 20);
  for (const dep of Transfer.providers(r.live)) r.files.delete(dep.path);
  const fake = t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(2676)));
  const plan = await Transfer.review(r, 'dt2', profile);
  assert.equal(fake.mock.callCount(), 0);
  assert.equal(plan.missing.length, 2);
  await assert.rejects(() => Transfer.install(r, plan), /official/);
  assert.equal(fake.mock.callCount(), 1);
  assert.deepEqual(r.writes, []);
});
if (process.env.ADQ_PROVIDERS)
  test('complete a fresh 0.20 install from official local test assets', async (t) => {
    const fs = require('node:fs'),
      join = require('node:path').join;
    t.mock.method(globalThis, 'fetch', async (url) => {
      const [, rel] = url.split('https://eleklabs.github.io/digikit/modules/');
      return new Response(fs.readFileSync(join(process.env.ADQ_PROVIDERS, rel)));
    });
    for (const port of ['dn2', 'dt2']) {
      const r = await rig(port, 20);
      for (const dep of Transfer.providers(r.live)) r.files.delete(dep.path);
      const plan = await Transfer.review(r, port, profile);
      await Transfer.install(r, plan);
      assert.deepEqual(r.writes, [...plan.missing.map((d) => d.path), plan.path]);
      assert.equal((await Transfer.review(r, port, profile)).same, true);
    }
  });
