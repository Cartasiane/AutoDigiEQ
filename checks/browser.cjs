// Run with Playwright installed. No hardware or hosted website required.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const site = path.join(__dirname, '../docs');
const bank = require('../docs/eq.js').studio;
const out = process.env.SCREENSHOTS;
const server = http.createServer((req, res) => {
  if (!req.url.startsWith('/autoeq/')) return res.writeHead(404).end();
  const name = req.url.slice(8) || 'index.html';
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

async function exercise(engine, executablePath) {
  const browser = await engine.launch({ executablePath });
  const tag = engine.name();
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
    page.setDefaultTimeout(22000);
    const errors = [];
    page.on('pageerror', (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    const url = process.env.PUBLIC_URL || 'http://127.0.0.1:' + server.address().port + '/autoeq/';
    const capture = async (label) => {
      if (out) await page.screenshot({ path: path.join(out, tag + '-' + label + '.png'), fullPage: true });
    };
    await page.goto(url);

    await page.waitForSelector('#download:enabled');
    await capture('wide');
    await page.setViewportSize({ width: 1280, height: 720 });
    assert.ok(
      await page.locator('#download').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
      'Download visible at 720p',
    );
    await capture('laptop');
    await page.setViewportSize({ width: 1360, height: 1000 });
    assert.equal(await page.getByRole('radio').count(), 8);
    for (const p of bank) {
      await page.locator('#radio-' + p.id).click();
      assert.equal(await page.textContent('#model'), p.name);
      assert.equal(await page.textContent('#screen'), p.label.join('\n'));
      assert.equal(page.url(), url + '#' + p.id);
      await page.waitForSelector('#download:enabled');
      assert.ok(!/NaN|Infinity/.test(await page.locator('#curve path').last().getAttribute('d')));
      const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
      assert.ok(file.suggestedFilename().endsWith(p.id + '.dkmod'));
      assert.ok(fs.statSync(await file.path()).size > 50000);
      if (out) await file.saveAs(path.join(out, tag + '-' + p.id + '.dkmod'));
    }
    for (const suffix of ['.dkmod', '-dn2.dkm', '-dt2.dkm']) {
      const name = 'downloads/autoeq-starter' + suffix;
      const result = await page.request.get(new URL(name, url).href);
      assert.equal(result.status(), 200);
      assert.deepEqual(await result.body(), fs.readFileSync(path.join(site, name)));
    }
    await page.reload();
    assert.equal(await page.textContent('#model'), 'MDR-7506');
    await page.click('#help');
    assert.match(await page.innerText('dialog'), /mdr-7506.dkmod/);
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('dialog'), false);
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
    assert.equal(await page.textContent('#screen'), 'HD\n800S');
    assert.equal(page.url(), url + '#extra-sennheiser-hd-800-s-oratory1990');
    await page.waitForSelector('#download:enabled');
    await page.uncheck('#studio');
    const [extra] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
    assert.match(extra.suggestedFilename(), /sennheiser-hd-800-s-oratory1990.dkmod/);
    await page.click('#next');
    assert.match(await page.innerText('dialog'), /Workbench/);
    await page.keyboard.press('Escape');
    if (out) await extra.saveAs(path.join(out, tag + '-extra.dkmod'));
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
    await page.goto(url + '#flat');
    await page.locator('#change').click();
    await capture('mobile');
    await search.fill('ndh30 oratory');
    await page.getByRole('radio').click();
    await page.locator('#download').waitFor();
    assert.equal(await page.textContent('#model'), 'NDH 30');
    await page.waitForSelector('#download:enabled');
    const curve = await page.locator('#curve path').last().getAttribute('d');
    const y = curve.split(' L').map((point) => Number(point.split(',')[1]));
    assert.ok(Math.max(...y) - Math.min(...y) > 40, 'NDH 30 graph must not stay flat');
    assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1);
    assert.equal(await page.getByText('Instrument display', { exact: true }).count(), 1);
    assert.equal(await page.locator('.oled').getAttribute('aria-hidden'), null);
    await capture('picked');
    await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
    await page.goto(pathToFileURL(path.join(site, 'index.html')).href + '#hd650');
    assert.equal(await page.textContent('#model'), 'HD 650');
    await page.waitForSelector('#retry');
    assert.equal(await page.isDisabled('#download'), true);
    await page.click('#change');
    await page.click('#radio-flat');
    await page.uncheck('#studio');
    await Promise.all([page.waitForEvent('download'), page.click('#download')]);
    await page.goto(url + '#extra-sennheiser-hd-800-s-oratory1990');
    await page.getByText('Preset unavailable.', { exact: false }).first().waitFor();
    assert.equal(await page.isVisible('#download'), false);
    assert.equal(await page.getByRole('radio').count(), 8);
    await page.click('#help');
    assert.match(await page.innerText('dialog'), /the .dkmod file/);
    await page.keyboard.press('Escape');
    await page.click('#radio-flat');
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
