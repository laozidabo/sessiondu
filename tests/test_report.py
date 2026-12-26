"""Behavior of the offline HTML view, including its privacy boundary."""

import unittest
from html.parser import HTMLParser

from sessiondu.report import render


class Document(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.tags = []
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))

    def elements(self, name):
        return [attrs for tag, attrs in self.tags if tag == name]


def session(i=1):
    return {
        "id": f"S{i:02d}", "source": "Codex", "lines": 2, "bytes": 2048,
        "categories": {"compacted": {"lines": 1, "bytes": 1536},
                       "tool_output": {"lines": 1, "bytes": 512}},
        "largest": [{"category": "compacted", "line": 2, "bytes": 1536, "offset": 512}],
        "image_bytes": 1024, "changed": False,
    }


def report(*sessions):
    return {
        "version": "0.1.0", "files": len(sessions), "bytes": sum(s["bytes"] for s in sessions),
        "issues": {}, "demo": False, "sessions": sessions,
    }


class ReportTests(unittest.TestCase):
    def test_offline_selectors(self):
        data = report(*(session(i) for i in range(1, 6)))
        data.update(demo=True, files=11)
        html = render(data)
        doc = Document(html)
        self.assertIn("5 of 11", html)
        self.assertIn("Demo data", html)
        self.assertIn("default-src 'none'", html)
        self.assertFalse(any("href" in a or "src" in a for _, a in doc.tags))
        controls = [btn for btn in doc.elements("button") if "aria-controls" in btn]
        panels = doc.elements("section")
        self.assertEqual([c["aria-controls"] for c in controls], [p["id"] for p in panels])
        self.assertEqual(len(doc.elements("option")), 5)
        self.assertEqual(["hidden" in p for p in panels], [False] + [True] * 4)

    def test_totals_and_offsets(self):
        html = render(report(session()))
        self.assertIn("2.00 KiB", html)
        self.assertIn("1.50 KiB", html)
        self.assertIn("75.0%", html)
        self.assertIn("(50.0%)", html)
        self.assertIn('<span class="raw">512</span>', html)
        self.assertNotIn("Demo data", html)

    def test_only_allowlisted_strings(self):
        injected = '</script><img src="https://example.com/private-path">'
        row = session()
        row.update(id=injected, source=injected, path=injected, message=injected)
        row["largest"][0].update(category=injected, text=injected)
        row["categories"][injected] = {"lines": 1, "bytes": 64}
        data = report(row)
        data.update(version=injected, issues={injected: 2})
        html = render(data)
        self.assertNotIn("private-path", html)
        self.assertEqual(Document(html).elements("img"), [])
        self.assertIn("JSONL", html)
        self.assertIn("Other", html)

    def test_empty_and_partial(self):
        data = report()
        data["issues"] = {"missing": 1, "read_error": 3}
        html = render(data)
        self.assertIn("No sessions analyzed", html)
        self.assertIn("1 missing", html)
        self.assertIn("3 read errors", html)
        empty = dict(session(), lines=0, bytes=0, image_bytes=0,
                     largest=[], categories={}, changed=True)
        html = render(report(empty))
        self.assertIn("No records to display", html)
        self.assertIn("changed during the scan", html)
        self.assertIn("0 B", html)


if __name__ == "__main__":
    unittest.main()
