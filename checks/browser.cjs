// Run with Playwright installed. No hardware or hosted website required.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const site = path.join(__dirname, '../docs');
const bank = require('../docs/eq.js').studio;
const relativeURL = require('../docs/targets.js').measurementURL(bank.find((p) => p.id === 'dt770-80'));
const out = process.env.SCREENSHOTS;
const basePath = '/AutoDigiEQ/';
const server = http.createServer((req, res) => {
  if (!req.url.startsWith(basePath)) return res.writeHead(404).end();
  const name = req.url.slice(basePath.length).split('?')[0] || 'index.html';
  const target = path.resolve(site, name);
  if (!target.startsWith(site + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile())
    return res.writeHead(404).end();
  res.setHeader(
    'content-type',
    { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml' }[
      path.extname(name)
    ] || 'application/octet-stream',
  );
  fs.createReadStream(target).pipe(res);
});

// Synthetic 1 kHz WAV. Play at zero volume and check the actual Web Audio
// processing through an OfflineAudioContext rather than recording a microphone.
function testTone() {
  const rate = 48000,
    n = rate * 3,
    size = n * 2;
  const b = Buffer.alloc(44 + size);
  b.write('RIFF');
  b.writeUInt32LE(36 + size, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(2 * rate, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(size, 40);
  for (let i = 0; i < n; i++)
    b.writeInt16LE(Math.round(3000 * Math.sin((2 * Math.PI * i * 1000) / rate)), 44 + 2 * i);
  return b;
}
// Compare each downloaded package with the exact modules built by the page.
async function saveBuild(page, file, tag, name) {
  if (!out) return;
  const base = path.join(out, tag + '-' + name);
  await file.saveAs(base + '.dkmod');
  const builds = await page.evaluate(async () => {
    const output = {};
    for (const key of ['dn2-17', 'dt2-17', 'dn2-20', 'dt2-20']) {
      const bytes = await Device.build(key, packageForSelection());
      if (!(await Device.valid(bytes))) throw Error('Invalid browser module');
      output[key] = Array.from(bytes);
    }
    return output;
  });
  for (const [key, bytes] of Object.entries(builds)) {
    const filename = base + '-' + key + '.dkm';
    fs.writeFileSync(filename, Buffer.from(bytes));
  }
  if (tag === 'webkit')
    for (const suffix of ['.dkmod', ...Object.keys(builds).map((k) => '-' + k + '.dkm')]) {
      const a = fs.readFileSync(base + suffix),
        b = fs.readFileSync(path.join(out, 'chromium-' + name + suffix));
      assert.ok(a.equals(b), 'Mismatch between browsers for ' + name + suffix);
    }
}
async function tuningAndPlayback(page, tag, url, capture) {
  await page.setViewportSize({ width: 1280, height: 800 });
  const original = await page.locator('#curve path').last().getAttribute('d');
  await page.evaluate(() => {
    for (const [id, v] of Object.entries({ bass: 3, mids: -1, treble: 2, strength: 85 })) {
      const slider = document.getElementById(id);
      slider.value = v;
      slider.dispatchEvent(new Event('input'));
    }
  });
  assert.equal(await page.innerText('#gain'), '-7.6 dB');
  assert.notEqual(await page.locator('#curve path').last().getAttribute('d'), original);
  assert.equal(page.url(), url + '#ndh30-oratory~3,-1,2,85');
  await page.reload();
  await page.waitForSelector('#install:enabled');
  assert.equal(await page.inputValue('#bass'), '3');
  assert.equal(await page.inputValue('#mids'), '-1');
  assert.equal(await page.inputValue('#treble'), '2');
  assert.equal(await page.inputValue('#strength'), '85');
  const [custom] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  assert.match(custom.suggestedFilename(), /ndh30-oratory-custom.dkmod/);
  await saveBuild(page, custom, tag, 'tuned');
  const score = await page.evaluate(async () => {
    const hz = [100, 1000, 8000];
    const measure = async (enabled) => {
      const context = new OfflineAudioContext(2, 48000, 48000);
      const c = Listen.chain(context, adjusted, enabled);
      const buffer = context.createBuffer(2, 48000, 48000);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++)
        for (const f of hz) data[i] += 0.1 * Math.sin((2 * Math.PI * f * i) / 48000);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(c.input);
      c.output.connect(context.destination);
      source.start();
      const audio = await context.startRendering();
      const input = audio.getChannelData(0);
      const zero = audio.getChannelData(1).every((x) => x === 0);
      let worst = 0;
      for (const f of hz) {
        let a = 0,
          b = 0;
        for (let i = 24000; i < 48000; i++) {
          const phase = (2 * Math.PI * f * i) / 48000;
          a += input[i] * Math.cos(phase);
          b += input[i] * Math.sin(phase);
        }
        const measured = 20 * Math.log10(Math.hypot(a, b) / 1200);
        const target = enabled ? Tune.db(adjusted.bands, f) + adjusted.preamp : 0;
        worst = Math.max(worst, Math.abs(measured - target));
      }
      return { zero, worst };
    };
    return [await measure(false), await measure(true)];
  });
  console.log(tag, 'A/B response', score);
  for (const r of score) assert(r.zero && r.worst < 0.01);
  const requests = [];
  const note = (r) => requests.push(r.url());
  page.on('request', note);
  await page.click('#audition summary');
  await page.setInputFiles('#trackFile', {
    name: 'local-test.wav',
    mimeType: 'audio/wav',
    buffer: testTone(),
  });
  await page.waitForSelector('#player:visible');
  await page.locator('#level').fill('0');
  await page.click('#play');
  await page.waitForFunction(() => document.querySelector('#play').textContent === 'Pause');
  await page.click('#dry');
  assert.equal(await page.getAttribute('#dry', 'aria-pressed'), 'true');
  await page.click('#wet');
  await page.locator('#bass').press('ArrowRight');
  assert.equal(await page.inputValue('#bass'), '3.5');
  await page.locator('#seek').fill('1');
  await page.click('#play');
  await page.waitForFunction(() => document.querySelector('#play').textContent === 'Play');
  await capture('listening');
  await page.click('#clearFile');
  assert.equal(await page.isVisible('#player'), false);
  await page.setInputFiles('#trackFile', {
    name: 'broken.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('broken'),
  });
  await page.waitForFunction(() => document.querySelector('#listenStatus').textContent.includes('Unable'));
  page.off('request', note);
  assert.deepEqual(requests, []);
  await page.click('#audition summary');
  await page.click('#reset');
  assert.equal(await page.inputValue('#bass'), '0');
  assert.equal(page.url(), url + '#ndh30-oratory');
}
async function cardDialog(page, capture) {
  const upgrade = (await page.locator('#setList li').count()) > 1;
  await page.addScriptTag({ path: path.join(__dirname, 'card-fixture.cjs') });
  await page.evaluate(async () => {
    const { rig, file } = mockCard(Device, Transfer, Digikit);
    const card = await rig('dn2', 17);
    window.card = card;
    const existing = 'modules/fx/autodigieq.dkm';
    const activeUpgrade = packageForSelection().length > 1;
    window.prevFile = await file({ name: 'tak/autodigieq', version: activeUpgrade ? 0x202 : 0x100 });
    card.files.set(existing, window.prevFile);
    if (activeUpgrade) {
      await card.loadAndWait(existing);
      card.jobs.length = 0;
    }
    const ports = () =>
      new Map(
        ['Elektron Digitone II', 'Elektron Digitakt II'].map((name, id) => [
          id,
          { name, state: 'connected', id },
        ]),
      );
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      value: async ({ sysex }) => ({ sysexEnabled: sysex, inputs: ports(), outputs: ports() }),
    });
    Transfer.open = async (_, pair, onDisconnect) => {
      if (pair.device !== 'dn2') throw Error('Wrong virtual device');
      window.lose = () => onDisconnect(Error('Simulated disconnect'));
      return { session: card, close: async () => {} };
    };
    const put = card.put;
    card.put = async (...args) => {
      await new Promise((resolve) => (window.continueWrite = resolve));
      await put(...args);
    };
  });
  const review = async () => {
    await page.click('#connect');
    await page.waitForSelector('#ports button');
    assert.equal(await page.locator('#ports button').count(), 2);
    await page.getByRole('button', { name: 'Elektron Digitone II' }).click();
    await page.waitForSelector('#commit:visible');
    assert.equal(await page.innerText('#runtime'), '0.17.3');
  };
  await page.click('#install');
  await review();
  assert.match(await page.innerText('#replace'), upgrade ? /0\.2\.2/ : /0\.1\.0/);
  assert.equal(await page.evaluate(() => card.writes.length), 0);
  const [backup] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
  assert.match(backup.suggestedFilename(), /^AutoDigiEQ-dn2-/);
  assert.ok(
    fs.readFileSync(await backup.path()).equals(Buffer.from(await page.evaluate(() => Array.from(prevFile)))),
  );
  await capture('backup');
  await page.evaluate(() => window.lose());
  await page.waitForSelector('#connect:visible');
  assert.equal(await page.isVisible('#commit'), false);
  await review();
  await page.click('#commit');
  await page.waitForFunction(() => !!window.continueWrite);
  assert.equal(await page.isDisabled('#finish'), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#usb'), true);
  await page.evaluate(() => window.continueWrite());
  await page.waitForSelector('#activate:visible');
  assert.match(await page.innerText('#usbTitle'), /verified/);
  assert.equal(await page.innerText('#moduleEntry'), 'AUTODIGIEQ');
  if (upgrade) {
    assert.equal(await page.innerText('#activate'), 'Unload old and load new');
    assert.match(await page.innerText('#usbStatus'), /stop playback and lower the volume/);
    await capture('activate-layout');
  }
  assert.deepEqual(await page.evaluate(() => card.writes), ['modules/fx/autodigieq.dkm']);
  assert.deepEqual(await page.evaluate(() => card.jobs), []);
  assert.ok(
    await page.evaluate(async () =>
      Device.equal(card.files.get(card.writes[0]), await Device.build('dn2-17', packageForSelection())),
    ),
  );
  await page.evaluate(() => {
    const load = card.loadAndWait;
    card.loadAndWait = async (path) => {
      card.loadAndWait = load;
      return { result: -12 };
    };
  });
  await page.click('#activate');
  await page.waitForSelector('#usbStatus.problem');
  assert.match(await page.innerText('#usbStatus'), /busy/);
  await page.click('#activate');
  await page.waitForFunction(
    () => document.querySelector('#usbTitle').textContent === 'AutoDigiEQ is running',
  );
  await page.click('#finish');
  await page.click('#install');
  await review();
  assert.equal(await page.innerText('#commit'), 'Verify');
  assert.equal(await page.isVisible('#backup'), false);
  await page.click('#commit');
  await page.waitForSelector('#activate:visible');
  assert.equal(await page.innerText('#activate'), 'Reload now');
  await page.click('#activate');
  await page.waitForFunction(
    () => document.querySelector('#usbTitle').textContent === 'AutoDigiEQ is running',
  );
  assert.deepEqual(
    await page.evaluate(() => card.jobs.map((a) => a[0])),
    upgrade ? ['unload', 'load', 'reload'] : ['load', 'reload'],
  );
  assert.equal(await page.evaluate(() => card.writes.length), 1);
  await page.click('#finish');
}

async function usbDialog(page, capture) {
  await page.evaluate(() => {
    window.calls = 0;
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      value: async (opts) => {
        window.calls++;
        if (!opts.sysex) throw Error('Expected SysEx');
        throw new DOMException('blocked', 'NotAllowedError');
      },
    });
  });
  await page.click('#install');
  assert.equal(await page.evaluate(() => window.calls), 0);
  await page.click('#connect');
  await page.waitForSelector('#usbStatus.problem');
  assert.match(await page.innerText('#usbStatus'), /SysEx/);
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      value: async () => ({ inputs: [], outputs: [] }),
    }),
  );
  await page.click('#connect');
  await page.waitForFunction(() => document.querySelector('#usbStatus').textContent.includes('No unique'));
  await page.click('#finish');
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined }),
  );
  await page.click('#install');
  assert.match(await page.innerText('#usbStatus'), /Chrome or Edge/);
  assert.equal(await page.isVisible('#connect'), false);
  await capture('unsupported');
  await page.keyboard.press('Escape');
}

