import {inspectLine} from './record.mjs';

const TOP = 10;

// Merge adjacent ranges as the record count doubles. Each bar retains the
// exact peak and its location even if every other line in that range is tiny.
function addPeak(r, row) {
  if (r.peaks.length === 128 && row.line > 128 * r.span) {
    const next = [];
    for (let i = 0; i < 128; i += 2) {
      const a = r.peaks[i], b = r.peaks[i + 1];
      next.push(a.bytes >= b.bytes ? a : b);
    }
    r.peaks = next;
    r.span *= 2;
  }
  const idx = Math.floor((row.line - 1) / r.span);
  if (!r.peaks[idx] || row.bytes > r.peaks[idx].bytes) {
    r.peaks[idx] = {line: row.line, bytes: row.bytes, group: row.group};
  }
}

export function createScanner() {
  const groups = Object.fromEntries(['compacted','tool_call','tool_output','message','progress','metadata','other','invalid']
    .map(k => [k, {lines: 0, bytes: 0, imageBytes: 0}]));
  const r = {bytes: 0, lines: 0, images: 0, imageBytes: 0, invalid: 0,
    groups, top: [], span: 1, peaks: []};
  let size = 0, line = inspectLine(), done = false;

  function close(terminated) {
    const bytes = size + Number(terminated);
    const info = line.result();
    if (info.group === 'invalid') r.invalid++;
    const row = {line: ++r.lines, offset: r.bytes, bytes, ...info};
    const group = groups[row.group];
    group.lines++;
    group.bytes += bytes;
    group.imageBytes += row.imageBytes;
    r.bytes += bytes;
    r.images += row.images;
    r.imageBytes += row.imageBytes;
    if (r.top.length < TOP || bytes > r.top[TOP - 1].bytes) {
      r.top.push(row);
      r.top.sort((a,b) => b.bytes - a.bytes || a.line - b.line);
      if (r.top.length > TOP) r.top.pop();
    }
    addPeak(r, row);
    size = 0;
    line = inspectLine();
  }

  return {
    push(chunk) {
      if (done) throw new Error('Scanner is closed');
      if (!(chunk instanceof Uint8Array)) throw new TypeError('Expected Uint8Array');
      let from = 0;
      while (from < chunk.length) {
        const lf = chunk.indexOf(10, from);
        const end = lf === -1 ? chunk.length : lf;
        const part = chunk.subarray(from, end);
        size += part.length;
        line.feed(part);
        if (lf === -1) break;
        close(true);
        from = end + 1;
      }
    },
    finish() {
      if (!done && size) close(false);
      done = true;
      return r;
    }
  };
}

export function markdown(r) {
  const pct = n => (100 * n / (r.bytes || 1)).toFixed(1) + '%';
  return [
    '## sessiondu · Browser disk profile', '',
    `- ${r.bytes} bytes across ${r.lines} physical lines (including line endings)`,
    `- ${r.images} inline image occurrences · ${r.imageBytes} encoded bytes (${pct(r.imageBytes)} of file, included in the rows below)`,
    `- ${r.invalid} invalid lines`, '',
    '| Category | Lines | Bytes | Share | Image bytes |', '|---|---:|---:|---:|---:|',
    ...Object.entries(r.groups).filter(([,g]) => g.lines).sort((a,b) => b[1].bytes - a[1].bytes)
      .map(([k,g]) => `| ${k} | ${g.lines} | ${g.bytes} | ${pct(g.bytes)} | ${g.imageBytes} |`), '',
    '### Largest lines', '',
    '| Line | Offset (0-based) | Category | Bytes | Image bytes |', '|---:|---:|---|---:|---:|',
    ...r.top.map(t => `| ${t.line} | ${t.offset} | ${t.group} | ${t.bytes} | ${t.imageBytes} |`), '',
    'Categories and image payloads are inferred from field names. Image bytes include data URI headers and repeated occurrences. No transcript or path included.', ''
  ].join('\n');
}
