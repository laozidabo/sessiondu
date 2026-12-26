// Keep report contents limited to the comparison itself. No file paths or page metadata.
(function () {
  'use strict';

  const colors = {
    ink: '#211f2b', muted: '#656171', violet: '#6246e5', paper: '#f8f7f3', line: '#dad7d2',
    insert: ['#147457', '#d9f1e5', '#14986e'],
    delete: ['#b52e57', '#fbe2e9', '#e34373'],
    change: ['#894909', '#fcebc9', '#eb9213'],
  };
  const fmt = n => n.toLocaleString('en-US');
  const range = (start, end) => start === end ? String(start) : `[${start}, ${end})`;

  function labels(r, count, lang) {
    const zh = lang === 'zh';
    const mode = r.fallback ? (zh ? '匹配不足，已按顶部对齐' : 'Top-aligned (too few matches)')
      : r.aligned === false ? (zh ? '顶部对齐' : 'Top-aligned') : (zh ? '逐行对齐' : 'Row-aligned');
    const dimensions = `${r.width} × ${r.heightA} → ${r.width} × ${r.heightB} px`;
    const stats = [
      [r.inserted, zh ? '新增' : 'added', colors.insert[0]],
      [r.removed, zh ? '删除' : 'removed', colors.delete[0]],
      [r.changed, zh ? '修改' : 'edited', colors.change[0]],
      [r.shifted, zh ? '平移未改' : 'shifted', colors.violet],
    ].map(([n, title, color]) => ({
      color, text: zh ? `${title} ${fmt(n)} 行` : `${fmt(n)} ${title} row${n === 1 ? '' : 's'}`,
    }));
    return {
      mode, dimensions, stats,
      title: zh ? `${fmt(count)} 处变化` : `${fmt(count)} change${count === 1 ? '' : 's'}`,
      insert: zh ? '新增' : 'Added', delete: zh ? '删除' : 'Removed', change: zh ? '修改' : 'Edited',
      before: zh ? '修改前' : 'Before', after: zh ? '修改后' : 'After',
      gap: zh ? '此处无对应行' : 'No matching rows',
      type: zh ? '类型' : 'Change', pixels: zh ? '差异像素' : 'Diff pixels',
      axis: zh ? '坐标从 0 开始。区间含起点、不含终点。单个坐标表示插入或删除处。'
        : 'Coordinates start at 0. Ranges exclude the end. Single positions mark a gap.',
      detail: zh ? `顶部对齐时差异 ${fmt(r.rawPixels)} px · 修改行内差异 ${fmt(r.changedPixels)} px`
        : `${fmt(r.rawPixels)} px in top-aligned diff · ${fmt(r.changedPixels)} px in edited rows`,
    };
  }

  function markdown(result, groups, lang = 'en') {
    const t = labels(result, groups.length, lang);
    const lines = [
      `### ScrollPatch · ${t.title}`, '', `${t.dimensions} · ${t.mode}`, '',
      t.stats.map(s => s.text).join(' · '), '', t.detail,
    ];
    if (groups.length) {
      lines.push('', `| # | ${t.type} | ${t.before} (y) | ${t.after} (y) | x | ${t.pixels} |`,
        '| ---: | --- | --- | --- | --- | ---: |');
      groups.forEach((g, i) => {
        lines.push(`| ${i + 1} | ${t[g.type]} | ${range(g.a0, g.a1)} | ${range(g.b0, g.b1)} | ${range(g.x0, g.x1)} | ${fmt(g.pixels)} |`);
      });
      lines.push('', t.axis);
    }
    return lines.join('\n');
  }

  const margin = 56, gutter = 32, pane = 800, page = margin * 2 + pane * 2 + gutter;
  const contextAbove = 72, contextBelow = 40;
  const header = 190, caption = 78, spacing = 32, footer = 82;

  // Measure first, so an oversized report never triggers a large canvas allocation.
  function layout(result, groups) {
    if (groups.length > 24) throw new RangeError('PNG report exceeds 24 changes');
    const scale = Math.min(2, pane / result.width);
    const scaled = n => n === 0 ? 0 : Math.max(1, Math.round(n * scale));
    let y = header;
    const blocks = groups.map(g => {
      const top = scaled(Math.min(contextAbove, Math.max(g.a0, g.b0)));
      const bottom = scaled(Math.min(contextBelow, Math.max(result.heightA - g.a1, result.heightB - g.b1)));
      const body = scaled(Math.max(g.a1 - g.a0, g.b1 - g.b0));
      const block = { y: y + caption, top, body, height: top + body + bottom };
      y += caption + block.height + spacing;
      return block;
    });
    const height = y + footer;
    if (height > 14000 || page * height > 16000000) throw new RangeError('PNG report exceeds canvas limits');
    return { blocks, height, scaled };
  }

  function render(before, after, result, groups, lang = 'en') {
    const { blocks, height, scaled } = layout(result, groups);
    const t = labels(result, groups.length, lang);
    const canvas = document.createElement('canvas');
    canvas.width = page;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.textBaseline = 'middle';
    ctx.imageSmoothingQuality = 'high';

    function rect(x, y, width, h, color, radius = 0) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, width, h, radius);
      ctx.fill();
    }

    function text(label, x, y, size, color = colors.ink, weight = 500, align = 'left', maxWidth = page) {
      ctx.fillStyle = color;
      ctx.font = `${weight} ${size}px system-ui, Arial, "Noto Sans CJK SC", "Noto Sans CJK JP", "DejaVu Sans", sans-serif`;
      ctx.textAlign = align;
      ctx.fillText(label, x, y, maxWidth);
    }

    function placeholder(x, y, width, h) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, width, h);
      ctx.clip();
      ctx.fillStyle = '#f2f0eb';
      ctx.fillRect(x, y, width, h);
      ctx.strokeStyle = '#dcd9d1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < width + h; i += 14) {
        ctx.moveTo(x + i, y);
        ctx.lineTo(x + i - h, y + h);
      }
      ctx.stroke();
      if (h >= 36 && width >= 236) {
        rect(x + width / 2 - 116, y + h / 2 - 17, 232, 34, colors.paper, 8);
        text(t.gap, x + width / 2, y + h / 2, 20, colors.muted, 600, 'center', 210);
      }
      ctx.restore();
    }

    // Draw the source rows intact. Any missing rows occupy a hatched slot, so
    // context resumes at the same height on both sides even for mixed changes.
    function preview(image, x, start, end, g, block) {
      const { y, top, body } = block;
      const width = scaled(result.width);
      x += Math.floor((pane - width) / 2);
      const above = Math.min(start, contextAbove), below = Math.min(image.height - end, contextBelow);
      const mid = y + top, h = scaled(end - start);
      rect(x - 1, y - 1, width + 2, block.height + 2, colors.line);
      rect(x, y, width, block.height, '#ffffff');
      function slice(row, count, dest) {
        if (count) ctx.drawImage(image, 0, row, image.width, count, x, dest, width, scaled(count));
      }
      slice(start - above, above, mid - scaled(above));
      slice(start, end - start, mid);
      if (h < body) placeholder(x, mid + h, width, body - h);
      slice(end, below, mid + body);
      if (h) {
        const left = Math.max(0, scaled(g.x0) - 5);
        const right = Math.min(width, scaled(g.x1) + 5);
        ctx.strokeStyle = colors[g.type][2];
        ctx.lineWidth = 4;
        ctx.strokeRect(x + left - 2, mid - 3, right - left + 4, h + 6);
      }
    }

    rect(0, 0, page, height, colors.paper);
    rect(margin, 33, 40, 40, colors.violet, 10);
    rect(margin + 7.5, 43, 19, 7.5, 'white', 3);
    rect(margin + 13.5, 55.5, 19, 7.5, 'white', 3);
    text('ScrollPatch', margin + 54, 53, 32, colors.ink, 700);
    text(`${t.mode}    /    ${t.dimensions}`, page - margin, 53, 24, colors.muted, 500, 'right');
    text(t.title, margin, 132, 54, colors.ink, 700);
    let right = page - margin;
    for (const stat of t.stats.slice().reverse()) {
      text(stat.text, right, 134, 26, stat.color, 600, 'right', 278);
      right -= Math.min(ctx.measureText(stat.text).width, 278) + 40;
    }

    const second = margin + pane + gutter;
    groups.forEach((g, i) => {
      const block = blocks[i];
      const center = block.y - caption / 2;
      const [fg, bg] = colors[g.type];
      rect(margin, block.y - caption, page - margin * 2, 2, colors.line);
      text(String(i + 1).padStart(2, '0'), margin, center, 23, colors.muted, 600);
      rect(margin + 52, center - 20, 144, 40, bg, 9);
      text(t[g.type], margin + 124, center, 23, fg, 700, 'center', 130);
      text(`${t.before}   y ${range(g.a0, g.a1)}`, margin + 222, center, 24, colors.ink, 600, 'left', 560);
      text(`${t.after}   y ${range(g.b0, g.b1)}`, second, center, 24, colors.ink, 600, 'left', 375);
      text(`x ${range(g.x0, g.x1)}   ·   ${fmt(g.pixels)} px`, page - margin, center, 22, colors.muted, 500, 'right', 412);
      preview(before, margin, g.a0, g.a1, g, block);
      preview(after, second, g.b0, g.b1, g, block);
    });
    rect(margin, height - footer, page - margin * 2, 2, colors.line);
    if (groups.length) text(t.axis, margin, height - 42, 21, colors.muted, 500, 'left', pane);
    text(t.detail, page - margin, height - 42, 21, colors.muted, 500, 'right', pane);
    return canvas;
  }

  const api = { render, markdown };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.ScrollExport = api;
})();
