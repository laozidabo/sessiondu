// Optional browser check. Run with node scripts/check-browser.mjs [path-to-html].
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const input = process.argv[2];
const target = !input ? new URL('../index.html', import.meta.url)
  : input.startsWith('file:') ? new URL(input) : pathToFileURL(input);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

try {
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block', locale:'en-US' });
  const remote = [];
  context.on('request', req => {
    if (/^https?:/i.test(req.url())) remote.push(req.url());
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('websocket', socket => remote.push(socket.url()));
  // A CSP denial can happen before the browser emits a request.
  await page.addInitScript(() => {
    window.blockedRequests = [];
    window.addEventListener('securitypolicyviolation', e => {
      if (/^(https?|wss?):/i.test(e.blockedURI)) window.blockedRequests.push(e.blockedURI);
    });
  });
  await page.goto(target.href);
  const { forward, reverse, same } = await page.evaluate(async () => {
    const [a, b] = ScrollDemo.create();
    const pixels = canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const before = pixels(a), after = pixels(b);
    let banner;

    async function check(left, right, first, second, lang) {
      const result = {
        ...ScrollAlign.compare(first, second), aligned: true, width: first.width,
        heightA: first.height, heightB: second.height,
      };
      const groups = ScrollReview.groupChanges(result.segments);
      const report = ScrollExport.render(left, right, result, groups, lang);
      const png = await new Promise(resolve => report.toBlob(resolve, 'image/png'));
      if (png?.type !== 'image/png') throw new Error('PNG encoding failed');

      // Decode the actual PNG. The announcement's background should switch
      // columns when the comparison is reversed, and disappear for equal inputs.
      const bitmap = await createImageBitmap(png);
      const decoded = document.createElement('canvas');
      decoded.width = bitmap.width;
      decoded.height = bitmap.height;
      decoded.getContext('2d').drawImage(bitmap, 0, 0);
      bitmap.close();
      const output = new Uint32Array(pixels(decoded).data.buffer);
      if (banner === undefined) banner = new Uint32Array(after.data.buffer)[groups[0].b0 * after.width];
      const hits = [0, 0];
      for (let i = 0; i < output.length; i++) {
        if (output[i] === banner) hits[Number(i % decoded.width >= decoded.width / 2)]++;
      }
      return {
        hits, types: groups.map(g => g.type), rows: [result.inserted, result.removed],
        raw: result.rawPixels, edited: result.changedPixels, shifted: result.shifted,
        markdown: ScrollExport.markdown(result, groups, lang),
      };
    }
    return {
      forward: await check(a, b, before, after, 'en'),
      reverse: await check(b, a, after, before, 'zh'),
      same: await check(a, a, before, before, 'en'),
    };
  });

  assert.deepEqual(forward.types, ['insert', 'change', 'change']);
  assert.deepEqual(forward.rows, [72, 0]);
  assert.ok(forward.raw > forward.edited && forward.edited > 0 && forward.shifted > 0);
  assert.ok(forward.hits[1] > 30000 && forward.hits[0] < 100, 'expected a visible banner on the right');
  assert.match(forward.markdown, /3 changes/);

  assert.deepEqual(reverse.types, ['delete', 'change', 'change']);
  assert.deepEqual(reverse.rows, [0, 72]);
  assert.equal(reverse.edited, forward.edited);
  assert.ok(reverse.hits[0] > 30000 && reverse.hits[1] < 100, 'expected a visible banner on the left');
  assert.match(reverse.markdown, /3 处变化/);
  assert.match(reverse.markdown, /删除 72 行/);

  assert.deepEqual(same.types, []);
  assert.deepEqual(same.rows, [0, 0]);
  assert.deepEqual([same.raw, same.edited, same.shifted], [0, 0, 0]);
  assert.deepEqual(same.hits, [0, 0]);
  assert.match(same.markdown, /0 changes/);
  const click = id => page.locator('#' + id).click();
  const current = () => page.locator('.change[aria-current=true]');
  const count = () => page.locator('#changes > .change').count();
  page.setDefaultTimeout(5000);
  assert.equal(await count(), 3);
  await click('next');
  assert.match(await current().innerText(), /Modified/);
  await click('fold');
  assert.equal(await page.locator('#fold').getAttribute('aria-pressed'), 'true');
  await click('plus');
  assert.ok(await page.locator('#scroll').evaluate(node => node.scrollLeft > 0));
  await click('zoom');
  await click('raw');
  assert.equal(await page.locator('#mask').getAttribute('aria-pressed'), 'true');
  await click('aligned');
  await click('swap');
  assert.match(await current().innerText(), /Removed/);
  await click('language');
  assert.match(await current().innerText(), /删除/);
  const pending = page.waitForEvent('download');
  await click('save');
  const file = await pending;
  assert.equal(file.suggestedFilename(), 'scrollpatch.png');
  assert.equal(await file.failure(), null);
  await click('language');
  await click('clear');
  assert.equal(await page.locator('#view').getAttribute('width'), '0');
  assert.equal(await page.locator('#label0').innerText(), '');

  // Dispatch back-to-back paste events without waiting for the first decode.
  await page.evaluate(async () => {
    const files = await Promise.all(ScrollDemo.create().map(async (canvas, i) =>
      new File([await new Promise(resolve => canvas.toBlob(resolve))], i + '.png', {type:'image/png'})));
    for (const file of files) {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(file);
      window.dispatchEvent(new ClipboardEvent('paste', {clipboardData}));
    }
  });
  await page.waitForFunction(() => document.querySelectorAll('#changes > .change').length === 3);
  assert.match(await current().innerText(), /Added/);
  const inputs = await page.evaluate(() => [24, 32].map(width => {
    const c = document.createElement('canvas');
    c.width = width;
    return c.toDataURL().split(',')[1];
  }));
  const png = (i, name) => ({name, mimeType:'image/png', buffer:Buffer.from(inputs[i],'base64')});
  const upload = files => page.locator('#input').setInputFiles(files);
  await upload([png(0,'one.png'), png(1,'two.png')]);
  await page.getByText('Widths differ', {exact:true}).waitFor();
  assert.equal(await page.locator('#save').isDisabled(), true);
  await upload([png(0,'one.png'),png(0,'two.png')]);
  await page.getByText('No pixel differences', {exact:true}).first().waitFor();
  assert.equal(await page.locator('#input').evaluate(el => el.files.length),0);
  await click('demo');
  for (const width of [320, 390, 768, 865, 1200]) {
    await page.setViewportSize({width, height:800});
    assert.equal(await page.locator('.toolbar').evaluate(el => el.scrollWidth <= el.clientWidth),true);
    if (width === 390) {
      await click('menu');
      await click('swap');
      await click('forward');
      assert.match(await page.locator('#position').innerText(), /2 \/ 3/);
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS  UI controls, PNG download, double paste, width mismatch, clearing and mobile layout');
  const denied = await page.evaluate(() => window.blockedRequests);
  assert.deepEqual([...remote, ...denied], []);
  console.log('PASS  Offline comparison, reverse, identical inputs, PNG round-trip and bilingual Markdown');
} finally {
  await browser.close();
}
