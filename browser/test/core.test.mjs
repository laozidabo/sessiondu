import test from 'node:test';
import assert from 'node:assert/strict';
import {createScanner, markdown} from '../src/core.mjs';

const {stringify} = JSON;
const uri = 'data:image/png;base64,';
const image = data => ({type: 'input_image', image_url: uri + data});
const compact = (...content) => ({
  type: 'compacted',
  payload: {replacement_history: [{type: 'message', role: 'user', content}]}
});
const reply = (type, output) => ({type: 'response_item', payload: {type, output}});

function scan(input, width = Infinity) {
  const bytes = Buffer.from(input);
  const scanner = createScanner();
  for (let i = 0; i < bytes.length; i += width) {
    scanner.push(bytes.subarray(i, i + width));
  }
  return scanner.finish();
}

// Compare to the source bytes directly, independently of the scanner's framing.
function checkLines(result, records) {
  let offset = 0;
  const rows = records.map(([raw, group], i) => {
    const row = {line: i + 1, offset, bytes: Buffer.byteLength(raw), group};
    offset += row.bytes;
    return row;
  });
  assert.equal(result.lines, rows.length);
  assert.equal(result.bytes, offset);
  for (const [key, group] of Object.entries(result.groups)) {
    const matching = rows.filter(row => row.group === key);
    assert.equal(group.lines, matching.length, key);
    assert.equal(group.bytes, matching.reduce((n, row) => n + row.bytes, 0), key);
  }
  const top = rows.sort((a, b) => b.bytes - a.bytes || a.line - b.line).slice(0, 10);
  assert.deepEqual(result.top.map(({line, offset, bytes, group}) =>
    ({line, offset, bytes, group})), top);
}

test('empty input and empty chunks do not create records', () => {
  const s = createScanner();
  s.push(new Uint8Array());
  checkLines(s.finish(), []);
  checkLines(scan('{}\n'), [['{}\n', 'other']]);
});

test('byte offsets include multibyte characters, delimiters, and a final bare line', () => {
  const records = [
    [stringify({type: 'session_meta', title: '測試 🌲'}) + '\r\n', 'metadata'],
    ['\n', 'invalid'],
    [' \t\r\n', 'invalid'],
    [stringify(reply('message', 'line\n\"two\"')) + '\n', 'message'],
    [stringify(reply('function_call_output', '🛠')), 'tool_output']
  ];
  const input = records.map(([raw]) => raw).join('');
  const expected = scan(input);
  checkLines(expected, records);
  assert.equal(expected.invalid, 2);

  for (const width of [1, 2, 3, 7, 13, 64]) {
    assert.deepEqual(scan(input, width), expected, 'chunk width ' + width);
  }
});

test('top 10 retains the first ties even when a new maximum arrives at EOF', () => {
  const records = Array.from({length: 20}, () => ['{}\n', 'other']);
  records.push([stringify({longer: true}), 'other']);
  checkLines(scan(records.map(([raw]) => raw).join(''), 7), records);
});

test('Codex compacted history counts each inline image once, including padding', () => {
  const input = stringify(compact(image('QUJD'), image('TQ=='), image('AA+/AA=='))) + '\n';
  const expected = scan(input);
  checkLines(expected, [[input, 'compacted']]);
  assert.equal(expected.images, 3);
  assert.equal(expected.imageBytes, 16 + uri.length * 3);
  assert.equal(expected.top[0].images, 3);
  assert.equal(expected.top[0].imageBytes, 16 + uri.length * 3);
  // Exercise every possible cut, including inside field names, prefixes and payloads.
  const bytes = new TextEncoder().encode(input);
  for (let cut = 0; cut <= bytes.length; cut++) {
    const s = createScanner();
    s.push(bytes.subarray(0, cut));
    s.push(bytes.subarray(cut));
    assert.deepEqual(s.finish(), expected, 'cut ' + cut);
  }
});

test('Claude tool result includes image source data independent of key order', () => {
  const content = [
    {type: 'image', source: {data: 'aGVsbG8=', media_type: 'image/png', type: 'base64'}},
    {type: 'image', source: {type: 'base64', media_type: 'image/png', data: 'QQ=='}},
    {type: 'document', source: {type: 'base64', media_type: 'application/pdf', data: 'QQ=='}}
  ];
  const message = {role: 'user', content: [{type: 'tool_result', content}]};
  const input = stringify({type: 'user', message});
  const r = scan(input, 3);
  checkLines(r, [[input, 'tool_output']]);
  assert.equal(r.images, 2);
  assert.equal(r.imageBytes, 12);
});

test('quoted JSON snippets and unrelated fields cannot impersonate a real image or type', () => {
  const input = stringify({
    type: 'response_item',
    payload: {
      type: 'message',
      content: [{type: 'input_text', text: stringify(compact(image('QUJD')))}],
      example: uri + 'QUJD',
      image_url: 'https://example.invalid/logo.png'
    }
  });
  const r = scan(input, 1);
  checkLines(r, [[input, 'message']]);
  assert.equal(r.images, 0);
  assert.equal(r.imageBytes, 0);
});

