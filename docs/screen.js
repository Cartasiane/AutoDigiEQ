// SPDX-License-Identifier: AGPL-3.0-or-later
// The list, arrow and boost readout use the module's exact glyphs. The rest
// is a schematic of the host's FX page, independent of MIDI and audio.
const ScreenGuide = (() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $('fxScreen');
  const ctx = canvas.getContext('2d');
  const select = $('simPreset');
  const boost = $('simBass');
  const art = Object.fromEntries(Panel.fixed.map(({ name, pixels }) => [name, pixels]));
  let bank = [{ p: EQ.flat, text: 'FLAT' }];
  function render() {
    const index = Math.max(0, select.selectedIndex);
    const { p, text } = bank[index];
    const step = Number(boost.value) * 2;
    const live = Tune.liveBass(p, step);
    const label = (step ? '+' : '') + (step / 2).toFixed(1) + ' dB';
    $('simValue').textContent = label;
    boost.setAttribute('aria-valuetext', label);
    boost.style.setProperty('--amount', (step / 12) * 100 + '%');
    $('simGain').textContent =
      bank.length === 1
        ? 'Choose headphones to preview your list.'
        : !index
          ? 'Flat skips the filters and bass boost.'
          : 'Auto preamp ' +
            live.preamp.toFixed(1) +
            ' dB · ' +
            (p.preamp - live.preamp).toFixed(1) +
            ' dB extra cut';
    canvas.setAttribute(
      'aria-label',
      'ADQ page, arrow on ' + text + ', bass ' + label + ', full EQ amount and zero trim',
    );
    if (!ctx) return;
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    ctx.fillStyle = '#09090c';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = ink;
    function pixels(x, y, cols) {
      cols.forEach((column, i) => {
        for (let j = 0; j < 32; j++) if (column & (1 << (31 - j))) ctx.fillRect(x + i, y + j, 1, 1);
      });
    }
    function word(x, y, text) {
      pixels(
        x,
        y,
        Panel.image(text.length * 5, 6, (print) => print(text, 0, 0)),
      );
    }
    function knob(cx, cy, angle) {
      for (let i = -8; i <= 8; i++) {
        for (let j = -8; j <= 8; j++) {
          if (Math.abs(Math.hypot(i, j) - 8) < 0.56) ctx.fillRect(cx + i, cy + j, 1, 1);
        }
        if (i >= 0)
          ctx.fillRect(cx + Math.round(i * Math.sin(angle)), cy - Math.round(i * Math.cos(angle)), 1, 1);
      }
    }
    ctx.fillRect(0, 0, 128, 10);
    ctx.fillStyle = '#09090c';
    word(2, 2, 'A01  AUTODIGIEQ');
    ctx.fillStyle = ink;
    word(1, 22, 'ADQ');
    word(1, 58, 'MIX');
    ctx.fillRect(4, 40, 7, 16);
    pixels(14, 13, art.heading[0]);
    pixels(60, 8, art.divider_top[0]);
    pixels(60, 34, art.divider_bottom[0]);
    pixels(14, 32, Panel.frame(bank, index));
    pixels(76, 13, art.bass[step]);
    word(78, 31, 'BASS');
    knob(114, 21, 2.45);
    word(107, 31, 'AMT');
    knob(88, 48, 0);
    word(81, 58, 'PRE');
    for (let i = 0; i < 18; i += 2) {
      for (const j of [0, 16]) {
        ctx.fillRect(106 + i, 40 + j, 1, 1);
        ctx.fillRect(106 + j, 40 + i, 1, 1);
      }
    }
  }
  function show(profiles, active) {
    const before = bank[select.selectedIndex]?.p.id;
    const names = profiles?.length ? Panel.list(profiles) : [{ p: EQ.flat, text: 'FLAT' }];
    if (
      names.length !== bank.length ||
      names.some(({ p, text }, i) => bank[i].text !== text || bank[i].p.id !== p.id)
    ) {
      select.replaceChildren(...names.map(({ p, text }) => new Option(text, p.id)));
    }
    bank = names;
    const next = active || before;
    select.selectedIndex = Math.max(
      0,
      bank.findIndex(({ p }) => p.id === next),
    );
    select.disabled = bank.length < 2;
    boost.disabled = select.disabled || !select.selectedIndex;
    render();
  }
  select.onchange = () => {
    boost.disabled = !select.selectedIndex;
    render();
  };
  boost.oninput = render;
  return { show, render };
})();
