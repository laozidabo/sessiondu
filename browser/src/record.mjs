// Browser counterpart to sessiondu/scan.py. Use raw byte lengths for accounting
// and only retain short, decoded prefixes to recognize keys and event markers.
const outputs = new Set(['function_call_output','custom_tool_call_output','tool_result',
  'tool_search_output','exec_command_end','mcp_tool_call_end','web_search_end']);
const calls = new Set(['function_call','custom_tool_call','tool_use','server_tool_use',
  'tool_search_call','web_search_call','exec_command_begin','mcp_tool_call_begin']);
const messages = new Set(['message','user_message','agent_message','reasoning','agent_reasoning']);
const metadata = new Set(['session_meta','turn_context','token_count','file-history-snapshot',
  'queue-operation','system','last-prompt','ai-title']);

function category(r) {
  if (r.kind === 'system' && r.subtype === 'compact_boundary') return 'compacted';
  if (r.kind === 'user' || r.kind === 'assistant') {
    return r.output ? 'tool_output' : r.call ? 'tool_call' : 'message';
  }
  const kind = ['response_item','event_msg'].includes(r.kind) ? r.payload : r.kind;
  if (['compacted','context_compacted','summary'].includes(kind)) return 'compacted';
  if (outputs.has(kind)) return 'tool_output';
  if (calls.has(kind)) return 'tool_call';
  if (messages.has(kind)) return 'message';
  if (metadata.has(kind)) return 'metadata';
  if (kind === 'progress' || r.kind === 'event_msg') return 'progress';
  return 'other';
}

const literal = /^(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[Ee][+-]?[0-9]+)?)$/;
const latin = new TextDecoder('latin1');
const invalid = {group:'invalid', images:0, imageBytes:0};

function requireState(ok) {
  if (!ok) throw new SyntaxError();
}

export function inspectLine() {
  const utf8 = new TextDecoder('utf-8', {fatal:true});
  const stack = [{kind:'root', state:'value'}];
  const r = {kind:'', subtype:'', payload:'', output:false, call:false, images:0, imageBytes:0};
  const stringEnd = /["\\\x00-\x1f]/g;
  const bareEnd = /[[\]{}:," \t\r\n]/g;
  let frame = stack[0];
  let broken = false, quoted = false, escape = '', prefix = '', size = 0, bare = '';

  function image(n) {
    if (n) { r.imageBytes += n; r.images++; }
  }

  function stringField() {
    const name = frame.name, key = frame.key, text = prefix;
    if (key === 'type') {
      if (stack.length === 2) r.kind = text;
      else if (stack.length === 3 && name === 'payload') r.payload = text;
      else if (stack.length === 5 && stack[2].name === 'message' &&
        stack[3].name === 'content' && stack[3].kind === 'array') {
        r.output ||= outputs.has(text);
        r.call ||= calls.has(text);
      } else if (name === 'source') frame.base64 = text === 'base64';
    } else if (key === 'subtype' && stack.length === 2) r.subtype = text;
    else if (key === 'image_url' || key === 'url' && name === 'image_url') {
      if (text.toLowerCase().startsWith('data:image/')) image(size);
    } else if (name === 'source' && key === 'media_type') {
      frame.image = text.toLowerCase().startsWith('image/');
    } else if (name === 'source' && key === 'data') frame.data = size;
  }

  function value() {
    requireState(frame.state === 'value' || frame.state === 'firstValue');
    frame.state = 'after';
  }

  function stringToken() {
    if (frame.state === 'firstKey' || frame.state === 'key') {
      frame.key = prefix;
      frame.state = 'colon';
    } else {
      value();
      if (frame.kind === 'object') stringField();
    }
  }

  function punctuation(c) {
    if (c === '{' || c === '[') {
      value();
      requireState(stack.length <= 128);
      const object = c === '{';
      frame = {kind:object ? 'object' : 'array', name:frame.key,
        state:object ? 'firstKey' : 'firstValue', key:null};
      stack.push(frame);
    } else if (c === '}' || c === ']') {
      requireState(frame.kind === (c === '}' ? 'object' : 'array'));
      requireState(['after','firstKey','firstValue'].includes(frame.state));
      if (frame.base64 && frame.image) image(frame.data);
      stack.pop();
      frame = stack[stack.length-1];
    } else if (c === ',') {
      requireState(frame.kind !== 'root' && frame.state === 'after');
      frame.state = frame.kind === 'object' ? 'key' : 'value';
    } else {
      requireState(c === ':' && frame.state === 'colon');
      frame.state = 'value';
    }
  }

  function finishBare() {
    requireState(literal.test(bare));
    value();
    bare = '';
  }

  function read(text) {
    let i = 0;
    while (i < text.length) {
      if (quoted) {
        if (escape) {
          escape += text[i++];
          size++;
          if (escape[1] === 'u' && escape.length < 6) continue;
          const decoded = JSON.parse('"' + escape + '"');
          if (prefix.length < 64) prefix += decoded;
          escape = '';
          continue;
        }
        stringEnd.lastIndex = i;
        const hit = stringEnd.exec(text);
        const end = hit ? hit.index : text.length;
        if (prefix.length < 64) prefix += text.slice(i, Math.min(end, i + 64 - prefix.length));
        size += end - i;
        if (!hit) return;
        i = end + 1;
        if (hit[0] === '"') {
          stringToken();
          quoted = false;
        } else {
          requireState(hit[0] === '\\');
          escape = '\\';
          size++;
        }
        continue;
      }
      const c = text[i];
      if (!' \r\n\t{}[],:"'.includes(c)) {
        bareEnd.lastIndex = i;
        const end = bareEnd.exec(text)?.index ?? text.length;
        requireState(bare.length + end - i <= 4096);
        bare += text.slice(i, end);
        i = end;
        continue;
      }
      if (bare) finishBare();
      i++;
      if (' \r\n\t'.includes(c)) continue;
      if (c === '"') {
        prefix = '';
        size = 0;
        quoted = true;
      } else punctuation(c);
    }
  }

  return {
    feed(buf) {
      if (broken) return;
      try {
        // Validate through an independent streaming UTF-8 decoder. The single
        // byte view keeps raw sizes exact even through multibyte characters.
        for (let i = 0; i < buf.length; i += 65536) {
          const part = buf.subarray(i, i + 65536);
          utf8.decode(part, {stream:true});
          read(latin.decode(part));
        }
      } catch (e) {
        if (!(e instanceof SyntaxError || e instanceof TypeError)) throw e;
        broken = true;
      }
    },
    result() {
      if (broken || quoted || stack.length !== 1) return invalid;
      try {
        utf8.decode();
        if (bare) finishBare();
      } catch (e) {
        if (e instanceof SyntaxError || e instanceof TypeError) return invalid;
        throw e;
      }
      if (frame.state !== 'after') return invalid;
      return {group:category(r), images:r.images, imageBytes:r.imageBytes};
    }
  };
}
