import io
import json
import unittest

from sessiondu.scan import scan


def encode(row):
    return json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode()


def run(raw, **options):
    return scan(io.BytesIO(raw), **options)


class ScannerTests(unittest.TestCase):
    def test_empty_and_limits(self):
        self.assertEqual(run(b""), {
            "bytes": 0, "lines": 0, "categories": {}, "largest": [], "image_bytes": 0,
        })
        self.assertEqual(run(b"{}\n", top=0)["largest"], [])
        for params in ({"chunk_size": 0}, {"chunk_size": -2}, {"top": -1}):
            with self.assertRaises(ValueError):
                run(b"{}", **params)

    def test_exact_offsets_ties_and_endings(self):
        raw = b"{}\r\n{}\n[]\n\nnull"
        result = run(raw, top=3, chunk_size=2)
        self.assertEqual(result["categories"], {
            "other": {"bytes": 14, "lines": 4}, "invalid": {"bytes": 1, "lines": 1},
        })
        self.assertEqual(result["largest"], [
            {"line": 1, "offset": 0, "bytes": 4, "category": "other"},
            {"line": 5, "offset": 11, "bytes": 4, "category": "other"},
            {"line": 2, "offset": 4, "bytes": 3, "category": "other"},
        ])
        self.assertEqual(result["bytes"], len(raw))
        self.assertEqual(result["lines"], 5)

    def test_codex_compaction_and_tool_markers(self):
        rows = [
            ("metadata", {"type": "session_meta"}),
            ("metadata", {"type": "turn_context"}),
            ("metadata", {"type": "event_msg", "payload": {"type": "token_count"}}),
            ("progress", {"type": "event_msg", "payload": {"type": "task_started"}}),
            ("compacted", {"type": "event_msg", "payload": {"type": "context_compacted"}}),
            ("compacted", {"type": "compacted", "payload": {"type": "function_call"}}),
            ("tool_call", {"payload": {"type": "function_call"}, "type": "response_item"}),
            ("tool_output", {"type": "response_item", "payload": {
                "type": "custom_tool_call_output", "output": '{"type":"compacted"}'}}),
            ("message", {"type": "response_item", "payload": {
                "type": "message", "content": [{"type": "tool_result"}]}}),
            ("other", {"type": "future_secret_type", "metadata": {"type": "compacted"}}),
        ]
        self.check_rows(rows)

    def test_claude_content_roles_and_order(self):
        rows = [
            ("tool_call", {"type": "assistant", "message": {
                "content": [{"type": "text"}, {"type": "tool_use"}]}}),
            ("tool_output", {"message": {"content": [
                {"type": "tool_result"}, {"type": "tool_use"}]}, "type": "user"}),
            ("message", {"type": "user", "message": {"content": [
                {"type": "text", "text": '{"type":"tool_result"}'}]}}),
            ("message", {"type": "assistant", "message": {"content": "tool_use"}}),
            ("compacted", {"subtype": "compact_boundary", "type": "system"}),
            ("progress", {"type": "progress", "data": {"type": "tool_result"}}),
            ("metadata", {"type": "file-history-snapshot"}),
        ]
        self.check_rows(rows)

    def check_rows(self, rows):
        raw = b"".join(encode(row) + b"\n" for _, row in rows)
        result = run(raw, top=len(rows), chunk_size=7)
        by_line = sorted(result["largest"], key=lambda item: item["line"])
        self.assertEqual([item["category"] for item in by_line], [cat for cat, _ in rows])
        self.assertEqual(sum(c["bytes"] for c in result["categories"].values()), len(raw))
        self.assertNotIn("secret", json.dumps(result))

    def test_raw_image_bytes_in_mixed_history(self):
        inline = "data:image/jpeg;base64,Ü/"
        data = "Abc+/=="
        row = {"type": "compacted", "payload": {"replacement_history": [
            {"image_url": inline}, {"image_url": {"url": inline}},
            {"source": {"data": data, "type": "base64", "media_type": "image/png"}},
            {"source": {"type": "base64", "data": data, "media_type": "text/plain"}},
            {"source": {"type": "url", "data": data, "media_type": "image/png"}},
            {"text": encode({"image_url": inline}).decode()},
            {"image_url": "https://example.org/img.jpg"}, {"data": data},
        ]}}
        raw = encode(row).replace(b"/", b"\\/")
        expected = 2 * len(inline.encode().replace(b"/", b"\\/")) + len(data) + 1
        for chunk_size in (1, 7, 32, 262144):
            result = run(raw, chunk_size=chunk_size)
            self.assertEqual(result["image_bytes"], expected)
            self.assertEqual(result["categories"], {"compacted": {"bytes": len(raw), "lines": 1}})

    def test_chunk_boundaries_and_unicode_escapes(self):
        image = rb'data:im\u0061ge\/png;abc\uD834\uDD1E'
        raw = (rb'{"\u0074ype":"user","i\u006dage_url":"' + image +
               rb'","numbers":[null,false,true,1e-5,1.2,-0],"text":' +
               encode('实体 🌱 " \\ newline\n') + b"}\r\n")
        expected = run(raw)
        self.assertEqual(expected["image_bytes"], len(image))
        self.assertIn("message", expected["categories"])
        for size in range(1, len(raw) + 1):
            self.assertEqual(run(raw, chunk_size=size), expected, size)

    def test_invalid_records_resynchronize_and_do_not_count_images(self):
        broken = [
            b"", b"\t ", b"no", b"1 2", b"[0,]", b"{,}", b'{"type":1,}', b"{:}",
            b'{"image_url":"data:image/png;abc"} extra', b'{"type":"\xff"}',
            rb'"\u0abc\z"', rb'"\u1"', b'"\x00"', b"1e", b"01", b"NaN", b"Infinity",
            b"[" * 129 + b"]" * 129, b"2" * 4097, b"!" + b"x" * 10000,
        ]
        valid = b'{"type":"user"}\n'
        tail = b'{"type":"user","text":"unfinished'
        raw = b"".join(row + b"\n" for row in broken) + valid + tail
        for size in (1, 3, 32, 262144):
            result = run(raw, chunk_size=size)
            self.assertEqual(result["categories"], {
                "invalid": {"bytes": len(raw) - len(valid), "lines": len(broken) + 1},
                "message": {"bytes": len(valid), "lines": 1},
            })
            self.assertEqual(result["image_bytes"], 0)
            self.assertEqual(result["bytes"], len(raw))

    def test_large_record_and_short_reads(self):
        # A synthetic stream that implements only read(n), with tiny initial
        # and final reads and a type field *after* the large payload.
        header = b'{"payload":{"image_url":"data:image/png;base64,'
        tail = b'"},"type":"compacted"}\n'
        block = b"A" * 65536
        blocks = iter([header] + [block] * 128 + [tail])

        class Stream:
            def read(self, n):
                if n != len(block):
                    raise AssertionError("unbounded read")
                return next(blocks, b"")

        result = scan(Stream(), chunk_size=len(block))
        self.assertEqual(result["image_bytes"], 128 * len(block) + len(b"data:image/png;base64,"))
        self.assertEqual(result["categories"], {
            "compacted": {"lines": 1, "bytes": len(header) + len(tail) + 128 * len(block)},
        })


if __name__ == "__main__":
    unittest.main()
