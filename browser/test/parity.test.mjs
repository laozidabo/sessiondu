import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { createScanner } from '../src/core.mjs';

// The CLI implementation is the reference. Pipe identical raw bytes so CRLF,
// malformed UTF-8 and JSON escapes survive on every platform.
function pythonScan(input) {
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const program = [
    'import json, sys',
    'from sessiondu.scan import scan',
    'print(json.dumps(scan(sys.stdin.buffer, top=10)))',
  ].join('\n');
  const result = spawnSync(python, ['-B', '-c', program], {
    cwd: new URL('../../', import.meta.url), input, encoding: 'utf8',
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function compare(input, widths) {
  const expected = pythonScan(input);
  for (const width of widths) {
    const scanner = createScanner();
    for (let i = 0; i < input.length; i += width) {
      scanner.push(input.subarray(i, i + width));
    }
    const r = scanner.finish();
    const categories = {};
    for (const [key, { bytes, lines }] of Object.entries(r.groups)) {
      if (lines) categories[key] = { bytes, lines };
    }
    const largest = r.top.map(({ line, offset, bytes, group }) =>
      ({ line, offset, bytes, category: group }));
    assert.deepEqual({
      bytes: r.bytes, lines: r.lines, categories, largest, image_bytes: r.imageBytes,
    }, expected, 'input chunk size ' + width);
  }
  return expected;
}

test('Codex and Claude records agree with Python across all categories and the top ten', () => {
  const image = 'data:image/png;base64,QQ==';
  const input = Buffer.from([
    { type: 'session_meta' },
    { type: 'event_msg', payload: { type: 'token_count' } },
    { type: 'event_msg', payload: { type: 'task_started' } },
    { type: 'compacted', payload: { replacement_history: [{ image_url: image }] } },
    { payload: { type: 'function_call' }, type: 'response_item' },
    { type: 'response_item', payload: { type: 'function_call_output', output: '{"type":"message"}' } },
    { type: 'response_item', payload: { type: 'message', content: [{ type: 'tool_result' }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use' }] } },
    { message: { content: [{ type: 'tool_use' }, { type: 'tool_result' }] }, type: 'user' },
    { type: 'user', message: { content: [{ type: 'image', source: {
      data: 'QUJD', type: 'base64', media_type: 'image/jpeg',
    } }] } },
    { subtype: 'compact_boundary', type: 'system' },
    { type: 'future_record', image_url: { url: image } },
    { type: 'progress', data: { type: 'tool_result' } },
    { type: 'progress', data: { type: 'tool_result' } },
  ].map(row => JSON.stringify(row)).join('\r\n') + '\r\n[1,]\n\nnull');
  const r = compare(input, [1, 7, 64, input.length]);
  assert.equal(Object.keys(r.categories).length, 8);
  assert.equal(r.largest.length, 10);
  assert.equal(r.image_bytes, 2 * Buffer.byteLength(image) + 4);
});

test('split JSON escapes and UTF-8 retain raw image URI lengths and offsets', () => {
  const uri = 'data:im\\u0061ge\\/png;base64,AA\\/+A';
  const row = '{"\\u0074ype":"user","i\\u006dage_url":"' + uri + '","text":' +
    JSON.stringify('海 🌊 "quoted" \\ newline\n') + '}\r\n';
  const input = Buffer.from(row + '{"type":"assistant","url":"' + uri + '"}');
  const r = compare(input, [1, 2, 3, 5, 13, input.length]);
  assert.equal(r.image_bytes, Buffer.byteLength(uri));
  assert.equal(r.categories.message.lines, 2);
});

test('malformed large rows discard image counts and resume at the next LF', () => {
  const data = 'A'.repeat(300_000);
  const input = Buffer.concat([
    Buffer.from('{"image_url":"data:image/png;base64,AAAA","text":"' + data + '\n'),
    Buffer.from('{"type":"user","bad":"'),
    Buffer.from([0xff]),
    Buffer.from('"}\r\n'),
    Buffer.from('{"type":"message","text":"\\z"}\n'),
    Buffer.from('{"payload":{"image_url":"data:image/png;base64,' + data + '"},"type":"compacted"}\n'),
    Buffer.from('{"type":"turn_context"}'),
  ]);
  const r = compare(input, [127, 65536, 262144, input.length]);
  assert.equal(r.categories.invalid.lines, 3);
  assert.equal(r.categories.metadata.lines, 1);
  assert.equal(r.image_bytes, 'data:image/png;base64,'.length + data.length);
});

test('depth, scalar limits and grammar failures recover on the next line', () => {
  const input = Buffer.from([
    '['.repeat(128) + '0' + ']'.repeat(128),
    '['.repeat(129) + '0' + ']'.repeat(129),
    '1'.repeat(4096), '1'.repeat(4097), 'null', 'true', '-1.34e+2',
    '01', '[,]', '{"x":}', '{"x":5,}', '{"x" 2}', 'false true',
    '{"x":"x\u0000"}', '{"x":"\\u00z0"}', '{"type":"assistant"}'
  ].join('\n'));
  const r = compare(input, [1, 97, 4096, input.length]);
  assert.equal(r.categories.invalid.lines, 10);
  assert.equal(r.categories.message.lines, 1);
});
