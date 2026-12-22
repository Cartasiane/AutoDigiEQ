import { readSettingsRecord, settingsValue } from '@digi/dk-session';
import { emulatorDk, pollEmulated } from '@digi/regression/runtime/waits.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runtimeRig } from '@digi/regression/device/runtime-rig.ts';
import { buildCard } from '@digi/regression/runtime/card-store.ts';
import { expectRuntimeBoot } from '@digi/regression/runtime-boot.ts';
import { openDigikitMenu } from '@digi/regression/runtime/flows/menu.ts';
import { fxProfile } from '@digi/regression/runtime/device-data.ts';
import { effectPage, pageKit } from '@digi/regression/runtime/fx-pages-ui.ts';
import { encoder, waitClock } from '@digi/test-support';
import { expect, test } from 'vitest';

test('DN2 standalone AutoDigiEQ boots, displays the selected default and follows encoder A', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adq-card-'));
  const out = process.env.ADQ_ARTIFACTS!;
  const services = process.env.ADQ_SERVICES!;
  const preset = { name: 'modules/fx/autodigieq.dkm', file: process.env.ADQ_DKM! };
  let rt;
  try {
    const card = await buildCard('dn2', {
      dir,
      modules: [
        { name: 'ports/dn2-1.12.dkport', file: path.join(services, 'dn2-1.12.dkport') },
        { name: 'services/fx.dks', file: path.join(services, 'fx.dks') },
        preset,
      ],
      selection: [preset.name],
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
    const { dk, session, clock } = rt;
    const kit = pageKit(rt, fxProfile('dn2'));
    const check = async () => {
      const modules = await dk.modules();
      expect(modules.map((m) => m.name)).toEqual(['tak/autodigieq']);
      expect(modules[0].faults).toBeFalsy();
      expect(modules[0].guard_off).toBeFalsy();
      expect(modules[0].effects[0].running).toBeTruthy();
      await session.expectNoFault('AutoDigiEQ');
    };
    await check();
    await effectPage(rt);
    const capture = async (label: string) => {
      fs.writeFileSync(path.join(out, label + '.png'), await session.framePng());
    };
    await capture('initial');
    const initial = await kit.raw(0);
    console.log('Initial PROF', initial);
    expect(Math.round(initial / 32512)).toBe(Number(process.env.ADQ_DEFAULT || 1));
    if (!process.env.ADQ_MENU_ONLY)
      for (const [slot, raw] of [0, 127].entries()) {
        // Use single turns. Large acceleration bursts can jump over an entire preset.
        let current = await kit.raw(0);
        for (let turns = 0; turns < 200 && Math.abs(current / 256 - raw) > 3; turns++) {
          const delta = raw - current / 256;
          await session.client.inputTurn(
            encoder('ENC A'),
            Math.sign(delta) * Math.min(4, Math.ceil(Math.abs(delta))),
          );
          await waitClock(clock, 65);
          current = await kit.raw(0);
        }
        console.log('slot', slot, 'value', current);
        expect(Math.round(current / 32512)).toBe(slot);
        await capture('turn-' + slot);
        await waitClock(clock, 1300);
        await capture('slot-' + slot);
      }
    const live = await kit.raw(0);
    await openDigikitMenu(rt, { holdMs: 40, gapMs: 60 });
    const keys = async (name: string, ...buttons: string[]) => {
      for (const k of buttons) await rt.ui.tap(k, { holdMs: 40, until: { ms: 140, why: 'menu redraw' } });
      await waitClock(clock, 250);
      await capture(name);
    };
    await keys('digikit');
    await keys('modules', 'DOWN', 'DOWN', 'DOWN', 'YES');
    await keys('panel', 'RIGHT', 'DOWN');
    await keys('names', 'YES');
    await keys('highlight', 'DOWN');
    await keys('save', 'YES');
    await keys('saved', 'YES');
    const preference = 'tak/autodigieq/headset-default';
    expect(settingsValue(await readSettingsRecord(dk), preference)).toEqual(new Uint8Array([0]));
    expect(await kit.raw(0)).toBe(live);
    await check();
    const before = Number((await session.status()).epoch);
    await dk.restart();
    dk.cancelPending();
    await pollEmulated(
      session,
      () => session.status(),
      (s) => Number(s.epoch) > before && s.cf?.main_ui_reached === true,
      { emulatedMs: 120000, intervalMs: 500, message: 'new boot reached main UI' },
    );
    await session.settleBootWindow();
    const next = emulatorDk(session);
    await pollEmulated(
      session,
      () => next.modules(),
      (modules) => modules.some((m) => m.name === 'tak/autodigieq' && m.effects[0]?.running),
      { emulatedMs: 30000, intervalMs: 500, retry: true, message: 'AutoDigiEQ loaded on restart' },
    );
    expect(settingsValue(await readSettingsRecord(next), preference)).toEqual(new Uint8Array([0]));
    await effectPage(rt);
    await capture('restart');
    expect(Math.round((await kit.raw(0)) / 32512)).toBe(0);
    await session.expectNoFault('after AutoDigiEQ restart');
  } finally {
    await rt?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
