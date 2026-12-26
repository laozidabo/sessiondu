# ScrollPatch

**Spot the price change under a new banner.** Compare two long screenshots, line up the parts that moved, and export a short visual review.

[Download the offline app](https://github.com/laozidabo/sessiondu/raw/refs/heads/main/scrollpatch/ScrollPatch.html) · [Example PNG](docs/report.png) · [Markdown report](docs/report.md) · [简体中文](README.zh-CN.md)

![ScrollPatch aligns a hiking page after a banner is added. The price and mileage changes are marked in orange.](docs/review.png)

## Try it in 30 seconds

Save [ScrollPatch.html](ScrollPatch.html) and open it in a modern browser. If GitHub shows source, use **Download raw file**. The app works offline without an account, build step or local server.

1. In the sample, select **Top aligned**. A 72 px banner pushes the entire page down. The pink overlay shows how much of the page now differs at the same coordinates.
2. Switch to **Shift-aware** and choose **Fold unchanged**. The price changes from **$240 to $285**, and the hike changes from **8.4 to 9.2 miles**.
3. Drop two screenshots of your own, or paste them in order. **J** and **K** jump between changes. The eye highlights individual edited pixels on the right. Click the zoom percentage to fit both images.
4. **Export PNG** creates a compact before/after sheet. **Copy Markdown** gives you a table with source coordinates. If the browser blocks clipboard access, the app saves a Markdown file.

Both screenshots must be **the same width**. Different heights are fine. For best results, use still PNGs captured with the same viewport, browser, fonts and scale.

## What the numbers mean

In the [included example](src/demo.js), the original is 800 × 1,900 and the revision is 800 × 1,972. These are actual counts from one Chromium run. Font rendering can change them on other machines.

| Measurement | Pixels |
| --- | ---: |
| Compared from the top, including the extra height | 872,276 |
| New banner, 800 × 72 | 57,600 |
| Price and distance edits after alignment | 2,331 |
| All differences after alignment, including the banner | **59,931** |

The review keeps 1,726 identical rows that moved out of the change count. It still shows the inserted banner. [Inspect the JSON](docs/report.json) or [see how rows are matched](docs/alignment.md).

## Use with Playwright

The browser app has **zero runtime dependencies**. The optional command line tool uses Node.js 22+ and a local Playwright Chromium installation. From the repository root, run the following. Skip the two install commands if these tools are already available.

```sh
cd scrollpatch
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node scripts/compare.mjs before.png after.png --out review
```

The CLI writes Markdown to stdout. A new output directory also gets `report.md`, `report.json` and, within the size limits, `report.png`. Existing directories are never overwritten. Use `--lang zh` for Chinese, `--top` for a direct comparison, or `CHROMIUM_PATH` to select an installed browser.

Use `--check` in a test job to exit **1** on any pixel difference, including insertions or removals. An exact match exits **0**. Errors exit **2**. Without this flag, successful comparisons always exit **0**.

## Limits and privacy

- ScrollPatch matches **exact horizontal rows**. It cannot infer intent. Repeating patterns, lossy JPEGs, font changes, horizontal motion and responsive reflow can make the alignment ambiguous. Check the top-aligned view when in doubt.
- Inputs can be PNG, JPEG or WebP. Each image must be at most 8,192 pixels wide, 30,000 pixels tall and 16,777,216 pixels in total. Available device memory may impose a lower limit.
- The app processes images in the current tab. It has no analytics, upload endpoint or persistent image storage. The PNG report includes nearby screenshot content. Inspect it before sharing. Markdown and JSON omit file names and source image data.
- PNG reports are limited to 24 change groups, 14,000 pixels in height and 16 million pixels in total. Larger reviews retain the complete Markdown report.

## Develop

Open `index.html` directly to work on the modular source. From this directory, use Node.js 22+ for the tests and portable build.

```sh
node --test
node scripts/build.mjs
# Optional, with Playwright and Chromium installed
node scripts/check-browser.mjs
node scripts/check-browser.mjs ScrollPatch.html
```

The build regenerates the checked-in single file from the local source and embeds script hashes. Please include a synthetic reproduction and the expected before/after coordinates when reporting a mismatch. Avoid posting private screenshots.

[MIT license](LICENSE)
