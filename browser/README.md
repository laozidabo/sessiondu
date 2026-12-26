# sessiondu in the browser

[Download sessiondu.html](./sessiondu.html?raw=true) · [中文说明](#中文说明) · [CLI guide](../README.md) · [Counting rules](../docs/counting.md)

Find the largest records in one local Codex or Claude Code session. Save the HTML file, open it in a browser, then drop in an uncompressed JSONL file. If GitHub shows source code, click **Download raw file**. Everything needed for the scan is in that one file. No account, web server or Python installation is required.

![A 513-line sample where eight compaction snapshots take up 56% of the file](docs/overview.png)

## Read a peak

1. The built-in demo generates a 13.13 MiB synthetic log. Switch between **Linear** and **Log** to explore smaller peaks.
2. Hover, tap or focus the chart and press the arrow keys. Each bar represents the largest line in a consecutive range. In the sample, line 513 occupies 1.56 MiB. The next question is how much of it comes from images.
3. Check **Largest records**. That line contains about 944 KiB of image fields. All eight snapshots together contain 4.44 MiB of image data. These bytes are already included in the size of the snapshots.
4. Select **Open file** to analyze a real session. **Find session files** shows common folders. For a directory-wide search or to rank several files, use the [Python CLI](../README.md#diagnose-a-real-session).

**Export report** lets you review and copy Markdown or download Markdown and JSON. Reports contain fixed categories, counts, sizes and positions. They omit file names, raw prompts, screenshots and command output. The exact numbers can still be distinctive. Review them before sharing.

## What gets measured

The browser reads the selected file in 512 KiB slices. A worker runs the scan when supported. A local fallback handles environments without workers. There are no external scripts, network requests, persistent caches of your data or write operations on the input file. A content security policy blocks network connections.

The [scanner](src/record.mjs) checks UTF-8 and tracks JSON structure, string escapes and field sizes across chunk boundaries. It follows the Python scanner's category and image rules. Invalid lines are counted, an incomplete last line can occur during active writes, and a stable copy is best for comparison. The tool cannot estimate token cost or determine what is safe to delete.

The browser exports a **single-file JSON summary**. The CLI's multi-session report has a different structure. In the browser summary, non-empty `groups` correspond to Python's `categories`, `imageBytes` to `image_bytes` and `top` to `largest` with ten rows. The browser also reports image occurrences and image bytes by group and by top row, plus up to 128 chart peaks. When a 129th bar would be needed, adjacent pairs merge and the range width doubles. Ties favor the earlier record. Each range retains its exact maximum.

## 中文说明

下载 [sessiondu.html](./sessiondu.html?raw=true) 后，在本机浏览器中打开。若 GitHub 显示的是源码，点击 **Download raw file**。无需安装 Python 或启动服务器。右上角可切换语言。

1. 先看演示数据。513 行里只有 8 条压缩快照，却占了 56% 的空间。其中 4.44 MiB 来自内嵌图片。图片已经计入快照大小，不能重复相加。
2. 点「去哪里找日志」查看常用目录，拖入一份未压缩的 JSONL 文件。程序按每次 512 KiB 读取，在本机分析，不上传或改写原文件。
3. 移动鼠标、点按图表或用方向键查看每个区间最大的记录。切换到对数视图可以看清较小的峰值。下方表格列出最大的 10 行。
4. 点「导出报告」预览 Markdown 或下载 JSON。报告不含原文与文件名，精确大小和行号仍需在分享前检查。

正在写入的文件可能出现末行不完整，建议用已结束会话的副本复核。要自动找出目录中最大的几份文件，请使用[命令行版](../README.zh-CN.md)。

## Development

Run these commands from the repository root. Node.js 20+ is needed for development only. When available, the normal Python test suite also runs the browser scanner tests and checks the committed HTML build. The parity tests also use Python 3.10+ from `PATH` or the `PYTHON` environment variable.

```sh
node browser/scripts/build.mjs
node browser/scripts/build.mjs --check
node --test browser/test/*.test.mjs
node --max-old-space-size=32 browser/scripts/stress.mjs
```

The stress check streams 1 GiB in a single record, followed by a separate 200,000-line test. It keeps the synthetic inputs off disk. The 32 MiB option caps V8 old space. The script also prints actual process peak RSS.

For the optional end-to-end check, install Python Playwright and Chromium, then run the following command.

```sh
python3 browser/scripts/browser_test.py
```

Set `CHROMIUM_PATH` for a non-default browser executable. The test runs offline, compares the downloaded report with the Python scanner, checks both languages at desktop and mobile widths, and looks for private markers in the UI and exported output. Use only synthetic fixtures when contributing.
