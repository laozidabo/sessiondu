// Vertical screenshot alignment. All row and column ranges are half-open.
(function (root) {
  'use strict';

  function pixels(image) {
    const { width, height, data } = image || {};
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
        width < 1 || height < 1 || height > 30000 || width * height > 16777216) {
      throw new RangeError('Expected positive dimensions, at most 30,000 rows and 16,777,216 pixels.');
    }
    if (!ArrayBuffer.isView(data) || data.BYTES_PER_ELEMENT !== 1 ||
        data.byteLength !== 4 * width * height) {
      throw new TypeError('Expected four RGBA bytes per pixel.');
    }
    // Read whole pixels. Endianness does not affect comparisons. ImageData is
    // normally aligned, but a caller may also supply an unaligned byte slice.
    if (data.byteOffset % 4) {
      const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      return new Uint32Array(bytes.slice().buffer);
    }
    return new Uint32Array(data.buffer, data.byteOffset, width * height);
  }

  function rowIds(left, right, width) {
    const known = new Map();
    let serial = 0;
    function index(data) {
      const rows = new Int32Array(data.length / width);
      for (let y = 0; y < rows.length; y++) {
        const start = y * width;
        let key = 0;
        for (let x = 0; x < width; x++) {
          key = Math.imul(key ^ data[start + x], 16777619);
          key ^= key >>> 16;
        }
        const ref = known.get(key);
        if (!ref) {
          known.set(key, { data, start, id: ++serial });
          rows[y] = serial;
          continue;
        }

        // A fingerprint only suggests a match. Check the full row. A collision
        // gets its own ID instead of extending a potentially unbounded bucket.
        let x = 0;
        while (x < width && data[start + x] === ref.data[ref.start + x]) x++;
        rows[y] = x === width ? ref.id : ++serial;
      }
      return rows;
    }
    return [index(left), index(right)];
  }

  // Treat a flat band as one possible landmark, regardless of its height.
  // Repeated bands can still be identified by their immediate surroundings.
  function landmarks(rows, start, end) {
    const runs = [];
    const unique = new Map();
    function record(key, run) {
      unique.set(key, unique.has(key) ? null : run);
    }
    for (let y = start; y < end;) {
      const id = rows[y];
      const at = y++;
      while (y < end && rows[y] === id) y++;
      const run = { at, id, n: y - at };
      runs.push(run);
      record(id, run);
    }
    for (let i = 1; i + 1 < runs.length; i++) {
      const run = runs[i];
      run.context = [runs[i - 1].id, run.id, runs[i + 1].id].join('/');
      record(run.context, run);
    }
    return { runs, unique };
  }

  function anchors(a, b) {
    // Set aside the matching edges before looking for unique interior rows.
    const limit = Math.min(a.length, b.length);
    let head = 0;
    let tail = 0;
    while (head < limit && a[head] === b[head]) head++;
    while (tail < limit - head && a[a.length - tail - 1] === b[b.length - tail - 1]) tail++;

    const result = [];
    if (head) result.push({ a: 0, b: 0, n: head });
    if (head + tail < limit) {
      const left = landmarks(a, head, a.length - tail);
      const right = landmarks(b, head, b.length - tail);
      // The left positions are increasing. Keep a longest increasing
      // subsequence of right positions so the paths never cross.
      const ends = [];
      for (const run of left.runs) {
        const other = (left.unique.get(run.id) && right.unique.get(run.id)) ||
          (left.unique.get(run.context) && right.unique.get(run.context));
        if (!other) continue;
        const x = run.at;
        const y = other.at;
        const n = Math.min(run.n, other.n);
        // A single coincidental scanline (e.g. in a changed glyph) is weak
        // evidence for a shift. Keep isolated anchors for tiny inputs only.
        if (n === 1 && limit > 12 &&
            (x === 0 || y === 0 || a[x - 1] !== b[y - 1]) &&
            (x + 1 >= a.length || y + 1 >= b.length || a[x + 1] !== b[y + 1])) continue;
        let lo = 0;
        let hi = ends.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (ends[mid].b < y) lo = mid + 1;
          else hi = mid;
        }
        ends[lo] = { a: x, b: y, n, prev: ends[lo - 1] };
      }
      const path = [];
      for (let p = ends[ends.length - 1]; p; p = p.prev) path.push(p);
      for (let i = path.length - 1; i >= 0; i--) result.push(path[i]);
    }
    if (tail) result.push({ a: a.length - tail, b: b.length - tail, n: tail });
    return result;
  }

  function compare(before, after, { align = true } = {}) {
    const left = pixels(before);
    const right = pixels(after);
    const { width } = before;
    if (width !== after.width) throw new RangeError('Screenshots must have the same width.');
    const path = align ? anchors(...rowIds(left, right, width)) : [];
    const report = {
      segments: [], matched: 0, inserted: 0, removed: 0, changed: 0,
      changedPixels: 0, rawPixels: 0, shifted: 0,
      fallback: Boolean(align && !path.length)
    };

    function differences(i, j) {
      let count = 0;
      const a = i * width;
      const b = j * width;
      for (let x = 0; x < width; x++) {
        if (left[a + x] !== right[b + x]) count++;
      }
      return count;
    }

    let a = 0;
    let b = 0;
    let last;
    function append(type, n, x0, x1, count) {
      if (last && last.type === type) {
        last.n += n;
        last.x0 = Math.min(last.x0, x0);
        last.x1 = Math.max(last.x1, x1);
        last.pixels += count;
      } else {
        last = { type, a, b, n, x0, x1, pixels: count };
        report.segments.push(last);
      }
      if (type !== 'insert') a += n;
      if (type !== 'delete') b += n;
    }

    function paired(n) {
      for (let y = 0; y < n; y++) {
        const i = a * width;
        const j = b * width;
        let x0 = width;
        let x1 = 0;
        let count = 0;
        for (let x = 0; x < width; x++) {
          if (left[i + x] !== right[j + x]) {
            if (x < x0) x0 = x;
            x1 = x + 1;
            count++;
          }
        }
        if (count) {
          report.changed++;
          report.changedPixels += count;
          append('change', 1, x0, x1, count);
        } else {
          report.matched++;
          if (a !== b) report.shifted++;
          append('equal', 1, 0, 0, 0);
        }
      }
    }

    function gap(heightA, heightB) {
      const common = Math.min(heightA, heightB);
      if (heightA === heightB) {
        paired(common);
        return;
      }
      const extraA = heightA - common;
      const extraB = heightB - common;
      // Use one indel per gap. Moving it up by a row replaces one top-
      // aligned pair with one bottom-aligned pair. Minimize pixel changes
      // without a quadratic edit matrix; break ties toward top alignment.
      let split = common;
      if (path.length) {
        let best = 0;
        let delta = 0;
        for (let i = common - 1; i >= 0; i--) {
          delta += differences(a + i + extraA, b + i + extraB) - differences(a + i, b + i);
          if (delta < best) {
            best = delta;
            split = i;
          }
        }
      }
      paired(split);
      if (extraA) {
        report.removed += extraA;
        append('delete', extraA, 0, width, extraA * width);
      } else {
        report.inserted += extraB;
        append('insert', extraB, 0, width, extraB * width);
      }
      paired(common - split);
    }

    for (const anchor of path) {
      gap(anchor.a - a, anchor.b - b);
      paired(anchor.n);
    }
    gap(before.height - a, after.height - b);

    report.rawPixels = Math.abs(left.length - right.length);
    const common = Math.min(before.height, after.height);
    for (let y = 0; y < common; y++) report.rawPixels += differences(y, y);
    return report;
  }

  root.ScrollAlign = { compare };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ScrollAlign;
})(globalThis);
