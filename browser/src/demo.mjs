// Generated on demand. These are sizing fixtures, not a resumable session.
export function demoBytes() {
  const lines = [];
  const requests = [];
  const screenshotsKiB = [172, 86, 186, 74, 131, 103, 58, 134];
  const largeRunsKiB = new Map([[17, 508], [43, 826], [61, 301]]);
  const start = Date.UTC(2026, 0, 12, 9);
  function record(type, payload) {
    const timestamp = new Date(start + lines.length * 4300).toISOString();
    lines.push(JSON.stringify({ timestamp, type, payload }) + '\n');
  }

  // A small repeatable sequence keeps the example stable across reloads.
  let seed = 23;
  function vary(limit) {
    seed = (seed * 16807) % 2147483647;
    return seed % limit;
  }

  record('session_meta', { id: 'demo', originator: 'synthetic', cwd: '/demo' });
  for (let turn = 1; turn <= 72; turn++) {
    const turn_id = `demo-${turn}`;
    const call_id = `run-${turn}`;
    record('turn_context', { turn_id, cwd: '/demo', model: 'demo' });
    record('event_msg', { type: 'task_started', turn_id });

    const content = [{
      type: 'input_text',
      text: `Check layout batch ${turn}.\n` + 'card,360,800,portrait\n'.repeat(80 + vary(680)),
    }];
    if (turn % 9 === 1) {
      // Valid base64 padding-free text, intentionally no real image data.
      const size = screenshotsKiB[Math.floor(turn / 9)] * 1024;
      content.push({ type: 'input_image', image_url: 'data:image/png;base64,' + 'A'.repeat(size) });
    }
    const request = { type: 'message', role: 'user', content };
    requests.push(request);
    record('response_item', request);
    record('response_item', {
      type: 'function_call', call_id, name: 'exec_command',
      arguments: JSON.stringify({ cmd: `layout-test --batch ${turn}` }),
    });
    const kib = largeRunsKiB.get(turn) ?? (3 + vary(37));
    const output = 'PASS  card layout at 360 x 800\n'.repeat(kib * 32);
    record('response_item', { type: 'function_call_output', call_id, output });
    const text = `Batch ${turn} passed.\n` + 'No overflow at 360 pixels.\n'.repeat(30 + vary(550));
    record('response_item', {
      type: 'message', role: 'assistant', content: [{ type: 'output_text', text }],
    });
    record('event_msg', { type: 'agent_message', message: text });

    // Each snapshot retains earlier user messages, including their images.
    if (turn % 9 === 0) {
      record('compacted', { message: `Checked ${turn} batches.`, replacement_history: requests });
    }
  }
  return new TextEncoder().encode(lines.join(''));
}
