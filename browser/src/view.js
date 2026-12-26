(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const strings = {
    en: {
      private:'Local only', find:'Find session files', title:'Session overview', sample:'Demo data', live:'Local file',
      intro:'Drop a Codex or Claude Code .jsonl file anywhere to inspect its size.',
      loaded:'Read-only scan complete. Drop another .jsonl file to replace this result.',
      reset:'Load demo', export:'Export report', open:'Open file', scan:'Scanning', cancel:'Cancel',
      fileSize:'Total file size', linear:'Linear', log:'Log', line:'Line', lines:'lines',
      storage:'Storage breakdown', inline:'Inline images', largest:'Largest records', sizeSort:'By size', lineSort:'By line',
      kind:'Category', size:'Line size', share:'Share of file', img:'Image bytes', offset:'Byte offset',
      compacted:'Compaction', message:'Messages', tool_output:'Tool output', tool_call:'Tool calls', progress:'Progress', metadata:'Metadata', other:'Other', invalid:'Invalid JSON',
      empty:'This file has no records. Open another JSONL file.', close:'Close', readonly:'Read only · No uploads',
      where:'Select one uncompressed JSONL session. These are common starting folders. Your configuration can change them.',
      platform:'~ is your home directory. On Windows, start in %USERPROFILE%. On macOS, press ⇧⌘G in the file picker to enter a path. On Linux, Ctrl+H often shows hidden folders.',
      method:'How to read the report',
      meaning:'Each line counts once, including its line ending. Categories use known event fields. Image bytes include encoded payloads inside those categories, including repeats. Image data URLs include their headers. Malformed lines count as invalid. Sizes describe disk content, not model tokens. This tool never edits your logs.',
      safety:'This report includes exact sizes, counts, line numbers and offsets. It omits filenames, prompts and command output. Review these statistics before sharing.',
      copy:'Copy Markdown', copied:'Copied.', selected:'Text selected. Use your device’s Copy command.', drop:'Drop one JSONL file',
      one:'Choose one uncompressed .jsonl file at a time.', error:'Could not read this file. Check access and try a local copy.',
      compressed:'Unpack the log first. Compressed files are not supported.',
      peak:n => n === 1 ? 'Size per line' : 'Peak per ' + n + ' lines',
      overlap:(n,p) => n + (n === 1 ? ' occurrence' : ' occurrences') + ' · ' + p + ' of file, included above',
      note:i => 'Line sizes include line endings. Invalid records · ' + i,
    },
    zh: {
      private:'仅本地处理', find:'去哪里找日志', title:'会话概览', sample:'演示数据', live:'本地文件',
      intro:'把 Codex 或 Claude Code 的 .jsonl 文件拖到这里，查看空间占用。', loaded:'只读扫描完成。可拖入另一份日志替换本次结果。',
      reset:'查看演示', export:'导出报告', open:'打开文件', scan:'正在扫描', cancel:'取消',
      fileSize:'文件大小', linear:'线性', log:'对数', line:'行号', lines:'行', storage:'空间分布',
      inline:'内嵌图片', largest:'占用最大的记录', sizeSort:'按大小', lineSort:'按行号', kind:'类别', size:'整行大小',
      share:'文件占比', img:'图片大小', offset:'字节偏移', compacted:'压缩快照', message:'消息', tool_output:'工具结果', tool_call:'工具调用', progress:'进度',
      metadata:'元数据', other:'其他', invalid:'无效 JSON', empty:'文件里没有记录，请换一份 JSONL 文件。', close:'关闭',
      readonly:'只读分析 · 不上传日志', where:'选择一份未压缩的 JSONL 日志。下方是常用目录，实际位置取决于本机配置。',
      platform:'~ 代表用户主目录。Windows 从 %USERPROFILE% 开始找。macOS 在文件选择器中按 ⇧⌘G 输入路径。Linux 通常可以按 Ctrl+H 显示隐藏目录。',
      method:'如何理解这些数字',
      meaning:'按整行归类，大小含换行符。工具根据常见事件字段识别类别。图片大小统计各类别中编码后的数据，重复引用会逐次计入。图片数据网址的前缀也计入大小。格式错误的行会单独统计。这里统计的是文件字节数，不能据此推算模型用量。工具不会改写日志。',
      safety:'报告包含精确大小、数量、行号和偏移量，不含文件名、提示词和命令输出。分享前请先检查统计信息。',
      copy:'复制 Markdown', copied:'已复制。', selected:'已选中文本，请使用系统复制功能。', drop:'松开以分析一份 JSONL 日志',
      one:'请一次选择一份未压缩的 .jsonl 文件。', error:'无法读取文件，请检查访问权限，或选择本地副本。',
      compressed:'暂不支持压缩文件，请先解压日志。', peak:n => n === 1 ? '每行大小' : '每 ' + n + ' 行的最大值',
      overlap:(n,p) => '出现 ' + n + ' 次，约占文件的 ' + p + '，已计入上方各类',
      note:i => '统计包含换行符。无效记录 ' + i + ' 行。',
    }
  };
  // Light and dark palettes identify the same event classes.
  const palette = {
    compacted:['#76bd3c','#bafa74'], tool_output:['#ee945c','#ffab74'], message:['#8b83df','#b9b2fc'],
    tool_call:['#d5b14c','#ffda83'], progress:['#7891b3','#94bdec'], metadata:['#70acbb','#8bd3e0'], other:['#9baba8','#cedad3'], invalid:['#d25667','#ff8698']
  };
  let language = navigator.language.startsWith('zh') ? 'zh' : 'en';
  let t, result, demo = true, log = false, orderByLine = false, job = null;
  const fmt = n => n.toLocaleString('en-US');
  const amount = n => {
    let power = 0;
    while (n >= 1024 && power < 5) { n /= 1024; power++; }
    return [power ? n.toFixed(2) : String(n), ['B','KiB','MiB','GiB','TiB','PiB'][power]];
  };
  const bytes = n => amount(n).join(' ');
  function percent(n) {
    const p = n * 100 / (result.bytes || 1);
    return p > 0 && p < 0.05 ? '<0.1%' : p.toFixed(1) + '%';
  }
  function put(parent, tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  }
  function label(node, group) {
    const span = put(node, 'span', 'label');
    put(span, 'i', 'dot').style.background = palette[group][0];
    put(span, 'span', '', t[group]);
  }
  function translate() {
    t = strings[language];
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    $('language').textContent = language === 'zh' ? 'EN' : '中文';
    document.querySelectorAll('[data-t]').forEach(el => el.textContent = t[el.dataset.t]);
    document.querySelectorAll('[data-close]').forEach(el => el.setAttribute('aria-label', t.close));
    if ($('status').dataset.code) $('status').textContent = t[$('status').dataset.code];
    render();
  }
  function switchPair(a, b, second) {
    $(a).setAttribute('aria-pressed', String(!second));
    $(b).setAttribute('aria-pressed', String(second));
  }
  function drawPeaks() {
    switchPair('linear', 'log', log);
    const bars = $('bars'), tip = $('tip');
    bars.replaceChildren();
    tip.hidden = true;
    if (!result) return;
    const scale = n => log ? Math.log1p(n) : n;
    const maximum = scale(result.top[0]?.bytes || 1);
    $('start').textContent = result.lines ? '#1' : '—';
    $('end').textContent = result.lines > 1 ? '#' + fmt(result.lines) : '';
    $('span').textContent = result.lines ? t.peak(result.span) : t.empty;
    result.peaks.forEach((row, index) => {
      const button = put(bars, 'button');
      const desc = '#' + fmt(row.line) + ' · ' + t[row.group] + ' · ' + bytes(row.bytes);
      button.setAttribute('aria-label', desc);
      button.tabIndex = index === 0 ? 0 : -1;
      button.style.setProperty('--color', palette[row.group][1]);
      button.style.setProperty('--height', (100 * scale(row.bytes) / maximum) + '%');
      const show = () => {
        tip.textContent = desc;
        tip.hidden = false;
        tip.style.left = Math.max(0, Math.min(button.offsetLeft - tip.offsetWidth/2 + button.offsetWidth/2,
          bars.clientWidth - tip.offsetWidth)) + 'px';
      };
      button.onpointerenter = button.onfocus = button.onclick = show;
      button.onblur = button.onpointerleave = () => tip.hidden = true;
      button.onkeydown = e => {
        if (e.key === 'Escape') { tip.hidden = true; return; }
        if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
        const next = e.key === 'ArrowLeft' ? button.previousElementSibling : button.nextElementSibling;
        if (next) {
          e.preventDefault();
          button.tabIndex = -1;
          next.tabIndex = 0;
          next.focus();
        }
      };
    });
  }
  function drawRows() {
    switchPair('sizeSort', 'lineSort', orderByLine);
    $('rows').replaceChildren();
    if (!result) return;
    const rows = [...result.top];
    if (orderByLine) rows.sort((a,b) => a.line - b.line);
    $('none').hidden = !!rows.length;
    for (const row of rows) {
      const tr = put($('rows'), 'tr');
      put(tr, 'td', '', '#' + fmt(row.line));
      label(put(tr, 'td'), row.group);
      put(tr, 'td', 'num', bytes(row.bytes)).title = fmt(row.bytes) + ' B';
      const share = put(tr, 'td', 'ratio');
      const bar = put(put(share, 'span', 'track'), 'b');
      bar.style.width = Math.max(.6, row.bytes / result.bytes * 100) + '%';
      bar.style.background = palette[row.group][0];
      share.append(percent(row.bytes));
      put(tr, 'td', 'num', row.imageBytes ? bytes(row.imageBytes) : '—');
      put(tr, 'td', 'num offset', fmt(row.offset));
    }
  }
  // Keep the takeaway tied to measured fields. Size alone cannot prove a
  // crash, duplication, or how many bytes it would be safe to remove.
  function finding(r) {
    $('finding').hidden = !r.lines;
    if (!r.lines) return;
    const zh = language === 'zh';
    const [kind,g] = Object.entries(r.groups).sort((a,b) => b[1].bytes - a[1].bytes)[0];
    const peak = r.top[0];
    const pct = percent(g.bytes);
    const count = fmt(g.lines);
    const head = zh ? t[kind] + '占文件的 ' + pct + '（' + count + ' 行）。'
      : t[kind] + ' · ' + pct + ' of the file in ' + count + (g.lines === 1 ? ' line.' : ' lines.');
    let note;
    if (kind === 'invalid') {
      note = zh ? '请检查是否选中了未压缩的 UTF-8 日志，每行应为一条 JSON。'
        : 'Check that the file is uncompressed UTF-8 with one JSON value per line.';
    } else if (kind === 'compacted' && g.imageBytes) {
      note = zh ? '快照中含有 ' + bytes(g.imageBytes) + ' 的内嵌图片。下次可尝试裁剪截图后再发送。'
        : 'Snapshots contain ' + bytes(g.imageBytes) + ' of embedded images. Try cropping screenshots before your next session.';
    } else if (kind === 'tool_output') {
      note = zh ? '下次可以限制命令的输出行数，或只返回需要的字段。'
        : 'Limit large command results to the lines or fields you need.';
    } else if (kind === 'compacted') {
      note = zh ? '快照可能包含之前的消息。报告问题时可附上快照总大小和最大行号。'
        : 'Snapshots can include earlier messages. Include their size and peak line number in a bug report.';
    } else {
      note = zh ? '最大的一条记录是第 ' + fmt(peak.line) + ' 行，大小为 ' + bytes(peak.bytes) + '。'
        : 'The largest record is line ' + fmt(peak.line) + ' at ' + bytes(peak.bytes) + '.';
    }
    $('headline').textContent = head;
    $('detail').textContent = note;
  }
  function render() {
    $('badge').textContent = demo ? t.sample : t.live;
    $('badge').classList.toggle('live', !demo);
    $('subtitle').textContent = demo ? t.intro : t.loaded;
    $('demo').hidden = demo;
    if (!result) return;
    const r = result;
    [$('total').textContent, $('unit').textContent] = amount(r.bytes);
    $('total').title = fmt(r.bytes) + ' B';
    $('lines').textContent = fmt(r.lines) + ' ' + (r.lines === 1 && language === 'en' ? 'line' : t.lines);
    $('legend').replaceChildren();
    $('strip').replaceChildren();
    for (const [key,g] of Object.entries(r.groups).sort((a,b) => b[1].bytes - a[1].bytes)) {
      if (!g.lines) continue;
      const segment = put($('strip'), 'div');
      segment.style.background = palette[key][0];
      segment.style.flex = String(g.bytes);
      segment.title = t[key] + ' · ' + percent(g.bytes);
      const entry = put($('legend'), 'div', 'legend');
      label(entry, key);
      entry.title = fmt(g.lines) + ' ' + t.lines + ' · ' + fmt(g.bytes) + ' B';
      put(entry, 'strong', '', bytes(g.bytes));
      put(entry, 'span', 'pct', percent(g.bytes));
    }
    $('ibytes').textContent = bytes(r.imageBytes);
    $('inote').textContent = t.overlap(fmt(r.images), percent(r.imageBytes));
    $('notes').textContent = t.note(fmt(r.invalid));
    finding(r);
    drawPeaks();
    drawRows();
  }

  function status(code) {
    $('status').dataset.code = code;
    $('status').textContent = t[code] || '';
    $('status').hidden = !code;
  }
  function stop() {
    if (job?.worker) job.worker.terminate();
    if (job?.url) URL.revokeObjectURL(job.url);
    job = null;
    $('progress').value = 0;
    $('amount').textContent = '';
    $('loading').hidden = true;
    $('export').disabled = !result;
    $('open').disabled = false;
    $('demo').disabled = false;
  }
  function scan(file) {
    stop();
    status('');
    $('loading').hidden = !file;
    $('open').disabled = $('export').disabled = $('demo').disabled = true;
    const active = job = {};
    const progress = n => {
      if (job !== active) return;
      $('progress').value = n;
      $('amount').textContent = Math.floor(n * 100) + '%';
    };
    const finish = data => {
      if (job !== active) return;
      if (data) {
        result = data;
        demo = !file;
        $('preview').value = '';
        render();
      } else status('error');
      stop();
    };
    const fallback = async () => {
      if (job !== active || active.fallback) return;
      active.fallback = true;
      active.worker?.terminate();
      try {
        finish(await scanLocal(file, progress, () => job !== active));
      } catch { finish(null); }
    };
    try {
      const code = $('engine').textContent;
      active.url = URL.createObjectURL(new Blob([code], {type:'text/javascript'}));
      const worker = active.worker = new Worker(active.url);
      worker.onmessage = ({data}) => {
        if (data.progress !== undefined) progress(data.progress);
        else finish(data.result);
      };
      worker.onerror = e => { e.preventDefault(); fallback(); };
      worker.postMessage(file);
    } catch { fallback(); }
  }
  function select(files) {
    if (!files?.length) return;
    if (files.length !== 1) return status('one');
    if (/\.(gz|zip|xz|zst|zstd|bz2|7z)$/i.test(files[0].name)) return status('compressed');
    scan(files[0]);
  }
  function previewText() {
    return (demo ? '> **Synthetic demo data**\n\n' : '') + markdown(result);
  }
  function save(format) {
    const isJson = format === 'json';
    const contents = isJson ? JSON.stringify(result, null, 2) : previewText();
    const url = URL.createObjectURL(new Blob([contents], {type:isJson ? 'application/json' : 'text/markdown'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sessiondu-browser' + (demo ? '-demo' : '') + '.' + format;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  $('open').onclick = () => $('file').click();
  $('file').onchange = e => { select(e.target.files); e.target.value = ''; };
  $('cancel').onclick = stop;
  $('demo').onclick = () => scan(null);
  $('language').onclick = () => { language = language === 'en' ? 'zh' : 'en'; translate(); };
  $('guide').onclick = () => $('help').showModal();
  $('export').onclick = () => {
    $('preview').value = previewText();
    $('copied').textContent = '';
    $('report').showModal();
  };
  $('copyButton').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('preview').value);
      $('copied').textContent = t.copied;
    } catch {
      $('preview').select();
      $('copied').textContent = t.selected;
    }
  };
  $('md').onclick = () => save('md');
  $('json').onclick = () => save('json');
  document.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => btn.closest('dialog').close());
  $('linear').onclick = () => { log = false; drawPeaks(); };
  $('log').onclick = () => { log = true; drawPeaks(); };
  $('sizeSort').onclick = () => { orderByLine = false; drawRows(); };
  $('lineSort').onclick = () => { orderByLine = true; drawRows(); };
  window.addEventListener('dragover', e => {
    e.preventDefault();
    if (!document.querySelector('dialog[open]') && e.dataTransfer.types.includes('Files')) $('drop').hidden = false;
  });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
  window.addEventListener('drop', e => {
    e.preventDefault();
    $('drop').hidden = true;
    if (!document.querySelector('dialog[open]')) select(e.dataTransfer.files);
  });
  translate();
  scan(null);
})();
