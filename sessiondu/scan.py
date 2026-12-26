"""Streaming JSONL accounting for Codex and Claude Code session files.

The lexer keeps at most one read buffer, a short marker prefix and a partial
escape across reads. No record, string, object or array needs to fit in memory.
The structural parser limits nesting to 128 containers and bare literals to
4096 bytes. Malformed records are charged to 'invalid' and skipped up to LF.
"""

import codecs
import heapq
import itertools
import json
import re
from typing import BinaryIO, NamedTuple


def _fragments(stream, chunk_size):
    """Yield (line number, bytes) with LF included, even for oversized lines."""
    number = 1
    while block := stream.read(chunk_size):
        start = 0
        while (end := block.find(b"\n", start)) != -1:
            yield number, block[start:end + 1]
            number += 1
            start = end + 1
        if start < len(block):
            yield number, block[start:]


class _String(NamedTuple):
    prefix: str
    size: int


_BARE = re.compile(r'[^\[\]{}:," \t\r\n]+')
_LITERAL = re.compile(r'true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[Ee][+-]?[0-9]+)?')
_SPACE = re.compile(r'[ \t\r\n]+')


def _tokens(pieces):
    """Emit punctuation, bounded strings or a scalar marker for one line."""
    utf8 = codecs.getincrementaldecoder("utf-8")()
    carry = ""
    prefix = None
    size = 0
    for block in pieces:
        # Validate UTF-8 separately. The 1:1 Latin-1 view preserves *byte*
        # offsets through multibyte text. Every marker we compare is ASCII.
        utf8.decode(block)
        text = carry + block.decode("latin-1")
        carry = ""
        end = len(text)
        # A synthetic closing quote lets the standard JSON scanner consume
        # a fragment of an arbitrarily long string, including escaped quotes.
        text += '"'
        pos = 0
        while pos < end:
            char = text[pos]
            if prefix is not None:
                try:
                    decoded, stop = json.decoder.scanstring(text, pos)
                except json.JSONDecodeError:
                    # A trailing backslash or partial unicode escape may need
                    # up to five bytes carried to the next fragment.
                    cut = text.rfind("\\", pos, end)
                    if cut < 0 or end - cut > 5:
                        raise
                    decoded, stop = json.decoder.scanstring(text[:cut] + '"', pos)
                    carry = text[cut:end]
                    end = cut
                size += stop - pos - 1
                prefix += decoded[:64 - len(prefix)]
                if stop <= end:  # The closing quote was real.
                    yield _String(prefix, size)
                    prefix = None
                pos = stop
            elif char == '"':
                prefix = ""
                size = 0
                pos += 1
            elif char in "{}[],:":
                yield char
                pos += 1
            elif char in " \r\n\t":
                pos = _SPACE.match(text, pos).end()
            else:
                stop = _BARE.match(text, pos).end()
                if stop - pos > 4096:
                    raise ValueError
                if stop == end:
                    carry = text[pos:end]
                elif _LITERAL.fullmatch(text, pos, stop):
                    yield "scalar"
                else:
                    raise ValueError
                pos = stop

    utf8.decode(b"", final=True)
    if prefix is not None:
        raise ValueError
    if carry:
        if not _LITERAL.fullmatch(carry):
            raise ValueError
        yield "scalar"


_OUTPUTS = {"function_call_output", "custom_tool_call_output", "tool_result",
            "tool_search_output", "exec_command_end", "mcp_tool_call_end", "web_search_end"}
_CALLS = {"function_call", "custom_tool_call", "tool_use", "server_tool_use",
          "tool_search_call", "web_search_call", "exec_command_begin", "mcp_tool_call_begin"}
_MESSAGES = {"message", "user_message", "agent_message", "reasoning", "agent_reasoning"}
_METADATA = {"session_meta", "turn_context", "token_count", "file-history-snapshot",
             "queue-operation", "system", "last-prompt", "ai-title"}


