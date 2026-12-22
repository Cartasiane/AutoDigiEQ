// SPDX-License-Identifier: AGPL-3.0-or-later
// The preview, source download and USB module use the same float32 sections.
const Tune = ((eq) => {
  'use strict';
  const defaults = Object.freeze({ bass: 0, mids: 0, treble: 0, strength: 100 });
  const controls = Object.keys(defaults);
  function settings(values) {
    const out = {};
    for (const name of controls) {
      const x = values[name];
      eq.check(
        Number.isFinite(x) &&
          (name === 'strength'
            ? x >= 0 && x <= 100 && Number.isInteger(x)
            : Math.abs(x) <= 6 && Number.isInteger(x * 2)),
        'Invalid ' + name,
      );
      out[name] = x;
    }
    return out;
  }
  const key = (values) => controls.map((k) => values[k]).join(',');
  function fragment(p, values, target = p.target?.id) {
    const v = key(settings(values));
    return p.id + (target ? '@' + target : '') + (v === key(defaults) ? '' : '~' + v);
  }
  function decode(hash) {
    const [profile, str, ...more] = hash.replace(/^#/, '').split('~');
    const [id, target, ...extra] = profile.split('@');
    eq.check(!extra.length && (target === undefined || /^[a-z0-9-]{1,40}$/.test(target)), 'Invalid target');
    const link = target ? { id, target } : { id };
    if (str === undefined) return { ...link, values: defaults };
    eq.check(
      !more.length && /^-?\d+(?:\.5)?(?:,-?\d+(?:\.5)?){3}$/.test(str) && str.length <= 24,
      'Invalid tuning link',
    );
    const items = str.split(',').map(Number);
    return { ...link, values: settings(Object.fromEntries(controls.map((k, i) => [k, items[i]]))) };
  }

  // Use the complex magnitude at 48 kHz. Accumulate a power ratio for the whole cascade.
  function db(bands, hz) {
    const w = (2 * Math.PI * hz) / eq.rate;
    const c = Math.cos(w),
      s = Math.sin(w),
      c2 = 2 * c * c - 1,
      s2 = 2 * s * c;
    let ratio = 1;
    for (let i = 0; i < bands.length; i++) {
      const [a, b, d, e, f] = bands[i];
      const x = a + b * c + d * c2,
        y = b * s + d * s2,
        u = 1 + e * c + f * c2,
        v = e * s + f * s2;
      ratio *= (x * x + y * y) / (u * u + v * v);
    }
    return 10 * Math.log10(ratio);
  }

  function peak(bands) {
    // Include DC and Nyquist as well as the displayed range. Refine each local
    // maximum on the logarithmic grid so a narrow boost cannot fall between points.
    const value = (hz) => db(bands, hz);
    let best = Math.max(0, value(0), value(eq.rate / 2));
    const step = (eq.rate / 2) ** (1 / 3072);
    let left = 0,
      mid = 1,
      low = value(0),
      center = value(1);
    for (let i = 1; i <= 3072; i++) {
      const right = mid * step,
        high = value(right);
      if (center > low && center >= high) {
        let a = left,
          b = right;
        for (let j = 0; j < 20; j++) {
          const m = (b - a) / 3;
          // Keep the two thirds containing the larger sample.
          if (value(a + m) < value(b - m)) a += m;
          else b -= m;
        }
        best = Math.max(best, value((a + b) / 2));
      }
      best = Math.max(best, center, high);
      left = mid;
      mid = right;
      low = center;
      center = high;
    }
    return best;
  }
  function apply(source, values = defaults) {
    const tuning = settings(values);
    eq.check(source?.path && source.filters?.length > 0 && source.filters.length <= 10, 'Choose a headset');
    const scale = tuning.strength / 100;
    const filters = source.filters.map(([type, hz, g, q]) => [type, hz, g * scale, q]);
    filters.push(
      ['LSC', 105, tuning.bass, Math.SQRT1_2],
      ['PK', 1000, tuning.mids, 0.8],
      ['HSC', 8000, tuning.treble, Math.SQRT1_2],
    );
    const bands = filters.map((f) => eq.biquad(...f));
    const boost = peak(bands);
    // Keep at least the scaled source trim. Reserve another 1 dB above
    // the response peak except when the response is exactly unity.
    const reserve = bands.every((b) => b === eq.identity) ? 0 : 1;
    const preamp = -Math.ceil(Math.max(-source.preamp * scale, boost + reserve) * 10) / 10;
    eq.check(
      Number.isFinite(preamp) && preamp >= -36,
      'Boost is too high. Reduce a tone control or correction strength.',
    );
    return { ...source, bands, filters, tuning, preamp, boost };
  }
  // The live shelf has one fixed pole. Ramp the direct and low-pass gains
  // together in the DSP so changing bass never resets the filter history.
  const tangent = Math.tan((Math.PI * 105) / eq.rate);
  const pole = Math.fround(tangent / (1 + tangent));
  const steps = 12;
  function liveBass(profile, step) {
    eq.check(Number.isInteger(step) && step >= 0 && step <= steps, 'Invalid bass boost');
    if (!step || profile === eq.flat) return { preamp: profile.preamp, direct: 1, low: 0 };
    const extra = 10 ** (step / 40) - 1;
    const a = 2 * pole - 1;
    const shelf = [1 + extra * pole, a + extra * pole, 0, a, 0];
    // Recheck the combined response for this particular headphone. The strongest
    // peak may be far above the bass shelf, so a uniform 6 dB cut can be excessive.
    const max = peak([...profile.bands, shelf]);
    const preamp = Math.min(profile.preamp, -Math.ceil((max + 1) * 10) / 10);
    eq.check(Number.isFinite(preamp), 'Invalid bass headroom');
    const direct = Math.fround(10 ** ((preamp - profile.preamp) / 20));
    return { preamp, direct, low: Math.fround(direct * extra) };
  }
  return { defaults, controls, apply, db, peak, fragment, decode, key, pole, steps, liveBass };
})(typeof module === 'undefined' ? EQ : require('./eq.js'));
if (typeof module !== 'undefined') module.exports = Tune;
