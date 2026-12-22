import { createRequire } from 'node:module';
import { captureNote, pausedTrigger } from '@digi/regression/runtime/note-capture.ts';
import { readPcm } from '@digi/regression/runtime/pcm-files.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runtimeRig } from '@digi/regression/device/runtime-rig.ts';
import { buildCard } from '@digi/regression/runtime/card-store.ts';
import { expectRuntimeBoot } from '@digi/regression/runtime-boot.ts';
import { fxProfile } from '@digi/regression/runtime/device-data.ts';
import { effectPage, pageKit } from '@digi/regression/runtime/fx-pages-ui.ts';
import { waitClock } from '@digi/test-support';
import { expect, test } from 'vitest';

// Apply the compiled data with float64 arithmetic to both channels of the
// bypass recording. This reference is independent of the SHARC implementation.
function expectedMaster(dry: Float32Array) {
  const require = createRequire(import.meta.url);
  const engines = require(path.join(process.env.ADQ_ROOT!, 'docs/engines.js'));
  const file = fs.readFileSync(process.env.ADQ_DKM!);
  const key = 'dn2-' + (file.readUInt32BE(48) >>> 8);
  const offset = engines[key].offsets.filters;
  const words = Array.from({ length: 66 }, (_, i) => file.readFloatLE(offset + i * 4));
  const output = Float64Array.from(dry, (v) => v * words[0]!);
  for (let j = 1; j < words.length; j += 5) {
    const [a, b, c, d, e] = words.slice(j, j + 5) as [number, number, number, number, number];
    for (let ch = 0; ch < 2; ch++) {
      let first = 0,
        second = 0;
      for (let i = ch; i < output.length; i += 2) {
        const x = output[i]!,
          y = a * x + first;
        first = b * x - d * y + second;
        second = c * x - e * y;
        output[i] = y;
      }
    }
  }
  return output;
}
function compare(tag: string, ref: Float64Array | Float32Array, measured: Float32Array, tolerance: number) {
  const n = Math.min(ref.length, measured.length) - 1024;
  expect(n).toBeGreaterThan(48000);
  // Align whole stereo frames, allowing at most four blocks of trigger jitter.
  let best = Infinity,
    shift = 0;
  for (let frame = -128; frame <= 128; frame++) {
    let error = 0;
    for (let i = 512; i < n + 512; i += 2) error += (ref[i]! - measured[i + 2 * frame]!) ** 2;
    if (error < best) {
      best = error;
      shift = 2 * frame;
    }
  }
  for (let ch = 0; ch < 2; ch++) {
    let xy = 0,
      yy = 0,
      xx = 0;
    for (let i = 512 + ch; i < n + 512; i += 2) {
      const x = ref[i]!,
        y = measured[i + shift]!;
      xy += (x - y) ** 2;
      xx += x * x;
      yy += y * y;
    }
    const rms = Math.sqrt(xy / xx),
      delta = 10 * Math.log10(yy / xx);
    console.log(tag, ch, 'frames', n / 2, 'offset', shift / 2, 'relative error', rms, 'level error dB', delta);
    expect(Math.sqrt(xx / (n / 2))).toBeGreaterThan(0.001);
    expect(Math.abs(delta)).toBeLessThan(0.02);
    expect(rms).toBeLessThan(tolerance);
  }
}

test('Digitone II master audio with headset correction, Flat and MIX bypass', async () => {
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
      dsp: 'sharc',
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
    const record = async (tag: string) => {
      const knobs = await Promise.all([0, 1, 2, 3, 7].map((i) => kit.raw(i)));
      await waitClock(clock, 350);
      const { trigger } = await pausedTrigger(session);
      const file = path.join(out, tag + '.wav');
      try {
        await captureNote(session, { file, trigger, tag, length: 900 });
      } finally {
        await session.client.call('run.mode', { mode: 'free' });
      }
      const data = readPcm(file);
      const peak = data.reduce((x, y) => Math.max(x, Math.abs(y)), 0);
      console.log(tag, knobs, data.length, peak);
      await check();
      return data;
    };
    expect(await kit.raw(0)).toBe(32512);
    expect(await kit.raw(7)).toBe(32512);
    const wet = await record('headset');
    await kit.minimum('ENC A');
    expect(await kit.raw(0)).toBe(0);
    const flat = await record('flat');
    await kit.maximum('ENC A', 0);
    await kit.minimum('LEVEL');
    expect(await kit.raw(0)).toBe(32512);
    expect(await kit.raw(7)).toBe(0);
    const dry = await record('bypass');
    await kit.maximum('LEVEL', 7);
    expect(await kit.raw(7)).toBe(32512);
    const repeat = await record('restored');
    for (const data of [wet, flat, dry, repeat])
      expect(data.every((x) => Number.isFinite(x) && Math.abs(x) < 0.9)).toBe(true);
    const expected = expectedMaster(dry);
    compare('Flat vs bypass', dry, flat, 0.0001);
    compare('Headset vs filtered bypass', expected, wet, 0.005);
    compare('Restored vs filtered bypass', expected, repeat, 0.005);
    compare('Repeatability', wet, repeat, 0.001);
  } finally {
    await rt?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
