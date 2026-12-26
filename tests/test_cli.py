import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

from sessiondu.cli import main
from sessiondu.files import discover, inspect


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        status = main(list(map(str, args)))
    return status, out.getvalue(), err.getvalue()


class CliTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.base = Path(folder.name)
        self.log = self.base / "sensitive-project-name.jsonl"
        self.content = b'{"type":"user","message":{"content":"do-not-emit"}}\n'
        self.log.write_bytes(self.content)

    def test_all_reports_hide_transcript_and_paths(self):
        with self.log.open("ab") as f:
            f.write(b'{"type":"do-not-emit","data":"secret-content"}\n')
            f.write(b'{"secret-content":BROKEN}\n')
        before = self.log.read_bytes()
        for fmt in ("json", "markdown", "text", "html"):
            with self.subTest(fmt=fmt):
                status, out, err = run(self.log, "-f", fmt)
                self.assertEqual((status, err), (0, ""))
                self.assertTrue(out)
                for token in ("do-not-emit", "secret-content", self.log.name, str(self.base)):
                    self.assertNotIn(token, out)
        self.assertEqual(before, self.log.read_bytes())

    def test_missing_input_is_nonzero_and_private(self):
        code, out, err = run(self.log, self.base / "secret-missing", "-f", "json")
        self.assertEqual(code, 1)
        self.assertNotIn("secret-missing", out + err)
        self.assertEqual(json.loads(out)["issues"], {"missing": 1})

    def test_no_default_homes(self):
        with patch.dict(os.environ, CODEX_HOME=str(self.base), CLAUDE_CONFIG_DIR=str(self.base)):
            code, out, err = run("-f", "json")
        self.assertEqual(code, 1)
        self.assertEqual(json.loads(out)["files"], 0)
        self.assertFalse(err)

    def test_env_homes_archive_and_subagents(self):
        for folder in ("codex/sessions/2026", "codex/archived_sessions", "claude/projects/a/subagents"):
            path = self.base / folder
            path.mkdir(parents=True)
            (path / "a.jsonl").write_bytes(self.content)
        with patch.dict(os.environ, CODEX_HOME=str(self.base / "codex"),
                        CLAUDE_CONFIG_DIR=str(self.base / "claude")):
            code, out, _ = run("-f", "json")
        self.assertEqual(code, 0)
        self.assertCountEqual([r["source"] for r in json.loads(out)["sessions"]],
                              ["Codex", "Codex", "Claude Code"])

    def test_stat_only_and_explicit_paths(self):
        with patch("builtins.open", side_effect=AssertionError("opened a file")):
            code, out, _ = run("--list", "--paths", self.log)
        self.assertEqual(code, 0)
        self.assertIn(self.log.name, out)
        self.assertNotIn("do-not-emit", out)

    def test_bound_lines_rank_and_filter(self):
        sub = self.base / "sub"
        sub.mkdir()
        (sub / "ignored.txt").write_bytes(b"x" * 8192)
        (sub / "rollout-b.JSONL").write_bytes(self.content * 8)
        code, out, _ = run(self.base, "--top", 1, "--lines", 2, "-f", "json")
        report = json.loads(out)
        self.assertEqual(code, 0)
        self.assertEqual(report["files"], 2)
        self.assertEqual(report["bytes"], len(self.content) * 9)
        self.assertEqual(len(report["sessions"]), 1)
        row = report["sessions"][0]
        self.assertEqual(row["source"], "Codex")
        self.assertEqual(row["lines"], 8)
        self.assertEqual(len(row["largest"]), 2)

    def test_empty_file(self):
        self.log.write_bytes(b"")
        code, out, _ = run(self.log)
        self.assertEqual(code, 0)
        self.assertIn("Empty file", out)

    def test_symlink_and_duplicate_inputs(self):
        try:
            (self.base / "link.jsonl").symlink_to(self.log)
            (self.base / "loop").symlink_to(self.base, target_is_directory=True)
            os.link(self.log, self.base / "other.jsonl")
        except OSError:
            self.skipTest("link creation unsupported")
        entries, notes = discover([self.base, self.log])
        self.assertEqual(len(entries), 1)
        self.assertEqual(notes, {"skipped": 2, "duplicate": 2})

    def test_file_replaced(self):
        item, = discover([self.log])[0]
        self.log.rename(self.base / "old")
        self.log.write_bytes(self.content)
        with self.assertRaises(OSError):
            inspect(item, 2)

    def test_growing_file(self):
        item, = discover([self.log])[0]
        self.log.write_bytes(self.content * 2)
        row = inspect(item, 5)
        self.assertTrue(row["changed"])
        self.assertEqual(row["bytes"], len(self.content))

    def test_shrinking_file(self):
        item, = discover([self.log])[0]
        self.log.write_bytes(b"{")
        row = inspect(item, 5)
        self.assertTrue(row["changed"])
        self.assertEqual(row["bytes"], 1)

    def test_cli_rejects_inconsistent_options(self):
        for args in [("--demo", self.log), ("--top", "0"), ("--lines", "1001"),
                     ("--list", "-f", "html"), ("--paths", "-f", "json"), ("--pat",)]:
            with self.subTest(args=args), self.assertRaises(SystemExit) as raised:
                run(*args)
            self.assertEqual(raised.exception.code, 2)

    def test_read_error_is_counted_with_no_path(self):
        with patch("sessiondu.cli.inspect", side_effect=PermissionError("secret-path")):
            code, out, err = run(self.log, "-f", "json")
        self.assertEqual(code, 1)
        self.assertEqual(json.loads(out)["issues"], {"read_error": 1})
        self.assertNotIn("secret-path", out + err)

    def test_demo_is_self_contained(self):
        with patch("sessiondu.cli.discover", side_effect=AssertionError("read from disk")):
            code, out, _ = run("--demo", "-f", "json")
        self.assertEqual(code, 0)
        demo = json.loads(out)
        self.assertTrue(demo["demo"])
        self.assertEqual(len(demo["sessions"]), 3)
        self.assertGreater(demo["sessions"][0]["image_bytes"], 4 * 1024 * 1024)
        self.assertIn("tool_output", demo["sessions"][1]["categories"])


if __name__ == "__main__":
    unittest.main()
