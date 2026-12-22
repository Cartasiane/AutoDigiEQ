import { createRequire } from 'node:module';
import { word } from '@digi/test-support';
import { portAnchorAddress } from '@digi/regression/runtime/device-data.ts';
import { pollEmulated } from '@digi/regression/runtime/waits.ts';
import { EmuUsbTransport } from '@digi/dk-session';
import { readFileSync } from 'node:fs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runtimeRig } from '@digi/regression/device/runtime-rig.ts';
import { buildCard } from '@digi/regression/runtime/card-store.ts';
import { expectRuntimeBoot } from '@digi/regression/runtime-boot.ts';
import { expect, test } from 'vitest';

test('DN2 browser session installs, verifies and loads on a disposable Digikit card', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adq-card-'));
  const services = process.env.ADQ_SERVICES!;
  const preset = { name: 'modules/fx/autodigieq.dkm', file: process.env.ADQ_DKM! };
  const old = process.env.ADQ_PREVIOUS;
  let rt;
  try {
    const card = await buildCard('dn2', {
      dir,
      modules: [
        { name: 'ports/dn2-1.12.dkport', file: path.join(services, 'dn2-1.12.dkport') },
        { name: 'services/fx.dks', file: path.join(services, 'fx.dks') },
        ...(old ? [{ name: preset.name, file: old }] : []),
      ],
      selection: old ? [preset.name] : [],
    });
    rt = await runtimeRig('dn2', 'AutoDigiEQ', {
      lifecycle: 'fresh',
      fresh: true,
      image: { kind: 'daemon', patchSet: 'sample-tracks' },
      dsp: process.env.ADQ_LINK ? 'link' : 'sharc',
      safety: { policy: 'off' },
      cards: { cardImage: async () => card },
    }).runtime();
    await expectRuntimeBoot(rt);

    const { session } = rt;
    const require = createRequire(import.meta.url);
    const base = path.join(process.env.ADQ_ROOT!, 'docs');
    const Transfer = require(path.join(base, 'transfer.js'));
    const wire = new EmuUsbTransport((method, params) => session.client.call(method, params));
    const name = 'Elektron Digitone II';
    const input = { id: 'in', name, state: 'connected', onmidimessage: null as any };
    const output = {
      id: 'out',
      name,
      state: 'connected',
      send: async (msg: Uint8Array) => {
        await wire.send(msg);
        const data = await wire.recv(4000);
        if (data) input.onmidimessage?.({ data });
      },
    };
    const access = {
      sysexEnabled: true,
      inputs: new Map([['in', input]]),
      outputs: new Map([['out', output]]),
    };
    const pair = Transfer.pairs(access)[0];
    const connection = await Transfer.open(access, pair, () => {
      throw Error('Unexpected disconnect');
    });
    const s = connection.session;
    const profile = JSON.parse(readFileSync(process.env.ADQ_PROFILE!, 'utf8'));
    try {
      const previous = await s.modules();
      expect(previous).toHaveLength(old ? 1 : 0);
      const plan = await Transfer.review(s, pair.device, profile);
      if (old) {
        expect(plan.active).toBe(true);
        expect(plan.same).toBe(false);
        expect(Buffer.from(plan.previous.bytes)).toEqual(readFileSync(old));
        console.log('Verified active backup', plan.previous.version, 'to', plan.version);
      } else expect(plan.previous).toBeUndefined();
      expect(plan.path).toBe(preset.name);
      expect(Buffer.from(plan.bytes)).toEqual(readFileSync(preset.file));
      const progress: number[] = [];
      await Transfer.install(s, plan, (_: string, x: number) => progress.push(x));
      expect(progress.at(-1)).toBe(1);
      expect((await Transfer.review(s, pair.device, profile)).same).toBe(true);
      console.log('Card verified', plan.instrument, plan.path, plan.bytes.length);
      // The emulator's background project load can outlast the boot-ready signal.
      // Use the SDK's live-service test condition instead of a wall-clock sleep.
      const anchor = (name: string) => portAnchorAddress('dn2', session.options.firmware, name);
      const worker = await word(session, anchor('cf.rtos.value.bgworker.cell'));
      await pollEmulated(
        session,
        () => word(session, worker + 0x18),
        (w) => w === anchor('cf.rtos.value.bgworker.tcb'),
        { emulatedMs: 30000, message: 'The emulated instrument is idle' },
      );
      await Transfer.load(s, plan);
      const loaded = await s.modules();
      expect(loaded.map((m: any) => m.name)).toEqual(['tak/autodigieq']);
      expect(loaded[0].version).toBe(readFileSync(preset.file).readUInt32BE(52));
      expect(loaded[0].faults).toBeFalsy();
      expect(loaded[0].guard_off).toBeFalsy();
      if (old) expect(Buffer.from(plan.previous.bytes)).toEqual(readFileSync(old));
      expect(loaded[0].effects[0].running).toBe(1);
      await session.expectNoFault('USB AutoDigiEQ');
    } finally {
      await connection.close();
    }
  } finally {
    await rt?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
