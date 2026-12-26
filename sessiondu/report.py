"""Build a portable, self-contained HTML report from aggregate counters."""

import re


# Only these labels and numeric values may reach the document. In particular,
# never serialize an entire input row, which could include a local file path.
_TYPES = {
    "compacted": ("Compaction", "#097e73"),
    "tool_output": ("Tool output", "#5275df"),
    "tool_call": ("Tool call", "#a170d6"),
    "message": ("Message", "#f2ab47"),
    "progress": ("Progress", "#28adc0"),
    "metadata": ("Metadata", "#8b9cad"),
    "invalid": ("Invalid", "#d84758"),
    "other": ("Other", "#697585"),
}
_ISSUES = {
    "missing": "missing",
    "inaccessible": "inaccessible",
    "skipped": "skipped",
    "duplicate": "duplicate",
    "read_error": "read errors",
}


def _size(n):
    for unit in ("B", "KiB", "MiB", "GiB", "TiB", "PiB"):
        if n < 1024 or unit == "PiB":
            return f"{n:,.0f} B" if unit == "B" else f"{n:,.2f} {unit}"
        n /= 1024


def _share(part, total):
    if not part or not total:
        return "0%"
    if part == total:
        return "100%"
    percent = 100 * part / total
    if percent < 0.1:
        return "&lt;0.1%"
    return "&gt;99.9%" if percent > 99.9 else f"{percent:.1f}%"


def _tag(category):
    label, color = _TYPES.get(category, _TYPES["other"])
    return f'<i style="background:{color}"></i>{label}'


def _session(session, index):
    """Return the file selector and the corresponding pair of detail panels."""
    sid = session["id"]
    if not re.fullmatch(r"S[0-9]+", sid):
        sid = f"S{index+1:02d}"
    source = session["source"]
    if source not in ("Codex", "Claude Code"):
        source = "JSONL"
    size, lines = int(session["bytes"]), int(session["lines"])
    line_count = f'{lines:,} {"line" if lines == 1 else "lines"}'
    categories = session["categories"]
    keys = sorted((k for k in _TYPES if k in categories),
                  key=lambda k: -int(categories[k]["bytes"]))
    rows, stops, bars = [], [], []
    start = 0
    for key in keys:
        n, count = int(categories[key]["bytes"]), int(categories[key]["lines"])
        color = _TYPES[key][1]
        if n and size:
            width = n * 100 / size
            bars.append(f'<b style="width:{width:.6f}%;background:{color}"></b>')
            stops.append(f"{color} {start:.6f}% {start + width:.6f}%")
            start += width
        rows.append(f'<tr><td>{_tag(key)}</td><td>{count:,}</td>'
                    f'<td title="{n:,} bytes">{_size(n)}</td><td>{_share(n, size)}</td></tr>')

    selected = "true" if index == 0 else "false"
    name = f"{sid} · {source}"
    choice = f"""
    <button class="file" aria-pressed="{selected}" aria-controls="file{index}" title="{size:,} bytes">
      <span class="source"><code>{sid}</code> {source}<span class="radio"></span></span>
      <span class="value">{_size(size)} <small>{line_count}</small></span>
      <span class="bar">{''.join(bars)}</span>
    </button>"""
    largest, top_bytes = [], 0
    for row in session["largest"]:
        n = int(row["bytes"])
        top_bytes += n
        largest.append(
            f'<tr><td class="mono">{int(row["line"]):,}</td><td>{_tag(row["category"])}</td>'
            f'<td title="{n:,} bytes"><span class="human">{_size(n)}</span>'
            f'<span class="raw">{n:,}</span></td><td class="end">'
            f'<span class="human">{_share(n, size)}</span>'
            f'<span class="raw">{int(row["offset"]):,}</span></td></tr>'
        )
    warning = ""
    if session["changed"]:
        warning = '<p class="warning">This file changed during the scan. Sizes may differ on disk.</p>'
    image_bytes = int(session["image_bytes"])
    ring = _TYPES[keys[0]][1] if stops else "#e4e8ed"
    if len(stops) > 1:
        ring = f"conic-gradient({','.join(stops)})"
    empty = '<tr><td colspan="4" class="empty">No records to display</td></tr>'
    summary = (f'<strong>{_share(top_bytes, size)}</strong> of this file in the lines shown'
               if largest else "No lines selected")
    detail = f"""
    <section id="file{index}" aria-label="{name}" {'' if index == 0 else 'hidden'}>
      {warning}
      <div class="panels">
        <article>
          <h2>Record types <small>{sid}<span class="print-source"> · {source}</span></small></h2>
          <div class="breakdown">
            <div class="ring" style="background:{ring}" aria-hidden="true">
              <div><strong>{_size(size)}</strong><span>{line_count}</span></div>
            </div>
            <table aria-label="Record types">
              <thead><tr><th>Type</th><th>Lines</th><th>Size</th><th>Share</th></tr></thead>
              <tbody>{''.join(rows) or empty}</tbody>
            </table>
          </div>
          <footer title="{image_bytes:,} bytes">
            <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/>
              <circle cx="9" cy="10" r="1.5"/><path d="m4 18 5-4 3 2 4-5 5 6"/></svg>
            <span>Includes <strong>{_size(image_bytes)}</strong> of inline images
              ({_share(image_bytes, size)})</span>
          </footer>
        </article>
        <article>
          <h2>Largest lines
            <label title="Show exact sizes and zero-based byte offsets">
              <input type="checkbox">Byte offsets
            </label>
          </h2>
          <div class="scroll">
            <table aria-label="Largest lines">
              <thead><tr><th>Line</th><th>Type</th>
                <th><span class="human">Size</span><span class="raw">Bytes</span></th>
                <th class="end"><span class="human">Share</span><span class="raw">Offset</span></th>
              </tr></thead>
              <tbody>{''.join(largest) or empty}</tbody>
            </table>
          </div>
          <footer>
            <svg viewBox="0 0 24 24"><path d="M4 18h4m-4-6h10M4 6h16" stroke-width="2.5"/></svg>
            <span>{summary}</span>
          </footer>
        </article>
      </div>
    </section>"""
    return choice, detail, name


