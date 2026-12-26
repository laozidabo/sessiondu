'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { compare } = require('../src/align.js');

// A row can be one flat shade or a list of per-pixel values.
function image(rows, width = 4) {
  const data = new Uint8ClampedArray(rows.length * width * 4);
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      data[i] = Array.isArray(row) ? row[x] : row;
      data[i + 3] = 255;
    }
  });
  return { width, height: rows.length, data };
}

const flat = (n, shade) => Array(n).fill(shade);
const outline = result => result.segments.map(s => [s.type, s.n]);

test('identical images are a single equal segment with no displacement', () => {
  const a = image([9, 8, 7]);
  assert.deepEqual(compare(a, a), {
    segments: [{ type: 'equal', a: 0, b: 0, n: 3, x0: 0, x1: 0, pixels: 0 }],
    matched: 3, inserted: 0, removed: 0, changed: 0,
    changedPixels: 0, rawPixels: 0, shifted: 0, fallback: false
  });
});

test('a new banner and an edited price yield two distinct changes', () => {
  const before = image([1, 2, 3, 4, 5, 6]);
  const after = image([1, ...flat(72, 255), 2, 3, [4, 9, 4, 4], 5, 6]);
  const result = compare(before, after);
  assert.deepEqual(outline(result), [
    ['equal', 1], ['insert', 72], ['equal', 2], ['change', 1], ['equal', 2]
  ]);
  assert.deepEqual(result.segments[3], {
    type: 'change', a: 3, b: 75, n: 1, x0: 1, x1: 2, pixels: 1
  });
  assert.equal(result.inserted, 72);
  assert.equal(result.changedPixels, 1);
  assert.equal(result.shifted, 4);
  assert.equal(result.rawPixels, (5 + 72) * 4);
  const reverse = compare(after, before);
  assert.equal(reverse.removed, 72);
  assert.equal(reverse.inserted, 0);
  assert.equal(reverse.changedPixels, 1);
  assert.equal(reverse.shifted, 4);
});

test('adjacent edits use the least changed pixels to position an insertion', () => {
  const before = image([1, 2, 3, 4]);
  const after = image([1, [2, 2, 9, 2], 8, 8, [9, 3, 3, 3], 4]);
  const result = compare(before, after);
  assert.deepEqual(outline(result), [
    ['equal', 1], ['change', 1], ['insert', 2], ['change', 1], ['equal', 1]
  ]);
  assert.equal(result.changedPixels, 2);
  assert.equal(compare(after, before).changedPixels, 2);
});

test('unchanged height can conceal a simultaneous insertion and deletion', () => {
  const before = image([1, ...flat(30, 2), ...flat(10, 3), 4]);
  const after = image([1, ...flat(10, 5), ...flat(30, 2), 4]);
  const result = compare(before, after);
  assert.deepEqual(outline(result), [
    ['equal', 1], ['insert', 10], ['equal', 30], ['delete', 10], ['equal', 1]
  ]);
  assert.equal(result.shifted, 30);
  assert.equal(result.changedPixels, 0);
  assert.equal(result.rawPixels, 80);
});

test('a single modified glyph on a flat background stays local', () => {
  const pad = flat(100, 0);
  const before = image([...pad, 1, 2, 3, 4, 5, ...pad]);
  const after = image([...pad, 8, 3, 9, 7, 6, ...pad]);
  const result = compare(before, after);
  assert.deepEqual(outline(result), [['equal', 100], ['change', 5], ['equal', 100]]);
  assert.equal(result.changedPixels, 20);
});

test('multiple additions inside repeated whitespace are retained', () => {
  const block = flat(120, 0);
  const before = image([...block, ...flat(40, 1), ...block]);
  const after = image([
    ...block, ...flat(13, 6), ...flat(40, 1), ...flat(10, 3), ...block
  ]);
  assert.deepEqual(outline(compare(before, after)), [
    ['equal', 120], ['insert', 13], ['equal', 40], ['insert', 10], ['equal', 120]
  ]);
});

test('top alignment counts the full raw diff, with surplus rows at the end', () => {
  const result = compare(image([1, 2, 3]), image([9, 1, 2, 3]), { align: false });
  assert.deepEqual(outline(result), [['change', 3], ['insert', 1]]);
  assert.equal(result.rawPixels, 16);
  assert.equal(result.changedPixels, 12);
  assert.equal(result.shifted, 0);
  assert.equal(result.fallback, false);
});

