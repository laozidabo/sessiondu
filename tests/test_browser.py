"""Include browser parity in normal test discovery when Node is available."""

import os
from pathlib import Path
import shutil
import subprocess
import sys
import unittest


ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")


@unittest.skipUnless(NODE, "browser checks need Node.js 20+")
class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        major = subprocess.check_output(
            [NODE, "-p", "process.versions.node.split('.')[0]"], text=True, cwd=ROOT
        )
        if int(major) < 20:
            raise unittest.SkipTest("browser checks need Node.js 20+")

    def run_node(self, *args):
        result = subprocess.run(
            [NODE, *args], cwd=ROOT, timeout=90,
            env={**os.environ, "PYTHON": sys.executable},
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8", errors="replace",
        )
        self.assertEqual(result.returncode, 0, result.stdout)

    def test_offline_bundle_is_current(self):
        self.run_node("browser/scripts/build.mjs", "--check")

    def test_scanner_and_python_parity(self):
        suites = sorted((ROOT / "browser" / "test").glob("*.test.mjs"))
        self.assertTrue(suites)
        self.run_node("--test", *suites)
