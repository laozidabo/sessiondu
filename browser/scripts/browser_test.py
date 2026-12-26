"""Optional end-to-end check. Use the bundled sessiondu.html and local
Python scanner with Playwright and Chromium. No web server is needed.
Set CHROMIUM_PATH to override the Chromium executable.
"""

import json
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parent))
from sessiondu.scan import scan  # Use this checkout, even if another version is installed.

PRIVATE = ("private-filename-7D3C", "private-content-8B1A")


def fixture(directory, large):
    path = directory / f"{PRIVATE[0]}-{large}.jsonl"
    lines = [
        {"type": "session_meta", "payload": {"cwd": PRIVATE[1]}},
        {"type": "response_item", "payload": {
            "type": "function_call_output", "output": "🌲 " + PRIVATE[1]
        }},
        {"type": "user", "message": {"content": [{
            "type": "image",
            "source": {"type": "base64", "media_type": "image/png", "data": "QQ=="}
        }]}},
        {"type": "event_msg", "payload": {"type": "task_started"}},
        {"type": "response_item", "payload": {"type": "function_call"}},
        {"type": "user", "message": {"content": [{"type": "tool_result"}]}},
        {"type": "assistant", "message": {"content": [{"type": "tool_use"}]}},
        {"type": "system", "subtype": "compact_boundary"},
        {"type": PRIVATE[1]},
        {"type": "message", "image_url": {"url": "data:image/png;base64,QQ=="}},
    ]
    if large:
        # Cross multiple 512 KiB slices in one quoted string.
        lines.append({"type": "compacted", "payload": {
            "image_url": "data:image/png;base64," + "A" * (3 * 1024 * 1024)
        }})
    raw = [json.dumps(line, ensure_ascii=False) for line in lines]
    raw.append('{"incomplete":"' + PRIVATE[1])
    path.write_bytes("\r\n".join(raw).encode())
    return path


def check_width(page):
    # Also catch clipped content inside panels with overflow: hidden.
    clipped = page.evaluate("""() => {
        const nodes = document.querySelectorAll('html, .panel, dialog[open]');
        return [...nodes].filter(n => n.scrollWidth > n.clientWidth + 1)
            .map(n => [n.id || n.className || n.tagName, n.scrollWidth, n.clientWidth]);
    }""")
    assert not clipped, (page.viewport_size, clipped)


def check_privacy(text):
    assert not any(marker in text for marker in PRIVATE), "private material in output"


def download(page, button):
    with page.expect_download() as event:
        page.locator(button).click()
    item = event.value
    check_privacy(item.suggested_filename)
    text = item.path().read_text(encoding="utf-8")
    check_privacy(text)
    return text


def compare(report, reference):
    # Compare the common contract. The viewer also includes interactive chart
    # data and per-line image totals, which the Python scanner does not export.
    assert report["bytes"] == reference["bytes"]
    assert report["lines"] == reference["lines"]
    assert report["imageBytes"] == reference["image_bytes"]
    categories = {
        name: {"bytes": values["bytes"], "lines": values["lines"]}
        for name, values in report["groups"].items() if values["lines"]
    }
    assert categories == reference["categories"], (categories, reference["categories"])
    largest = [
        {"line": row["line"], "offset": row["offset"],
         "bytes": row["bytes"], "category": row["group"]}
        for row in report["top"]
    ]
    assert largest == reference["largest"], (largest, reference["largest"])


def verify_file(page, path):
    with path.open("rb") as stream:
        reference = scan(stream, top=10)
    assert reference["bytes"] == path.stat().st_size
    assert reference["categories"]["invalid"]["lines"] == 1
    # Claude counts the raw data value. Codex includes the data URI header.
    assert reference["image_bytes"] >= 4 + len("data:image/png;base64,QQ==")
    page.locator("#file").set_input_files(path)
    expect(page.locator("#rows tr")).to_have_count(len(reference["largest"]))
    expect(page.locator("#total")).to_have_attribute("title", f'{reference["bytes"]:,} B')
    check_width(page)
    check_privacy(page.content())
    page.locator("#export").click()
    expect(page.locator("#report")).to_be_visible()
    check_width(page)
    preview = page.locator("#preview").input_value()
    check_privacy(preview)
    assert preview.strip() and str(reference["bytes"]) in preview
    compare(json.loads(download(page, "#json")), reference)
    assert download(page, "#md") == preview
    page.locator("#report [data-close]").click()
    page.locator("#demo").click()
    expect(page.locator("#total")).to_have_text("13.13")
    expect(page.locator("#rows tr")).to_have_count(10)


def main():
    executable = os.getenv("CHROMIUM_PATH") or shutil.which("chromium") or shutil.which("chromium-browser")
    with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
        files = [fixture(Path(work), large) for large in (False, True)]
        browser = pw.chromium.launch(executable_path=executable)
        context = browser.new_context(offline=True, locale="en-US", accept_downloads=True)
        requests, errors = [], []
        context.on("request", lambda req: requests.append(req.url))
        page = context.new_page()
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.on("websocket", lambda ws: requests.append(ws.url))
        page.set_viewport_size({"width": 1366, "height": 900})
        page.goto((ROOT / "sessiondu.html").as_uri())
        expect(page.locator("#total")).to_have_text("13.13", timeout=15000)
        expect(page.locator("#rows tr")).to_have_count(10)
        check_width(page)
        page.locator("#log").click()
        expect(page.locator("#log")).to_have_attribute("aria-pressed", "true")
        bars = page.locator("#bars button")
        bars.first.focus()
        bars.first.press("ArrowRight")
        expect(bars.nth(1)).to_be_focused()
        expect(page.locator("#tip")).to_be_visible()
        bars.nth(1).press("Escape")
        expect(page.locator("#tip")).to_be_hidden()
        page.locator("#lineSort").click()
        cells = page.locator("#rows td:first-child").all_text_contents()
        numbers = [int(re.sub(r"\D", "", cell)) for cell in cells]
        assert len(numbers) == 10 and numbers == sorted(numbers)
        verify_file(page, files[0])

        page.set_viewport_size({"width": 375, "height": 812})
        check_width(page)
        page.locator("#language").click()
        expect(page.locator("html")).to_have_attribute("lang", "zh-CN")
        check_width(page)
        page.locator("#guide").click()
        expect(page.locator("#help")).to_be_visible()
        check_width(page)
        page.locator("#help [data-close]").click()
        verify_file(page, files[1])
        check_width(page)
        context.close()
        browser.close()
        assert not errors, errors
        assert all(urlsplit(url).scheme in ("file", "blob", "data") for url in requests), requests
    print("PASS: offline browser, desktop and mobile, privacy, Python parity, JSON and Markdown")


if __name__ == "__main__":
    main()
