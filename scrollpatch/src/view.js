// Draw the visible slice only. A zoomed 30,000-row capture never needs a
// 60,000-row canvas. Both panes share one native scroll container.
(function () {
  'use strict';
  const colors = { insert:'#09996b', change:'#ed8c1c', delete:'#e44267' };
  const $ = id => document.getElementById(id);
  const scroller = $('scroll'), canvas = $('view'), rail = $('rail');
  const ctx = canvas.getContext('2d');
  let data, geo, layout, thumb, raf;
  let zoom = 1;

  function resize(reset = false) {
    if (!data || !scroller.clientWidth) return;
    const w = scroller.clientWidth, h = scroller.clientHeight;
    const pad = w <= 600 ? 10 : 21;
    const pane = Math.max(1, Math.floor((w - 3 * pad) / 2));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const base = Math.min(8, pane / data.result.width);
    const limit = Math.max(8, 1 / base);
    zoom = Math.min(zoom,limit);
    const scale = base * zoom;
    const image = Math.round(data.result.width * scale);
    const oldX = geo ? (scroller.scrollLeft + geo.pane / 2) / geo.scale : 0;
    const oldY = layout ? (scroller.scrollTop + geo.h / 2) / layout.height : 0;
    geo = { w, h, pad, pane, image, scale };
    layout = ScrollReview.layout(data.result.segments, data.groups, scale, data.fold);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr,0,0,dpr,0,0);
    $('extent').style.height = (layout.height + 26) + 'px';
    $('extent').style.width = (w + Math.max(0, image - pane)) + 'px';
    $('zoom').textContent = Math.round(scale * 100) + '%';
    $('minus').disabled = zoom <= 1;
    $('plus').disabled = zoom >= limit;
    scroller.scrollLeft = reset ? 0 : oldX * scale - pane / 2;
    scroller.scrollTop = reset ? 0 : oldY * layout.height - h / 2;
    rail.replaceChildren();
    const total = Math.max(1, scroller.scrollHeight);
    layout.marks.forEach(({top, end}, i) => {
      const mark = document.createElement('i');
      mark.style.background = colors[data.groups[i].type];
      mark.style.top = 'min(calc(100% - 3px), ' + 100 * top / total + '%)';
      mark.style.height = 100 * (end-top) / total + '%';
      rail.append(mark);
    });
    thumb = document.createElement('i');
    thumb.className = 'thumb';
    thumb.style.height = 100 * h / total + '%';
    rail.append(thumb);
    paint();
  }

  function paint() {
    if (!data || !geo || !layout) return;
    const { w, h, pad, pane, image, scale } = geo;
    const y = scroller.scrollTop;
    const x = scroller.scrollLeft;
    const start = ScrollReview.firstVisible(layout.rows, y);
    thumb.style.top = 100 * y / Math.max(1,scroller.scrollHeight) + '%';
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = scale < 1;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let side = 0; side < 2; side++) {
      const left = pad + side * (pane + pad);
      const origin = Math.max(0, (pane - image)/2) + left - x;
      const width = Math.min(pane, image), edge = Math.max(left, origin);
      const src = data.canvases[side];
      ctx.save();
      ctx.shadowColor = '#2222391e';
      ctx.shadowBlur = 9;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = 'white';
      ctx.fillRect(edge, 0, width, Math.min(h, layout.height - y));
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(edge, 0, width, h);
      ctx.clip();
      for (let i = start; i < layout.rows.length; i++) {
        const s = layout.rows[i];
        const top = s.top - y, height = s.end - s.top;
        if (top > h) break;
        if (!height) continue;
        const missing = side ? s.type === 'delete' : s.type === 'insert';
        if (missing || s.type === 'fold') {
          ctx.fillStyle = missing ? '#f5f6f9' : '#edebf8';
          ctx.fillRect(edge, top, width, height);
          if (missing) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(edge,top,width,height);
            ctx.clip();
            ctx.strokeStyle = '#e1e3ec';
            ctx.beginPath();
            const from = Math.max(top, 0);
            const to = Math.min(h,top+height);
            for (let j = edge - (to-from) + top % 9; j < edge + width; j+=9) {
              ctx.moveTo(j, to);
              ctx.lineTo(j+to-from, from);
            }
            ctx.stroke();
            ctx.restore();
          }
          if (height > 18 && width > 65) {
            const label = data.label(s.type, s.n);
            const middle = (Math.max(0,top) + Math.min(h,top + height))/2;
            const size = Math.min(width - 6, ctx.measureText(label).width + 20);
            ctx.fillStyle = missing ? '#f5f6f9' : '#edebf8';
            ctx.fillRect(edge + (width-size)/2,middle-9,size,18);
            ctx.fillStyle = missing ? '#676979' : '#594d91';
            ctx.fillText(label, edge + width/2, middle, Math.max(1,size-8));
          }
        } else {
          const sourceY = side ? s.b : s.a;
          ctx.drawImage(src, 0, sourceY, src.width, s.n, origin, top, image, height);
          if (side && data.mask && s.type === 'change') {
            ctx.drawImage(data.mask, 0, sourceY, src.width, s.n, origin, top, image, height);
          }
        }
      }
      ctx.restore();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#20213626';
      ctx.strokeRect(edge+.5, .5-y, width-1, layout.height-1);
      // Tiny edits must stay visible, even if a single pixel row rounds to zero.
      layout.marks.forEach(({top, end}, i) => {
        if (end < y - 6 || top > y + h + 6) return;
        const g = data.groups[i];
        if (g.type === 'insert' && !side || g.type === 'delete' && side) return;
        const x0 = Math.max(edge, origin + g.x0 * scale - 4);
        const x1 = Math.min(edge + width, origin + g.x1 * scale + 4);
        if (x1 <= x0) return;
        const margin = g.type === 'change' ? 4 : 0;
        ctx.lineWidth = i === data.active ? 2.5 : 2;
        ctx.strokeStyle = colors[g.type];
        ctx.strokeRect(x0, top - y - margin + 1, x1-x0, Math.max(3, end - top + margin*2 - 2));
      });
    }
  }

  function focus(index) {
    const mark = layout?.marks[index];
    if (!mark || !data) return;
    const group = data.groups[index];
    data.active = index;
    scroller.scrollTop = Math.max(0, Math.min(mark.top - 40, (mark.top + mark.end - geo.h) / 2));
    scroller.scrollLeft = ((group.x0 + group.x1) * geo.scale - geo.pane) / 2;
    paint();
  }

  function jump(event) {
    if (!data || !layout) return;
    const rect = rail.getBoundingClientRect();
    const y = (event.clientY - rect.top) / rect.height * scroller.scrollHeight;
    scroller.scrollTop = y - geo.h / 2;
  }
  rail.addEventListener('pointerdown', event => {
    rail.setPointerCapture(event.pointerId);
    jump(event);
  });
  rail.addEventListener('pointermove', event => {
    if (rail.hasPointerCapture(event.pointerId)) jump(event);
  });
  scroller.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); });
  }, { passive:true });
  new ResizeObserver(() => {
    if (data && (!geo || geo.w !== scroller.clientWidth || geo.h !== scroller.clientHeight)) resize();
  }).observe(scroller);

  function zoomTo(value) {
    const mark = layout.marks[data.active];
    const group = data.groups[data.active];
    const x = scroller.scrollLeft, y = scroller.scrollTop;
    const inView = mark && mark.top < y + geo.h && mark.end > y &&
      group.x0 * geo.scale < x + geo.pane && group.x1 * geo.scale > x;
    zoom = value;
    resize();
    if (inView) focus(data.active);
  }

  $('minus').onclick = () => zoomTo(Math.max(1, zoom / 2));
  $('plus').onclick = () => zoomTo(zoom * 2);
  $('zoom').onclick = () => zoomTo(1);
  globalThis.ScrollView = {
    show(options, reset) {
      data = options;
      if (!data) {
        canvas.width = canvas.height = 0;
        rail.replaceChildren();
        layout = geo = thumb = null;
        return;
      }
      if (reset) zoom = 1;
      resize(reset);
    },
    focus
  };
})();
