// SPDX-License-Identifier: AGPL-3.0-or-later
// A connection is read-only until a separate, explicit confirmation.
const Installer = (() => {
  const el = (id) => document.getElementById(id);
  const dialog = el('usb');
  let run = 0,
    connection,
    profile,
    plan,
    backupURL,
    busy = false;
  const current = (token) => token === run && dialog.open;
  function text(id, value) {
    el(id).textContent = value;
  }
  function status(message, problem = false) {
    text('usbStatus', message);
    el('usbStatus').classList.toggle('problem', problem);
  }
  function actions(visible, locked = false) {
    busy = locked;
    for (const name of ['connect', 'commit', 'activate']) el(name).hidden = name !== visible;
    el('finish').disabled = el('usbClose').disabled = locked;
    el('usbProgress').hidden = !locked;
    text('finish', visible === 'activate' || visible === 'done' ? 'Done' : 'Cancel');
  }
  function closePort() {
    const old = connection;
    connection = undefined;
    if (old) old.close().catch(() => {});
  }
  function cleanup() {
    run++;
    closePort();
    if (backupURL) URL.revokeObjectURL(backupURL);
    backupURL = undefined;
    profile = plan = undefined;
    busy = false;
  }
  function reset() {
    if (backupURL) URL.revokeObjectURL(backupURL);
    backupURL = undefined;
    plan = undefined;
    for (const id of ['ports', 'deviceInfo', 'backup', 'replace', 'activateHelp']) el(id).hidden = true;
    el('ports').replaceChildren();
    el('backup').removeAttribute('href');
    el('usbProgress').value = 0;
    text('usbTitle', 'Install via USB');
    text('connect', 'Connect');
    text('activate', 'Load now');
  }
  function errorText(error) {
    if (error?.kind === 'timeout' || error?.kind === 'transport')
      return 'No response from Digikit. Check USB MIDI and that Digikit is running, close other transfer apps, then reconnect.';
    return error?.message || 'USB communication failed. Reconnect and try again.';
  }
  function disconnect(token, error) {
    if (!current(token)) return;
    const warning = busy ? ' The transfer may be incomplete. Reconnect to check the card.' : '';
    ++run;
    closePort();
    text('connect', 'Reconnect');
    actions('connect');
    el('ports').hidden = true;
    status(errorText(error) + warning, true);
  }
  function describe() {
    el('deviceInfo').hidden = false;
    text('instrument', plan.instrument);
    text('runtime', plan.runtime);
    text(
      'moduleEntry',
      plan.path
        .split('/')
        .pop()
        .replace(/\.dkm$/i, '')
        .toUpperCase(),
    );
    const files = plan.missing.map((x) => x.label);
    if (!plan.same) files.push('AutoDigiEQ ' + plan.version);
    text(
      'writes',
      files.length
        ? files.join(' + ') + ' · ' + (plan.required / 1024).toFixed(1) + ' KiB'
        : 'Already on card',
    );
    if (plan.previous && !plan.same) {
      text(
        'replace',
        'Replace version ' +
          plan.previous.version +
          ' at ' +
          plan.path +
          '? Saved kits can sound different. Keep a copy for rollback.',
      );
      el('replace').hidden = false;
      backupURL = URL.createObjectURL(new Blob([plan.previous.bytes], { type: 'application/octet-stream' }));
      el('backup').href = backupURL;
      el('backup').download = 'AutoDigiEQ-' + plan.device + '-' + plan.previous.version + '-backup.dkm';
      el('backup').hidden = false;
    }
    status(
      !files.length
        ? 'This exact tuning is already installed. Verify it before loading.'
        : 'Review the files before installing. Keep USB connected. ' +
            (plan.missing.length
              ? 'Missing system files will come from Digikit and be checked before transfer. '
              : '') +
            'Startup selections stay unchanged.',
    );
    text('commit', !files.length ? 'Verify' : plan.previous && !plan.same ? 'Replace AutoDigiEQ' : 'Install');
    actions('commit');
  }
  async function connect(access, pair, token) {
    if (!current(token)) return;
    el('ports').hidden = true;
    status('Checking ' + pair.label + ' and its card…');
    try {
      const port = await Transfer.open(access, pair, (error) => disconnect(token, error));
      if (!current(token)) return port.close();
      connection = port;
      const review = await Transfer.review(port.session, pair.device, profile);
      if (!current(token)) return;
      plan = review;
      describe();
    } catch (e) {
      disconnect(token, e);
    }
  }
  el('connect').onclick = async () => {
    const token = ++run;
    reset();
    actions();
    status('Allow MIDI with SysEx when your browser asks.');
    try {
      const access = await Digikit.requestAccess();
      if (!current(token)) return;
      const ports = Transfer.pairs(access);
      if (!ports.length)
        throw Error(
          'No unique Digitone II or Digitakt II MIDI pair found. Enable USB MIDI, connect one instrument of each model and retry.',
        );
      if (ports.length === 1) return connect(access, ports[0], token);
      status('Choose the instrument to check.');
      el('ports').hidden = false;
      for (const pair of ports) {
        const b = document.createElement('button');
        b.className = 'button';
        b.textContent = pair.label;
        b.onclick = () => connect(access, pair, token);
        el('ports').append(b);
      }
    } catch (e) {
      disconnect(token, e);
    }
  };
  el('commit').onclick = async () => {
    if (busy || !plan || !connection || el('commit').hidden) return;
    const token = run;
    actions(null, true);
    try {
      await Transfer.install(connection.session, plan, (message, fraction) => {
        if (current(token)) {
          status(message + '…');
          el('usbProgress').value = fraction;
        }
      });
      if (!current(token)) return;
      el('replace').hidden = true;
      el('activateHelp').hidden = false;
      text('usbTitle', 'Installed and verified');
      text(
        'activate',
        plan.changeLayout ? 'Unload old and load new' : plan.active ? 'Reload now' : 'Load now',
      );
      status(
        plan.changeLayout
          ? 'The new file is verified. Save your project, stop playback and lower the volume. Switching layouts briefly removes the old AutoDigiEQ from the master. Check saved kits afterwards.'
          : 'The file on the instrument matches your tuning. Lower the volume before activating the master effect.',
      );
      actions('activate');
    } catch (e) {
      if (current(token)) {
        actions();
        disconnect(token, e);
      }
    }
  };
  el('activate').onclick = async () => {
    if (busy || !plan || !connection || el('activate').hidden) return;
    const token = run;
    actions(null, true);
    el('usbProgress').removeAttribute('value');
    status('Checking the file and loading AutoDigiEQ…');
    try {
      await Transfer.load(connection.session, plan);
      if (!current(token)) return;
      text('usbTitle', 'AutoDigiEQ is running');
      status(
        'Master effect active. On FUNC + FX → ADQ turn E to select a headphone or Flat. Check the arrow before listening.',
      );
      actions('done');
      closePort();
    } catch (e) {
      if (!current(token)) return;
      status(errorText(e), true);
      text('activate', 'Retry loading');
      actions('activate');
    }
  };
  el('finish').onclick = () => {
    if (!busy) dialog.close();
  };
  dialog.addEventListener('cancel', (e) => {
    if (busy) e.preventDefault();
  });
  dialog.addEventListener('close', cleanup);
  window.addEventListener('pagehide', () => {
    if (dialog.open) dialog.close();
    cleanup();
  });
  window.addEventListener('beforeunload', (event) => {
    if (busy) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  function show(chosen) {
    if (dialog.open) return;
    reset();
    profile = chosen.slice();
    const rows = Panel.list(profile).slice(1);
    text(
      'usbName',
      profile.length === 1
        ? EQ.title(profile[0]) + (profile[0].target ? ' · ' + profile[0].target.label : '')
        : profile.length + ' headphones + Flat · ' + rows[0].text + ' first',
    );
    text(
      'usbTune',
      rows
        .map(({ text, p }) => {
          const t = p.tuning;
          const tuning =
            'Bass ' +
            t.bass +
            ' · Mids ' +
            t.mids +
            ' · Treble ' +
            t.treble +
            '\u00a0dB · Correction ' +
            t.strength +
            '% · Preamp ' +
            p.preamp.toFixed(1) +
            '\u00a0dB';
          return profile.length === 1
            ? text + ' · ' + tuning + ' · Flat included'
            : text + ' · ' + EQ.title(p) + (p.target ? ' · ' + p.target.label : '') + '\n' + tuning;
        })
        .join('\n\n'),
    );
    const supported = window.isSecureContext && typeof navigator.requestMIDIAccess === 'function';
    status(
      supported
        ? 'Connect your instrument by USB and enable USB MIDI. Allow MIDI with SysEx to check the device. You’ll confirm before any files are written.'
        : 'USB installation needs Web MIDI on HTTPS. Open your tuning link in desktop Chrome or Edge, or download the .dkmod for Workbench.',
    );
    actions(supported ? 'connect' : 'done');
    dialog.showModal();
    const details = el('usbTune');
    details.scrollTop = 0;
    const scrollable = details.scrollHeight > details.clientHeight;
    details.tabIndex = scrollable ? 0 : -1;
    if (scrollable) el('usbName').append(' · Scroll to review all');
  }
  return { show };
})();
