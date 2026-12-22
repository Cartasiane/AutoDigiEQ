// SPDX-License-Identifier: AGPL-3.0-or-later
// The picker and the SDK consume the same 1-bit frames. A column starts at bit 31.
const Panel = ((eq) => {
  'use strict';
  const { check, flat } = eq;
  const capacity = 7;
  const width = 44;
  const rows = 3;
  const slots = capacity + 1;
  const rowBytes = 24;
  const metadataBytes = 8 + slots * (rowBytes + width * 4);
  const safe = /^[A-Z0-9 -]+$/;
  function label(p) {
    if (p === flat) return 'FLAT';
    if (p.alias !== undefined) {
      check(
        typeof p.alias === 'string' &&
          safe.test(p.alias) &&
          p.alias.trim() === p.alias &&
          /[A-Z0-9]/.test(p.alias) &&
          p.alias.length <= 7 &&
          p.alias !== 'FLAT',
        'Use 1–7 letters, numbers, spaces or dashes',
      );
      return p.alias;
    }
    check(
      Array.isArray(p.label) &&
        p.label.length >= 1 &&
        p.label.length <= 2 &&
        p.label.every((part) => /^[A-Z0-9]{1,5}$/.test(part)),
      'Invalid display name',
    );
    const model = (p.name || '')
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toUpperCase()
      .split('(')[0]
      .replace(/[^A-Z0-9-]+/g, ' ')
      .trim();
    const suggested = p.label.join(' ');
    let text =
      /[A-Z0-9]/.test(model) && model.length <= 7
        ? model
        : suggested.length <= 7
          ? suggested
          : p.label.join('');
    if (text === 'FLAT') text = p.label.join('');
    check(text !== 'FLAT', 'Ambiguous display name');
    if (text.length > 7) text = text.replace(/[- ]/g, '');
    if (text.length > 7) text = text.slice(0, 3) + text.slice(-4);
    return text;
  }
  // Reserve custom names first. Disambiguate similar measurements even when their
  // abbreviated model names coincide (e.g. NDH 30 from two different sources).
  function list(input) {
    const chosen = Array.isArray(input) ? input : [input];
    check(chosen.length > 0 && chosen.length <= capacity, 'Choose 1–7 headphones');
    const used = new Set(['FLAT']);
    const paths = new Set();
    const menus = new Set(['FLAT']);
    for (const p of chosen) {
      check(p?.path && p !== flat, 'Choose a headphone profile');
      eq.resultURL(p);
      check(!paths.has(p.path), 'This headphone is already in the set');
      paths.add(p.path);
      check(
        /^[A-Z0-9 -]{1,21}$/.test(p.menu) && p.menu.trim().length && p.menu !== 'FLAT',
        'Invalid menu name',
      );
      if (p.alias !== undefined) {
        const name = label(p);
        check(!used.has(name), 'Choose a different screen name for each preset');
        used.add(name);
      }
    }
    return [flat, ...chosen].map((p) => {
      if (p === flat) return { p, text: 'FLAT', menu: 'FLAT' };
      const base = label(p);
      let text = base;
      if (!p.alias) {
        if (used.has(text) && p.variant) {
          const initials = (p.label[1] || p.variant)
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 2);
          if (initials) text = base.replace(/ /g, '').slice(0, 5) + initials;
        }
        for (let n = 2; used.has(text); n++) text = base.slice(0, 5).trim() + ' ' + n;
        used.add(text);
      }
      let menu = p.alias ? (text + ' ' + p.menu).slice(0, 21).trim() : p.menu;
      for (let n = 2; menus.has(menu); n++) menu = p.menu.slice(0, 19).trim() + ' ' + n;
      menus.add(menu);
      return { p, text, menu };
    });
  }
  const font = {
    ' ': '000000',
    '-': '000f00',
    '+': '002720',
    '.': '000002',
    0: '699996',
    1: '262227',
    2: '69124f',
    3: 'e1611e',
    4: '1359f1',
    5: 'f8e11e',
    6: '68e996',
    7: 'f11244',
    8: '696996',
    9: '699716',
    A: '699f99',
    B: 'e9e99e',
    C: '788887',
    D: 'e9999e',
    E: 'f8e88f',
    F: 'f8e888',
    G: '788b97',
    H: '999f99',
    I: 'e4444e',
    J: '311196',
    K: '9acaa9',
    L: '88888f',
    M: '9ff999',
    N: '9ddb99',
    O: '699996',
    P: 'e99e88',
    Q: '6999b7',
    R: 'e99ea9',
    S: '78611e',
    T: 'f66666',
    U: '999996',
    V: '999966',
    W: '999ff9',
    X: '996699',
    Y: '996222',
    Z: 'f1248f',
  };
  function image(w, h, draw) {
    const pixels = Array(w).fill(0);
    function dot(x, y, on) {
      check(x >= 0 && x < w && y >= 0 && y < h, 'Invalid pixel');
      const bit = 1 << (31 - y);
      pixels[x] = (on ? pixels[x] | bit : pixels[x] & ~bit) >>> 0;
    }
    function print(text, x, y, on = true) {
      [...text].forEach((ch, i) => {
        [...font[ch]].forEach((bits, dy) => {
          for (let dx = 0; dx < 4; dx++) if (parseInt(bits, 16) & (8 >> dx)) dot(x + i * 5 + dx, y + dy, on);
        });
      });
    }
    function rect(x, y, length, height, on = true) {
      for (let i = x; i < x + length; i++) for (let j = y; j < y + height; j++) dot(i, j, on);
    }
    draw(print, rect);
    return pixels;
  }
  function start(bank, index) {
    return Math.max(0, Math.min(index - 1, bank.length - rows));
  }
  function frame(bank, index) {
    check(Number.isInteger(index) && index >= 0 && index < bank.length, 'Invalid slot');
    const first = start(bank, index);
    // B's stock label masks the last columns down to screen row 36.
    // E's temporary value starts at row 58. Fit three complete lines at 37–56.
    return image(width, 32, (print, rect) => {
      bank.slice(first, first + rows).forEach(({ text }, row) => {
        const active = first + row === index;
        if (active) {
          rect(2, row * 7 + 5, 1, 6);
          rect(3, row * 7 + 6, 1, 4);
          rect(4, row * 7 + 7, 1, 2);
        }
        print(text, 8, row * 7 + 5);
      });
    });
  }

  const hex = (v) => '0x' + v.toString(16).padStart(8, '0');
  function glyph(name, w, h, count, draw) {
    const pixels = Array.from({ length: count }, (_, i) => image(w, h, (p, r) => draw(i, p, r)));
    return { name, w, h, pixels };
  }
  const fixed = [
    glyph('heading', 44, 17, 1, (_, print) => print('PRESETS', 4, 8)),
    glyph('divider_top', 4, 27, 1, (_, print, rect) => rect(1, 7, 1, 20)),
    glyph('bass', 25, 17, 13, (i, print, rect) => {
      print('+' + (i / 2).toFixed(1), 3, 3);
      rect(2, 13, 21, 1);
      rect(2, 12, Math.round((i * 21) / 12), 3);
    }),
    glyph('divider_bottom', 4, 29, 1, (_, print, rect) => rect(1, 0, 1, 24)),
  ];
  const fixedSource = fixed
    .map(
      ({ name, w, h, pixels }) => `static const uint32_t ${name}_pixels[] = {
    ${pixels.map((row) => row.map(hex).join(', ')).join(',\n    ')}
};
static const dk_glyph ${name} = {
    .w = ${w}, .h = ${h}, .kind = DK_GLYPH_KIND_VALUE, .range = DK_GLYPH_RANGE_UNIPOLAR,
    .frame_count = ${pixels.length}, .frames = ${name}_pixels,
};
`,
    )
    .join('');
  function layout(input) {
    const bank = list(input);
    const encoder = new TextEncoder();
    const data = new Uint8Array(metadataBytes);
    const view = new DataView(data.buffer);
    // The identity only scopes the module preference. Adjusting a curve does
    // not change its slot, whereas reordering or replacing headphones does.
    let id = 2166136261;
    for (const byte of encoder.encode(bank.map(({ p }) => p.path).join('\n')))
      id = Math.imul(id ^ byte, 16777619) >>> 0;
    view.setUint32(0, bank.length);
    view.setUint32(4, id);
    const pixels = [];
    const names = [];
    bank.forEach(({ menu }, i) => {
      const row = '* ' + menu;
      names.push('        "' + row + '",');
      data.set(encoder.encode(row), 8 + i * rowBytes);
      pixels.push(...frame(bank, i));
    });
    pixels.forEach((v, i) => view.setUint32(8 + slots * rowBytes + i * 4, v));
    return {
      data,
      source: `/* Generated by docs/panel.js. Bit 31 is the top pixel. */
#pragma once
#include <dk/design/glyph.h>
static const struct {
    uint32_t count, id;
    char rows[AUTODIGIEQ_PROFILES][${rowBytes}];
    uint32_t pixels[AUTODIGIEQ_PROFILES * ${width}];
} preset_data = {
    .count = ${bank.length}, .id = ${hex(id)},
    .rows = {
${names.join('\n')}
    },
    .pixels = {
        ${pixels.map(hex).join(', ')}
    },
};
_Static_assert(sizeof(preset_data) == ${metadataBytes}, "bank metadata size");
static dk_glyph preset_names = {
    .w = ${width}, .h = 32, .kind = DK_GLYPH_KIND_VALUE, .range = DK_GLYPH_RANGE_UNIPOLAR,
    .frames = preset_data.pixels,
};
${fixedSource}`,
    };
  }
  return { label, image, list, frame, start, capacity, width, rows, slots, metadataBytes, fixed, layout };
})(typeof module === 'undefined' ? EQ : require('./eq.js'));
if (typeof module !== 'undefined') module.exports = Panel;
