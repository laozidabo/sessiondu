// Run with node --max-old-space-size=32 browser/scripts/stress.mjs
// Generate both inputs in memory, keeping only the current chunk and counters.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createScanner } from '../src/core.mjs';

function giantRow() {
  const s = createScanner();
  const head = Buffer.from('{"type":"compacted","payload":{"image_url":"data:image/png;base64,');
  const tail = Buffer.from('"}}\r\n');
  const meta = Buffer.from('{"type":"session_meta","payload":{"title":"測試"}}');
  const block = new Uint8Array(256 * 1024).fill(65);
  const payloadBytes = 1024 ** 3;
  const imageBytes = payloadBytes + "data:image/png;base64,".length;
  s.push(head);
  for (let i = 0; i < payloadBytes; i += block.length) s.push(block);
  s.push(tail);
  s.push(meta); // No final newline.
  const r = s.finish();
  const bytes = head.length + payloadBytes + tail.length;
  assert.equal(r.lines, 2);
  assert.equal(r.bytes, bytes + meta.length);
  assert.equal(r.invalid, 0);

  assert.equal(r.images, 1);
  assert.equal(r.imageBytes, imageBytes);
  assert.deepEqual(r.groups.compacted, { lines: 1, bytes, imageBytes });
  assert.deepEqual(r.groups.metadata, { lines: 1, bytes: meta.length, imageBytes: 0 });
  assert.deepEqual(r.top.map(t => [t.line, t.offset, t.bytes]), [[1, 0, bytes], [2, bytes, meta.length]]);
  return r;
}

function manyRows() {
  const s = createScanner();
  const lines = 200_000;
  const head = Buffer.from('{"type":"user","message":{"content":"');
  const tail = Buffer.from('"}}\n');
  const body = Buffer.alloc(16_384, 'x');
  // Distinct outliers straddle merge boundaries and include the last line.
  const spikes = [1, 128, 129, 2048, 2049, 65536, 65537, 131072, 131073, lines];
  const top = [];
  const peaks = [];
  let total = 0;
  for (let line = 1; line <= lines; line++) {
    const spike = spikes.indexOf(line);
    const n = spike < 0 ? 128 + (line * 173) % 2048 : 4096 + (spike * 7) % 10 * 1024;
    s.push(head);
    s.push(body.subarray(0, n));
    s.push(tail);
    const bytes = head.length + n + tail.length;
    if (spike >= 0) top.push([line, total, bytes]);
    // Direct maxima over the final 2048-line windows, without intermediate merges.
    const window = Math.floor((line - 1) / 2048);
    if (!peaks[window] || peaks[window][1] < bytes) peaks[window] = [line, bytes];
    total += bytes;
  }
  const r = s.finish();
  assert.equal(r.lines, lines);
  assert.equal(r.bytes, total);
  assert.equal(r.invalid, 0);

  assert.deepEqual(r.groups.message, { lines, bytes: total, imageBytes: 0 });
  assert.ok(r.peaks.length <= 128);
  assert.equal(r.span, 2048);
  assert.deepEqual(r.peaks.map(t => [t.line, t.bytes]), peaks);
  assert.deepEqual(r.top.map(t => [t.line, t.offset, t.bytes]), top.sort((a, b) => b[2] - a[2]));
  return r;
}

const start = performance.now();
for (const run of [giantRow, manyRows]) {
  const before = performance.now();
  const r = run();
  const elapsed = (performance.now() - before).toFixed(1);
  console.log('PASS', run.name, r.bytes, 'bytes,', r.lines, 'lines,', r.peaks.length, 'peaks,', elapsed, 'ms');
}
const seconds = ((performance.now() - start) / 1000).toFixed(2);
const rss = (process.resourceUsage().maxRSS / 1024).toFixed(1);
console.log('Total', seconds, 's, process peak RSS', rss, 'MiB');