def render(report: dict) -> str:
    """Render a report without embedding raw filenames, error messages or logs."""
    sessions = report["sessions"]
    files, total = int(report["files"]), int(report["bytes"])
    version = report["version"]
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        version = ""
    choices, panels, options = [], [], []
    for i, session in enumerate(sessions):
        button, panel, name = _session(session, i)
        choices.append(button)
        panels.append(panel)
        options.append(f'<option>{name}</option>')
    jump = ('<label class="jump">Session<select>' + ''.join(options) + '</select></label>'
            if len(sessions) > 3 else '')
    issues = [f"{int(report['issues'][key]):,} {label}"
              for key, label in _ISSUES.items() if report["issues"].get(key)]
    note = f'<p class="warning">Scan notes &nbsp;·&nbsp; {" · ".join(issues)}</p>' if issues else ""
    empty = '<div class="placeholder">No sessions analyzed</div>' if not sessions else ""
    demo = '<span class="demo">Demo data</span>' if report["demo"] else ""
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';
 script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Session storage · sessiondu</title>
<style>{_CSS}</style>
<noscript><style>section[hidden] {{display:block}} nav,button,label {{display:none}}
  .print-source {{display:inline}}</style></noscript>
</head>
<body>
<header>
  <div class="wrap">
    <svg viewBox="0 0 32 32" class="logo" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#097e73"/>
      <path d="M8 10h16M8 16h11M8 22h6" stroke="white" stroke-width="3.2"/>
    </svg>
    <strong>sessiondu</strong><small>{version}</small>
    {demo}
    <button id="print">
      <svg viewBox="0 0 24 24"><path d="M6 18H3V9h18v9h-3M6 7V3h12v4"/>
        <path d="M6 14h12v7H6zM17 11.5h1"/></svg>Print
    </button>
  </div>
</header>
<main class="wrap">
  <h1>Session storage{jump}</h1>
  <p class="summary">{_size(total)} discovered &nbsp;·&nbsp; {len(sessions):,} of {files:,}
  {'file' if files == 1 else 'files'} analyzed</p>
  {note}
  {empty}
  <nav aria-label="Select session">{''.join(choices)}</nav>
  <div aria-live="polite">{''.join(panels)}</div>
  <p class="privacy">
    <svg viewBox="0 0 24 24"><path d="M12 3 4 6v6q0 5 8 9 8-4 8-9V6Z"/>
      <path d="m8.5 12 2.5 2.5 4.5-5"/></svg>
    Offline report · File paths and message contents omitted
  </p>
