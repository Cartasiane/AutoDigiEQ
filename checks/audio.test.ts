import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FxRig, P0, f2w, moduleInstructions } from '@digi/sharc-rig-kit';
import { describe, expect, it } from 'vitest';

const root = process.env.ADQ_SOURCE!;
const module = {
  sources: [path.join(root, 'src/dsp/autodigieq.s')],
  process: '_autodigieq_process',
  desc: '_autodigieq_desc',
  state: '',
  devices: ['dn2', 'dt2'] as const,
};
const BLOCK = 32;
const FS = 48000;

// Read the actual imported table to compare the assembled SIMD cascade to its transfer function.
const source = readFileSync(path.join(root, 'src/dsp/profiles_gen.inc'), 'utf8');
const words = [...source.matchAll(/= (0x[0-9a-f]{8});/g)].map((m) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(parseInt(m[1]!, 16));
  return b.readFloatBE();
});
if (words.length !== 8 * 96) throw Error('Invalid fixed profile table');
const count = JSON.parse(readFileSync(path.join(root, 'bank.json'), 'utf8')).length;
if (count < 2 || count > 8) throw Error('Expected Flat plus one to seven headphones');
const params = (slot: number, trim = 0, bass = 0, amount = 1) => [0, 0, bass, amount, slot, 0, trim].map(f2w);
const profilesData = {
  profiles: Array.from({ length: count }, (_, i) => ({
    name: 'preset ' + i,
    preamp_lin: words[96 * i]!,
    bands: Array.from({ length: 13 }, (_, j) => {
      const k = 96 * i + 1 + 5 * j;
      return { coeffs: words.slice(k, k + 5) as [number, number, number, number, number] };
    }),
  })),
};

function theoreticalMagDb(profIdx: number, freqHz: number, bass = 0): number {
  const prof = profilesData.profiles[profIdx]!;
  const w = (2 * Math.PI * freqHz) / FS;
  const z1r = Math.cos(-w);
  const z1i = Math.sin(-w);
  const z2r = Math.cos(-2 * w);
  const z2i = Math.sin(-2 * w);

  let mag = prof.preamp_lin;
  for (const band of prof.bands) {
    const [b0, b1, b2, a1, a2] = band.coeffs;
    const nr = b0 + b1 * z1r + b2 * z2r;
    const ni = b1 * z1i + b2 * z2i;
    const dr = 1 + a1 * z1r + a2 * z2r;
    const di = a1 * z1i + a2 * z2i;
    mag *= Math.hypot(nr, ni) / Math.hypot(dr, di);
  }
  if (profIdx && bass) {
    const direct = words[96 * profIdx + 66 + 4 * bass]!;
    const ratio = Math.tan(w / 2) / Math.tan((Math.PI * 105) / FS);
    mag *= direct * Math.sqrt((10 ** (bass / 10) + ratio * ratio) / (1 + ratio * ratio));
  }
  return 20 * Math.log10(mag);
}

function sineBlock(blockIdx: number, freqHz: number, amp = 0.25): number[] {
  const out = Array.from({ length: 2 * BLOCK }, () => 0);
  for (let i = 0; i < BLOCK; i++) {
    const n = blockIdx * BLOCK + i;
    const v = Math.fround(amp * Math.sin((2 * Math.PI * freqHz * n) / FS));
    out[i] = v;
    out[BLOCK + i] = v;
  }
  return out;
}