async function targetCurves(page, tag, url, capture) {
  await page.waitForSelector('#target:enabled');
  assert.equal(await page.locator('#target option').count(), 21);
  assert.equal(await page.locator('#target option').first().textContent(), 'Published correction');
  for (const [id, label] of [
    ['reference-ie', 'In-ear reference'],
    ['hms-reference-ie', 'HMS II.3 In-ear reference'],
  ]) {
    await page.selectOption('#target', id);
    await page.waitForSelector('#install:enabled');
    assert.equal(await page.locator('#target option:checked').textContent(), label);
    assert.equal(page.url(), url + '#ndh30-oratory@' + id);
    await page.reload();
    await page.waitForSelector('#install:enabled');
    assert.equal(await page.inputValue('#target'), id);
    await page.click('#install');
    assert.ok((await page.innerText('#usbName')).includes(label));
    await page.keyboard.press('Escape');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
    assert.ok(file.suggestedFilename().startsWith('AutoDigiEQ-'));
    assert.ok(file.suggestedFilename().endsWith('-' + id + '.dkmod'));
  }
  await page.selectOption('#target', 'optimum-hifi');
  await page.waitForSelector('#install:enabled');
  const response = await page.locator('#curve path').last().getAttribute('d');
  assert.match(await page.innerText('#targetNote'), /10-band fit/);
  assert.equal(page.url(), url + '#ndh30-oratory@optimum-hifi');
  await page.click('#viewTarget');
  assert.match(await page.innerText('#graphLabel'), /Target/i);
  assert.notEqual(await page.locator('#curve path').last().getAttribute('d'), response);
  await page.click('#viewTarget');
  await page.locator('#bass').press('ArrowRight');
  assert.equal(page.url(), url + '#ndh30-oratory@optimum-hifi~0.5,0,0,100');
  await page.reload();
  await page.waitForSelector('#install:enabled');
  assert.equal(await page.inputValue('#bass'), '0.5');
  assert.equal(await page.inputValue('#target'), 'optimum-hifi');
  await capture('target');
  const [target] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  await saveBuild(page, target, tag, 'target');
  assert.match(target.suggestedFilename(), /optimum-hifi-custom.dkmod/);
  await page.click('#install');
  assert.match(await page.innerText('#usbName'), /optimum hifi/);
  await page.keyboard.press('Escape');
  await page.selectOption('#target', 'jm-1');
  await page.waitForSelector('#install:enabled');
  assert.match(await page.innerText('#targetNote'), /Different rig/);
  await page.selectOption('#target', 'harman-oe-2018');
  await page.waitForSelector('#install:enabled');
  await page.click('#reset');
  assert.equal(page.url(), url + '#ndh30-oratory');
  assert.equal(await page.inputValue('#target'), '');
  assert.equal(await page.inputValue('#bass'), '0');
}