test('with no evidence, fall back to direct comparison', () => {
  const a = image([7, 8, 9]);
  const b = image([20, 21, 22, 23]);
  assert.deepEqual(compare(a, b), { ...compare(a, b, { align: false }), fallback: true });
});

test('RGBA including alpha, unaligned views and union of x extents', () => {
  const a = image([0, 0, 0, 0]);
  const data = new Uint8ClampedArray(a.data.length + 5).subarray(1, a.data.length + 1);
  data.set(a.data);
  data[4 * 5 + 3] = 0;
  data[4 * 11 + 1] = 1;
  data[4 * 11 + 2] = 2;
  const b = { ...a, data };
  const result = compare(a, b);
  assert.deepEqual(result.segments[1], {
    type: 'change', a: 1, b: 1, n: 2, x0: 1, x1: 4, pixels: 2
  });
  assert.equal(result.rawPixels, 2);
});

test('width mismatches, malformed buffers and oversized dimensions fail early', () => {
  const a = image([1]);
  assert.throws(() => compare(a, image([1], 5)), /same width/);
  assert.throws(() => compare(a, { ...a, data: new Uint8Array(3) }), /RGBA/);
  for (const dims of [{ height: 30001 }, { width: 0 }, { height: 1.5 },
                      { width: 4096, height: 4097 }]) {
    assert.throws(() => compare(a, { ...a, ...dims }), RangeError);
  }
});

test('30,000 repeated rows are supported without a full edit matrix', () => {
  const a = image(flat(29999, 1), 1);
  const b = image([...flat(16000, 1), 2, ...flat(13999, 1)], 1);
  assert.deepEqual(outline(compare(a, b)), [['equal', 16000], ['insert', 1], ['equal', 13999]]);
});

// Check the output contract against the original byte arrays independently of
// the alignment strategy. In particular, every row must be accounted for once.
test('seeded inputs preserve every row, pixel count and bounding interval', () => {
  let seed = 73527;
  function pick(n) {
    seed = seed * 16807 % 2147483647;
    return seed % n;
  }
  for (let sample = 0; sample < 250; sample++) {
    const width = 1 + pick(6);
    const generate = () => image(Array.from({ length: 1 + pick(40) }, () =>
      pick(3) ? pick(4) : Array.from({ length: width }, () => pick(4))), width);
    const a = generate();
    const b = generate();
    const result = compare(a, b);
    const diff = (i, j, x) => a.data[4 * (i * width + x)] !== b.data[4 * (j * width + x)];
    let i = 0, j = 0, matched = 0, shifted = 0, pixels = 0, prior;
    for (const s of result.segments) {
      assert.equal(s.a, i);
      assert.equal(s.b, j);
      assert.ok(s.n > 0);
      assert.notEqual(prior, s.type);
      prior = s.type;
      if (s.type === 'insert' || s.type === 'delete') {
        assert.deepEqual([s.x0, s.x1, s.pixels], [0, width, width * s.n]);
        if (s.type === 'insert') j += s.n;
        else i += s.n;
        continue;
      }
      let count = 0, x0 = width, x1 = 0;
      for (let y = 0; y < s.n; y++, i++, j++) {
        const start = count;
        for (let x = 0; x < width; x++) {
          if (diff(i, j, x)) {
            count++;
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x + 1);
          }
        }
        assert.equal(s.type, start === count ? 'equal' : 'change');
        if (start === count) {
          matched++;
          if (i !== j) shifted++;
        }
      }
      assert.deepEqual([s.x0, s.x1, s.pixels], [count ? x0 : 0, x1, count]);
      pixels += count;
    }
    assert.deepEqual([i, j], [a.height, b.height]);
    assert.equal(matched + result.changed + result.removed, a.height);
    assert.equal(matched + result.changed + result.inserted, b.height);
    assert.equal(shifted, result.shifted);
    assert.equal(matched, result.matched);
    assert.equal(pixels, result.changedPixels);
    let raw = 0;
    for (let y = 0; y < Math.max(i, j); y++) {
      for (let x = 0; x < width; x++) if (diff(y, y, x)) raw++;
    }
    assert.equal(raw, result.rawPixels);
  }
});