describe('tak/autodigieq DN2 DSP safety & frequency response', () => {
  it('sanitizes NaN/Inf inputs, recovers cleanly, and keeps registers/stores clean', async () => {
    const rig = await FxRig.open(
      [{ pc: module.process, state: module.state, desc: module.desc, params: params(1) }],
      { sources: module.sources, device: 'dn2', recordStores: true },
    );
    try {
      // 4 blocks normal 1 kHz sine
      for (let b = 0; b < 4; b++) {
        const res = await rig.block(sineBlock(b, 1000));
        expect(res.returned).toBe(true);
        expect(res.faults[0]).toBeFalsy();
        expect(res.ctxBad).toEqual([]);
        expect(res.regsBad).toEqual([]);
        expect(rig.foreignStores(0, res.stores)).toEqual([]);
      }

      // Block 4: inject NaN, -NaN, +Inf, -Inf on both channels
      const poisoned = sineBlock(4, 1000);
      poisoned[3] = Number.NaN;
      poisoned[15] = Number.POSITIVE_INFINITY;
      poisoned[BLOCK + 7] = Number.NEGATIVE_INFINITY;
      poisoned[BLOCK + 20] = -Number.NaN;
      const nanRes = await rig.block(poisoned);
      expect(nanRes.returned).toBe(true);
      expect(nanRes.faults[0]).toBeFalsy();
      for (const s of nanRes.scratch) {
        expect(Number.isFinite(s)).toBe(true);
      }

      // Blocks 5..12: verify recovery to normal finite audio (non-zero, no permanent mute)
      let maxPost = 0;
      for (let b = 5; b < 13; b++) {
        const rec = await rig.block(sineBlock(b, 1000));
        expect(rec.returned).toBe(true);
        expect(rec.faults[0]).toBeFalsy();
        for (const s of rec.scratch) {
          expect(Number.isFinite(s)).toBe(true);
          maxPost = Math.max(maxPost, Math.abs(s));
        }
      }
      expect(maxPost).toBeGreaterThan(0.05);
    } finally {
      await rig.close();
    }
  });

  it('matches theoretical headset dB response at key frequencies and clamps hot output with the always-on limiter', async () => {
    for (const freqHz of [105, 504, 2262, 3647, 9234]) {
      const rig = await FxRig.open(
        [{ pc: module.process, state: module.state, desc: module.desc, params: params(1) }],
        { sources: module.sources, device: 'dn2' },
      );
      try {
        const amp = 0.2;
        let peakSteady = 0;
        for (let b = 0; b < 260; b++) {
          const res = await rig.block(sineBlock(b, freqHz, amp));
          expect(res.returned).toBe(true);
          if (b >= 220) {
            for (let i = 0; i < BLOCK; i++) {
              peakSteady = Math.max(peakSteady, Math.abs(res.scratch[i]!));
            }
          }
        }
        const measuredDb = 20 * Math.log10(peakSteady / amp);
        const expectedDb = theoreticalMagDb(1, freqHz);
        expect(Math.abs(measuredDb - expectedDb)).toBeLessThan(0.2);
      } finally {
        await rig.close();
      }
    }

    // Verify the always-on limiter clamps a +6 dB hot signal below 1.0
    const limRig = await FxRig.open(
      [{ pc: module.process, state: module.state, desc: module.desc, params: params(0) }],
      { sources: module.sources, device: 'dn2' },
    );
    try {
      let maxSample = 0;
      for (let b = 0; b < 4; b++) {
        const res = await limRig.block(sineBlock(b, 440, 1.8));
        for (const s of res.scratch) maxSample = Math.max(maxSample, Math.abs(s));
      }
      expect(maxSample).toBeLessThanOrEqual(0.9991);
      expect(maxSample).toBeGreaterThan(0.99);
    } finally {
      await limRig.close();
    }
  });

  it('sanitizes non-finite parameters (NaN/-NaN/+Inf/-Inf) without faults or foreign stores', async () => {
    const rig = await FxRig.open(
      [
        {
          pc: module.process,
          state: module.state,
          desc: module.desc,
          params: [0, 0, 0xffc00000, f2w(Infinity), f2w(NaN), 0, f2w(NaN)],
        },
      ],
      { sources: module.sources, device: 'dn2', recordStores: true },
    );
    try {
      for (let b = 0; b < 2; b++) {
        const res = await rig.block(sineBlock(b, 1000, 0.4));
        expect(res.returned).toBe(true);
        expect(res.faults[0]).toBeFalsy();
        expect(res.ctxBad).toEqual([]);
        expect(res.regsBad).toEqual([]);
        expect(rig.foreignStores(0, res.stores)).toEqual([]);
        for (const s of res.scratch) {
          expect(Number.isFinite(s)).toBe(true);
        }
      }

      // Fuzz mid-stream with +NaN, -Infinity, +Infinity, -Infinity
      rig.setRowWord(0, P0 + 4, 0x7fc00001);
      rig.setRowWord(0, P0 + 6, f2w(Number.NEGATIVE_INFINITY));
      rig.setRowWord(0, P0 + 2, f2w(Number.POSITIVE_INFINITY));
      rig.setRowWord(0, P0 + 3, f2w(Number.NEGATIVE_INFINITY));
      const res2 = await rig.block(sineBlock(2, 1000, 0.4));
      expect(res2.returned).toBe(true);
      expect(res2.faults[0]).toBeFalsy();
      expect(rig.foreignStores(0, res2.stores)).toEqual([]);
      for (const s of res2.scratch) {
        expect(Number.isFinite(s)).toBe(true);
      }
    } finally {
      await rig.close();
    }
  });

  it('applies transparent pass-through at 0.5 and C1 soft-knee compression across 0.95 -> 1.05 -> 1.50', async () => {
    // Transparent below 0.90 on flat profile
    const transRig = await FxRig.open(
      [{ pc: module.process, state: module.state, desc: module.desc, params: params(0) }],
      { sources: module.sources, device: 'dn2' },
    );
    try {
      await transRig.block(sineBlock(0, 1000, 0.5)); // finish startup gain ramp
      const input = sineBlock(1, 1000, 0.5);
      const res = await transRig.block(input);
      expect(res.returned).toBe(true);
      for (let i = 0; i < 2 * BLOCK; i++) {
        expect(Math.abs(res.scratch[i]! - input[i]!)).toBeLessThan(1e-6);
      }
    } finally {
      await transRig.close();
    }

    // Smooth non-flat soft-knee curve at 0.95, 1.05, 1.50
    const peaks: number[] = [];
    for (const amp of [0.95, 1.05, 1.5]) {
      const rig = await FxRig.open(
        [{ pc: module.process, state: module.state, desc: module.desc, params: params(0) }],
        { sources: module.sources, device: 'dn2' },
      );
      try {
        await rig.block(sineBlock(0, 1000, amp)); // finish startup gain ramp
        const res = await rig.block(sineBlock(1, 1000, amp));
        expect(res.returned).toBe(true);
        let peakPos = 0;
        let peakNeg = 0;
        for (const s of res.scratch) {
          peakPos = Math.max(peakPos, s);
          peakNeg = Math.max(peakNeg, -s);
        }
        expect(peakPos).toBeGreaterThan(0.9);
        expect(peakPos).toBeLessThanOrEqual(0.9991);
        expect(Math.abs(peakPos - peakNeg)).toBeLessThan(1e-6);
        peaks.push(peakPos);
      } finally {
        await rig.close();
      }
    }
    expect(peaks[0]!).toBeLessThan(peaks[1]!);
    expect(peaks[1]!).toBeLessThan(peaks[2]!);
  });

  it('ramps AMT smoothly over 32 stereo samples when changed 0.0 -> 1.0 mid-stream', async () => {
    const rig = await FxRig.open(
      [{ pc: module.process, state: module.state, desc: module.desc, params: params(0, -6, 0, 0) }],
      { sources: module.sources, device: 'dn2' },
    );
    try {
      const constBlock = Array.from({ length: 2 * BLOCK }, () => 0);
      for (let i = 0; i < BLOCK; i++) {
        constBlock[i] = 0.5;
        constBlock[BLOCK + i] = -0.5;
      }

      // Warm up 2 blocks at AMT=0.0 (dry output = +/-0.5, wet settles at +/-0.5 * 10^(-6/20))
      await rig.block(constBlock);
      const b1 = await rig.block(constBlock);
      expect(b1.returned).toBe(true);
      expect(Math.abs(b1.scratch[BLOCK - 1]! - 0.5)).toBeLessThan(1e-6);

      // Switch AMT 0.0 -> 1.0 mid-stream
      rig.setRowWord(0, P0 + 3, f2w(1.0));
      const b2 = await rig.block(constBlock);
      expect(b2.returned).toBe(true);

      // No step jump at boundary
      expect(Math.abs(b2.scratch[0]! - b1.scratch[BLOCK - 1]!)).toBeLessThan(1e-6);

      // Monotonic smooth 32-sample ramp on L and symmetric mirror on R
      for (let i = 0; i < BLOCK; i++) {
        const l = b2.scratch[i]!;
        const r = b2.scratch[BLOCK + i]!;
        expect(Math.abs(l + r)).toBeLessThan(1e-6);
        if (i > 0) {
          const prev = b2.scratch[i - 1]!;
          expect(l).toBeLessThan(prev);
          expect(prev - l).toBeLessThan(0.02);
        }
      }

      // Next block settles at wet level (~0.5 * 10^(-6/20) ~= 0.25059)
      const b3 = await rig.block(constBlock);
      expect(b3.returned).toBe(true);
      const expectedWet = 0.5 * 10 ** (-6 / 20);
      for (let i = 0; i < BLOCK; i++) {
        expect(Math.abs(b3.scratch[i]! - expectedWet)).toBeLessThan(1e-4);
        expect(Math.abs(b3.scratch[BLOCK + i]! + expectedWet)).toBeLessThan(1e-4);
      }
    } finally {
      await rig.close();
    }
  });

  it('interpolates both live shelf gains across a block without clearing filter history', async () => {
    // Use the same input history in three independent processors. A quiet
    // level keeps the comparison inside the linear part of the limiter.
    const render = async (initial: number, next: number) => {
      const rig = await FxRig.open(
        [{ pc: module.process, state: module.state, desc: module.desc, params: params(1, 0, initial) }],
        { sources: module.sources, device: 'dn2' },
      );
      try {
        const outputs: number[] = [];
        for (let b = 0; b < 18; b++) {
          if (b === 16) rig.setRowWord(0, P0 + 2, f2w(next));
          const left = sineBlock(b, 82, 0.07).slice(0, BLOCK);
          const right = sineBlock(b, 563, 0.043).slice(0, BLOCK);
          const res = await rig.block([...left, ...right]);
          expect(res.returned && !res.faults[0]).toBe(true);
          if (b >= 16) outputs.push(...res.scratch);
        }
        return outputs;
      } finally {
        await rig.close();
      }
    };
    const low = await render(0, 0);
    const high = await render(6, 6);
    expect(Math.max(...low.map((s, i) => Math.abs(s - high[i]!)))).toBeGreaterThan(1e-5);
    for (const [initial, next] of [
      [0, 6],
      [6, 0],
    ] as const) {
      const change = await render(initial, next);
      const [from, to] = initial ? [high, low] : [low, high];
      for (let n = 0; n < change.length; n++) {
        const fraction = n >= BLOCK * 2 ? 1 : (n % BLOCK) / BLOCK;
        const expected = from[n]! + (to[n]! - from[n]!) * fraction;
        expect(Math.abs(change[n]! - expected)).toBeLessThan(1e-6);
      }
    }
  });

  it('ramps trim smoothly over 32 stereo samples from 0 to -6 dB', async () => {
    const rig = await FxRig.open(
      [{ pc: module.process, state: module.state, desc: module.desc, params: params(0) }],
      { sources: module.sources, device: 'dn2' },
    );
    try {
      const constBlock = Array.from({ length: 2 * BLOCK }, () => 0);
      for (let i = 0; i < BLOCK; i++) {
        constBlock[i] = 0.5;
        constBlock[BLOCK + i] = -0.5;
      }

      // Warm up at unity gain.
      await rig.block(constBlock);
      const b1 = await rig.block(constBlock);
      expect(b1.returned).toBe(true);
      expect(Math.abs(b1.scratch[BLOCK - 1]! - 0.5)).toBeLessThan(1e-6);

      rig.setRowWord(0, P0 + 6, f2w(-6));
      const b2 = await rig.block(constBlock);
      expect(b2.returned).toBe(true);

      // No step jump at boundary
      expect(Math.abs(b2.scratch[0]! - b1.scratch[BLOCK - 1]!)).toBeLessThan(1e-6);

      // Monotonic smooth 32-sample ramp on L and symmetric mirror on R
      for (let i = 0; i < BLOCK; i++) {
        const l = b2.scratch[i]!;
        const r = b2.scratch[BLOCK + i]!;
        expect(Math.abs(l + r)).toBeLessThan(1e-6);
        if (i > 0) {
          const prev = b2.scratch[i - 1]!;
          expect(l).toBeLessThan(prev);
          expect(prev - l).toBeLessThan(0.02);
        }
      }

      // Next block settles at wet level (~0.5 * 10^(-6/20) ~= 0.25059)
      const b3 = await rig.block(constBlock);
      expect(b3.returned).toBe(true);
      const expectedWet = 0.5 * 10 ** (-6 / 20);
      for (let i = 0; i < BLOCK; i++) {
        expect(Math.abs(b3.scratch[i]! - expectedWet)).toBeLessThan(1e-4);
        expect(Math.abs(b3.scratch[BLOCK + i]! + expectedWet)).toBeLessThan(1e-4);
      }
    } finally {
      await rig.close();
    }
  });
});

