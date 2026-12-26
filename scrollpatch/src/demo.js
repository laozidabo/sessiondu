// Two original, offline booking pages. Use one print for the unchanged pixels.
(() => {
  "use strict";

  const width = 800, height = 1900, nav = 96, notice = 72, poster = 468;
  const ink = "#132f2c", paper = "#fffcf5", muted = "#506762", accent = "#c34924";

  function canvas(h) {
    const el = document.createElement("canvas");
    el.width = width;
    el.height = h;
    return el;
  }

  function brush(c) {
    const path = (shape, color, weight = 0) => {
      const p = typeof shape === "string" ? new Path2D(shape) : shape;
      if (weight) {
        c.lineWidth = weight;
        c.strokeStyle = color;
        c.stroke(p);
      } else {
        c.fillStyle = color;
        c.fill(p);
      }
    };
    const dot = (x, y, r, color) => {
      const p = new Path2D();
      p.arc(x, y, r, 0, Math.PI * 2);
      path(p, color);
    };
    const box = (x, y, w, h, color, radius = 0) => {
      const p = new Path2D();
      p.roundRect(x, y, w, h, radius);
      path(p, color);
    };
    const text = (label, x, y, size, weight = 400, color = ink, spacing = 0, serif = false) => {
      c.fillStyle = color;
      c.font = weight + " " + size + "px " +
        (serif ? '"Times New Roman", Times, serif' : 'Arial, Helvetica, sans-serif');
      c.letterSpacing = spacing + "px";
      c.fillText(label, x, y);
    };
    return { path, dot, box, text };
  }

  function landscape(c) {
    const { path, dot, box } = brush(c);
    let seed = 711;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const gradient = (top, bottom, a, b) => {
      const g = c.createLinearGradient(0, top, 0, bottom);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      return g;
    };

    // Small irregularities along each cut give the peaks a torn-paper edge.
    function ridge(color, points, jitter = 2) {
      const p = new Path2D();
      p.moveTo(points[0], points[1]);
      for (let i = 2; i < points.length; i += 2) {
        const x = points[i - 2], y = points[i - 1];
        const dx = points[i] - x, dy = points[i + 1] - y;
        const count = Math.ceil(Math.hypot(dx, dy) / 4);
        for (let j = 1; j < count; j++) {
          p.lineTo(x + dx * j / count + jitter * (random() - .5),
                   y + dy * j / count + jitter * (random() - .5));
        }
        p.lineTo(x + dx, y + dy);
      }
      path(p, color);
    }

    box(0, 0, width, poster, gradient(0, 213, "#70b8bd", "#ffe9bc"));
    dot(594, 120, 92, gradient(32, 182, "#ef572d", "#ff9346"));
    const cloud = "#fff5d7";
    path("M-8 88 Q15 88 48 77 Q97 52 154 66 Q178 60 210 60 L153 74 L210 76 L51 90 L-8 105 Z M31 109 L212 83 L128 100 Z M674 46 Q747 42 804 21 V52 L632 57 Z M591 85 L715 71 L780 71 L723 78 Z M746 62 L802 56 V63 Z", cloud);
    path("M411 152 L490 143 L574 143 L551 148 L636 149 L451 158 Z M0 137 L125 128 L91 138 L199 140 L0 151Z", "#ffedc3");
    for (const [x, y, s] of [[206, 40, 1], [239, 48, .65], [179, 54, .53]]) {
      c.save();
      c.translate(x, y);
      c.scale(s, s);
      path("M-15 -5 Q-3 -3 0 3 Q5 -3 17 -2 Q5 0 0 7 Q-5 0 -15 -5", "#174347");
      c.restore();
    }

    ridge("#79a19c", [0,148, 52,167, 107,132, 138,160, 172,144, 225,190, 442,152, 511,181, 576,160, 605,179, 665,129, 708,164, 767,115, 800,136, 800,300, 0,300], 5);
    ridge("#ffecc6", [567,200, 665,129, 707,164, 661,145, 670,160, 647,150, 649,164, 631,158], 4);

    // Snowfields and rock strata on the main massif.
    ridge(gradient(80, 300, "#16445a", "#599393"), [0,235, 73,197, 144,178, 179,154, 205,163, 246,105, 266,121, 293,89, 312,84, 344,47, 360,58, 393,114, 407,110, 433,134, 453,118, 480,163, 499,158, 547,205, 560,196, 634,241, 800,229, 800,334, 0,334], 5);
    const ice = "#9aced1", snow = "#fff6d8", gold = "#ffd799";
    ridge(ice, [76,200, 145,176, 180,153, 205,163, 246,104, 265,120, 293,89, 312,83, 344,46, 361,58, 393,114, 407,109, 433,134, 453,118, 474,156, 452,144, 465,173, 425,148, 453,195, 393,164, 415,203, 378,160, 323,115, 297,137, 286,174, 282,143, 245,204, 253,163, 273,131, 232,157, 261,125, 240,132, 233,148, 224,146, 196,187, 202,169, 176,170, 157,190, 165,171], 3);
    ridge(snow, [344,46, 360,58, 393,114, 407,110, 434,136, 452,118, 480,163, 499,158, 548,205, 506,181, 492,186, 455,141, 464,169, 448,155, 451,185, 419,158, 436,166, 406,123, 411,147, 386,128, 401,159, 369,132, 375,151, 350,112, 384,133, 359,77, 371,105, 349,85], 3);
    ridge(gold, [344,46, 346,90, 334,74, 327,90, 314,91, 312,84], 2);
    ridge("#22556a", [338,74, 324,116, 310,136, 309,161, 299,149, 265,212, 280,198, 276,234, 355,169, 338,170, 340,142, 357,155, 330,112], 3);
    ridge(ice, [314,109, 302,134, 305,121, 281,137, 284,120], 3);
    ridge("#377684", [234,259, 324,165, 315,193, 363,165, 349,168, 381,202, 392,198, 475,243, 585,249, 519,290, 238,301], 4);
    ridge(gold, [246,104, 265,120, 253,119, 222,150], 2);
    ridge("#70adb2", [95,249, 175,206, 214,176, 187,217, 206,207, 157,261], 4);
    ridge("#afcebb", [800,157, 676,210, 633,221, 613,243, 502,256, 387,285, 364,339, 800,350], 3);
    path("M0 246 Q71 259 195 237 Q300 211 437 228 Q281 224 201 253 L248 257 L0 293 Z M231 290 Q283 275 366 275 Q436 275 523 255 L464 289Z", "#ffe3af88");
    box(0, 230, width, 115, gradient(230, 331, "#fff2c600", "#ffdfab"));

    // The lake is flanked by three layers of evergreens.
    function pine(x, base, h, color) {
      const p = new Path2D();
      const lean = (random() - .5) * h * .07;
      const levels = Math.max(5, Math.ceil(h / 11));
      for (const side of [-1, 1]) {
        p.moveTo(x + lean, base - h);
        for (let i = 1; i <= levels; i++) {
          const t = i / levels, y = base - h * (1 - t * .91);
          const mid = x + lean * (1 - t);
          const w = side * h * Math.pow(t, .82) * (.10 + random() * .095);
          p.lineTo(mid + w * .68, y - h * .38 / levels);
          p.lineTo(mid + w, y);
          p.lineTo(mid + w * .48, y - h * random() * .86 / levels);
        }
        p.lineTo(x + side * h * .013, base);
        p.lineTo(x - lean * .07, base);
      }
      path(p, color);
    }
    function bank(color, x0, x1, start, end, depth, scale) {
      const y = t => start + (end - start) * t + Math.sin(t * 11) * 6 + Math.sin(t * 27) * 2;
      const points = [x0, depth];
      for (let i = 0; i <= 180; i++) {
        const t = i / 180, x = x0 + t * (x1 - x0);
        const h = scale * (.2 + .9 * random()) * (1 - .8 * t);
        pine(x, y(t) + 3, h, color);
        points.push(x, y(t));
      }
      ridge(color, points.concat(x1, depth), 1);
    }
    box(0, 332, width, 136, gradient(332, 468, "#ffdf9e", "#429599"));
    for (let i = 0; i < 175; i++) {
      box(random() * 800, 339 + random() * 128, random() * 65, random() * 2, i % 2 ? "#ffe4a780" : "#328b8e65");
    }
    bank("#6e9b90", 0, 552, 211, 336, 334, 17);
    bank("#477f79", 800, 364, 197, 342, 338, 22);
    bank("#256365", 0, 430, 216, 357, 352, 38);
    bank("#104849", 800, 494, 252, 370, 365, 56);
    bank("#0e3c40", 0, 302, 280, 404, 398, 78);
    const dark = "#0a292d";
    for (const [x, h] of [[2,330], [45,270], [78,337], [114,244], [150,193], [191,140], [222,105], [749,227], [795,289]]) {
      pine(x, 428, h, dark);
    }
    ridge(dark, [-4,340, 109,373, 224,422, 337,453, 400,457, 466,445, 511,415, 547,414, 566,399, 625,390, 679,403, 725,369, 804,362, 804,474, -4,474], 6);
    ridge("#1e5251", [549,415, 578,399, 623,391, 607,399, 630,401, 586,406, 573,415], 3);

    // A walker looking across the water.
    c.save();
    c.translate(611, 395);
    c.scale(1.23, 1.23);
    path("M-9 -40 L10 -40 L9 -22 L15 -3 L18 0 L8 0 L1 -21 L-2 -29 L-7 -15 L-9 2 L-20 2 L-14 -2 L-13 -18 Z M-7 -63 L-10 -69 L-8 -78 L0 -79 L6 -73 L4 -65 L9 -62 L12 -40 L-12 -38Z", dark);
    path("M-6 -66 Q-15 -61 -15 -52 L-24 -45 L-21 -41 L-12 -45 L-11 -35 L9 -36 L11 -55 Q7 -67 -6 -66Z", "#f35b29");
    path("M-14 -52 L-11 -59 L-10 -49 L-21 -41 L-22 -44Z M-10 -38 L-7 -53 L-1 -42 L9 -38Z", "#b5361c");
    path("M-12 -74 L-9 -76 Q-4 -86 4 -79 L6 -74 Z", "#ff7a30");
    path("M-5 -62 Q-2 -66 14 -63 L18 -51 L15 -40 L-1 -40Z", dark);
    box(1, -59, 12, 13, "#96532e", 3);
    box(-1, -62, 15, 5, "#eba347", 2);
    path("M-9 -74 L-5 -74 L-4 -66 L-9 -68 L-11 -69Z", "#7f432b");
    path("M-22 -47 L-28 2", dark, 1.6);
    dot(-23, -43, 2.7, dark);
    c.restore();
    // Fixed print grain. Sample the poster only, never user-provided images.
    const pixels = c.getImageData(0, nav, width, poster);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const grain = (random() + random() - 1) * 24;
      for (let j = i; j < i + 3; j++) pixels.data[j] += grain;
    }
    c.putImageData(pixels, 0, nav);
  }

  function routeMap(c) {
    const { path, dot, box, text } = brush(c);
    const area = new Path2D();
    area.roundRect(0, 0, 704, 338, 15);
    c.save();
    c.clip(area);
    box(0, 0, 704, 338, "#f0ecda");
    path("M0 0 H309 Q214 33 239 87 T166 137 Q116 131 118 187 T31 243 L0 231Z M244 355 Q315 313 414 286 T530 180 Q522 146 551 123 T726 42 V361Z", "#cfdbc4");
    for (const [cx, cy, sx, sy] of [[29,-25,1.3,1], [680,320,1.7,1], [307,190,.38,.72]]) {
      for (let i = 1; i < 19; i++) {
        const p = new Path2D();
        for (let a = 0; a <= Math.PI * 2 + .03; a += .025) {
          const r = 12 * i * (1 + .13 * Math.sin(4*a) + .1 * Math.cos(6*a + i*.1) + .03*Math.sin(11*a));
          p.lineTo(cx + sx * Math.cos(a) * r, cy + sy * Math.sin(a) * r);
        }
        path(p, "#6f89784a", i % 4 === 0 ? 1.8 : 1);
      }
    }
    path("M-4 303 C52 295 92 266 156 277 S234 334 295 287 S354 158 415 151 S520 82 487 -12", "#8ac0bd", 6);
    path("M376 151 C355 133 398 120 414 126 Q435 136 450 111 Q457 90 487 91 T507 118 Q469 138 455 136 Q438 166 376 151Z", "#8ac0bd");
    const trail = "M81 254 C114 230 160 240 164 216 S134 166 175 166 S199 206 250 180 S197 108 255 98 S302 124 353 109 S372 64 413 62 S478 39 522 65 S516 151 543 161 L575 175 L561 199 Q573 200 596 227";
    path(trail, paper, 11);
    path(trail, "#e65d2d", 6);
    for (const [x, y] of [[81,254], [353,109], [596,227]]) {
      dot(x, y, 12, ink);
      dot(x, y, 6, paper);
    }
    text("Trailhead", 49, 309, 22, 700);
    text("Mirror Lake", 274, 66, 22, 700);
    text("Kestrel Pass", 495, 276, 22, 700);
    dot(654, 48, 26, paper);
    path("M654 30 L664 63 L654 55 L644 63Z", ink);
    c.restore();
  }

  function page(c) {
    const { path, dot, box, text } = brush(c);
    c.lineJoin = c.lineCap = "round";
    box(0, 0, width, height, paper);
    dot(86, 37, 10, "#ef6432");
    path("M42 65 L65 25 L88 65 H77 L65 44 L53 65Z M83 50 L93 50 L103 65 H92Z", ink);
    text("Northline", 116, 62, 39, 700, ink, -1.7);
    text("Trips", 414, 57, 23, 700);
    text("Journal", 503, 57, 23);
    text("About", 614, 57, 23);
    path("M719 42 H752 M719 55 H752", ink, 3);
    c.save();
    c.translate(0, nav);
    c.beginPath();
    c.rect(0, 0, width, poster);
    c.clip();
    landscape(c);
    c.restore();

    c.save();
    c.translate(0, nav + poster);
    text("NORTH CASCADES   /   WASHINGTON", 48, 58, 17, 700, accent, 2);
    text("Kestrel Pass", 45, 144, 85, 700, ink, -3.1, true);
    text("PER PERSON", 606, 58, 17, 700, muted, 1.4);
    path("M52 203 H82 V232 H52Z M52 212 H82 M60 198 V207 M74 198 V207 M60 220 H64 M71 220 H75 M60 226 H64", ink, 2.5);
    text("Sat, Sep 12  ·  7:30 am", 100, 226, 28, 500);
    box(462, 180, 290, 74, ink, 37);
    text("Reserve a spot", 494, 226, 25, 700, paper);
    path("M692 217 H717 M708 207 L718 217 L708 227", paper, 2.6);
    path("M48 296 H752 M48 438 H752 M272 332 V403 M505 332 V403", "#d2d8cd", 2);
    text("DISTANCE", 48, 350, 17, 700, muted, 1.7);
    text("ELEVATION GAIN", 309, 350, 17, 700, muted, 1.4);
    text("DIFFICULTY", 548, 350, 17, 700, muted, 1.7);
    text("2,340 ft", 308, 400, 38, 700, ink, -1.2);
    text("Moderate", 546, 400, 37, 700, ink, -1.2);
    text("The route", 47, 521, 55, 700, ink, -1.5, true);
    text("Out and back", 600, 516, 23, 400, muted);
    c.save();
    c.translate(48, 553);
    routeMap(c);
    c.restore();

    path("M64 952 V1138", "#c9d0c4", 3);
    for (const [i, title, note] of [
      ["1", "Trailhead", "Meet your guide by the ranger station."],
      ["2", "Mirror Lake", "Follow the creek through old-growth firs."],
      ["3", "Kestrel Pass", "Stop for lunch above the tree line."]
    ]) {
      const y = 952 + (Number(i) - 1) * 93;
      dot(64, y, 17, ink);
      text(i, 59, y + 7, 18, 700, paper);
      text(title, 103, y + 9, 27, 700);
      text(note, 103, y + 44, 24, 400, muted);
    }
    box(0, 1240, width, 96, ink);
    text("Northline", 48, 1298, 32, 700, paper, -1);
    text("Contact", 542, 1296, 21, 400, paper);
    text("FAQ", 702, 1296, 21, 400, paper);
    c.restore();
  }

  function create() {
    const before = canvas(height), after = canvas(height + notice);
    const a = before.getContext("2d", { willReadFrequently: true }), b = after.getContext("2d", { willReadFrequently: true });
    page(a);
    b.drawImage(before, 0, 0, width, nav, 0, 0, width, nav);
    b.drawImage(before, 0, nav, width, height - nav, 0, nav + notice, width, height - nav);
    const { path, box, text } = brush(b);
    box(0, nav, width, notice, "#ffdc8b");
    path("M73 132 H79 L93 123 V141 L79 134 H73Z M77 136 L80 144 M99 128 L104 124 M99 136 L104 140", "#553711", 3);
    text("New September dates are open for booking.", 126, 141, 27, 700, "#553711");

    for (const [c, offset, price, distance] of [
      [a, 0, "$240", "8.4 mi"], [b, notice, "$285", "9.2 mi"]
    ]) {
      const top = nav + poster + offset;
      const draw = brush(c);
      draw.text(price, 595, top + 139, 70, 700, ink, -2.4);
      draw.text(distance, 47, top + 400, 38, 700, ink, -1.2);
    }
    return [before, after];
  }

  globalThis.ScrollDemo = { create };
})();
