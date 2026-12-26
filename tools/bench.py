"""Measure sessiondu on a synthetic Codex log with one very large JSONL record.

Run each size in a fresh process, e.g. python tools/bench.py --mib 128.
The rate includes input generation. Peak RSS includes the Python interpreter.
"""

import argparse
import io
import sys
from itertools import chain, repeat
from pathlib import Path
from time import perf_counter

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sessiondu.scan import scan  # noqa: E402

MIB = 1024 * 1024
HEAD = b'{"type":"session_meta","payload":{"id":"demo"}}\n'
URI = b"data:image/png;base64,"
START = (
    b'{"type":"compacted","payload":{"replacement_history":[{"type":"message",'
    b'"role":"user","content":[{"type":"input_image","image_url":"' + URI
)
END = b'"}]}]}}\n'
TAIL = b'{"type":"event_msg","payload":{"type":"task_complete"}}\n'


class SyntheticLog(io.RawIOBase):
    """Reuse a small block of base64 text, without decoding or storing an image."""

    def __init__(self, mib: int):
        super().__init__()
        block = b"A" * (64 * 1024)
        self.parts = chain(
            (HEAD, START), repeat(block, mib * (MIB // len(block))), (END, TAIL)
        )
        self.remaining = memoryview(b"")

    def readable(self):
        return True

    def readinto(self, buffer):
        if not self.remaining:
            self.remaining = memoryview(next(self.parts, b""))
        size = min(len(buffer), len(self.remaining))
        buffer[:size] = self.remaining[:size]
        self.remaining = self.remaining[size:]
        return size


def peak_rss() -> str:
    if sys.platform in {"linux", "darwin"}:
        try:
            import resource
        except ImportError:
            pass
        else:
            peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            # Linux reports KiB, macOS reports bytes.
            return f"{peak / (1024 if sys.platform == 'linux' else MIB):.2f} MiB"
    return f"unavailable on {sys.platform}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mib", type=int, default=64, help="base64 payload in MiB (default 64)")
    args = parser.parse_args()
    if args.mib < 1:
        parser.error("--mib must be a positive integer")

    with io.BufferedReader(SyntheticLog(args.mib)) as stream:
        start = perf_counter()
        result = scan(stream)
        elapsed = perf_counter() - start

    line_bytes = len(START) + args.mib * MIB + len(END)
    total = len(HEAD) + line_bytes + len(TAIL)
    expected = {
        "bytes": total,
        "lines": 3,
        "image_bytes": len(URI) + args.mib * MIB,
        "compacted": {"bytes": line_bytes, "lines": 1},
        "largest": {"line": 2, "bytes": line_bytes, "category": "compacted", "offset": len(HEAD)},
    }
    actual = {
        "bytes": result["bytes"],
        "lines": result["lines"],
        "image_bytes": result["image_bytes"],
        "compacted": result["categories"]["compacted"],
        "largest": result["largest"][0],
    }
    if actual != expected:
        raise SystemExit(f"Verification failed\nExpected {expected}\nReceived {actual}")

    print(f"Verified {total:,} bytes across 3 records, {args.mib} MiB base64 payload")
    print(f"Elapsed {elapsed:.3f} s | Throughput {total / MIB / elapsed:.1f} MiB/s | Peak RSS {peak_rss()}")


if __name__ == "__main__":
    main()
