// SPDX-License-Identifier: AGPL-3.0-or-later
// Audio stays in Web Audio. Switch paths with a short linear crossfade.
// Both the local player and the instrument use the same rounded filter coefficients.
const Listen = (() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const say = (s) => {
    el('listenStatus').textContent = s;
  };
  let ctx,
    buffer,
    source,
    position = 0,
    started,
    master,
    path,
    profile,
    animation,
    timer;
  let useEQ = true,
    version = 0,
    playback = 0;
  function gainTo(node, value) {
    const param = node.gain;
    const now = ctx.currentTime;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
    else {
      const current = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(current, now);
    }
    param.linearRampToValueAtTime(value, now + 0.025);
  }
  function chain(context, chosen, corrected) {
    const trim = context.createGain();
    let tail = trim;
    if (corrected) {
      trim.gain.value = Math.fround(10 ** (chosen.preamp / 20));
      for (const [b0, b1, b2, a1, a2] of chosen.bands) {
        if (b0 === 1 && !b1 && !b2 && !a1 && !a2) continue;
        const band = context.createIIRFilter([b0, b1, b2], [1, a1, a2]);
        tail.connect(band);
        tail = band;
      }
    }
    const output = context.createGain();
    tail.connect(output);
    return { input: trim, output };
  }
  function switchPath() {
    if (!source) return;
    const next = chain(ctx, profile, useEQ);
    const old = path,
      playing = source;
    next.output.gain.value = 0;
    next.output.connect(master);
    playing.connect(next.input);
    gainTo(next.output, 1);
    path = next;
    if (old) {
      gainTo(old.output, 0);
      setTimeout(() => {
        if (playing === source) playing.disconnect(old.input);
        old.output.disconnect();
      }, 80);
    }
  }
  function update(p) {
    profile = p;
    clearTimeout(timer);
    if (!profile) return pause();
    if (source && useEQ)
      timer = setTimeout(() => {
        try {
          switchPath();
        } catch {
          pause();
          say('This browser could not preview these filters.');
        }
      }, 45);
  }
  function now() {
    return source ? Math.min(buffer.duration, Math.max(0, ctx.currentTime - started)) : position;
  }
  function render() {
    const t = now();
    el('seek').value = t;
    el('time').textContent = clock(t) + ' / ' + clock(buffer.duration);
    el('seek').setAttribute('aria-valuetext', el('time').textContent);
    if (source) animation = requestAnimationFrame(render);
  }
  function pause(ended = false) {
    playback++;
    clearTimeout(timer);
    cancelAnimationFrame(animation);
    if (!source) return;
    position = now();
    const prev = source,
      old = path;
    source = path = undefined;
    prev.onended = null;
    if (old) gainTo(old.output, 0);
    if (!ended && old) prev.stop(ctx.currentTime + 0.03);
    setTimeout(() => {
      prev.disconnect();
      old?.output.disconnect();
    }, 80);
    el('play').textContent = 'Play';
    render();
  }
  function play() {
    if (!profile || !buffer || source) return;
    if (position >= buffer.duration) position = 0;
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.onended = () => {
      pause(true);
      position = 0;
      render();
    };
    switchPath();
    started = ctx.currentTime - position;
    source.start(0, position);
    el('play').textContent = 'Pause';
    render();
  }
  function clear() {
    version++;
    pause();
    if (ctx) ctx.close().catch(() => {});
    ctx = master = buffer = undefined;
    position = 0;
    el('trackName').textContent = 'No file selected';
    el('trackFile').value = '';
    el('player').hidden = true;
    say('');
  }
  function compare(on) {
    useEQ = on;
    el('dry').setAttribute('aria-pressed', String(!useEQ));
    el('wet').setAttribute('aria-pressed', String(useEQ));
    clearTimeout(timer);
    try {
      switchPath();
    } catch {
      pause();
      say('Could not change the preview. Try another audio file.');
    }
  }
  el('dry').onclick = () => compare(false);
  el('wet').onclick = () => compare(true);
  el('play').onclick = async () => {
    if (source) return pause();
    const token = ++playback;
    try {
      await ctx.resume();
      if (token === playback) play();
    } catch {
      if (token !== playback) return;
      pause();
      say('Could not start playback. Try a WAV or MP3 file.');
    }
  };
  el('level').oninput = () => {
    el('levelValue').value = el('level').value + '%';
    if (master) gainTo(master, el('level').valueAsNumber / 100);
  };
  el('seek').oninput = () => {
    const playing = !!source;
    const target = el('seek').valueAsNumber;
    pause();
    position = target;
    if (playing) play();
    else render();
  };
  el('chooseFile').onclick = () => el('trackFile').click();
  el('clearFile').onclick = clear;
  el('trackFile').onchange = async () => {
    const file = el('trackFile').files[0];
    if (!file) return;
    clear();
    const token = version;
    // decodeAudioData expands compressed tracks in memory. Reject very large input first.
    if (file.size > 96 * 1024 * 1024) return say('Choose a shorter preview file under 96 MB.');
    el('trackName').textContent = file.name;
    say('Decoding on this device…');
    try {
      const context = new AudioContext({ sampleRate: 48000 });
      ctx = context;
      if (context.sampleRate !== 48000 || !context.createIIRFilter) throw Error();
      const audio = await context.decodeAudioData(await file.arrayBuffer());
      if (token !== version) return;
      buffer = audio;
      master = context.createGain();
      master.gain.value = el('level').valueAsNumber / 100;
      master.connect(context.destination);
      el('seek').max = buffer.duration;
      el('player').hidden = false;
      compare(true);
      say('');
      render();
    } catch {
      if (token !== version) return;
      clear();
      say('Unable to decode this file at 48 kHz. Try a local WAV or MP3 in a browser with Web Audio.');
    }
  };
  el('audition').addEventListener('toggle', () => {
    if (!el('audition').open) pause();
  });
  window.addEventListener('pagehide', clear);
  return { update, pause, chain };
})();
