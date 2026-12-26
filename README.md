# sessiondu

**Find the lines that made a Codex or Claude Code session huge.** Get a byte breakdown, locate heavy records and share a bug report without posting your conversation.

[简体中文](README.zh-CN.md) · [How counting works](docs/counting.md) · [Memory benchmark](docs/benchmark.md)

[Download demo HTML](https://github.com/laozidabo/sessiondu/releases/download/v0.1.0/sessiondu-demo.html) · [Download sessiondu.pyz](https://github.com/laozidabo/sessiondu/releases/download/v0.1.0/sessiondu.pyz) · [Release notes](https://github.com/laozidabo/sessiondu/releases/tag/v0.1.0)

**[Analyze a local JSONL file in your browser](browser/sessiondu.html)** · Click **Download raw file** on the file page. Open the saved HTML offline and drop in one session. [Browser guide](browser/README.md)

![Offline demo showing four compaction records accounting for 78.1% of a Codex session](docs/sessiondu.png)

## Try it in 30 seconds

Open the demo HTML above in any modern browser. To try the CLI, download `sessiondu.pyz` and run `python3 sessiondu.pyz --demo` with Python 3.10 or newer. Substitute `sessiondu.pyz` for `-m sessiondu` in the examples below.

Prefer source? Run these commands. No package installation, network access at runtime or API key is required.

```sh
git clone https://github.com/laozidabo/sessiondu.git
cd sessiondu
python3 -m sessiondu --demo
python3 -m sessiondu --demo -f html > demo.html
```

Open **demo.html** in a browser. Click **S02** to see a different problem, a single large tool result. Toggle **Byte offsets** to see exact positions. All three files are generated in memory. The demo never opens your session directories.

On Windows, use `py -3` in place of `python3`. To install a `sessiondu` command in an active virtual environment, run `python -m pip install .` from this directory.

## Diagnose a real session

```sh
# 1. Rank files using metadata only. Keep paths on your own screen.
python3 -m sessiondu --list --paths

# 2. Inspect the largest file. Substitute an explicit file or directory if needed.
python3 -m sessiondu --top 1
python3 -m sessiondu /path/to/one.jsonl --lines 10

# 3. Pick an output format. Redirect to a NEW file, never to a transcript.
python3 -m sessiondu --top 3 -f html > report.html
python3 -m sessiondu --top 1 -f markdown > report.md
python3 -m sessiondu --top 1 -f json > report.json
```

With no paths, sessiondu searches `~/.codex/sessions`, `~/.codex/archived_sessions` and `~/.claude/projects`. It honors `CODEX_HOME` and `CLAUDE_CONFIG_DIR`. Pass one or more files or directories to override discovery. Directories are searched recursively for `.jsonl` files, including subagents.

| Option | Effect |
| --- | --- |
| `--list` | Show the size ranking without reading log contents. Text only. |
| `--paths` | Reveal file paths locally. Text only, off by default. |
| `--top N` | Select the largest N files. Default 5, range 1–1000. |
| `--lines N` | Keep the largest N lines per selected file. Default 5, range 1–1000. |
| `-f`, `--format` | Choose `text` (default), `html`, `markdown` or `json`. |
| `--demo` | Only use synthetic data. |

## Read the result

In the screenshot, four compaction records take up **4.81 MiB**. The **4.00 MiB** of inline image fields is already inside the file total. The numbers overlap. In the second session, one tool result on line 15 is responsible for most of the file.

- **Compaction dominates** — check whether the growth follows repeated context compaction. Inline images can reappear inside saved history.
- **Tool output dominates** — look for commands that returned very large logs. Limit future output at the source when possible.
- **Invalid records** — an active writer may have left an incomplete final line. Repeat after the session has finished. The scanner resumes at the next newline.
- **A live file changed** — its report is a best-effort snapshot. The scanner reads at most the original file length.

The report measures logical file bytes. It cannot infer token costs, recover a broken session, prove duplication or tell you how many bytes are safe to delete. It has no cleanup command.

## Why build this?

A [Codex user](https://github.com/openai/codex/issues/30932) reported a 19.1 GiB rollout dominated by compaction records. [Another](https://github.com/openai/codex/issues/33735) measured inline image fields at 87.4% of one sample. A [Claude Code report](https://github.com/anthropics/claude-code/issues/24118) described a freeze after a large tool result. These users needed to explain the problem while keeping the original transcripts private.

sessiondu reads in 256 KiB chunks, even when **one line** is a gigabyte long. Try `python3 tools/bench.py --mib 1024` to verify the counts and measure memory on your own machine.

## Privacy and limitations

The scanner opens transcripts read-only. No telemetry, local database, upload or remote assets. Reports use rank IDs like S01, which can change between runs. They omit paths by default, as well as prompts, tool contents, timestamps and session IDs. They still reveal sizes, counts, source labels and line positions. Review before sharing. Never post a raw transcript.

Exit codes are **0** for a completed scan, **1** for no results or a discovery/read error, and **2** for invalid arguments. A malformed record is counted as data. It does not by itself fail a scan.

## Contribute

Run `python3 -m unittest discover -v`. Please reproduce new formats with tiny **invented** records, including an example split across chunk boundaries. See [counting rules](docs/counting.md) for classification and resource limits.

[MIT license](LICENSE) · Independent project, unaffiliated with OpenAI or Anthropic.
