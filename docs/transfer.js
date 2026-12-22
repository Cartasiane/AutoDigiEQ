// SPDX-License-Identifier: AGPL-3.0-or-later
// The picker drives Digikit's Web MIDI session. It never edits the boot list,
// firmware or kit settings and only replaces a verified tak/autodigieq module.
const Transfer = ((dk, device) => {
  'use strict';
  const target = 'modules/fx/autodigieq.dkm';
  const family = {
    dn2: {
      name: 'Digitone II',
      os: '1.12',
      fw: '7e5b8a733d4ab1fd',
      port: [2676, '9fc7f2890d1d832f1962296b178bca0a797adb3a8132cc7fc18debb259f8a9a2'],
      fx: [72992, '672a36a480e7303a0087566216d296e736728835f9cc2936aa196d612d77ebd9'],
    },
    dt2: {
      name: 'Digitakt II',
      os: '1.17',
      fw: '26c22f6652625ac2',
      port: [2676, '15a5c065b3676e8582f227e073630f21d3326ea2f32e463b20b7389c8f119150'],
      fx: [72320, '74a8526c47295ef4c3a1c6faccb3ace418025bc5961210dac2d4147c6186e91f'],
    },
  };
  const abis = { 17: 0xcf051f24, 20: 0x8da53af1 };
  function check(ok, message) {
    if (!ok) throw Error(message);
  }
  function pairs(access) {
    check(access.sysexEnabled !== false, 'Allow MIDI with SysEx in the site permissions, then reconnect.');
    const ports = dk.listPorts(access);
    const connected = (p) => p.state !== 'disconnected';
    const key = (p) => (p.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const result = [];
    for (const input of ports.inputs.filter(connected)) {
      const name = key(input);
      const model = /\b(digitone|digitakt)\s*(?:ii|2)\b/i.exec(name);
      if (!model) continue;
      const same = (p) => connected(p) && key(p) === name;
      const matching = ports.outputs.filter(same);
      if (matching.length !== 1 || ports.inputs.filter(same).length !== 1) continue;
      result.push({
        input,
        output: matching[0],
        device: model[1] === 'digitone' ? 'dn2' : 'dt2',
        label: input.name,
      });
    }
    return result;
  }
  async function open(access, pair, lost) {
    check(
      pairs(access).some((x) => x.input === pair.input && x.output === pair.output),
      'MIDI ports changed. Reconnect and choose the instrument again.',
    );
    let transport;
    try {
      transport = await dk.WebMidiTransport.open(pair.input, pair.output, access, lost);
      // Writes must be whole 512-byte sectors, except the final chunk. Reads are capped at 768.
      const session = new dk.DkSession(transport, { chunk: 1024, depth: 1, timeoutMs: 4500, retries: 1 });
      return {
        session,
        async close() {
          session.cancelPending();
          await transport.close();
        },
      };
    } catch (error) {
      await Promise.allSettled([pair.input.close?.(), pair.output.close?.()]);
      throw error;
    }
  }
  function identify(info, expected) {
    const f = family[info.port];
    check(
      f && info.port === expected,
      'The instrument did not match the chosen USB port. Disconnect other units and retry.',
    );
    check(info.fw_id === f.fw, 'This installer supports ' + f.name + ' OS ' + f.os + ' with Digikit.');
    const minor = info.runtime >>> 8;
    check(
      Object.hasOwn(abis, minor) && dk.runtimeAccepts(info.runtime, minor === 17 ? 0x1101 : 0x1400),
      'Digikit ' +
        dk.fmtVersion(info.runtime || 0) +
        ' has no matching browser build. Use 0.17.1–0.17.x or 0.20.x, or download the source package.',
    );
    check(
      info.svc_abi === abis[minor],
      'This Digikit build uses a different FX service interface. Check your installation.',
    );
    check(
      info.image_id &&
        ['READ', 'VERIFY', 'FOLDERS', 'FILEHASH', 'MODULES', 'MODULE_SECTIONS'].every((c) =>
          dk.hasCap(info, c),
        ) &&
        info.max_chunk >= 1024,
      'This device cannot verify a USB installation.',
    );
    check(!info.safe_mode, 'Digikit is in safe mode. Resolve the startup issue before installing.');
    check(
      !info.card_read_only && [1, 2].includes(info.card_state),
      'The card is read-only or unavailable. Check it on the instrument.',
    );
    check(!info.upload_open, 'Another transfer is in progress. Finish it first.');
    return {
      instrument: f.name + ' · OS ' + f.os,
      runtime: dk.fmtVersion(info.runtime),
      key: info.port + '-' + minor,
      device: info.port,
      minor,
      identity: [info.port, info.runtime, info.fw_id, info.svc_abi, info.image_id, info.card_sectors].join(
        '/',
      ),
    };
  }

  function providers(info) {
    const f = family[info.port];
    return [
      ['port', 'ports/' + info.port + '-' + f.os + '.dkport', 'Digikit port'],
      ['fx', 'services/fx.dks', 'FX service'],
    ].map(([kind, path, label]) => ({
      kind,
      path,
      label,
      size: f[kind][0],
      pin: f[kind][1],
      url: 'https://eleklabs.github.io/digikit/modules/' + info.port + '/' + path.split('/')[1],
    }));
  }
  function checkProvider(info, dep, bytes, size) {
    const h = device.header(bytes);
    check(
      h &&
        h.size === size &&
        dk.runtimeAccepts(info.runtime, h.runtime) &&
        (dep.kind === 'fx'
          ? h.role === 1 && h.name === 'core/services/fx' && h.abi === info.svc_abi && h.version === 0x0a00
          : h.role === 2 && h.name === 'port' && device.hex(bytes.subarray(192, 200)) === info.fw_id),
      'The installed ' +
        dep.label +
        ' is incompatible. Update the matching Digikit system files before installing AutoDigiEQ.',
    );
  }
  async function fetchProvider(info, dep) {
    const response = await fetch(dep.url, {
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(20000),
    });
    check(response.ok, 'The official ' + dep.label + ' download is unavailable. Try again later.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    check(
      bytes.length === dep.size &&
        device.hex(await device.sha(bytes)) === dep.pin &&
        (await device.valid(bytes)),
      'The official ' +
        dep.label +
        ' file changed. Installation stopped before writing. Check for a picker update.',
    );
    checkProvider(info, dep, bytes, bytes.length);
    return bytes;
  }
  async function readFile(session, path, size) {
    check(Number.isInteger(size) && size >= 160 && size <= 256 * 1024, 'Unexpected AutoDigiEQ file size.');
    const data = new Uint8Array(size);
    for (let at = 0; at < size;) {
      const part = await session.read(path, at, Math.min(768, size - at));
      check(
        part.size === size && part.bytes.length > 0 && part.bytes.length <= size - at,
        'Incomplete module read. Reconnect and try again.',
      );
      data.set(part.bytes, at);
      at += part.bytes.length;
    }
    return data;
  }
  async function verify(session, path, expected) {
    check(
      (await session.verify(path)) === expected,
      'The card did not verify ' + path + '. Leave AutoDigiEQ unloaded and reconnect to check the file.',
    );
  }
  async function checkCopy(session, path, bytes) {
    await verify(session, path, dk.fileHashHex(bytes));
    const actual = await readFile(session, path, bytes.length);
    check(
      device.equal(actual, bytes),
      'The module read from the instrument is different. Do not load it. Reconnect to verify.',
    );
  }
  async function inventory(session, info) {
    const files = [];
    for (const group of ['modules/', 'services/', 'ports/']) files.push(...(await session.list(group)));
    const snapshot = JSON.stringify(files.map((f) => [f.path, f.size, f.hash]).sort());
    return { files, snapshot };
  }
  async function review(session, expected, profile) {
    const info = await session.info();
    const id = identify(info, expected);
    const bytes = await device.build(id.key, profile);
    const next = device.header(bytes);
    check(dk.runtimeAccepts(info.runtime, next.runtime), 'The module does not match this runtime.');
    const { files, snapshot } = await inventory(session, info);
    const missing = [];
    for (const dep of providers(info)) {
      const found = files.filter((f) => f.path.toLowerCase() === dep.path);
      if (!found.length) {
        check(
          id.minor === 20,
          'Digikit ' +
            id.runtime +
            ' requires its matching ' +
            dep.label +
            ' on the card. Install the matching Digikit system files first.',
        );
        missing.push(dep);
        continue;
      }
      const f = found[0];
      check(
        found.length === 1 && f.path === dep.path && f.size > 0,
        'Ambiguous ' + dep.label + ' file. Check the card.',
      );
      const part = await session.read(dep.path, 0, 200);
      checkProvider(info, dep, part.bytes, f.size);
      await verify(session, f.path, f.hash);
    }
    let previous;
    for (const f of files.filter((x) => x.path.startsWith('modules/') && /\.dkm$/i.test(x.path))) {
      const h = device.header(await session.header(f.path));
      const owned = h?.name === 'tak/autodigieq' && h.role === 0;
      check(
        owned ||
          !(f.path.toLowerCase() === target || /\/(?:tak-)?autodigieq(?:-[a-z0-9]+)?\.dkm$/i.test(f.path)),
        'An unrelated or unreadable file occupies an AutoDigiEQ path. Move it before installing.',
      );
      if (!owned) continue;
      check(!previous, 'Multiple copies of AutoDigiEQ are on this card. Keep one copy and retry.');
      check(
        h.size === f.size && /^modules\/(?:[\w.-]+\/)*[\w.-]+\.dkm$/i.test(f.path) && !f.path.includes('..'),
        'Unexpected AutoDigiEQ path or file size.',
      );
      check(
        h.version <= next.version,
        'The instrument has a newer AutoDigiEQ version. This installer will not downgrade it.',
      );
      const data = await readFile(session, f.path, f.size);
      check(
        (await device.valid(data)) && dk.fileHashHex(data) === f.hash,
        'Existing AutoDigiEQ failed its integrity check. The original has been left in place.',
      );
      await verify(session, f.path, f.hash);
      previous = { bytes: data, version: dk.fmtVersion(h.version), path: f.path };
    }
    const active = (await session.modules()).find((m) => m.name === 'tak/autodigieq');
    check(
      !active || previous,
      'A live AutoDigiEQ instance has no matching file on the card. Check the module list first.',
    );
    const path = previous?.path || target;
    const same = Boolean(previous && device.equal(previous.bytes, bytes));
    const required = (same ? 0 : bytes.length) + missing.reduce((n, d) => n + d.size, 0);
    check(info.free_bytes >= required, 'The card needs more free space before installing.');
    return {
      ...id,
      info,
      bytes,
      snapshot,
      missing,
      path,
      previous,
      same,
      required,
      active: Boolean(active),
      activeVersion: active?.version,
      // The 0.3 page has a different effect key. Digikit refuses to hot-reload
      // a file that drops a key of the running version (E_RELOAD_KEYS).
      changeLayout: active?.version < 0x300 && next.version >= 0x300,
      version: dk.fmtVersion(next.version),
    };
  }
  async function recheck(session, plan) {
    const info = await session.info();
    const id = identify(info, plan.device);
    const live = (await session.modules()).find((m) => m.name === 'tak/autodigieq');
    check(
      Boolean(live) === plan.active && live?.version === plan.activeVersion,
      'The active AutoDigiEQ module changed since review. Reconnect and review again.',
    );
    check(
      id.identity === plan.identity &&
        (await inventory(session, info)).snapshot === plan.snapshot &&
        info.free_bytes >= plan.required,
      'The instrument or files changed since review. Reconnect and review again.',
    );
    return info;
  }
  async function install(session, plan, progress = () => {}) {
    const writes = [];
    // Validate every requested dependency before starting the first write.
    for (const dep of plan.missing) {
      progress('Checking ' + dep.label, 0);
      writes.push({ ...dep, bytes: await fetchProvider(plan.info, dep) });
    }
    progress('Rechecking the instrument', 0);
    await recheck(session, plan);
    if (!plan.same) writes.push({ label: 'AutoDigiEQ', path: plan.path, bytes: plan.bytes });
    let done = 0;
    for (const file of writes) {
      await session.put(file.path, file.bytes, (sent) =>
        progress('Sending ' + file.label, (done + sent) / plan.required),
      );
      done += file.bytes.length;
      progress('Verifying ' + file.label, done / plan.required);
      if (file.path !== plan.path) await verify(session, file.path, dk.fileHashHex(file.bytes));
    }
    progress('Reading AutoDigiEQ back', 1);
    await checkCopy(session, plan.path, plan.bytes);
  }
  function checkJob(result) {
    const message = {
      '-12': 'Digikit is busy. Wait for startup or other transfers to finish, then retry loading.',
      '-83': 'Stop the sequencer completely, including paused playback, then retry loading.',
      '-84':
        'Close the instrument’s module menus and retry. If needed, save your project and restart with AutoDigiEQ selected.',
      '-85':
        'Digikit cannot release the old effect yet. Stop playback and close the FX page before retrying.',
      '-86': 'The running effect has a different layout. Reconnect and review the upgrade.',
      '-87': 'Digikit could not release the old effect. Save your project and restart the instrument.',
    };
    check(
      result === 0,
      message[result] ||
        'Digikit could not activate AutoDigiEQ (code ' +
          result +
          '). Check available FX slots and the Modules menu.',
    );
  }
  async function activationInfo(session, plan) {
    const info = await session.info();
    check(
      identify(info, plan.device).identity === plan.identity,
      'The connected instrument changed. Reconnect to review it.',
    );
    await checkCopy(session, plan.path, plan.bytes);
    return info;
  }
  async function load(session, plan) {
    const info = await activationInfo(session, plan);
    const running = async () => (await session.modules()).find((m) => m.name === 'tak/autodigieq');
    const active = await running();
    const reload = active && !plan.changeLayout;
    check(
      dk.hasCap(info, reload ? 'RELOAD' : 'LIVE'),
      'Use the instrument’s Modules menu to activate AutoDigiEQ.',
    );
    if (active && plan.changeLayout) {
      // Only the explicit upgrade action can interrupt an older layout.
      // A retry after a failed load goes directly to LOAD when already stopped.
      check(
        active.version === plan.activeVersion,
        'The active AutoDigiEQ version changed. Reconnect and review again.',
      );
      const stopped = await session.unloadAndWait(plan.path);
      checkJob(stopped.result);
      check(
        stopped.unloaded,
        'Digikit did not confirm unloading the previous effect. Check the Modules menu.',
      );
      const after = await activationInfo(session, plan);
      check(
        dk.hasCap(after, 'LIVE') && !(await running()),
        'The running effect changed during activation. Reconnect and review again.',
      );
    }
    const result = reload ? await session.reloadAndWait(plan.path) : await session.loadAndWait(plan.path);
    checkJob(result.result);
    const live = (await session.modules()).find((m) => m.name === 'tak/autodigieq');
    check(
      live &&
        live.version === device.header(plan.bytes).version &&
        !live.faults &&
        !live.guard_off &&
        live.effects?.[0]?.running === 1,
      'AutoDigiEQ is on the card, but the master effect did not report as running. Check the Modules menu.',
    );
  }
  return { pairs, open, review, install, load, checkCopy, identify, providers };
})(
  ...(typeof module === 'undefined' ? [Digikit, Device] : [require('./digikit.js'), require('./device.js')]),
);
if (typeof module !== 'undefined') module.exports = Transfer;