describe('tak/autodigieq stereo SIMD cost', () => {
  it.each(module.devices)('covers cold, steady and profile-switch blocks on %s', async (device) => {
    const rig = await FxRig.open([{ pc: module.process, state: module.state, desc: module.desc }], {
      sources: module.sources,
      device,
      profile: true,
      recordStores: true,
    });
    try {
      const largestFiniteFloat = 3.4028234663852886e38;
      const input = Array.from({ length: 2 * BLOCK }, (_, i) => {
        if (i < BLOCK) return 0.4 * Math.sin(i);
        return i % 3 === 0 ? 8 : -1.5;
      });
      const extreme = [...input];
      extreme[4] = largestFiniteFloat;
      extreme[9] = -largestFiniteFloat;
      extreme[BLOCK + 12] = -largestFiniteFloat;
      extreme[BLOCK + 19] = Number.POSITIVE_INFINITY;
      extreme[BLOCK + 23] = Number.NaN;

      let peakModule = 0,
        peakTotal = 0;
      const measure = async (
        profile: number,
        preamp: number,
        bass: number,
        amount: number,
        data: number[],
      ) => {
        params(profile, preamp, bass, amount).forEach((value, i) => rig.setRowWord(0, P0 + i, value));
        const block = await rig.block(data);
        expect(block.returned).toBe(true);
        expect(block.ctxBad).toEqual([]);
        expect(block.regsBad).toEqual([]);
        expect(block.faults[0]).toBe(0);
        expect(rig.foreignStores(0, block.stores)).toEqual([]);
        expect(block.scratch.every(Number.isFinite)).toBe(true);
        expect(block.scratch.every((sample) => Math.abs(sample) <= 0.9991)).toBe(true);
        peakModule = Math.max(peakModule, moduleInstructions(rig.built, block));
        peakTotal = Math.max(peakTotal, block.instructions);
        expect(peakModule).toBeLessThanOrEqual(4500);
        expect(block.instructions).toBeLessThanOrEqual(5500);
      };

      for (const profile of [0, 1, count - 1]) {
        for (const amount of [1, 0.5, 0]) {
          await measure(profile, 6.3, 1, amount, input);
          await measure(profile, -12, 6, amount, input);
          await measure(profile, 6.3, 0.8, amount, extreme);
        }
      }
      console.log('Peak module, total', device, peakModule, peakTotal);
    } finally {
      await rig.close();
    }
  });
});

