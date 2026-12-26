# Counting rules

[Back to the guide](../README.md)

## Selection

1. Discover regular files. Explicit file arguments may have any suffix. Directories admit case-insensitive `.jsonl` suffixes only. Symlink entries and Windows reparse points are skipped. Use trusted input directories. Discovery does not provide isolation against a process replacing parent directories.
2. Deduplicate by device and inode when the system supplies an inode, otherwise by absolute path. Discovered sizes are logical file lengths in bytes. Directory totals include matching files outside the selected top N.
3. Rank by descending size and then path. **S01** means first in this ranking. Passing different paths, adding files or changing their sizes can change the rank. The source label uses the discovered root or a path hint such as `.claude` or `rollout-`. An explicit log with an unfamiliar name can be labelled JSONL. Record classification works independently of this label.
4. Before reading, check that the opened file is regular and has the same identity. Read at most the length seen during discovery. A different final length, short read or modification time produces a warning. Concurrent changes may still affect the result. A stable copy is best for comparison.

## Accounting

- Line numbers start at **1**. Byte offsets start at **0**. The physical size of a line includes the line terminator (LF or CRLF). An unterminated final record is counted. A trailing newline adds no extra empty record.
- Each line gets one category, even when it contains several kinds of data. All category byte counts sum to the scanned length. The largest records are sorted by decreasing size, with earlier lines first when sizes match.
- For Codex `response_item` and `event_msg`, use `payload.type`. For Claude Code `user` and `assistant`, inspect `message.content[].type`. A tool result takes precedence over a tool call in a mixed message. A nested record inside a compaction snapshot stays in the compaction bucket.

| Category | Common examples |
| --- | --- |
| compacted | compacted, context_compacted, summary, system/compact_boundary |
| tool_output | function_call_output, custom_tool_call_output, tool_result, exec_command_end |
| tool_call | function_call, tool_use, custom_tool_call, web_search_call |
| message | messages, reasoning and text responses |
| progress | progress and otherwise unclassified event_msg payloads |
| metadata | session_meta, token_count, turn_context, file-history-snapshot |
| other | remaining valid JSON, including unrecognized formats |
| invalid | empty lines, invalid UTF-8, incomplete or malformed JSON, parser limits exceeded |

**Inline images** are a second measurement across all valid records. Count the on-disk string bytes inside the quotes for a data URI starting with `data:image/` at `image_url` or `image_url.url`, including the URI prefix. Also count `source.data` in objects with `source.type = base64` and an image media type. Escapes count at their encoded size. We never decode an image or check whether it would display. Repeated copies count again. This measurement can overlap every category and must not be added to the category totals.

## Resource limits and privacy

The scanner tokenizes 256 KiB fragments, keeps only short prefixes for comparing keys and markers, and retains a heap of the largest N rows. It handles quotes, escapes and UTF-8 sequences split across fragments. The maximum nesting depth is 128 containers. A bare literal, such as an unquoted number, may occupy at most 4,096 bytes. Strings can span arbitrarily many fragments. Object keys are expected to be unique. The scanner does not reject duplicate keys.

Memory for discovery scales with the number of file and directory entries. Report memory scales with the selected files and retained line counts. Neither the scanner nor the reporter keeps a complete unbounded line in memory. A file packed with many small objects can take longer to process than a file of the same size containing mostly long strings.

The JSON output contains the version, demo flag, discovered file and byte counts, issue counts and selected sessions. Each session contains a rank ID, source, bytes, lines, category counters, largest records, image bytes and a changed flag. Missing categories have zero records. Errors are grouped as missing, inaccessible, skipped, duplicate or read_error. Read failures leave gaps in the selected ranks. Nothing in the JSON schema requires a path or transcript text.