async function setFlow(page, tag, url, capture) {
  await page.setViewportSize({ width: 1360, height: 925 });
  await page.goto(url + '#ndh30-oratory');
  await page.waitForSelector('#target:enabled');
  await page.selectOption('#target', 'optimum-hifi');
  await page.waitForSelector('#install:enabled');
  await page.locator('#bass').press('ArrowRight');
  await page.click('#addSet');
  assert.equal(await page.locator('#setList li').count(), 1);
  assert.match(page.url(), /#set\/1\/ndh30-oratory@optimum-hifi~0.5,0,0,100$/);
  await page.click('#editName');
  await page.fill('#alias', 'flat');
  await page.click('#nameForm [type=submit]');
  assert.equal(await page.isVisible('#nameDialog'), true);
  assert.ok((await page.innerText('#nameError')).length);
  await page.fill('#alias', 'mix 30');
  await page.click('#nameForm [type=submit]');
  assert.equal(await page.textContent('#screen'), 'MIX 30');
  const badge = (id) => page.locator('label:has(#radio-' + id + ') .badge').textContent();
  assert.equal(await badge('ndh30-oratory'), 'MIX 30');
  await page.click('#radio-hd650');
  await page.waitForSelector('#addSet:enabled');
  assert.equal(await page.isDisabled('#install'), true);
  assert.equal(await page.isDisabled('#download'), true);
  assert.match(await page.innerText('#included'), /Preview only/);
  await page.locator('#mids').press('ArrowLeft');
  await page.click('#addSet');
  await page.click('#radio-dt770-80');
  await page.waitForSelector('#addSet:enabled');
  await page.click('#addSet');
  assert.equal(await page.locator('#setList li').count(), 3);
  assert.equal(await page.locator('#simPreset option').count(), 4);
  assert.equal(await page.textContent('#addSet'), 'Make first');
  await page.click('#addSet');
  assert.match(await page.textContent('#included'), /3 pairs .*DT77080 first/);
  const chip = (s) => page.locator('#setList button').filter({ hasText: s }).first();
  await chip('MIX 30').click();
  await page.waitForSelector('#install:enabled');
  assert.equal(await page.inputValue('#target'), 'optimum-hifi');
  assert.equal(await page.inputValue('#bass'), '0.5');
  assert.equal(await page.inputValue('#mids'), '0');
  await capture('set');
  await page.click('#screenHelp');
  assert.equal(await page.inputValue('#simPreset'), 'ndh30-oratory');
  await page.locator('#simBass').press('End');
  assert.equal(await page.inputValue('#simBass'), '6');
  assert.match(await page.innerText('#simGain'), /extra cut/);
  await page.selectOption('#simPreset', 'flat');
  assert.equal(await page.isDisabled('#simBass'), true);
  assert.match(await page.innerText('#simGain'), /Flat skips/);
  await page.selectOption('#simPreset', 'hd650');
  assert.equal(await page.isEnabled('#simBass'), true);
  assert.equal(await page.inputValue('#bass'), '0.5');
  await capture('screen');
  const link = page.url();
  assert.match(
    link,
    /#set\/2\/dt770-80\/ndh30-oratory@optimum-hifi~0.5,0,0,100!MIX\+30\/hd650~0,-0.5,0,100$/,
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.copied = text;
        },
      },
    }),
  );
  await page.click('#share');
  assert.equal(await page.evaluate(() => window.copied), link);
  const [before] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  const original = fs.readFileSync(await before.path());
  assert.match(before.suggestedFilename(), /3-headphones\.dkmod/);
  await saveBuild(page, before, tag, 'set');
  await page.reload();
  await page.waitForSelector('#install:enabled');
  assert.equal(page.url(), link);
  assert.equal(await page.textContent('#screen'), 'MIX 30');
  assert.equal(await page.locator('#setList li').count(), 3);
  await chip('HD 650').click();
  await page.waitForSelector('#download:enabled');
  assert.equal(await page.inputValue('#mids'), '-0.5');
  assert.equal(await page.inputValue('#bass'), '0');
  const [after] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  assert.ok(original.equals(fs.readFileSync(await after.path())), 'Set round trip is deterministic');
  await page.click('#install');
  assert.match(await page.innerText('#usbName'), /3 headphones \+ Flat/);
  assert.match(await page.innerText('#usbTune'), /MIX 30.*Neumann/);
  await page.keyboard.press('Escape');
  await cardDialog(page, async (name) => capture('set-' + name));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#change');
  await capture('set-mobile');
  await page.click('[aria-label="Remove DT77080 from set"]');
  assert.equal(await page.locator('#setList li').count(), 2);
  await chip('MIX 30').click();
  await page.waitForSelector('#install:enabled');
  assert.equal(await page.textContent('#screen'), 'MIX 30');
  await page.click('#editName');
  await page.click('#defaultName');
  assert.equal(await page.textContent('#screen'), 'NDH 30');
  await page.click('#change');
  await page.click('#radio-ndh30-ar');
  await page.waitForSelector('#addSet:enabled');
  await page.click('#addSet');
  assert.equal(await page.textContent('#screen'), 'NDH30AR');
  assert.equal(await badge('ndh30-ar'), 'NDH30AR');
  assert.equal(await badge('ndh30-oratory'), 'NDH 30');
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const id of ['hd600', 'dt770-80', 'dt1990-pro', 'mdr-7506']) {
    await page.click('#radio-' + id);
    await page.waitForSelector('#addSet:enabled');
    await page.click('#addSet');
  }
  assert.equal(await page.locator('#setList li').count(), 7);
  const [max] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  await saveBuild(page, max, tag, 'full');
  await capture('set-full');
  await page.fill('#search', 'hd 800 s');
  await page.click('#radio-extra-sennheiser-hd-800-s-oratory1990');
  await page.waitForSelector('#editName:enabled');
  assert.equal(await page.isDisabled('#addSet'), true);
  assert.equal(await page.isDisabled('#install'), true);
  // Match the seven-pair set used for the physical USB master test.
  await page.goto(url + '#set/1/ndh30-oratory/hd650/dt770-80/ndh30-ar/hd600/dt1990-pro/mdr-7506!SONY');
  await page.waitForSelector('#install:enabled');
  assert.equal(await page.inputValue('#simPreset'), 'ndh30-oratory');
  assert.equal(await page.locator('#simPreset option').count(), 8);
  const [reference] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  await saveBuild(page, reference, tag, 'reference-set');
  await capture('reference-set');
  await page.click('#install');
  assert.match(await page.innerText('#usbName'), /7 headphones .* Scroll to review all/);
  assert.equal(await page.getAttribute('#usbTune', 'tabindex'), '0');
  assert.match(await page.innerText('#usbTune'), /SONY .*Sony MDR-7506/i);
  await page.keyboard.press('Escape');
  await page.goto(url + '#set/1/ndh30-oratory!MIX+30');
  await page.waitForFunction(() => document.querySelectorAll('#setList li').length === 1);
  await page.waitForSelector('#install:enabled');
  assert.equal(await badge('ndh30-oratory'), 'MIX 30');
  await page.click('#radio-hd650');
  await page.waitForSelector('#addSet:enabled');
  await page.click('[aria-label="Remove MIX 30 from set"]');
  assert.equal(await page.isVisible('#install'), false);
  assert.equal(await page.isDisabled('#install'), true);
  assert.equal(await page.locator('#setList li').count(), 0);
  assert.equal(await badge('ndh30-oratory'), 'NDH 30');
  assert.equal(page.url(), url);
  await page.goto(url + '#set/1/ndh30-oratory/no-such-profile');
  await page.waitForFunction(() => document.querySelector('#prompt').textContent.includes('in full'));
  assert.equal(await page.isVisible('#install'), false);
  assert.equal(await page.locator('#setList li').count(), 0);
  await page.goto(url + '#ndh30-oratory');
  await page.waitForSelector('#install:enabled');
}

