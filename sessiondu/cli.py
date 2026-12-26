"""Command-line interface. Only the local text view can show file paths."""

import argparse
import json
import sys

from . import __version__
from .files import discover, inspect


def size(n):
    if n < 1024:
        return f"{n} B"
    for unit in ("KiB", "MiB", "GiB", "TiB", "PiB"):
        n /= 1024
        if n < 1024:
            break
    return f"{n:.2f} {unit}"


def _positive(value):
    value = int(value)
    if not 1 <= value <= 1000:
        raise argparse.ArgumentTypeError("expected an integer between 1 and 1000")
    return value


def parse(argv):
    parser = argparse.ArgumentParser(
        prog="sessiondu",
        description="Find oversized Codex and Claude Code JSONL sessions. Read-only, offline.",
        epilog="Try sessiondu --demo first. Reports omit paths unless you request --paths.",
        allow_abbrev=False,
    )
    parser.add_argument("paths", metavar="PATH", nargs="*",
                        help="file or directory (default: Codex sessions, archives and Claude projects)")
    parser.add_argument("--top", type=_positive, default=5, metavar="N",
                        help="inspect the N largest files (default: 5, max: 1000)")
    parser.add_argument("--lines", type=_positive, default=5, metavar="N",
                        help="retain the N largest records per file (default: 5, max: 1000)")
    parser.add_argument("--format", "-f", choices=("text", "markdown", "json", "html"), default="text",
                        help="output to stdout (default: text)")
    parser.add_argument("--list", action="store_true", help="rank by size without reading file contents")
    parser.add_argument("--paths", dest="paths_visible", action="store_true", help="include local paths (text only, keep private)")
    parser.add_argument("--demo", action="store_true", help="use synthetic sessions only")
    parser.add_argument("--version", action="version", version=f"sessiondu {__version__}")
    args = parser.parse_args(argv)
    if args.demo and (args.paths or args.list or args.paths_visible):
        parser.error("--demo cannot be combined with input paths, --list or --paths")
    if args.format != "text" and (args.list or args.paths_visible):
        parser.error("--list and --paths require text output")
    return args


def collect(args):
    report = {"version": __version__, "demo": args.demo, "files": 0, "bytes": 0,
              "issues": {}, "sessions": []}
    local_paths = {}
    if args.demo:
        from .demo import demo_streams
        from .scan import scan

        for i, (source, stream) in enumerate(demo_streams(), 1):
            report["files"] += 1
            report["bytes"] += stream.getbuffer().nbytes
            if i <= args.top:
                stats = scan(stream, top=args.lines)
                report["sessions"].append({"id": f"S{i:02}", "source": source,
                                           "changed": False, **stats})
        return report, local_paths

    candidates, issues = discover(args.paths)
    report["files"] = len(candidates)
    report["bytes"] = sum(item.info.st_size for item in candidates)
    for i, item in enumerate(candidates[:args.top], 1):
        key = f"S{i:02}"
        row = {"id": key, "source": item.source, "bytes": item.info.st_size}
        if not args.list:
            try:
                row.update(inspect(item, args.lines))
            except OSError:
                issues["read_error"] += 1
                continue
        if args.paths_visible:
            local_paths[key] = str(item.path)
        report["sessions"].append(row)
    report["issues"] = dict(issues)
    return report, local_paths


def summary(report, paths, *, markdown=False, listing=False):
    title = "sessiondu " + report["version"]
    if report["demo"]:
        title += " (synthetic demo)"
    rows = report["sessions"]
    action = "listed" if listing else "inspected"
    lines = [("## " if markdown else "") + title, "",
             f'{report["files"]} files found ({size(report["bytes"])} logical), {len(rows)} {action}.']
    if report["issues"]:
        lines.append("Discovery / read notes: " + ", ".join(
            f"{key}={count}" for key, count in sorted(report["issues"].items())))
    if not rows:
        lines.append("No sessions to display. Pass a readable JSONL file or directory, or try --demo.")
    for row in rows:
        key = row["id"]
        header = f'{key}  {row["source"]}  {size(row["bytes"])}'
        if key in paths:
            header += "  " + repr(paths[key])
        if listing:
            lines.append(header)
            continue
        lines.extend(["", ("### " if markdown else "") + header + f'  ({row["lines"]:,} lines)'])
        if row["changed"]:
            lines.append("File changed during inspection. Repeat on a stable copy.")
        if row["lines"] == 0:
            lines.append("Empty file.")
            continue
        if markdown:
            lines.extend(["", "| Record type | Lines | Size | Share |", "|---|---:|---:|---:|"])
        ranked = sorted(row["categories"].items(), key=lambda pair: -pair[1]["bytes"])
        for kind, counts in ranked:
            share = counts["bytes"] / row["bytes"]
            count = counts["lines"]
            amount = size(counts["bytes"])
            if markdown:
                lines.append(f"| {kind} | {count:,} | {amount} | {share:.1%} |")
            else:
                bar = "#" * round(share * 20)
                lines.append(f"  {kind:<12} {bar:<20} {share:6.1%} {amount:>12} {count:>8,} lines")
        if row["image_bytes"]:
            lines.extend(["", f'Inline image fields account for {size(row["image_bytes"])} '
                          f'({row["image_bytes"] / row["bytes"]:.1%}), already included above.'])
        if "invalid" in row["categories"]:
            lines.extend(["", "Invalid records can include unfinished writes or unsupported input."])
        lines.extend(["", "Largest records by line and byte offset", ""])
        for record in row["largest"]:
            lines.append(f'- L{record["line"]}  {size(record["bytes"])}  '
                         f'{record["category"]}  (offset {record["offset"]})')
    return "\n".join(lines)


def main(argv=None):
    args = parse(argv)
    try:
        report, paths = collect(args)
        if args.format == "json":
            body = json.dumps(report, indent=2, sort_keys=True)
        elif args.format == "html":
            from .report import render
            body = render(report)
        else:
            body = summary(report, paths, markdown=args.format == "markdown", listing=args.list)
        if args.format == "html" and hasattr(sys.stdout, "buffer"):
            sys.stdout.buffer.write((body + "\n").encode("utf-8"))
        else:
            print(body)
        if not report["sessions"] or {"missing", "inaccessible", "read_error"} & report["issues"].keys():
            return 1
        return 0
    except BrokenPipeError:
        return 1
    except (OSError, RuntimeError, ValueError) as exc:
        print(f"sessiondu: unable to complete inspection ({type(exc).__name__})", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("sessiondu: interrupted", file=sys.stderr)
        return 130
