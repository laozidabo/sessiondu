(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const icons = {
    lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
    help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14 M12 17v.1',
    copy:'M9 8h11v13H9z M5 16H4V3h11v1',
    down:'M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5',
    swap:'M6 20V4l-4 4 M6 4l4 4 M18 4v16l4-4 M18 20l-4-4',
    x:'M6 6l12 12M6 18L18 6',
    upload:'M12 16V3 M7 8l5-5 5 5 M4 15v5h16v-5',
    up:'M6 15l6-6 6 6',downSmall:'M6 9l6 6 6-6',
    align:'M3 5h7v5H3z M14 5h7v5h-7z M3 14h7v5H3z M14 14h7v5h-7z',
    diff:'M3 6h12v12H3z M9 3h12v12H9z',
    fold:'M4 9h16M4 15h16 M9 2l3 3 3-3 M9 22l3-3 3 3',
    mask:'M2 12Q12-4 22 12Q12 28 2 12 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    minus:'M5 12h14',plus:'M5 12h14M12 5v14',menu:'M4 5h16M4 12h16M4 19h16',
    image:'M3 4h18v16H3z M3 17l5-5 4 4 4-5 5 6 M10 9a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
    reset:'M3 4v6h6 M3 10a9 9 0 1 1 2 8',
    edit:'M4 16L17 3l4 4L8 20l-5 1z M14 6l4 4',
    replace:'M3 7h16l-4-4 M21 17H5l4 4'
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path = document.createElementNS(svg.namespaceURI,'path');
    for (const [k,v] of Object.entries({viewBox:'0 0 24 24',width:17,height:17,fill:'none',
      stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true})) {
      svg.setAttribute(k,v);
    }
    path.setAttribute('d',icons[name]);
    svg.append(path);
    return svg;
  }
  document.querySelectorAll('[data-i]').forEach(el => el.prepend(icon(el.dataset.i)));
  const words = {
    tagline:['Screenshot diff','长截图对比'],local:['Local only','仅在本地处理'],help:['How to use ScrollPatch','使用帮助'],
    copy:['Copy Markdown','复制 Markdown'],save:['Export PNG','导出 PNG'],sources:['Screenshots','截图'],
    swap:['Swap before and after','交换截图'],clear:['Clear screenshots','清空截图'],example:['Sample','示例'],
    openShort:['Open images','打开截图'],open:['Open screenshots','打开截图'],hint:['Drop or paste two equal-width images','可拖放或粘贴两张等宽截图'],
    changes:['Changes','变化'],prev:['Previous change (K)','上一处变化 (K)'],next:['Next change (J)','下一处变化 (J)'],
    stats:['Pixels flagged','标记的像素数'],raw:['Top aligned','顶部对齐'],align:['Shift-aware','自动对齐'],
    demo:['Load sample','载入示例'],menu:['Screenshots and changes','截图与变化列表'],
    fold:['Fold unchanged','折叠未变区域'],mask:['Highlight changed pixels on the right','在右图高亮变化像素'],
    minus:['Zoom out','缩小'],plus:['Zoom in','放大'],fit:['Fit width','适应宽度'],close:['Close','关闭'],
    review:['Screenshot comparison. Use J and K to jump between changes.','截图对比，按 J 和 K 切换变化区域。'],
    drop:['Drop screenshots here','将截图拖到这里'],before:['Before','原图'],after:['After','新图'],
    replace:['Replace','替换'],insert:['Added','新增'],delete:['Removed','删除'],change:['Modified','修改'],
    identical:['No pixel differences','像素完全相同'],noPair:['Waiting for two screenshots','等待两张截图'],
    noFiles:['Compare two screenshots','对比两张截图'],needBefore:['Add the before screenshot','添加原图'],needAfter:['Add the after screenshot','添加新图'],
    formats:['Drop or paste PNG, JPEG or WebP. Use equal widths and the same device scale.','拖入或粘贴 PNG、JPEG 或 WebP。请使用相同的截图宽度和设备缩放比例。'],
    mismatch:['Widths differ','截图宽度不同'],mismatchTip:['Replace a screenshot or open a new pair. Images are never stretched to fit.','请替换一张截图，或重新选择一组。工具会保留原始像素比例。'],
    invalid:['Could not decode the image. Use a valid PNG, JPEG or WebP.','无法解码图片。请选用有效的 PNG、JPEG 或 WebP。'],
    size:['Each image must fit within 16,777,216 pixels, 8,192 px wide and 30,000 px high.','单图不能超过 16,777,216 像素，宽度上限 8,192，高度上限 30,000。'],
    count:['Open one or two screenshots at once.','请一次选一张或两张截图。'],
    fail:['The browser could not process these images. Try smaller PNGs.','浏览器处理失败，请尝试更小的 PNG。'],
    copied:['Markdown copied','已复制 Markdown'],downloaded:['Clipboard unavailable. Saved a Markdown file.','剪贴板不可用，已导出 Markdown 文件。'],
    tooBig:['Report too large for PNG. Copy Markdown for the full list.','报告超出 PNG 导出限制，请复制 Markdown 获取完整列表。'],
    fallback:['Too few matching rows for reliable alignment. Showing the top-aligned comparison.','缺少可靠的匹配行，已切换为顶部对齐。'],
    key1:['Open two screenshots at once, or paste one at a time. The first becomes Before. Use the arrows beside Screenshots to swap them.','一次打开两张截图或逐张粘贴。第一张会作为原图。使用截图旁的交换按钮可调换顺序。'],
    key2:['Shift-aware mode matches identical rows, leaving gaps for inserted or removed content. Repeated patterns can be ambiguous. Check Top aligned for the unshifted view.','自动对齐会匹配相同行，为新增或删除内容留出空位。重复图案可能产生歧义，请用顶部对齐复核。'],
    key3:['Use J / K to step through changes. Use the eye to see individual changed pixels on the right. Zoom both sides together and scroll horizontally to pan. Click the percentage to fit.','按 J / K 切换变化。眼睛按钮会在右图标出像素差异。两侧同步缩放，横向滚动可平移。点击百分比恢复适应宽度。'],
    key4:['Counts include every inserted and removed pixel. Nearby edits are grouped. Coordinates start at zero and exclude the end. PNG includes surrounding image content. Review it before sharing.','统计包含所有新增与删除的像素。相邻改动会合并。坐标从零开始，右端点不计入范围。PNG 包含周边截图内容，请在分享前检查。'],
    key5:['Images stay in this tab. No uploads, tracking or persistent storage. Use still PNGs for exact comparisons.','图片仅在当前页面内处理。无上传、跟踪或持久化存储。精确对比建议使用静态 PNG。']
  };
  let zh = navigator.language.toLowerCase().startsWith('zh');
  const t = key => words[key][Number(zh)];
  const fmt = n => n.toLocaleString('en-US');
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  let images = [null,null], sample = false, active = 0, aligned = true, folded = false, highlight = false;
  let pair, result, groups, mask, target, generation = 0, timer;
  const lang = () => zh ? 'zh' : 'en';

  function toast(text) {
    clearTimeout(timer);
    $('toast').textContent = text;
    $('toast').hidden = false;
    timer = setTimeout(() => $('toast').hidden = true, 3800);
  }

  function label(type,n) {
    if (type === 'fold') return zh ? '折叠 ' + fmt(n) + ' 行' : fmt(n) + ' unchanged rows';
    return zh ? t(type) + ' ' + n + ' px' : n + ' px ' + t(type).toLowerCase();
  }

  function translate() {
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    document.title = 'ScrollPatch · ' + t('tagline');
    $('language').textContent = zh ? 'EN' : '中文';
    $('language').title = zh ? 'Switch to English' : '切换为中文';
    document.querySelectorAll('[data-t]').forEach(node => node.textContent = t(node.dataset.t));
    document.querySelectorAll('[data-label]').forEach(node => {
      node.title = t(node.dataset.label);
      node.setAttribute('aria-label', node.title);
    });
    $('instructions').replaceChildren(...['key1','key2','key3','key4','key5','size'].map(k => el('p',t(k))));
  }

  function fileCard(image,i) {
    const button = el('button',undefined,'file');
    const title = t(i ? 'after' : 'before');
    let preview = el('span', undefined, 'placeholder');
    preview.append(icon('image'));
    const caption = el('span',undefined,'caption');
    const c = image?.canvas;
    caption.append(el('strong',image ? image.name : title),el('small',image ?
      title + ' · ' + c.width + ' × ' + c.height : t('open')));
    if (image) {
      preview = el('canvas');
      preview.width = 74;
      preview.height = 80;
      const h = Math.min(c.height,c.width * 80/74);
      preview.getContext('2d').drawImage(c,0,0,c.width,h,0,0,74,74*h/c.width);
    }
    button.title = (image ? t('replace') : t('open')) + ' · ' + title;
    button.append(preview,caption,icon(image ? 'replace' : 'plus'));
    button.onclick = () => pick(i);
    return button;
  }

  function go(index) {
    if (!groups.length) return;
    active = (index + groups.length) % groups.length;
    $('changes').querySelector('[aria-current=true]')?.removeAttribute('aria-current');
    const current = $('changes').children[active];
    current.setAttribute('aria-current','true');
    current.scrollIntoView({block:'nearest'});
    $('position').textContent = t('changes') + ' ' + (active+1) + ' / ' + groups.length;
    drawer(false);
    ScrollView.focus(active);
  }

  function entry(g,i) {
    const button = el('button',undefined,'change');
    const badge = el('span',undefined,'badge ' + g.type);
    badge.append(icon({insert:'plus',delete:'minus',change:'edit'}[g.type]));
    const info = el('span');
    const del = g.type === 'delete';
    const range = del ? [g.a0,g.a1] : [g.b0,g.b1];
    info.append(el('strong',t(g.type)),el('small','y ' + range.join(' – ')));
    const amount = g.type === 'change' ? fmt(g.pixels) + ' px' :
      (del ? '−' : '+') + (range[1]-range[0]) + ' px';
    button.append(badge,info,el('span',amount,'amount'));
    if (active === i) button.setAttribute('aria-current','true');
    button.title = t(del ? 'before':'after') + ' · x [' + g.x0 + ', ' + g.x1 + ') · y [' + range.join(', ') + ')';
    button.onclick = () => go(i);
    return button;
  }

  function stats() {
    const r = pair.smart;
    const smart = r.changedPixels + r.width * (r.inserted + r.removed);
    const max = Math.max(1,r.rawPixels,smart);
    $('raw-count').textContent = fmt(r.rawPixels);
    $('smart-count').textContent = fmt(smart);
    $('raw-bar').style.width = 100*r.rawPixels/max + '%';
    $('smart-bar').style.width = 100*smart/max + '%';
    $('explain').textContent = r.shifted ?
      (zh ? '已对齐 ' + fmt(r.shifted) + ' 行仅发生位移的内容。' :
      fmt(r.shifted) + ' identical rows lined up after a vertical shift.') :
      (zh ? '统计包含新增与删除的像素。' : 'Totals include added and removed pixels.');
  }

  function imagePixels(c) {
    return c.getContext('2d').getImageData(0,0,c.width,c.height);
  }

  function show(reset) {
    $('mask').setAttribute('aria-pressed',String(highlight));
    $('fold').setAttribute('aria-pressed',String(folded));
    if (!pair) return ScrollView.show(null);
    if (highlight && !mask) {
      const [a,b] = images.map(x => imagePixels(x.canvas));
      const pixels = ScrollReview.mask(a,b,result.segments);
      mask = el('canvas');
      mask.width = b.width;
      mask.height = b.height;
      mask.getContext('2d').putImageData(new ImageData(pixels,b.width,b.height),0,0);
    }
    ScrollView.show({ result, groups, label, active, canvases:images.map(x=>x.canvas),
      fold:folded, mask:highlight ? mask : null }, reset);
  }

  function render(reset = true) {
    if (reset) active = 0;
    result = pair && (aligned ? pair.smart : pair.raw);
    groups = result ? ScrollReview.groupChanges(result.segments) : [];
    $('files').replaceChildren(...images.map(fileCard));
    $('example').hidden = !sample;
    $('stage').hidden = !pair;
    $('empty').hidden = !!pair;
    $('stats').hidden = !pair;
    $('notice').hidden = !result?.fallback;
    $('notice').textContent = t('fallback');
    $('swap').disabled = !images.every(Boolean);
    $('clear').disabled = !images.some(Boolean);
    $('aligned').setAttribute('aria-pressed',String(aligned));
    $('raw').setAttribute('aria-pressed',String(!aligned));
    for (const name of ['aligned','raw','fold','mask','minus','plus','copy','save','zoom']) $(name).disabled = !pair;
    for (const name of ['prev','next','back','forward']) $(name).disabled = groups.length < 2;
    $('total').textContent = groups.length;
    $('changes').replaceChildren(...(groups.length ? groups.map(entry) : [el('p', t(pair ? 'identical':'noPair'))]));
    $('position').textContent = groups.length ? t('changes') + ' ' + (active+1) + ' / ' + groups.length : t('identical');
    if (pair) {
      images.forEach((im,i) => $('label'+i).replaceChildren(el('strong',t(i?'after':'before')),el('span',im.name)));
      stats();
    } else {
      $('label0').replaceChildren();
      $('label1').replaceChildren();
      const [a,b] = images;
      $('message').textContent = t(a && b ? 'mismatch' : a ? 'needAfter' : b ? 'needBefore' : 'noFiles');
      $('detail').textContent = a && b ? a.canvas.width + ' px / ' + b.canvas.width + ' px. ' + t('mismatchTip') : t('formats');
    }
    show(reset);
  }

  function load(items, isDemo = false, fromQueue = false) {
    if (!fromQueue) generation++;
    let comparison = null;
    if (items.every(Boolean) && items[0].canvas.width === items[1].canvas.width) {
      const [a,b] = items.map(x => imagePixels(x.canvas));
      const compare = align => ({
        ...ScrollAlign.compare(a,b,{align}),
        width:a.width, heightA:a.height, heightB:b.height, aligned:align
      });
      comparison = { smart:compare(true), raw:compare(false) };
    }
    // Keep the previous pair usable if decoding or reading pixels failed.
    pair = comparison;
    images = items;
    sample = isDemo;
    mask = null;
    aligned = true;
    folded = highlight = false;
    $('toast').hidden = true;
    drawer(false);
    render();
  }

  function demo() {
    load(ScrollDemo.create().map((canvas,i) => ({canvas, name: i ? 'northline-v2.png' : 'northline-v1.png'})),true);
  }

  async function decode(file) {
    if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('invalid');
    const image = new Image();
    const url = URL.createObjectURL(file);
    try {
      image.src = url;
      try { await image.decode(); } catch { throw new Error('invalid'); }
      const w = image.naturalWidth, h = image.naturalHeight;
      if (!w || !h || w > 8192 || h > 30000 || w*h > 16777216) throw new Error('size');
      const c = el('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d',{willReadFrequently:true}).drawImage(image,0,0);
      return {canvas:c,name:file.name || 'screenshot'};
    } finally { URL.revokeObjectURL(url); }
  }

  // Serialize quick successive pastes. A clear, swap or sample load cancels
  // queued work, including late failures from an earlier selection.
  let imports = Promise.resolve();
  function openFiles(files, slot) {
    if (!files.length || files.length > 2) return toast(t('count'));
    const ticket = generation;
    const selection = Array.from(files);
    imports = imports.then(async () => {
      if (ticket !== generation) return;
      const incoming = await Promise.all(selection.map(decode));
      if (ticket !== generation) return;
      if (incoming.length === 2) return load(incoming, false, true);
      const next = sample ? [null,null] : images.slice();
      const index = slot ?? (next[0] ? 1 : 0);
      next[index] = incoming[0];
      load(next, false, true);
    }).catch(err => {
      if (ticket === generation) toast(t(['invalid','size'].includes(err.message) ? err.message : 'fail'));
    });
  }

  function pick(slot) {
    target = slot;
    $('input').multiple = slot == null;
    $('input').value = '';
    $('input').click();
  }

  function download(blob, name) {
    const link = el('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  $('copy').onclick = async () => {
    const text = ScrollExport.markdown(result,groups,lang());
    try {
      await navigator.clipboard.writeText(text);
      toast(t('copied'));
    } catch {
      download(new Blob([text],{type:'text/markdown;charset=utf-8'}),'scrollpatch.md');
      toast(t('downloaded'));
    }
  };
  $('save').onclick = () => {
    try {
      const canvas = ScrollExport.render(images[0].canvas,images[1].canvas,result,groups,lang());
      canvas.toBlob(blob => blob ? download(blob,'scrollpatch.png') : toast(t('fail')),'image/png');
    } catch (err) {
      toast(t(err instanceof RangeError ? 'tooBig':'fail'));
    }
  };

  function drawer(open) {
    $('sidebar').classList.toggle('visible',open);
    $('scrim').hidden = !open;
    $('menu').setAttribute('aria-expanded',String(open));
  }
  $('menu').onclick = () => drawer(true);
  $('scrim').onclick = () => drawer(false);
  $('help').onclick = () => $('guide').showModal();
  $('close').onclick = () => $('guide').close();
  $('language').onclick = () => { zh = !zh; translate(); render(false); };
  $('input').onchange = event => {
    openFiles(event.target.files,target);
    event.target.value = '';
  };
  $('mobile-open').onclick = $('open').onclick = $('choose').onclick = () => pick();
  $('clear').onclick = () => load([null,null]);
  $('swap').onclick = () => load(images.slice().reverse(),sample);
  $('restore').onclick = $('demo').onclick = demo;
  $('prev').onclick = $('back').onclick = () => go(active-1);
  $('next').onclick = $('forward').onclick = () => go(active+1);
  $('fold').onclick = () => { folded = !folded; show(false); if (groups.length) ScrollView.focus(active); };
  $('mask').onclick = () => { highlight = !highlight; show(false); };
  $('aligned').onclick = $('raw').onclick = event => {
    if (aligned === (event.currentTarget.id === 'aligned')) return;
    aligned = !aligned;
    mask = null;
    highlight = !aligned;
    render();
  };
  window.addEventListener('keydown',event => {
    if ($('guide').open || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') drawer(false);
    if (event.key.toLowerCase() === 'j') go(active+1);
    if (event.key.toLowerCase() === 'k') go(active-1);
  });
  window.addEventListener('paste',event => {
    if (event.clipboardData?.files.length && !$('guide').open) {
      event.preventDefault();
      openFiles(event.clipboardData.files);
    }
  });
  window.addEventListener('dragover',event => {
    event.preventDefault();
    if (event.dataTransfer.types.includes('Files')) $('drop').hidden = false;
  });
  window.addEventListener('dragleave',event => {
    if (!event.relatedTarget) $('drop').hidden = true;
  });
  window.addEventListener('drop',event => {
    event.preventDefault();
    $('drop').hidden = true;
    const file = event.target.closest('.file');
    const index = file && Array.from($('files').children).indexOf(file);
    openFiles(event.dataTransfer.files,index);
  });
  window.matchMedia('(max-width:860px)').addEventListener('change',() => drawer(false));
  translate();
  demo();
})();