describe('tak/autodigieq panel and bank', () => {
  it.each(module.devices)(
    'selects the indicated profile at every coarse E position on %s',
    async (device) => {
      const rig = await FxRig.open(
        [{ pc: module.process, state: module.state, desc: module.desc, params: params(0) }],
        { sources: module.sources, device },
      );
      try {
        for (let raw = 0; raw <= 127; raw++) {
          // FX service maps the encoder to a float, not to a discrete index.
          rig.setRowWord(0, P0 + 4, f2w(Math.fround(raw / 127) * (count - 1)));
          const result = await rig.block(sineBlock(raw, 400));
          expect(result.faults[0]).toBe(0);
          expect(await rig.stateWord(0, 1), 'E ' + raw).toBe(Math.round((raw * (count - 1)) / 127));
        }
      } finally {
        await rig.close();
      }
    },
  );

  it.each(module.devices)(
    'maps C to the correct pair of bass gains at each half-dB boundary on %s',
    async (device) => {
      const rig = await FxRig.open(
        [{ pc: module.process, state: module.state, desc: module.desc, params: params(1) }],
        { sources: module.sources, device },
      );
      try {
        const rawValues = new Set([0, 32512]);
        for (let step = 1; step <= 12; step++) {
          const edge = Math.ceil(((step - 0.5) * 32512) / 12);
          for (const raw of [edge - 1, edge, edge + 1]) rawValues.add(raw);
        }
        for (const slot of new Set([0, 1, count - 1])) {
          rig.setRowWord(0, P0 + 4, f2w(slot));
          for (const raw of rawValues) {
            rig.setRowWord(0, P0 + 2, f2w(Math.fround(raw / 32512) * 6));
            const block = await rig.block(sineBlock(raw, 100, 0.05));
            expect(block.returned && !block.faults[0]).toBe(true);
            // Flat skips the biquads and shelf entirely. Its gain stays at
            // the reset sentinel so the next preset starts without a ramp.
            if (slot === 0) {
              expect(await rig.stateWord(0, 27)).toBe(f2w(-1));
              expect(await rig.stateWord(0, 28)).toBe(f2w(0));
              continue;
            }
            const index = slot * 96 + 66 + 2 * Math.round((raw * 12) / 32512);
            expect(await rig.stateWord(0, 27), 'C direct ' + raw).toBe(f2w(words[index]!));
            expect(await rig.stateWord(0, 28), 'C low-pass ' + raw).toBe(f2w(words[index + 1]!));
          }
        }
      } finally {
        await rig.close();
      }
    },
  );

  it.each(profilesData.profiles.flatMap((p, i) => [0, 6].map((bass) => [i, bass] as const)))(
    'measures the full cascade and checks channel isolation for slot %i with +%i dB bass',
    async (index, bass) => {
      const rig = await FxRig.open(
        [{ pc: module.process, state: module.state, desc: module.desc, params: params(index, 0, bass) }],
        { sources: module.sources, device: 'dn2' },
      );
      try {
        // Coherent tones avoid peak-sampling bias. Discard two periods for filter settling.
        const size = 4096;
        const bins = [2, 3, 5, 8, 10, 14, 19, 27, 38, 54, 76, 108, 152, 215, 304, 430, 608, 860, 1216, 1706];
        const phases = bins.map((k) => (2 * Math.PI * k) / size);
        const amp = 0.015;
        const period = Array.from({ length: size }, (_, n) =>
          Math.fround(amp * phases.reduce((sum, w) => sum + Math.sin(w * n), 0)),
        );
        const output: number[] = [];
        for (let n = 0; n < size * 3; n += BLOCK) {
          const start = n % size;
          const left = period.slice(start, start + BLOCK);
          const res = await rig.block([...left, ...Array(BLOCK).fill(0)]);
          expect(res.returned && !res.faults[0]).toBe(true);
          expect(res.scratch.slice(BLOCK).every((x) => x === 0)).toBe(true);
          if (n >= 2 * size) output.push(...res.scratch.slice(0, BLOCK));
        }
        let worst = 0;
        for (const w of phases) {
          const re = output.reduce((s, y, n) => s + y * Math.cos(w * n), 0);
          const im = output.reduce((s, y, n) => s + y * Math.sin(w * n), 0);
          const measured = 20 * Math.log10((2 * Math.hypot(re, im)) / (size * amp));
          const hz = (w * FS) / (2 * Math.PI);
          worst = Math.max(worst, Math.abs(measured - theoreticalMagDb(index, hz, bass)));
        }
        console.log('AutoDigiEQ slot', index, 'bass', bass, 'max error dB', worst);
        expect(worst).toBeLessThan(0.1);
      } finally {
        await rig.close();
      }
    },
  );
});

