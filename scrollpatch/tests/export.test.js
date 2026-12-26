const { test } = require('node:test');
const assert = require('node:assert/strict');
const { render, markdown } = require('../src/export.js');

const result = {
  width: 800, heightA: 500, heightB: 571, inserted: 72, removed: 1, changed: 10,
  matched: 489, shifted: 358, changedPixels: 45, rawPixels: 231456, aligned: true,
  filename: 'sensitive-input.png',
};
const groups = [
  { type: 'insert', a0: 70, a1: 70, b0: 70, b1: 142, x0: 0, x1: 800, pixels: 57600 },
  { type: 'change', a0: 201, a1: 211, b0: 273, b1: 283, x0: 35, x1: 58, pixels: 45 },
  { type: 'delete', a0: 499, a1: 500, b0: 571, b1: 571, x0: 0, x1: 800, pixels: 800 },
];

test('Markdown preserves both source coordinates, pixel totals and empty gaps', () => {
  const report = markdown(result, groups);
  assert.match(report, /ScrollPatch · 3 changes/);
  assert.match(report, /800 × 500 → 800 × 571 px · Row-aligned/);
  assert.match(report, /1 removed row · 10 edited rows/);
  assert.match(report, /231,456 px in top-aligned diff · 45 px in edited rows/);
  assert.ok(report.includes('| 1 | Added | 70 | [70, 142) | [0, 800) | 57,600 |'));
  assert.ok(report.includes('| 2 | Edited | [201, 211) | [273, 283) | [35, 58) | 45 |'));
  assert.ok(report.includes('| 3 | Removed | [499, 500) | 571 | [0, 800) | 800 |'));
  assert.doesNotMatch(report, /sensitive-input/);
});

test('Markdown distinguishes explicitly selected top alignment from fallback', () => {
  const raw = markdown({ ...result, aligned: false }, groups);
  assert.match(raw, /Top-aligned/);
  assert.doesNotMatch(raw, /too few/);
  const zh = markdown({ ...result, fallback: true }, groups, 'zh');
  assert.match(zh, /匹配不足，已按顶部对齐/);
  assert.match(zh, /3 处变化/);
  assert.ok(zh.includes('| 3 | 删除 |'));
});

test('an exact match needs no table or annotation legend', () => {
  const report = markdown({ ...result, heightB: 500, inserted: 0, removed: 0, changed: 0,
    matched: 500, shifted: 0, changedPixels: 0, rawPixels: 0 }, []);
  assert.match(report, /0 changes/);
  assert.doesNotMatch(report, /\||Coordinates/);
});

test('oversized PNG reports fail before touching the DOM, without truncating Markdown', () => {
  const many = Array(25).fill(groups[0]);
  assert.throws(() => render(null, null, result, many), RangeError);
  assert.match(markdown(result, many), /\| 25 \| Added/);
  for (const height of [9000, 17000]) {
    const large = { ...result, heightA: height, heightB: height };
    const edit = { ...groups[1], a0: 0, b0: 0, a1: height, b1: height };
    assert.throws(() => render(null, null, large, [edit]), RangeError);
  }
});

test('report preserves rows on either side of a gap, including an edit at the bottom', () => {
  const draws = [], captions = [];
  const ctx = {
    beginPath() {}, roundRect() {}, fill() {}, rect() {}, clip() {}, save() {}, restore() {},
    moveTo() {}, lineTo() {}, stroke() {}, strokeRect() {}, fillRect() {},
    measureText: () => ({ width: 100 }),
    fillText: title => captions.push(title),
    drawImage: (img, x, y, w, h, dx, dy, dw, dh) => {
      assert.ok(y >= 0 && y + h <= img.height);
      assert.ok(h > 0 && dh > 0);
      draws.push({ img, y, h, dy });
    },
  };
  const before = { width: 800, height: 500 };
  const after = { width: 800, height: 571 };
  const original = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    const canvas = render(before, after, result, groups);
    assert.ok(canvas.width * canvas.height <= 16000000);
    assert.ok(captions.includes('No matching rows'));
    assert.ok(captions.includes('Removed'));
    const oldContext = draws.find(d => d.img === before && d.y === 70);
    const newContext = draws.find(d => d.img === after && d.y === 142);
    assert.equal(oldContext.dy, newContext.dy);
    assert.ok(draws.some(d => d.img === before && d.y === 499 && d.h === 1));
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
});