test('a broken record cannot carry a partial image into the next one', () => {
  const records = [
    ['{"image_url":"' + uri + 'TQ==\n', 'invalid'],
    [stringify(compact(image('QUJD'))) + '\n', 'compacted'],
    ['{"type":"compacted"', 'invalid']
  ];
  const r = scan(records.map(([raw]) => raw).join(''), 5);
  checkLines(r, records);
  assert.equal(r.invalid, 2);
  assert.equal(r.images, 1);
  assert.equal(r.imageBytes, 4 + uri.length);
});

test('JSON checks continue across 64 KiB boundaries', () => {
  const padded = '{' + ' '.repeat(65535);
  const atLimit = scan(padded, 1023);
  assert.equal(atLimit.invalid, 1);

  const overLimit = scan(padded + '}', 1024);
  assert.equal(overLimit.invalid, 0);
  assert.equal(scan(padded + "xx").invalid, 1);
});

test('large records work with a reused input buffer, then validation resumes', () => {
  const s = createScanner();
  const prefix = '{"type":"compacted","payload":{"image_url":"' + uri;
  const suffix = '"}}\r\n';
  const chunk = new Uint8Array(8192);
  const count = 512;
  s.push(Buffer.from(prefix));
  for (let i = 0; i < count; i++) {
    chunk.fill(65);  // 'A'
    s.push(chunk);
    chunk.fill(10);
  }
  s.push(Buffer.from(suffix + 'bad\n{}'));
  const r = s.finish();
  const size = prefix.length + chunk.length * count + suffix.length;
  assert.equal(r.bytes, size + 6);
  assert.equal(r.lines, 3);

  assert.equal(r.invalid, 1);
  assert.equal(r.top[0].group, 'compacted');
  assert.equal(r.top[0].bytes, size);
  assert.equal(r.top[1].offset, size);
  assert.equal(r.top[2].offset, size + 4);
  assert.equal(r.images, 1);
  assert.equal(r.imageBytes, count * chunk.length + uri.length);
});

test('summary and issue report never reflect raw values, arbitrary keys or parse errors', () => {
  const secret = 'NEVER_ECHO_931ae2';
  const raw = [
    stringify({type: secret, [secret]: '/private/' + secret}),
    stringify(reply('function_call_output', '</script>' + secret)),
    stringify({type: '__proto__', constructor: secret}),
    stringify({type: 'session_meta', payload: {cwd: secret}}),
    stringify({type: 'compacted', payload: {text: secret.repeat(5000)}}),
    secret + ' is malformed'
  ].join('\n');
  const r = scan(raw, 317);
  assert.equal(r.lines, 6);
  assert.equal(r.invalid, 1);

  const md = markdown(r);
  assert.equal(typeof md, 'string');
  assert.ok(md.length > 0);
  for (const output of [stringify(r), md]) {
    assert.doesNotMatch(output, /NEVER_ECHO|931ae2|__proto__|<\/script>|\/private/);
  }
});

test('only image_url and image_url.url include data URIs', () => {
  const data = uri + 'TQ==';
  const input = stringify({
    images: [data, 'https://example.invalid/1', data],
    image_url: {url: data},
    image: data,
    notes: [data]
  });
  const r = scan(input, 2);
  assert.equal(r.images, 1);
  assert.equal(r.imageBytes, 4 + uri.length);
});

test('a small invalid line contributes no images even with a closed image string', () => {
  const input = stringify(compact(image('QUJD'))) + 'bad\n';
  const r = scan(input, 4);
  checkLines(r, [[input, 'invalid']]);
  assert.equal(r.images, 0);
  assert.equal(r.imageBytes, 0);
});

test('both LF and CRLF are valid across 64 KiB boundaries', () => {
  const text = '{}' + ' '.repeat(65534);
  const r = scan(text + '\n' + text + '\r\n', 65536);
  assert.equal(r.lines, 2);

  assert.equal(r.invalid, 0);
});

test('a large string cannot hide later fields, even when it contains escaped quotes', () => {
  const input = stringify({
    payload: {
      output: 'text " with \\ escapes '.repeat(6000),
      type: 'function_call_output'
    },
    type: 'response_item'
  });
  const r = scan(input, 31);
  checkLines(r, [[input, 'tool_output']]);
});

test('slash escapes in MIME headers leave payload lengths in on-disk bytes', () => {
  const data = {image_url: 'data:image/png;base64,A+/q', content: [
    {type: 'image', source: {media_type:'image/png', type:'base64', data:'TQ=='}}
  ]};
  const r = scan(stringify(data).replaceAll('/', '\\/'), 1);
  assert.equal(r.images, 2);
  assert.equal(r.imageBytes, 10 + uri.length);
});

test('peaks preserve the first maximum in each line range through resampling', () => {
  for (const n of [127,128,129,256,257,3001]) {
    const lines = Array.from({length:n}, (_,i) => JSON.stringify({x:'x'.repeat(i * 31 % 23)}) + '\n');
    const r = scan(lines.join(''), 71);
    assert.equal(r.peaks.length, Math.ceil(n / r.span));
    assert.ok(r.peaks.length <= 128);
    r.peaks.forEach((p,i) => {
      const range = lines.slice(i*r.span, (i+1)*r.span).map(s=>s.length);
      assert.equal(p.bytes, Math.max(...range));
      assert.equal(p.line, i*r.span + 1 + range.indexOf(p.bytes));
    });
  }
});