describe('tak/autodigieq automation endurance', () => {
  it.each(module.devices)(
    'survives abrupt changes, overloads and invalid words on %s',
    async (device) => {
      const rig = await FxRig.open([{ pc: module.process, state: module.state, desc: module.desc }], {
        sources: module.sources,
        device,
        profile: true,
        recordStores: true,
      });
      let seed = 0x7a13bb03;
      const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      let peak = 0;
      try {
        // Include the fractional 8.8 encoder positions just either side of each change.
        {
          for (let i = 1; i < count; i++) {
            const edge = Math.ceil(((i - 0.5) * 32512) / (count - 1));
            for (const raw of [edge - 1, edge, edge + 1]) {
              rig.setRowWord(0, P0 + 4, f2w(Math.fround(raw / 32512) * (count - 1)));
              await rig.block(sineBlock(raw, 440));
              expect(await rig.stateWord(0, 1), 'raw ' + raw).toBe(Math.round((raw * (count - 1)) / 32512));
            }
          }
        }
        for (let block = 0; block < 1024; block++) {
          const values = [
            0,
            0,
            random() * 10 - 1,
            random() * 1.5 - 0.25,
            random() * 10 - 1,
            0,
            random() * 28 - 16,
          ];
          if (block % 7 === 0) values[[2, 3, 4, 6][block % 4]!] = [NaN, Infinity, -Infinity][block % 3]!;
          values.forEach((v, k) => rig.setRowWord(0, P0 + k, f2w(v)));
          const input = Array.from({ length: 64 }, () => (random() - 0.5) * (block % 5 ? 2 : 24));
          if (block % 11 === 0)
            input[block % 64] = [Infinity, -Infinity, NaN, 3.4028234663852886e38][block % 4]!;
          const r = await rig.block(input);
          expect(r.returned && !r.faults[0]).toBe(true);
          expect(r.ctxBad).toEqual([]);
          expect(r.regsBad).toEqual([]);
          expect(rig.foreignStores(0, r.stores)).toEqual([]);
          const ceiling = 0.9991;
          expect(r.scratch.every((x) => Number.isFinite(x) && Math.abs(x) <= ceiling)).toBe(true);
          peak = Math.max(peak, r.instructions);
        }
        expect(peak).toBeLessThanOrEqual(5500);
        params(0).forEach((v, k) => rig.setRowWord(0, P0 + k, v));
        const clean = sineBlock(0, 440);
        await rig.block(clean);
        const recovered = await rig.block(clean);
        expect(recovered.scratch.every((x, i) => Math.abs(x - clean[i]!) < 1e-6)).toBe(true);
        console.log('AutoDigiEQ stress peak', device, peak);
      } finally {
        await rig.close();
      }
    },
    60000,
  );
});
