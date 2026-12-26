# sessiondu

**查出哪几行让 Codex 或 Claude Code 的会话文件变得这么大。** 它可以在本机统计各类记录占用的字节数，定位最大的几行，生成不含对话原文的诊断报告。

[English](README.md) · [统计规则](docs/counting.md) · [内存测试](docs/benchmark.md)

[下载离线演示](https://github.com/laozidabo/sessiondu/releases/download/v0.1.0/sessiondu-demo.html) · [下载单文件工具](https://github.com/laozidabo/sessiondu/releases/download/v0.1.0/sessiondu.pyz) · [v0.1.0 发行说明](https://github.com/laozidabo/sessiondu/releases/tag/v0.1.0)

**[下载浏览器版，直接分析本地日志](browser/sessiondu.html)** · 在文件页点 **Download raw file**，打开下载的 HTML，拖入一份 JSONL 文件即可离线分析。[浏览器版使用说明](browser/README.md#中文说明)

![示例报告中 4 条上下文压缩记录占整个会话的 78.1%](docs/sessiondu.png)

## 先看一个例子

只想看看结果？下载上面的离线演示，用浏览器打开即可。要在本机分析日志，下载 `sessiondu.pyz`，用 Python 3.10 或更新版本执行 `python3 sessiondu.pyz --demo`。Windows 可以把 `python3` 换成 `py -3`。

也可以直接从源码运行，无须安装第三方库或配置 API 密钥。下文使用源码版命令。使用单文件版时，把 `-m sessiondu` 换成 `sessiondu.pyz`。

```sh
git clone https://github.com/laozidabo/sessiondu.git
cd sessiondu
python3 -m sessiondu --demo
python3 -m sessiondu --demo -f html > demo.html
```

双击打开 **demo.html**。示例用的是程序生成的三份合成数据，不会访问你的会话目录。

- 点 **S01**。这份文件共 69 行，只有 4 行是上下文压缩记录，却占了 78.1%。内嵌图片占 4.00 MiB，已经算在文件总量里。
- 点 **S02**。第 15 行是一次工具返回的结果，单独占了这份文件的大半。
- 勾选 **Byte offsets**，就能看到每行的精确字节数及其在文件中的起始位置。

## 查自己的文件

先列出最大的 5 份文件。此命令只查看文件元数据。输出带本机路径，请勿直接公开。

```sh
python3 -m sessiondu --list --paths
```

只分析第一名，或者指定要检查的文件。默认隐藏文件路径。

```sh
python3 -m sessiondu --top 1
python3 -m sessiondu "/你的目录/会话.jsonl" --lines 10
```

保存到新文件。**输出文件名不要和原始日志相同**，否则命令行的重定向会先清空原文件。

```sh
python3 -m sessiondu --top 3 -f html > report.html
python3 -m sessiondu --top 1 -f markdown > report.md
python3 -m sessiondu --top 1 -f json > report.json
```

省略路径时会递归查找 `~/.codex/sessions`、`~/.codex/archived_sessions` 和 `~/.claude/projects`。支持 `CODEX_HOME` 与 `CLAUDE_CONFIG_DIR`。可以指定多个文件或目录。目录内只检查扩展名为 `.jsonl` 的文件。

| 选项 | 功能 |
| --- | --- |
| `--top N` | 按大小排序后选择前 N 个文件，默认 5，范围 1–1000 |
| `--lines N` | 每份文件列出最大的 N 行，默认 5，范围 1–1000 |
| `--list` | 仅查看大小排名，限文本格式 |
| `--paths` | 显示本地路径，限文本格式 |
| `-f` 或 `--format` | 可选 text、html、markdown、json，默认为 text |
| `--demo` | 只使用内置的合成样本 |

## 如何判断结果

- **compacted 占比高**。先看内嵌图片占比。历史内容可能在多次上下文压缩时被重复保存，仅凭占比无法证明重复。
- **tool_output 占比高**。看看是否有命令一次返回大量日志。后续可先筛选日志，再交给工具。
- **invalid 或文件有变动**。写入中的最后一行可能尚未完成。待写入结束再检查一次。
- **other 占比高**。可能是暂时无法识别的记录格式。欢迎提交自己构造的最小示例。

统计的是文件逻辑大小，不代表实际占用的磁盘块、模型消耗的 token 或安全可清理的空间。工具不会删除、修复、重写或上传日志。

默认报告会省略路径、会话 ID、提示词、工具返回内容和时间戳。报告中的 S01 等编号按本次大小排名分配，可能随文件变化而改变。文件大小、记录数量、类型及行号仍会显示。发布前请复查，切勿附上真实会话。

退出码 0 表示检查完成，1 表示没有结果或部分文件发现、读取失败，2 表示参数错误。遇到格式异常的行会计入统计并继续扫描。

## 开发与验证

```sh
python3 -m unittest discover -v
python3 tools/bench.py --mib 128
```

[MIT 许可证](LICENSE) · 本项目独立开发，与 OpenAI 和 Anthropic 无隶属关系。