</main>
<script>{_JS}</script>
</body>
</html>
"""


_JS = """
const cards = document.querySelectorAll('.file');
const sections = document.querySelectorAll('section');
const jump = document.querySelector('select');
if (jump) jump.addEventListener('change', () => cards[jump.selectedIndex].click());
cards.forEach((card, i) => {
  card.addEventListener('click', () => {
    cards.forEach((b, j) => b.setAttribute('aria-pressed', i === j));
    sections.forEach((s, j) => s.hidden = i !== j);
    if (jump) jump.selectedIndex = i;
    card.scrollIntoView({block: 'nearest', inline: 'nearest'});
  });
});
document.querySelectorAll('input').forEach(box => {
  box.addEventListener('change', () => {
    document.body.classList.toggle('offsets', box.checked);
    document.querySelectorAll('input').forEach(other => other.checked = box.checked);
  });
});
document.querySelector('#print').addEventListener('click', () => window.print());
"""

_CSS = """
* { box-sizing:border-box }
:root { --ink:#162435; --muted:#596a7a; --line:#dfe5ea; --green:#097e73 }
body { margin:0; background:#f5f7f9; color:var(--ink); font:14px/1.45 Inter,system-ui,sans-serif;
  font-variant-numeric:tabular-nums; -webkit-font-smoothing:antialiased }
.wrap { width:min(1180px,92%); margin:auto }
header { background:white; border-bottom:1px solid var(--line) }
header .wrap,.source,h2,footer,label,.privacy,button { display:flex; align-items:center; gap:9px }
header .wrap { height:68px }
svg { flex:none; width:17px; height:17px; fill:none; stroke:currentColor; stroke-width:1.7;
  stroke-linecap:round; stroke-linejoin:round }
.logo { width:32px; height:32px; stroke:none }
header strong { font-size:21px; letter-spacing:-1px }
header small { margin-right:auto; font:12px monospace; color:var(--muted) }
.demo { color:#7f590c; background:#fff3d4; padding:4px 10px; border-radius:20px;
  font-size:12px; font-weight:600 }
button { font:inherit; color:inherit; background:white; border:1px solid var(--line);
  border-radius:8px; cursor:pointer }
#print { padding:7px 13px; font-weight:500; font-size:13px; margin-left:7px }
#print:hover { background:#f7fafa }
button:focus-visible { outline:3px solid #2a6de5; outline-offset:-3px }
h1 { display:flex; flex-wrap:wrap; align-items:center; gap:8px; font-size:clamp(28px,3vw,36px);
  letter-spacing:-.045em; margin:34px 0 0; font-weight:650 }
select { font:inherit; color:var(--ink); border:1px solid var(--line); padding:7px;
  border-radius:7px; background:white }
.summary { margin:3px 0 22px; color:var(--muted); font-size:15px }
nav { display:flex; gap:16px; overflow:auto; padding-bottom:5px; scroll-snap-type:x proximity }
.file,article,.placeholder { background:white; border:1px solid var(--line); border-radius:15px;
  box-shadow:0 2px 3px #16243504 }
.file { display:block; flex:1 0 calc((100% - 32px)/3); min-width:242px; padding:19px 22px;
  scroll-snap-align:start; text-align:left }
.file:hover { border-color:#85bdb5 }
.file[aria-pressed=true] { border-color:var(--green); box-shadow:inset 0 0 0 1px var(--green);
  background:#f6fffc }
.source { font-weight:600; font-size:14px; letter-spacing:-.01em }
code,h2 small { color:var(--muted); background:#edf1f5; font:600 12px/1 monospace;
  padding:5px 7px; border-radius:5px; letter-spacing:0 }
[aria-pressed=true] code,h2 small { background:#daf3ec; color:#07685e }
.radio { margin-left:auto; width:16px; height:16px; border-radius:50%; border:1px solid #c9d3dc }
[aria-pressed=true] .radio { border:5px solid var(--green) }
.value { display:flex; align-items:baseline; gap:12px; font-size:26px; margin:13px 0;
  flex-wrap:wrap; font-weight:620; letter-spacing:-.035em }
.value small { font-size:13px; font-weight:400; color:var(--muted); letter-spacing:0 }
.bar { background:#e4e8ed; display:flex; height:8px; border-radius:3px; overflow:hidden }
.bar b+b { border-left:1px solid white }
.panels { display:grid; grid-template-columns:minmax(0,1.12fr) minmax(0,1fr); gap:16px; margin-top:14px }
article { display:flex; flex-direction:column; min-width:0; padding:22px 24px 0 }
h2 { margin:0 0 17px; font-size:18px; letter-spacing:-.03em; font-weight:650 }
label { margin-left:auto; color:var(--muted); font-size:12px; cursor:pointer; font-weight:500;
  gap:6px; letter-spacing:0 }
input { accent-color:var(--green); margin:0; cursor:pointer }
.breakdown { display:flex; align-items:center; gap:24px }
.ring { width:31%; flex:none; aspect-ratio:1; border-radius:50%; display:grid; place-items:center }
.ring div { width:77%; height:77%; background:white; border-radius:50%; display:flex;
  flex-direction:column; justify-content:center; align-items:center }
.ring span { color:var(--muted); font-size:12px }
.ring strong { letter-spacing:-.04em; font-size:clamp(15px,1.45vw,19px); text-align:center }
.scroll,.breakdown { overflow:auto; margin-bottom:18px }
table { width:100%; border-collapse:collapse; text-align:right; white-space:nowrap; font-size:13px }
th,td { padding:0 6px; height:40px; border-bottom:1px solid #edf0f3 }
th { color:var(--muted); font-weight:500; height:32px; font-size:12px; vertical-align:top }
th:first-child,td:first-child,.scroll :is(td,th):nth-child(2) { text-align:left; padding-left:0 }
th:last-child,td:last-child { padding-right:0 }
td:last-child { color:var(--muted) }
tr:last-child td { border:none }
tbody tr:hover { background:#f6faf9 }
td:nth-child(3) { font-weight:550 }
.mono { font:13px monospace }
i { display:inline-block; width:9px; height:9px; border-radius:3px; margin-right:7px }
.raw,.offsets .human,.print-source { display:none }
.offsets .raw { display:inline }
footer { border-top:1px solid var(--line); margin-top:auto; padding:17px 0; font-size:13px;
  color:var(--muted) }
footer strong { color:var(--ink); font-weight:600 }
.privacy { justify-content:center; margin:24px 0; color:var(--muted); font-size:12px }
.warning { background:#fff3d4; color:#735310; padding:12px 15px; border-radius:10px }
.placeholder,.empty { padding:30px; color:var(--muted); text-align:center }
@media(max-width:1120px) {
  .breakdown { gap:16px }
  .ring { width:27% }
  article { padding:20px 17px 0 }
}
@media(max-width:1030px) {
  .panels { grid-template-columns:1fr }
  .ring { width:155px }
  .breakdown { gap:34px }
  .file { padding:17px; min-width:220px }
}
@media(max-width:740px) {
  .wrap { width:93% }
  .jump { margin-left:0 }
  .file { flex-basis:76% }
  .summary { font-size:13px }
  h1 { margin-top:19px }
  .breakdown { flex-direction:column; gap:18px }
  .ring { width:145px }
  .ring strong { font-size:17px }
  nav { gap:10px }
  th,td { padding:0 3px; font-size:12px }
  header small { visibility:hidden; width:0 }
  header strong { font-size:19px }
  header .wrap { gap:6px; height:57px }
  .logo { width:28px; height:28px }
  #print,.demo { padding:5px 7px; font-size:11px }
  .privacy { font-size:11px }
}
@media print {
  body { background:white; print-color-adjust:exact; -webkit-print-color-adjust:exact }
  nav,#print,label { display:none }
  section[hidden] { display:block !important }
  .print-source { display:inline }
  article { break-inside:avoid }
  header .wrap { height:50px }
}
"""
