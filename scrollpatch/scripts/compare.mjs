#!/usr/bin/env node
// No web server or CDN. The browser runs the same comparison modules as index.html.
import { lstat, mkdir, open, rmdir, unlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const require = createRequire(import.meta.url);
const help = `Usage: node scripts/compare.mjs BEFORE AFTER [--out DIR] [--lang zh|en] [--top] [--check]

Compare two equal-width local PNG, JPEG or WebP files. Print Markdown to stdout.
Requires Node 22+, Playwright and Chromium. Set CHROMIUM_PATH for a custom browser.

  --out DIR    Create a new directory under an existing parent for report.md,
               report.json and report.png. Large reports omit the PNG.
  --lang LANG  Choose en (default) or zh for the Markdown and PNG.
  --top        Compare from the top without aligning shifted rows.
  --check      Exit 1 when pixels differ. Otherwise a successful run exits 0.
  --help       Show this help. Errors exit 2.

The PNG contains screenshot excerpts. Review it before sharing.`;

function localPath(path) {
  if (!path || /^[a-z][a-z\d+.-]*:\/\//i.test(path) || /^[\\/]{2}/.test(path)) {
    throw new Error('Expected a local filesystem path.');
  }
  return resolve(path);
}

async function compare(files, options) {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    throw new Error('This optional CLI requires a local Playwright installation.');
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
    await context.route('**/*', route => route.abort());
    const page = await context.newPage();
    await page.setContent(`<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'unsafe-inline'; img-src blob:">
      <input type="file" multiple>`);
    for (const name of ['align', 'review', 'export']) {
      await page.addScriptTag({ path: fileURLToPath(new URL(`../src/${name}.js`, import.meta.url)) });
    }
    await page.locator('input').setInputFiles(files);
    return await page.evaluate(async ({ lang, align, includePng }) => {
      async function decode(file) {
        const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        const magic = String.fromCharCode(...head);
        if (!magic.startsWith('\x89PNG\r\n\x1a\n') && !magic.startsWith('\xff\xd8\xff') &&
            !(magic.startsWith('RIFF') && magic.slice(8) === 'WEBP')) {
          throw new Error('Expected PNG, JPEG or WebP image data.');
        }
        const url = URL.createObjectURL(file);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          const { naturalWidth: w, naturalHeight: h } = image;
          if (!w || !h || w > 8192 || h > 30000 || w * h > 16777216) {
            throw new Error('Each image must fit 8192 px wide, 30000 px high and 16777216 pixels.');
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(image, 0, 0);
          return { canvas, pixels: ctx.getImageData(0, 0, w, h) };
        } finally {
          URL.revokeObjectURL(url);
        }
      }

      const [left, right] = document.querySelector('input').files;
      const a = await decode(left), b = await decode(right);
      const { segments, ...stats } = ScrollAlign.compare(a.pixels, b.pixels, { align });
      const groups = ScrollReview.groupChanges(segments);
      const width = a.canvas.width;
      const report = {
        version: 1, coordinates: 'zero-based half-open', width,
        heightA: a.canvas.height, heightB: b.canvas.height, aligned: align, ...stats,
        flaggedPixels: stats.changedPixels + width * (stats.inserted + stats.removed), groups,
      };
      const markdown = ScrollExport.markdown(report, groups, lang) + '\n';
      let png;
      if (includePng) {
        try {
          const canvas = ScrollExport.render(a.canvas, b.canvas, report, groups, lang);
          const url = canvas.toDataURL('image/png');
          if (!url.startsWith('data:image/png;base64,')) throw new Error('PNG encoding failed.');
          png = url.split(',')[1];
        } catch (error) {
          if (!(error instanceof RangeError && error.message.startsWith('PNG report exceeds'))) throw error;
        }
      }
      return { markdown, report, png };
    }, options);
  } finally {
    await browser.close();
  }
}

async function save(dir, { report, markdown, png }) {
  // Exclusive creation protects existing output, even between concurrent runs.
  // On write errors remove only the files this process successfully created.
  const files = [['report.md', markdown], ['report.json', JSON.stringify(report, null, 2) + '\n']];
  if (png) files.push(['report.png', Buffer.from(png, 'base64')]);
  const created = [];
  await mkdir(dir, { mode: 0o700 });
  try {
    for (const [name, data] of files) {
      const path = join(dir, name);
      const handle = await open(path, 'wx', 0o600);
      created.push(path);
      try { await handle.writeFile(data); } finally { await handle.close(); }
    }
  } catch (error) {
    await Promise.allSettled(created.map(path => unlink(path)));
    await rmdir(dir).catch(() => {});
    throw error;
  }
  if (!png) console.error('ScrollPatch: report too large for PNG. Full Markdown and JSON were saved.');
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' }, out: { type: 'string' },
      lang: { type: 'string', default: 'en' }, check: { type: 'boolean' }, top: { type: 'boolean' },
    },
  });
  if (values.help) return console.log(help);
  if (positionals.length !== 2) throw new Error('Expected two local images. See --help.');
  if (!['en', 'zh'].includes(values.lang)) throw new Error('--lang must be en or zh.');
  const files = positionals.map(localPath);
  const out = values.out === undefined ? null : localPath(values.out);
  for (const path of files) {
    if (!/\.(png|jpe?g|webp)$/i.test(path) || !(await lstat(path)).isFile()) {
      throw new Error('Expected regular .png, .jpg, .jpeg or .webp files.');
    }
  }
  const result = await compare(files, { lang: values.lang, align: !values.top, includePng: !!out });
  if (out) await save(out, result);
  process.stdout.write(result.markdown);
  if (values.check && result.report.rawPixels > 0) process.exitCode = 1;
}

main().catch(error => {
  const message = error.code === 'EEXIST' ? '--out must name a new directory. Nothing was overwritten.'
    : error.message.split('\n')[0];
  console.error('ScrollPatch:', message);
  process.exitCode = 2;
});
