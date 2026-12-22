// SPDX-License-Identifier: AGPL-3.0-or-later
// Only target names, links and fitting code are distributed. Data is fetched
// directly from the same pinned AutoEq revision as the selected measurement.
const Targets = ((eq, tune) => {
  'use strict';
  const { check } = eq;
  const root = eq.base.slice(0, -'results/'.length);
  const url = root + 'webapp/data/targets.json';
  const web = new Map([
    ['AutoEq in-ear', 'reference-ie'],
    ['crinacle EARS + 711 Harman over-ear 2018', 'ears-711'],
    ['Diffuse Field 5128 (-1 dB/oct)', 'df-5128-tilt'],
    ['Flat', 'flat-target'],
    ['Harman in-ear 2019', 'harman-ie-2019'],
    ['Harman over-ear 2018', 'harman-oe-2018'],
    ['HMS II.3 AutoEq in-ear', 'hms-reference-ie'],
    ['HMS II.3 Harman in-ear 2019', 'hms-ie-2019'],
    ['HMS II.3 Harman over-ear 2018', 'hms-oe-2018'],
    ['JM-1 with Harman filters', 'jm-1'],
    ['LMG 5128 0.6 without bass', 'lmg-5128'],
  ]);
  // These complete CSV curves already include their target bass response.
  const extra = [
    ['harman-oe-2013', 'Harman over-ear 2013', 'over-ear'],
    ['harman-oe-2015', 'Harman over-ear 2015', 'over-ear'],
    ['optimum-hifi', 'oratory1990 optimum hifi over-ear', 'over-ear'],
    ['df-kemar', 'Diffuse field GRAS KEMAR', 'over-ear'],
    ['harman-ie-2016', 'Harman in-ear 2016', 'in-ear'],
    ['harman-ie-2017-1', 'Harman in-ear 2017-1', 'in-ear'],
    ['harman-ie-2017-2', 'Harman in-ear 2017-2', 'in-ear'],
    ['oratory-ie', 'oratory1990 in-ear', 'in-ear'],
    ['df-5128', 'Diffuse field 5128', '5128'],
  ].map(([id, label, form]) => ({ id, label, form, url: root + 'targets/' + encodeURIComponent(label) + '.csv' }));

  function series(frequency, raw) {
    check(
      Array.isArray(frequency) &&
        Array.isArray(raw) &&
        frequency.length === raw.length &&
        frequency.length >= 16 &&
        frequency.length <= 3000 &&
        frequency[0] <= 21 &&
        frequency.at(-1) > 19000 &&
        frequency.every((v, i) => Number.isFinite(v) && v > 0 && v <= 30000 && (!i || v > frequency[i - 1])) &&
        raw.every((v) => Number.isFinite(v) && Math.abs(v) < 150),
      'Invalid frequency response data',
    );
    return { frequency, raw };
  }
  function parse(text) {
    check(text.length < 800000, 'Unexpected target list');
    const data = JSON.parse(text);
    check(
      Array.isArray(data) && data.length === web.size && new Set(data.map((t) => t.label)).size === web.size,
      'Invalid target list',
    );
    const items = data.map((t) => {
      const id = web.get(t.label);
      check(id && Array.isArray(t.compatible) && Array.isArray(t.recommended), 'Unknown reference curve');
      const { fc, q, gain } = t.bassBoost;
      const shelf = eq.biquad('LSC', fc, gain, q);
      const points = series(t.fr.frequency, t.fr.raw);
      return {
        id,
        label: t.label.replace('AutoEq in-ear', 'In-ear reference'),
        compatible: t.compatible,
        recommended: t.recommended,
        url,
        curve: series(
          points.frequency,
          points.raw.map((v, i) => v + tune.db([shelf], points.frequency[i])),
        ),
      };
    });
    return [...items, ...extra];
  }
  function measurementURL(p) {
    return eq.resultURL(p).replace(/%20ParametricEQ\.txt$/, '.csv');
  }
  function csv(text) {
    check(text.length > 0 && text.length < 500000, 'Unexpected measurement size');
    const lines = text
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    const head = lines
      .shift()
      .split(',')
      .map((x) => x.trim().toLowerCase());
    const column = head.indexOf('raw');
    check(head[0] === 'frequency' && column > 0 && lines.length <= 3000, 'Measurement unavailable');
    const x = [],
      y = [];
    for (const line of lines) {
      const fields = line.split(',');
      check(fields[0]?.trim() && fields[column]?.trim(), 'Missing measurement');
      x.push(Number(fields[0]));
      y.push(Number(fields[column]));
    }
    return series(x, y);
  }
  function choices(items, p) {
    const [source, folder] = p.path.split('/');
    const [form, ...parts] = folder.split(' ').reverse();
    const rig = parts.reverse().join(' ');
    const matches = (r) => r.source === source && r.form === form && (!r.rig || r.rig === rig);
    return items.map((item) => {
      const recommended = Boolean(item.recommended?.some(matches));
      let group;
      if (recommended) group = 'Recommended for this measurement';
      else if (item.compatible?.some(matches)) group = 'Compatible with this measurement';
      else if (item.id === 'flat-target') group = 'Reference';
      else if (
        item.form === '5128'
          ? /5128|4620/.test(rig)
          : item.form === form &&
            !/HMS|5128|4620|EARS/.test(rig) &&
            !['Innerfidelity', 'Headphone.com Legacy', 'Rtings'].includes(source)
      )
        group = 'More reference curves';
      else group = 'Other rigs and headphone types';
      return { ...item, group, mismatch: group === 'Other rigs and headphone types' };
    });
  }
  function at(curve, hz) {
    const { frequency: x, raw: y } = curve;
    if (hz <= x[0]) return y[0];
    if (hz >= x.at(-1)) return y.at(-1);
    let lo = 0,
      hi = x.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (x[mid] <= hz) lo = mid;
      else hi = mid;
    }
    const a = Math.log(hz / x[lo]) / Math.log(x[hi] / x[lo]);
    return y[lo] + a * (y[hi] - y[lo]);
  }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const mean = (a) => a.reduce((sum, v) => sum + v, 0) / a.length;
  const hz = Array.from({ length: 240 }, (_, i) => 20 * 2 ** (i / 24));
  // Work on a uniform logarithmic grid. Centre the error between 100 Hz and
  // 10 kHz and smooth increasingly towards the treble. Avoid deep notch boosts.
  function desired(measurement, target) {
    const y = hz.map((f) => at(target, f) - at(measurement, f));
    const offset = mean(y.filter((_, i) => hz[i] >= 100 && hz[i] <= 10000));
    const smooth = hz.map((f, i) => {
      const s = 1.4 + 10 * clamp(Math.log2(f / 5500) / 0.8, 0, 1);
      let sum = 0,
        n = 0;
      for (let j = Math.max(0, i - Math.ceil(3 * s)); j <= Math.min(i + Math.ceil(3 * s), y.length - 1); j++) {
        const w = Math.exp(-0.5 * ((i - j) / s) ** 2);
        n += w;
        sum += w * (y[j] - offset);
      }
      return clamp(sum / n, -18, 6);
    });
    // Limit the slopes of boosts to 18 dB/octave. Do not fill narrow valleys.
    for (const dir of [1, -1])
      for (let i = dir > 0 ? 1 : smooth.length - 2; i >= 0 && i < smooth.length; i += dir) {
        if (smooth[i] > 0) smooth[i] = Math.min(smooth[i], Math.max(0, smooth[i - dir]) + 18 / 24);
      }
    const high = hz.findIndex((f) => f > 10000);
    const avg = mean(smooth.slice(high));
    smooth.fill(avg, high);
    return smooth;
  }

  // Constrain the fit outside the plotted range too. Otherwise a shelf and
  // a compensating peak may agree at 20 Hz but over-amplify subsonic content.
  const grid = [...hz, 0, 10, 15, 22000, 24000].map((f) => {
    const w = (2 * Math.PI * f) / eq.rate;
    return [Math.cos(w), Math.sin(w), Math.cos(2 * w), Math.sin(2 * w)];
  });
  function response([kind, fc, gain, q]) {
    const [b0, b1, b2, a1, a2] = eq.biquad(kind, fc, gain, q);
    return grid.map(([c, s, c2, s2]) => {
      const n = (b0 + b1 * c + b2 * c2) ** 2 + (b1 * s + b2 * s2) ** 2;
      const d = (1 + a1 * c + a2 * c2) ** 2 + (a1 * s + a2 * s2) ** 2;
      return 10 * Math.log10(n / d);
    });
  }
  const dot = (a, b) => {
    let v = 0;
    for (let i = 0; i < a.length; i++) v += a[i] * b[i];
    return v;
  };
  function evaluate(filters, wanted) {
    const residual = wanted.slice();
    const curves = filters.map(response);
    for (const curve of curves) for (let i = 0; i < residual.length; i++) residual[i] -= curve[i];
    return { curves, residual, loss: dot(residual, residual) };
  }
  // Solve a damped least-squares step for gain, log frequency and log Q.
  // The two shelves stay at the frequencies used by AutoEq's 10-band format.
  function step(columns, residual, lambda) {
    const n = columns.length;
    const A = Array.from({ length: n }, () => new Float64Array(n + 1));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) A[i][j] = A[j][i] = dot(columns[i], columns[j]);
      A[i][i] += lambda * (A[i][i] + 1);
      A[i][n] = dot(columns[i], residual);
    }
    for (let i = 0; i < n; i++) {
      const row = A[i],
        divisor = row[i];
      for (let k = i; k <= n; k++) row[k] /= divisor;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const v = A[j][i];
        for (let k = i; k <= n; k++) A[j][k] -= v * row[k];
      }
    }
    return A.map((row) => row[n]);
  }
  function trial(seed, wanted) {
    let filters = seed.map((f) => f.slice());
    const vars = [];
    filters.forEach(([kind], i) => {
      vars.push([i, 2]);
      if (kind === 'PK') vars.push([i, 1], [i, 3]);
    });
    let lambda = 0.08;
    let best = evaluate(filters, wanted);
    for (let round = 0; round < 36; round++) {
      const columns = vars.map(([i, k]) => {
        const f = filters[i].slice();
        const h = k === 2 ? 0.05 : 0.006;
        if (k === 2) f[k] += h;
        else f[k] *= 2 ** h;
        return response(f).map((v, j) => (v - best.curves[i][j]) / h);
      });
      const delta = step(columns, best.residual, lambda);
      const next = filters.map((f) => f.slice());
      vars.forEach(([i, k], j) => {
        const f = next[i];
        if (k === 2) f[k] = clamp(f[k] + clamp(delta[j], -3, 3), -14, f[0] === 'PK' ? 10 : 7);
        else f[k] = clamp(f[k] * 2 ** clamp(delta[j], -0.55, 0.55), k === 1 ? 20 : 0.2, k === 1 ? 10000 : 5);
      });
      const candidate = evaluate(next, wanted);
      if (candidate.loss < best.loss) {
        const improvement = best.loss - candidate.loss;
        best = candidate;
        filters = next;
        if (improvement < 0.0001) break;
        lambda = Math.max(0.0001, lambda * 0.45);
      } else lambda *= 4;
      if (lambda > 1e5) break;
    }
    return { filters, loss: best.loss };
  }
  // Some AutoEq sources publish only correction filters. In that case shift
  // those filters by the difference between two target curves on the same grid.
  // No measurement is reconstructed or stored.
  function relative(source, reference, target) {
    const shift = hz.map((f) => at(target, f) - at(reference, f));
    const offset = mean(shift.filter((_, i) => hz[i] >= 100 && hz[i] <= 10000));
    const wanted = hz.map((f, i) => clamp(tune.db(source.bands, f) + shift[i] - offset, -18, 6));
    const high = hz.findIndex((f) => f > 10000);
    wanted.fill(mean(wanted.slice(high)), high);
    return wanted;
  }
  function fit(source, measurement, item, recommended) {
    check(item?.curve, 'No target data');
    check(measurement || recommended?.curve, 'Missing target reference');
    const wanted = measurement
      ? desired(measurement, item.curve)
      : relative(source, recommended.curve, item.curve);
    wanted.push(wanted[0], wanted[0], wanted[0], wanted.at(-1), wanted.at(-1));
    const initial = source.filters.map(([type, f, g, q]) => [
      type,
      clamp(f, 20, 10000),
      clamp(g, -14, type === 'PK' ? 10 : 7),
      clamp(q, 0.2, 5),
    ]);
    const fresh = [
      ['LSC', 105, 0, 0.7],
      ...[40, 100, 250, 600, 1300, 2700, 4800, 7700].map((f) => ['PK', f, 0, 1]),
      ['HSC', 10000, 0, 0.7],
    ];
    let result = trial(initial.length === 10 ? initial : fresh, wanted);
    if (initial.length === 10 && result.loss > 0.25 * hz.length) {
      const alt = trial(fresh, wanted);
      if (alt.loss < result.loss) result = alt;
    }
    // Keep exported filters and metadata independent of math library noise.
    result.filters = result.filters.map(([kind, f, g, q]) => [kind, +f.toFixed(4), +g.toFixed(5), +q.toFixed(5)]);
    const fitErrors = evaluate(result.filters, wanted).residual.slice(0, hz.length);
    const rms = Math.sqrt(dot(fitErrors, fitErrors) / hz.length);
    check(
      Number.isFinite(rms) && rms <= 2.5,
      'This target is a poor match for the measurement. Choose another target.',
    );
    const bands = result.filters.map((f) => eq.biquad(...f));
    check(tune.peak(bands) < 10, 'This fit requires too much boost. Choose a closer target.');
    return {
      filters: result.filters,
      bands,
      preamp: 0,
      target: {
        id: item.id,
        label: item.label,
        source: item.url,
        ...(measurement ? { measurement: measurementURL(source) } : { relativeTo: recommended.label }),
        fitRmsDb: +rms.toFixed(5),
      },
    };
  }
  return { url, parse, measurementURL, csv, choices, at, desired, fit };
})(...(typeof module === 'undefined' ? [EQ, Tune] : [require('./eq.js'), require('./tune.js')]));
if (typeof module !== 'undefined') module.exports = Targets;
