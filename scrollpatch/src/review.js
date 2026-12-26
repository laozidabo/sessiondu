// The review model is independent of the DOM and keeps both original y axes.
(function () {
  'use strict';

  function groupChanges(segments, gap = 12) {
    const groups = [];
    for (const s of segments) {
      if (s.type === 'equal') continue;
      const a1 = s.a + (s.type === 'insert' ? 0 : s.n);
      const b1 = s.b + (s.type === 'delete' ? 0 : s.n);
      const prev = groups.at(-1);
      // Keep pure insertions/deletions separate across unchanged rows. Otherwise
      // grouping would invent a replacement spanning those unchanged pixels.
      const distance = prev?.type === 'change' && s.type === 'change' ? gap : 0;
      if (prev && s.a - prev.a1 <= distance && s.b - prev.b1 <= distance) {
        prev.a1 = a1;
        prev.b1 = b1;
        prev.x0 = Math.min(prev.x0, s.x0);
        prev.x1 = Math.max(prev.x1, s.x1);
        prev.pixels += s.pixels;
        if (a1 > prev.a0 && b1 > prev.b0) prev.type = 'change';
      } else {
        groups.push({ type: s.type, a0: s.a, a1, b0: s.b, b1,
          x0: s.x0, x1: s.x1, pixels: s.pixels });
      }
    }
    return groups;
  }

  // Each row in the virtual scroll surface is a run of source pixels or a fold.
  // Absolute destination edges avoid seams caused by rounding every run's height.
  function layout(segments, groups, scale, fold) {
    const rows = [], marks = [];
    const context = 64;
    let y = 0, g = -1;
    function add(s, height) {
      const top = Math.round(y);
      y += height;
      const end = Math.round(y);
      rows.push({ ...s, top, end });
      if (s.type === 'equal' || s.type === 'fold') return;
      if (g < 0 || s.a >= groups[g].a1 && s.b >= groups[g].b1) {
        g++;
        marks.push({ top, end });
      } else {
        marks[g].end = end;
      }
    }
    for (const s of segments) {
      if (fold && groups.length && s.type === 'equal' && s.n > 2 * context + 56 / scale) {
        const skip = s.n - 2 * context;
        add({ ...s, n: context }, context * scale);
        add({ type: 'fold', a: s.a + context, b: s.b + context, n: skip }, 36);
        add({ ...s, a: s.a + s.n - context, b: s.b + s.n - context, n: context }, context * scale);
      } else {
        add(s, s.n * scale);
      }
    }
    return { rows, marks, height: Math.round(y) };
  }

  function firstVisible(rows, y) {
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rows[mid].end <= y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  // Mask is in after-image coordinates. Whole insert/delete bands are drawn separately.
  function mask(a, b, segments) {
    const pixels = new Uint8ClampedArray(b.data.length);
    const width = a.width;
    for (const s of segments) {
      if (s.type !== 'change') continue;
      for (let y = 0; y < s.n; y++) {
        let i = ((s.a + y) * width + s.x0) * 4;
        let j = ((s.b + y) * width + s.x0) * 4;
        for (let x = s.x0; x < s.x1; x++, i += 4, j += 4) {
          if (a.data[i] !== b.data[j] || a.data[i+1] !== b.data[j+1] ||
              a.data[i+2] !== b.data[j+2] || a.data[i+3] !== b.data[j+3]) {
            pixels[j] = 252;
            pixels[j+1] = 36;
            pixels[j+2] = 110;
            pixels[j+3] = 200;
          }
        }
      }
    }
    return pixels;
  }

  const api = { groupChanges, layout, firstVisible, mask };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.ScrollReview = api;
})();