async function exercise(engine, executablePath) {
  const browser = await engine.launch({ executablePath, args: engine === chromium ? ['--mute-audio'] : [] });
  const tag = engine.name();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
    page.setDefaultTimeout(22000);
    await page.addInitScript(() => {
      // No test may request system MIDI, including on a live deployment.
      Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
      if (window.AudioContext) {
        const Base = window.AudioContext;
        window.AudioContext = class extends Base {
          get destination() {
            return (this.sink ??= this.createGain());
          }
        };
      }
    });
    const errors = [];
    page.on('pageerror', (e) => {
      console.log(e.stack || e.message);
      errors.push(e.message);
    });
    page.on('response', (r) => {
      if (r.status() === 404 && r.url() === relativeURL) return;
      if (r.status() >= 400) errors.push(r.url());
    });
    const url = process.env.PUBLIC_URL || 'http://127.0.0.1:' + server.address().port + basePath;
    const capture = async (label) => {
      if (out) await page.screenshot({ path: path.join(out, tag + '-' + label + '.png'), fullPage: true });
    };
    await page.goto(url);

    assert.ok(
      await page.evaluate(() => {
        const ids = Array.from(document.querySelectorAll('[id]'), (n) => n.id);
        return ids.length === new Set(ids).size;
      }),
      'All page elements have unique IDs',
    );
    assert.match(await page.title(), /^AutoDigiEQ for Digikit/);
    assert.equal(await page.textContent('.wordmark .sr'), 'AutoDigiEQ');
    assert.match(await page.textContent('#version'), /^AutoDigiEQ /);
    assert.equal(
      await page.getAttribute('link[rel=canonical]', 'href'),
      'https://cartasiane.github.io/AutoDigiEQ/',
    );
    assert.equal(await page.getByRole('radio').count(), 7);
    assert.equal(await page.getByRole('radio', { checked: true }).count(), 0);
    assert.equal(await page.isVisible('#download'), false);
    assert.equal(await page.isVisible('#install'), false);
    assert.doesNotMatch(await page.innerText('body'), /starter/i);
    await capture('choose');
    await page.click('#radio-ndh30-oratory');
    await page.waitForSelector('#install:enabled');
    await capture('wide');
    await page.setViewportSize({ width: 1280, height: 720 });
    await capture('laptop');
    assert.ok(
      await page.locator('#download').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
      'Download visible at 720p',
    );
    await page.setViewportSize({ width: 1360, height: 1000 });
    assert.equal(await page.getByRole('radio').count(), 7);
    for (const p of bank) {
      await page.locator('#radio-' + p.id).click();
      assert.equal(await page.textContent('#model'), p.name);
      assert.equal(await page.textContent('#screen'), require('../docs/panel.js').label(p));
      assert.equal(page.url(), url + '#' + p.id);
      await page.waitForSelector('#download:enabled');
      assert.ok(!/NaN|Infinity/.test(await page.locator('#curve path').last().getAttribute('d')));
      const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
      assert.ok(file.suggestedFilename().startsWith('AutoDigiEQ-'));
      assert.ok(file.suggestedFilename().endsWith(p.id + '.dkmod'));
      assert.ok(fs.statSync(await file.path()).size > 50000);
      await saveBuild(page, file, tag, p.id);
    }
    await page.reload();
    await page.waitForSelector('#download:enabled');
    assert.equal(await page.textContent('#model'), 'MDR-7506');
    await page.click('#help');
    assert.match(await page.innerText('#guideDialog'), /Install AutoDigiEQ/);
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#guideDialog'), false);
    const search = page.locator('#search');
    for (const [term, n] of [
      ['nDH-30', 2],
      ['80 ohm', 1],
      ['hd 600', 1],
      ['MDR7506', 1],
      ['sony', 1],
      ['missing', 0],
    ]) {
      await search.fill(term);
      assert.equal(await page.getByRole('radio').count(), n, term);
    }
    assert.equal(await page.isVisible('#download'), false);
    await page.click('#clear');
    await search.fill('hd650');
    await search.press('Enter');
    assert.equal(await page.textContent('#model'), 'HD 650');
    await search.fill('');
    await page.locator('#radio-hd650').focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.textContent('#model'), 'HD 600');
    await search.fill('hd 800 s');
    await search.press('Enter');
    await page.waitForSelector('#radio-extra-sennheiser-hd-800-s-oratory1990');
    assert.match(await page.textContent('#catalogStatus'), /profiles/);
    await page.waitForSelector('#radio-extra-sennheiser-hd-800-s-oratory1990:checked');
    const name = await page.textContent('#model');
    assert.equal(name, 'HD 800 S');
    assert.equal(await page.textContent('#screen'), 'HD 800S');
    assert.equal(page.url(), url + '#extra-sennheiser-hd-800-s-oratory1990');
    await page.waitForSelector('#download:enabled');

    const [extra] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
    assert.match(extra.suggestedFilename(), /sennheiser-hd-800-s-oratory1990.dkmod/);
    await page.click('#next');
    assert.match(await page.innerText('#guideDialog'), /Workbench/);
    await page.keyboard.press('Escape');
    await saveBuild(page, extra, tag, 'extra');
    await page.reload();
    await page.waitForSelector('#download:enabled');
    assert.equal(await page.textContent('#model'), name);
    await search.fill('');
    await page.click('#more');
    assert.equal(await page.getByRole('radio').count(), 40);
    await page.click('#all');
    await page.click('#radio-hd600');
    await page.click('[data-color=amber]');
    await page.reload();
    assert.equal(await page.getAttribute('html', 'data-phosphor'), 'amber');
    for (const width of [1024, 820, 751, 750, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        tag + ' overflow ' + width,
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url + '#hd650');
    await page.locator('#change').click();
    await capture('mobile');
    await search.fill('ndh30 oratory');
    await page.locator('#radio-ndh30-oratory').click();
    await page.locator('#download').waitFor();
    assert.equal(await page.textContent('#model'), 'NDH 30');
    await page.waitForSelector('#download:enabled');
    const curve = await page.locator('#curve path').last().getAttribute('d');
    const y = curve.split(' L').map((point) => Number(point.split(',')[1]));
    assert.ok(Math.max(...y) - Math.min(...y) > 40, 'NDH 30 graph must not stay flat');
    assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1);
    assert.equal(await page.getByRole('button', { name: 'Edit the instrument preset name' }).count(), 1);
    assert.match(await page.locator('#fxScreen').getAttribute('aria-label'), /arrow on NDH 30/);
    await capture('picked');
    await targetCurves(page, tag, url, capture);
    await tuningAndPlayback(page, tag, url, capture);
    await usbDialog(page, capture);
    await cardDialog(page, capture);
    assert.equal(await page.isVisible('#fxScreen'), true);
    await setFlow(page, tag, url, capture);
    await page.goto(url + '#dt770-80@harman-oe-2015');
    await page.waitForSelector('#install:enabled');
    assert.match(await page.innerText('#targetNote'), /Estimated from the published EQ/);
    assert.equal(await page.inputValue('#target'), 'harman-oe-2015');
    // A missing measurement can use the published target delta. A network outage cannot.
    await page.route(relativeURL, (route) => route.abort());
    await page.reload();
    await page.waitForSelector('#retry:visible');
    assert.equal(await page.isDisabled('#install'), true);
    assert.equal(await page.isDisabled('#download'), true);
    await page.unroute(relativeURL);
    await page.click('#retry');
    await page.waitForSelector('#install:enabled');
    assert.match(await page.innerText('#targetNote'), /Estimated from the published EQ/);
    await page.goto(url + '#ndh30-oratory@unknown');
    await page.waitForSelector('#retry:visible');
    assert.equal(await page.isDisabled('#install'), true);
    await page.selectOption('#target', '');
    await page.waitForSelector('#install:enabled');
    assert.equal(page.url(), url + '#ndh30-oratory');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
    await page.goto(pathToFileURL(path.join(site, 'index.html')).href + '#hd650');
    assert.equal(await page.textContent('#model'), 'HD 650');
    await page.waitForSelector('#retry');
    assert.equal(await page.isDisabled('#download'), true);
    await page.click('#change');
    assert.equal(await page.locator('#radio-flat').count(), 0);
    await page.goto(url + '#extra-sennheiser-hd-800-s-oratory1990');
    await page.getByText('Preset unavailable.', { exact: false }).first().waitFor();
    assert.equal(await page.isVisible('#download'), false);
    assert.equal(await page.getByRole('radio').count(), 7);
    await page.click('#help');
    assert.match(await page.innerText('#guideDialog'), /USB MIDI/);
    await page.keyboard.press('Escape');
    await page.unroute('https://raw.githubusercontent.com/**');
    await page.click('#radio-hd650');
    await page.waitForSelector('#download:enabled');
    assert.deepEqual(errors, []);
    console.log(tag, 'passed');
  } finally {
    await browser.close();
  }
}

server.listen(0, '127.0.0.1', async () => {
  try {
    await exercise(chromium, process.env.CHROMIUM);
    await exercise(webkit, process.env.WEBKIT);
  } finally {
    server.close();
  }
});
