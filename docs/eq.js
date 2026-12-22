// SPDX-License-Identifier: AGPL-3.0-or-later
// Public starter tones and direct links only. Headphone data never enters the static build.
const EQ = (() => {
  'use strict';
  const rate = 48000;
  const revision = '7ae0f56d53074872b028649617a22bbb4232feb7';
  const base = 'https://raw.githubusercontent.com/jaakkopasanen/AutoEq/' + revision + '/results/';
  const identity = [1, 0, 0, 0, 0];
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };

  // RBJ Audio EQ Cookbook. Normalize to a0 = 1 and test after SHARC float32 rounding.
  function biquad(kind, fc, gain, q) {
    check(
      ['PK', 'LSC', 'HSC'].includes(kind) &&
        fc >= 10 &&
        fc <= 22000 &&
        Math.abs(gain) <= 24 &&
        q >= 0.05 &&
        q <= 20,
      'Unsupported EQ band',
    );
    if (gain === 0) return identity;
    const A = 10 ** (gain / 40),
      w = (2 * Math.PI * fc) / rate,
      c = Math.cos(w),
      alpha = Math.sin(w) / (2 * q);
    let values;
    if (kind === 'PK') {
      values = [1 + alpha * A, -2 * c, 1 - alpha * A, 1 + alpha / A, -2 * c, 1 - alpha / A];
    } else {
      const s = kind === 'LSC' ? 1 : -1;
      const B = A + 1,
        C = A - 1,
        t = 2 * Math.sqrt(A) * alpha;
      values = [
        A * (B - s * C * c + t),
        2 * s * A * (C - s * B * c),
        A * (B - s * C * c - t),
        B + s * C * c + t,
        -2 * s * (C + s * B * c),
        B + s * C * c - t,
      ];
    }
    const a0 = values.splice(3, 1)[0];
    const coeff = values.map((v) => Math.fround(v / a0));
    const [, , , a1, a2] = coeff;
    check(
      coeff.every(Number.isFinite) && Math.abs(a2) < 1 && 1 + a1 + a2 > 0 && 1 - a1 + a2 > 0,
      'Unstable EQ band',
    );
    return coeff;
  }
  function parse(text) {
    check(text.length <= 4096, 'Unexpected profile length');
    const lines = text.trim().split(/\r?\n/);
    const first = lines.shift().match(/^Preamp:\s*([+-]?\d+(?:\.\d+)?)\s*dB$/i);
    check(first && +first[1] >= -36 && +first[1] <= 0, 'Missing or unsupported preamp');
    check(lines.length >= 1 && lines.length <= 10, 'Expected 1–10 filters');
    const bands = lines.map((line, i) => {
      const m = line
        .trim()
        .match(
          /^Filter\s+(\d+):\s+ON\s+(PK|LSC|HSC)\s+Fc\s+(\d+(?:\.\d+)?)\s*Hz\s+Gain\s+([+-]?\d+(?:\.\d+)?)\s*dB\s+Q\s+(\d+(?:\.\d+)?)$/i,
        );
      check(m && +m[1] === i + 1, 'Unsupported filter format');
      return biquad(m[2].toUpperCase(), +m[3], +m[4], +m[5]);
    });
    return { preamp: +first[1], bands };
  }

  // Original, deliberately modest presets. Flat is always in slot 2 (DSP bypass).
  function tone(name, label, preamp, ...filters) {
    return {
      id: name.toLowerCase().replaceAll(' ', '-'),
      brand: 'AutoEQ',
      name,
      variant: 'Starter tone',
      menu: name.toUpperCase(),
      label,
      preamp,
      bands: filters.map((f) => biquad(...f)),
    };
  }
  const starter = [
    tone('Warm', ['WARM'], -2.5, ['LSC', 165, 2, 0.71], ['HSC', 5500, -1.5, 0.71]),
    tone('Bright', ['BRGHT'], -2.5, ['HSC', 4200, 2, 0.71]),
    tone('Flat', ['FLAT'], 0),
    tone('Low lift', ['LOW', 'LIFT'], -3.5, ['LSC', 90, 3, 0.71]),
    tone('Low cut', ['LOW', 'CUT'], 0, ['LSC', 125, -4, 0.71]),
    tone('Vocal', ['VOCAL'], -2.5, ['PK', 1850, 2, 0.85]),
    tone('Soft highs', ['SOFT', 'HIGH'], 0, ['HSC', 6000, -3, 0.71]),
    tone('Mid dip', ['MID', 'DIP'], 0, ['PK', 750, -2, 0.9]),
  ];
  const oratory = 'oratory1990/over-ear/';
  const argentina = 'Auriculares Argentina/over-ear/';
  function link(id, brand, name, variant, label, menu, path) {
    return { id, brand, name, variant, label, menu, path };
  }
  const studio = [
    link(
      'ndh30-oratory',
      'Neumann',
      'NDH 30',
      'oratory1990',
      ['NDH30', 'ORAT'],
      'NEUMANN NDH30 ORAT',
      oratory + 'Neumann NDH30',
    ),
    link(
      'ndh30-ar',
      'Neumann',
      'NDH 30',
      'Auriculares Argentina',
      ['NDH30', 'AR'],
      'NEUMANN NDH30 AR',
      argentina + 'Neumann NDH30',
    ),
    starter[2],
    link(
      'hd650',
      'Sennheiser',
      'HD 650',
      'oratory1990',
      ['HD', '650'],
      'SENNHEISER HD650',
      oratory + 'Sennheiser HD 650',
    ),
    link(
      'hd600',
      'Sennheiser',
      'HD 600',
      'oratory1990',
      ['HD', '600'],
      'SENNHEISER HD600',
      oratory + 'Sennheiser HD 600',
    ),
    link(
      'dt770-80',
      'Beyerdynamic',
      'DT 770 Pro',
      '80 Ω · crinacle',
      ['DT770', '80'],
      'BEYERDYNAMIC DT770 80',
      'crinacle/GRAS 43AG-7 over-ear/Beyerdynamic DT 770 Pro (80 Ohm)',
    ),
    link(
      'dt1990-pro',
      'Beyerdynamic',
      'DT 1990',
      'Balanced pads · oratory1990',
      ['DT', '1990'],
      'BEYERDYNAMIC DT1990',
      oratory + 'Beyerdynamic DT 1990 (balanced earpads)',
    ),
    link(
      'mdr-7506',
      'Sony',
      'MDR-7506',
      'oratory1990',
      ['MDR', '7506'],
      'SONY MDR-7506',
      oratory + 'Sony MDR-7506',
    ),
  ];
  function resultURL(p) {
    const parts = p.path.split('/');
    check(
      parts.length === 3 &&
        parts.every((part) => part && part !== '.' && part !== '..' && !/[\\\x00-\x1f]/.test(part)),
      'Invalid source path',
    );
    return base + [...parts, parts[2] + ' ParametricEQ.txt'].map(encodeURIComponent).join('/');
  }

  const title = (p) => [p.brand, p.name, p.variant].filter(Boolean).join(' ');
  function latin(text) {
    return text
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/ω/g, 'ohm')
      .replace(/\+/g, ' plus ');
  }
  const compact = (text) => latin(text).replace(/[^a-z0-9]/g, '');
  const slug = (text) =>
    latin(text)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  const searchKeys = new WeakMap();
  function key(p) {
    if (!searchKeys.has(p)) {
      const [base, ...detail] = p.name.split('(');
      const model = compact(base),
        primary = compact(p.brand) + model;
      searchKeys.set(p, {
        model,
        primary,
        full: compact(p.brand + p.name),
        tokens: slug(p.brand + ' ' + base).split('-'),
        source: compact(detail.join(' ') + p.variant),
        badge: compact(p.label.join('')),
      });
    }
    return searchKeys.get(p);
  }
  // Prefer a whole model. A suffix like the S in HD 800 S must not match
  // the first letter of the manufacturer or of a measurement source.
  function search(items, text) {
    const query = compact(text);
    if (!query) return text.trim() ? [] : items;
    const words = slug(text).split('-');
    const groups = [[], [], [], [], []];
    for (const p of items) {
      const k = key(p);
      if (k.model === query || k.primary === query || k.full === query) groups[0].push(p);
      else if (k.model.startsWith(query) || k.primary.startsWith(query)) groups[1].push(p);
      else if (k.primary.includes(query)) groups[2].push(p);
      else if (
        words.every((w) => (w.length === 1 && words.length > 1 ? k.tokens.includes(w) : k.primary.includes(w)))
      )
        groups[3].push(p);
      else if (
        words.every((w) =>
          w.length === 1 && words.length > 1
            ? k.tokens.includes(w)
            : k.primary.includes(w) || k.source.includes(w) || k.badge.includes(w),
        )
      )
        groups[4].push(p);
    }
    return groups.flat();
  }
  const ascii = (text) =>
    latin(text)
      .toUpperCase()
      .replace(/[^A-Z0-9 -]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  function screenName(brand, name) {
    const impedance = name.match(/\((\d+)\s*(?:ohm|Ω)/i);
    const base = ascii(name.split('(')[0]) || ascii(name);
    const clean = impedance ? base.replace(/ PRO$/, '').replace(/ /g, '') + ' ' + impedance[1] : base;
    const words = clean.split(/[- ]+/).filter(Boolean);
    const text = words.join('');
    if (!text) return;
    let label;
    if (text.length <= 5) label = [text];
    else {
      // Keep a model suffix visible even when a long name needs shortening.
      const split = words.slice(1).join('');
      if (split && split.length <= 5) label = [words[0].slice(0, 5), split];
      else if (text.length > 10) label = [text.slice(0, 5), text.slice(-5)];
      else label = [text.slice(0, 5), text.slice(5)];
    }
    const existing = [...studio, ...starter];
    const alt = existing.some((p) => p.label.join('') === label.join(''));
    if (alt) label = text.length <= 5 ? [text, 'ALT'] : [label[0], label[1].slice(0, 4) + 'A'];
    const prefix = ascii(brand);
    const max = alt ? 17 : 21;
    const full = [prefix, ascii(name)].filter(Boolean).join(' ');
    let menu = full;
    if (full.length > max) {
      const short = clean.length > max - 5 ? label.join(' ').replace(/ ALT$/, '') : clean;
      menu = [prefix.slice(0, max - short.length - 1), short].filter(Boolean).join(' ');
    }
    if (alt) menu += ' ALT';
    return { label, menu };
  }

  // Only a chosen result enters the bank, replacing the second NDH 30 measurement.
  function index(text) {
    check(text.length <= 4_000_000, 'Unexpected index length');
    const items = [],
      ids = new Set(),
      paths = new Set(studio.map((p) => p.path));
    for (const line of text.split(/\r?\n/)) {
      if (line.length > 1400) continue;
      const m = line.match(/^- \[(.+)\]\(\.\/(.+)\) by (.+)$/);
      if (!m) continue;
      let path;
      try {
        path = decodeURIComponent(m[2]);
      } catch {
        continue;
      }
      if (paths.has(path)) continue;
      const [first, ...rest] = m[1].split(' ');
      const name = rest.join(' ') || first,
        brand = rest.length ? first : '';
      const display = screenName(brand, name);
      if (!display) continue;
      const key = 'extra-' + slug(m[1] + ' ' + m[3]);
      let id = key,
        n = 2;
      while (ids.has(id)) id = key + '-' + n++;
      const item = link(id, brand, name, m[3], display.label, display.menu, path);
      try {
        resultURL(item);
      } catch {
        continue;
      }
      items.push(item);
      ids.add(id);
      paths.add(path);
    }
    check(items.length, 'Could not read the AutoEq index');
    return items;
  }
  return {
    rate,
    revision,
    base,
    starter,
    studio,
    parse,
    biquad,
    index,
    resultURL,
    identity,
    check,
    search,
    title,
  };
})();
if (typeof module !== 'undefined') module.exports = EQ;