class _Record:
    """Retain only the fields needed for one record's type and image size."""

    kind = subtype = payload = ""
    output = call = False
    images = 0

    def category(self):
        kind = self.kind
        if kind == "system" and self.subtype == "compact_boundary":
            return "compacted"
        if kind in {"user", "assistant"}:
            if self.output:
                return "tool_output"
            return "tool_call" if self.call else "message"
        if kind in {"response_item", "event_msg"}:
            kind = self.payload
        if kind in {"compacted", "context_compacted", "summary"}:
            return "compacted"
        if kind in _OUTPUTS:
            return "tool_output"
        if kind in _CALLS:
            return "tool_call"
        if kind in _MESSAGES:
            return "message"
        if kind == "progress" or self.kind == "event_msg" and kind not in _METADATA:
            return "progress"
        if kind in _METADATA:
            return "metadata"
        return "other"

    def value(self, tokens, first, path=()):
        if isinstance(first, _String) or first == "scalar":
            return
        if len(path) >= 128:
            raise ValueError
        if first == "{":
            self._object(tokens, path)
        elif first == "[":
            item = next(tokens)
            if item == "]":
                return
            while True:
                self.value(tokens, item, path + (None,))
                sep = next(tokens)
                if sep == "]":
                    return
                if sep != ",":
                    raise ValueError
                item = next(tokens)
        else:
            raise ValueError

    def _object(self, tokens, path):
        source = path[-1:] == ("source",)
        base64 = image = False
        data = 0
        field = next(tokens)
        if field == "}":
            return
        while True:
            if not isinstance(field, _String) or next(tokens) != ":":
                raise ValueError
            key = field.prefix
            value = next(tokens)
            if isinstance(value, _String):
                text = value.prefix
                if key == "type":
                    if not path:
                        self.kind = text
                    elif path == ("payload",):
                        self.payload = text
                    elif path == ("message", "content", None):
                        self.output |= text in _OUTPUTS
                        self.call |= text in _CALLS
                    elif source:
                        base64 = text == "base64"
                elif not path and key == "subtype":
                    self.subtype = text
                elif key == "image_url" or key == "url" and path[-1:] == ("image_url",):
                    if text.lower().startswith("data:image/"):
                        self.images += value.size
                elif source and key == "media_type":
                    image = text.lower().startswith("image/")
                elif source and key == "data":
                    data = value.size
            else:
                self.value(tokens, value, path + (key,))
            sep = next(tokens)
            if sep == "}":
                if base64 and image:
                    self.images += data
                return
            if sep != ",":
                raise ValueError
            field = next(tokens)


def scan(stream: BinaryIO, *, chunk_size=262144, top=5) -> dict:
    """Count raw bytes by category, including CR/LF. Images overlap categories.

    'largest' contains at most top entries, with one-based line numbers and
    zero-based byte offsets relative to the start of this scan. Ties favor the
    earlier line. Results contain no strings read from input.
    """
    if chunk_size < 1 or top < 0:
        raise ValueError("chunk_size must be positive and top non-negative")
    categories = {}
    largest = []
    total = lines = images = 0
    for lines, parts in itertools.groupby(_fragments(stream, chunk_size), key=lambda p: p[0]):
        offset = total

        def pieces():
            nonlocal total
            for _, block in parts:
                total += len(block)
                yield block

        record = _Record()
        tokens = _tokens(pieces())
        try:
            record.value(tokens, next(tokens))
            if next(tokens, None) is not None:
                raise ValueError
        except (StopIteration, ValueError):
            category = "invalid"
            # Drain a malformed line without attempting to parse its tail.
            total += sum(len(block) for _, block in parts)
        else:
            category = record.category()
            images += record.images
        finally:
            tokens.close()

        size = total - offset
        counts = categories.setdefault(category, {"bytes": 0, "lines": 0})
        counts["bytes"] += size
        counts["lines"] += 1
        entry = (size, -lines, offset, category)
        if len(largest) < top:
            heapq.heappush(largest, entry)
        elif top:
            heapq.heappushpop(largest, entry)

    return {
        "bytes": total,
        "lines": lines,
        "categories": categories,
        "largest": [
            {"line": -neg, "bytes": size, "category": category, "offset": offset}
            for size, neg, offset, category in sorted(largest, reverse=True)
        ],
        "image_bytes": images,
    }
