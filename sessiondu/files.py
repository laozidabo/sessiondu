"""Discover regular transcripts, then inspect a fixed prefix of each selected file."""

import os
import stat
from collections import Counter
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Candidate:
    path: Path
    source: str
    info: os.stat_result


def _root(var, default):
    return Path(os.environ.get(var) or Path.home() / default).expanduser()


def _inputs(paths):
    if paths:
        for value in paths:
            yield Path(value).expanduser(), None
    else:
        codex = _root("CODEX_HOME", ".codex")
        yield codex / "sessions", "Codex"
        yield codex / "archived_sessions", "Codex"
        yield _root("CLAUDE_CONFIG_DIR", ".claude") / "projects", "Claude Code"


def _source(path):
    if ".codex" in path.parts or path.name.startswith("rollout-"):
        return "Codex"
    if ".claude" in path.parts:
        return "Claude Code"
    return "JSONL"


def _is_link(info):
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    )


def discover(paths):
    """Use file identity for deduplication, including overlapping input directories."""
    candidates = []
    issues = Counter()
    seen = set()
    pending = [(path, source, True) for path, source in _inputs(paths)]
    while pending:
        path, source, root = pending.pop()
        try:
            info = path.lstat()
            if _is_link(info):
                issues["skipped"] += 1
                continue
            directory = stat.S_ISDIR(info.st_mode)
            if not directory and not (root and paths) and path.suffix.lower() != ".jsonl":
                continue
            key = (info.st_dev, info.st_ino) if info.st_ino else path.absolute()
            if key in seen:
                issues["duplicate"] += 1
                continue
            seen.add(key)
            if directory:
                pending.extend((child, source, False) for child in path.iterdir())
            elif stat.S_ISREG(info.st_mode):
                candidates.append(Candidate(path, source or _source(path), info))
            else:
                issues["skipped"] += 1
        except FileNotFoundError:
            if paths or not root:
                issues["missing"] += 1
        except OSError:
            issues["inaccessible"] += 1
    candidates.sort(key=lambda item: (-item.info.st_size, str(item.path)))
    return candidates, issues


class _Prefix:
    """Do not chase a live session that is growing faster than we read it."""

    def __init__(self, stream, size):
        self.stream = stream
        self.remaining = size

    def read(self, size):
        data = self.stream.read(min(size, self.remaining))
        self.remaining -= len(data)
        return data


def _open_readonly(path, flags):
    return os.open(path, flags | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))


def inspect(item, top):
    from .scan import scan

    with open(item.path, "rb", opener=_open_readonly) as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or not os.path.samestat(info, item.info):
            raise OSError("file replaced before scan")
        result = scan(_Prefix(stream, item.info.st_size), top=top)
        after = os.fstat(stream.fileno())
    result["changed"] = (
        result["bytes"] != item.info.st_size
        or after.st_size != item.info.st_size
        or after.st_mtime_ns != item.info.st_mtime_ns
    )
    return result
